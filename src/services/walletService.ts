import { supabase } from '../lib/supabaseClient';

export type WalletRequestStatus = 'pending' | 'approved' | 'rejected';

export interface WalletTopUpRequest {
  id: string;
  userId: string | null;
  buyerPhone: string;
  buyerName: string;
  amount: number;
  utrReference: string;
  status: WalletRequestStatus;
  createdAt: string;
  processedAt: string | null;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizePhone10(raw?: string | null): string {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length >= 10) return digits.slice(-10);
  return digits;
}

function getPhoneVariants(raw?: string | null): string[] {
  const clean10 = normalizePhone10(raw);
  const trimmed = String(raw || '').trim();
  const variants = new Set<string>();
  if (clean10.length === 10) {
    variants.add(clean10);
    variants.add(`+91${clean10}`);
    variants.add(`91${clean10}`);
  }
  if (trimmed) variants.add(trimmed);
  return Array.from(variants);
}

function mapWalletRequestRow(row: Record<string, unknown>): WalletTopUpRequest {
  const rawStatus = String(row.status || 'pending').toLowerCase();
  const status: WalletRequestStatus =
    rawStatus === 'approved' || rawStatus === 'rejected'
      ? rawStatus
      : 'pending';
  return {
    id: String(row.id || ''),
    userId: row.user_id ? String(row.user_id) : null,
    buyerPhone: String(row.buyer_phone || ''),
    buyerName: String(row.buyer_name || 'Customer'),
    amount: Math.round(Number(row.amount || 0) * 100) / 100,
    utrReference: String(row.utr_reference || ''),
    status,
    createdAt: String(row.created_at || new Date().toISOString()),
    processedAt: row.processed_at ? String(row.processed_at) : null,
  };
}

function isMissingTableOrColumnError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  const msg = String(err.message || '').toLowerCase();
  return (
    err.code === '42P01' ||
    err.code === '42703' ||
    err.code === 'PGRST204' ||
    err.code === 'PGRST205' ||
    msg.includes('wallet_requests') && msg.includes('does not exist') ||
    msg.includes('wallet_balance') && msg.includes('does not exist') ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache')
  );
}

export const walletService = {
  /**
   * Fetches the buyer's real `wallet_balance` from Supabase `customers` table.
   * Defaults strictly to 0 if not found or column not yet migrated.
   */
  async fetchCustomerWalletBalance(params: {
    userId?: string | null;
    phone?: string | null;
  }): Promise<number> {
    const cleanId = String(params.userId || '').trim();
    const variants = getPhoneVariants(params.phone);

    if (cleanId && UUID_REGEX.test(cleanId)) {
      const { data, error } = await supabase
        .from('customers')
        .select('id, wallet_balance')
        .eq('id', cleanId)
        .maybeSingle();

      if (!error && data) {
        const val = Number((data as { wallet_balance?: unknown }).wallet_balance ?? 0);
        return Number.isFinite(val) && val >= 0 ? Math.round(val * 100) / 100 : 0;
      }
      if (isMissingTableOrColumnError(error)) return 0;
    }

    if (variants.length > 0) {
      const { data, error } = await supabase
        .from('customers')
        .select('id, wallet_balance')
        .in('phone', variants)
        .limit(1)
        .maybeSingle();

      if (!error && data) {
        const val = Number((data as { wallet_balance?: unknown }).wallet_balance ?? 0);
        return Number.isFinite(val) && val >= 0 ? Math.round(val * 100) / 100 : 0;
      }
    }

    return 0;
  },

  /**
   * Fetches recent wallet top-up requests for the logged-in buyer.
   */
  async fetchBuyerWalletRequests(params: {
    userId?: string | null;
    phone?: string | null;
  }): Promise<WalletTopUpRequest[]> {
    const variants = getPhoneVariants(params.phone);
    const cleanId = String(params.userId || '').trim();

    if (variants.length > 0) {
      const { data, error } = await supabase
        .from('wallet_requests')
        .select('*')
        .in('buyer_phone', variants)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) {
        if (isMissingTableOrColumnError(error)) return [];
        throw new Error(error.message || 'Could not load wallet requests.');
      }
      return ((data || []) as Record<string, unknown>[]).map(mapWalletRequestRow);
    }

    if (cleanId && UUID_REGEX.test(cleanId)) {
      const { data, error } = await supabase
        .from('wallet_requests')
        .select('*')
        .eq('user_id', cleanId)
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) {
        if (isMissingTableOrColumnError(error)) return [];
        throw new Error(error.message || 'Could not load wallet requests.');
      }
      return ((data || []) as Record<string, unknown>[]).map(mapWalletRequestRow);
    }

    return [];
  },

  /**
   * Submits a new PENDING wallet top-up request into Supabase `wallet_requests`.
   * NEVER credits the buyer's balance directly; awaits Super Admin approval.
   */
  async createWalletTopUpRequest(params: {
    userId?: string | null;
    buyerPhone: string;
    buyerName: string;
    amount: number;
    utrReference?: string;
  }): Promise<WalletTopUpRequest> {
    const cleanAmount = Math.round(Number(params.amount) * 100) / 100;
    if (!Number.isFinite(cleanAmount) || cleanAmount < 1) {
      throw new Error('Please enter a valid amount of ₹1 or more.');
    }

    const cleanPhone = normalizePhone10(params.buyerPhone);
    if (cleanPhone.length < 10) {
      throw new Error('Please sign in with your mobile number to request a wallet top-up.');
    }

    let resolvedUserId: string | null =
      params.userId && UUID_REGEX.test(params.userId.trim())
        ? params.userId.trim()
        : null;

    if (!resolvedUserId) {
      const variants = getPhoneVariants(cleanPhone);
      const { data: existingCust } = await supabase
        .from('customers')
        .select('id')
        .in('phone', variants)
        .limit(1)
        .maybeSingle();
      if (existingCust && (existingCust as { id?: string }).id) {
        resolvedUserId = String((existingCust as { id: string }).id);
      }
    }

    const payload = {
      user_id: resolvedUserId,
      buyer_phone: cleanPhone,
      buyer_name: (params.buyerName || 'Hardware Buyer').trim(),
      amount: cleanAmount,
      utr_reference: (params.utrReference || '').trim(),
      status: 'pending' as const,
    };

    const { data, error } = await supabase
      .from('wallet_requests')
      .insert(payload)
      .select('*')
      .single();

    if (error || !data) {
      if (isMissingTableOrColumnError(error)) {
        throw new Error(
          'Wallet top-up table is not set up yet. Please run the Wallet SQL migration in Supabase.'
        );
      }
      throw new Error(error?.message || 'Could not submit wallet top-up request.');
    }

    return mapWalletRequestRow(data as Record<string, unknown>);
  },

  /**
   * Fetches all wallet top-up requests for Super Admin `/admin` review.
   */
  async fetchAllWalletRequests(): Promise<WalletTopUpRequest[]> {
    const { data, error } = await supabase
      .from('wallet_requests')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(300);

    if (error) {
      if (isMissingTableOrColumnError(error)) {
        throw new Error(
          'Table "wallet_requests" not found yet. Run the Wallet SQL migration in Supabase SQL Editor.'
        );
      }
      throw new Error(error.message || 'Could not load wallet requests.');
    }

    return ((data || []) as Record<string, unknown>[]).map(mapWalletRequestRow);
  },

  /**
   * Returns count of pending wallet top-up requests for the `/admin` badge.
   */
  async fetchPendingWalletRequestsCount(): Promise<number> {
    const { count, error } = await supabase
      .from('wallet_requests')
      .select('id', { count: 'exact', head: true })
      .eq('status', 'pending');

    if (error) return 0;
    return Number(count || 0);
  },

  /**
   * Safe & Idempotent Admin Approval:
   * 1) Atomically transitions request from 'pending' -> 'approved' (prevents double-credit race).
   * 2) Credits exact requested amount to buyer's `customers.wallet_balance`.
   * 3) Rolls back status to 'pending' if wallet balance update fails.
   */
  async approveWalletTopUpRequest(
    requestId: string
  ): Promise<{ request: WalletTopUpRequest; newBalance: number }> {
    const nowIso = new Date().toISOString();

    // Step 1: Atomic conditional lock so only ONE click can ever approve a pending row
    const { data: lockedRows, error: lockErr } = await supabase
      .from('wallet_requests')
      .update({
        status: 'approved',
        processed_at: nowIso,
      })
      .eq('id', requestId)
      .eq('status', 'pending')
      .select('*');

    if (lockErr) {
      throw new Error(lockErr.message || 'Failed to lock wallet request.');
    }

    if (!lockedRows || lockedRows.length === 0) {
      throw new Error('This wallet request has already been processed.');
    }

    const lockedReq = mapWalletRequestRow(
      lockedRows[0] as Record<string, unknown>
    );
    const creditAmount = lockedReq.amount;

    try {
      // Step 2: Locate buyer in `customers` by user_id or phone variants
      let customerRow: { id: string; wallet_balance?: number | null } | null = null;

      if (lockedReq.userId && UUID_REGEX.test(lockedReq.userId)) {
        const { data: byId, error: byIdErr } = await supabase
          .from('customers')
          .select('id, wallet_balance')
          .eq('id', lockedReq.userId)
          .maybeSingle();

        if (byIdErr && isMissingTableOrColumnError(byIdErr)) {
          throw new Error(
            'Column "wallet_balance" is missing on "customers". Run the Wallet SQL migration in Supabase.'
          );
        }
        if (byId && (byId as { id?: string }).id) {
          customerRow = byId as { id: string; wallet_balance?: number | null };
        }
      }

      if (!customerRow) {
        const variants = getPhoneVariants(lockedReq.buyerPhone);
        if (variants.length > 0) {
          const { data: byPhone, error: byPhoneErr } = await supabase
            .from('customers')
            .select('id, wallet_balance')
            .in('phone', variants)
            .limit(1)
            .maybeSingle();

          if (byPhoneErr && isMissingTableOrColumnError(byPhoneErr)) {
            throw new Error(
              'Column "wallet_balance" is missing on "customers". Run the Wallet SQL migration in Supabase.'
            );
          }
          if (byPhone && (byPhone as { id?: string }).id) {
            customerRow = byPhone as {
              id: string;
              wallet_balance?: number | null;
            };
          }
        }
      }

      let newBalance = creditAmount;

      if (customerRow) {
        const currentBal = Number(customerRow.wallet_balance ?? 0);
        const safeCurrent =
          Number.isFinite(currentBal) && currentBal >= 0 ? currentBal : 0;
        newBalance = Math.round((safeCurrent + creditAmount) * 100) / 100;

        const { error: creditErr } = await supabase
          .from('customers')
          .update({ wallet_balance: newBalance })
          .eq('id', customerRow.id);

        if (creditErr) {
          throw new Error(
            creditErr.message || 'Could not update buyer wallet balance.'
          );
        }

        // Backfill user_id on request if it was previously null
        if (!lockedReq.userId) {
          await supabase
            .from('wallet_requests')
            .update({ user_id: customerRow.id })
            .eq('id', lockedReq.id);
        }
      } else {
        // Buyer has no customers row yet — create one safely with credited balance
        const cleanPhone = normalizePhone10(lockedReq.buyerPhone);
        const { data: createdCust, error: createErr } = await supabase
          .from('customers')
          .insert({
            phone: cleanPhone || lockedReq.buyerPhone,
            name: lockedReq.buyerName || 'Hardware Buyer',
            shop_name: lockedReq.buyerName || 'Hardware Buyer',
            wallet_balance: newBalance,
          })
          .select('id, wallet_balance')
          .single();

        if (createErr || !createdCust) {
          throw new Error(
            createErr?.message ||
              'Could not create customer wallet record to apply credit.'
          );
        }

        await supabase
          .from('wallet_requests')
          .update({ user_id: String((createdCust as { id: string }).id) })
          .eq('id', lockedReq.id);
      }

      return { request: lockedReq, newBalance };
    } catch (creditFailure) {
      // Roll back status to 'pending' so the request is never stuck approved without balance credit
      await supabase
        .from('wallet_requests')
        .update({ status: 'pending', processed_at: null })
        .eq('id', requestId)
        .eq('status', 'approved');
      throw creditFailure;
    }
  },

  /**
   * Safe & Idempotent Admin Rejection:
   * Updates request from 'pending' -> 'rejected' without changing buyer's wallet_balance.
   */
  async rejectWalletTopUpRequest(requestId: string): Promise<WalletTopUpRequest> {
    const nowIso = new Date().toISOString();

    const { data: updatedRows, error } = await supabase
      .from('wallet_requests')
      .update({
        status: 'rejected',
        processed_at: nowIso,
      })
      .eq('id', requestId)
      .eq('status', 'pending')
      .select('*');

    if (error) {
      throw new Error(error.message || 'Could not reject wallet request.');
    }
    if (!updatedRows || updatedRows.length === 0) {
      throw new Error('This wallet request has already been processed.');
    }

    return mapWalletRequestRow(updatedRows[0] as Record<string, unknown>);
  },
};
