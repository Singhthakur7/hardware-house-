import { Order } from '../types/store';

export type NotificationTargetType =
  | 'all'
  | 'customers'
  | 'buyers'
  | 'vendors'
  | 'admins'
  | 'specific_vendor'
  | 'specific_customer'
  | 'specific_user';

export type PushPermissionStatus =
  | 'granted'
  | 'default'
  | 'denied'
  | 'unsupported';

export interface SendPushPayload {
  targetType: NotificationTargetType;
  externalUserId?: string;
  phone?: string;
  vendorId?: string;
  vendorCode?: string;
  vendorPhone?: string;
  title: string;
  message: string;
  url?: string;
  data?: Record<string, string | number | boolean>;
}

export interface SendPushResult {
  success: boolean;
  recipients?: number;
  id?: string;
  warning?: string;
  noSubscribedRecipients?: boolean;
  error?: string;
  errors?: unknown;
  raw?: unknown;
}

export interface VendorPushIdentityInput {
  id?: string;
  vendorCode?: string;
  code?: string;
  phone?: string;
  whatsappNumber?: string;
}

interface CachedPushIdentity {
  externalId?: string;
  tags: Record<string, string>;
}

interface OneSignalInstance {
  init: (options: Record<string, unknown>) => Promise<void>;
  login?: (externalId: string) => Promise<void>;
  logout?: () => Promise<void>;
  sendTags?: (tags: Record<string, string>) => Promise<void> | void;
  User?: {
    addTags?: (tags: Record<string, string>) => Promise<void> | void;
    PushSubscription?: {
      optedIn?: boolean;
      optIn?: () => Promise<void>;
      addEventListener?: (event: string, cb: (...args: unknown[]) => void) => void;
    };
  };
  Notifications?: {
    permission?: boolean;
    isPushSupported?: () => boolean;
    requestPermission?: () => Promise<void>;
    addEventListener?: (event: string, cb: (...args: unknown[]) => void) => void;
  };
}

interface HardwareHouseAndroidBridge {
  loginUser?: (externalUserId: string) => void;
  logoutUser?: () => void;
}

declare global {
  interface Window {
    OneSignalDeferred?: Array<(oneSignal: OneSignalInstance) => void | Promise<void>>;
    OneSignal?: OneSignalInstance;
    HardwareHouseAndroid?: HardwareHouseAndroidBridge;
  }
}

const FALLBACK_APP_ID = 'e7e6eaf6-8e3c-40f6-b8e9-596d957bc82c';

function resolveClientAppId(): string {
  try {
    const viteEnv = (import.meta as unknown as { env?: Record<string, string | undefined> })?.env;
    if (viteEnv?.VITE_ONESIGNAL_APP_ID) return viteEnv.VITE_ONESIGNAL_APP_ID;
    if (viteEnv?.NEXT_PUBLIC_ONESIGNAL_APP_ID) return viteEnv.NEXT_PUBLIC_ONESIGNAL_APP_ID;
  } catch {
    // ignore
  }
  return FALLBACK_APP_ID;
}

let hasQueuedInit = false;
let hasAttachedLifecycleListeners = false;
let lastKnownPushIdentity: CachedPushIdentity | null = null;

/**
 * Normalizes a phone number into a clean 10-digit identifier (e.g. "9811223344")
 * so Customer Web sessions and Android WebView APK sessions share the exact same ID.
 */
export function normalizePhoneForPush(phone: string): string {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    return digits.slice(-10);
  }
  return digits;
}

function isRunningInCrossOriginIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function enqueueOneSignalTask(
  task: (oneSignal: OneSignalInstance) => void | Promise<void>
): void {
  if (typeof window === 'undefined') return;
  try {
    window.OneSignalDeferred = window.OneSignalDeferred || [];
    window.OneSignalDeferred.push(async (oneSignal) => {
      try {
        await task(oneSignal);
      } catch {
        // Fail-safe: never disrupt app flow if push SDK is blocked or unavailable
      }
    });
  } catch {
    // ignore
  }
}

/**
 * Applies cached OneSignal tags cleanly (with login wrapped in its own try/catch
 * so a login failure NEVER blocks User.addTags / sendTags).
 */
async function applyOneSignalIdentity(
  oneSignal: OneSignalInstance,
  identity: CachedPushIdentity
): Promise<void> {
  if (identity.externalId && typeof oneSignal.login === 'function') {
    try {
      await oneSignal.login(identity.externalId);
    } catch {
      // Never allow OneSignal.login failure to prevent tag registration
    }
  }

  const cleanTags: Record<string, string> = {};
  Object.entries(identity.tags).forEach(([k, v]) => {
    const val = String(v || '').trim();
    if (k && val) {
      cleanTags[k] = val;
    }
  });

  if (Object.keys(cleanTags).length === 0) return;

  try {
    if (typeof oneSignal.User?.addTags === 'function') {
      await oneSignal.User.addTags(cleanTags);
    } else if (typeof oneSignal.sendTags === 'function') {
      await oneSignal.sendTags(cleanTags);
    }
  } catch {
    // Non-blocking fail-safe
  }
}

function attachOneSignalResyncListeners(oneSignal: OneSignalInstance): void {
  if (hasAttachedLifecycleListeners) return;
  hasAttachedLifecycleListeners = true;

  const resyncLatestIdentity = () => {
    if (!lastKnownPushIdentity) return;
    void applyOneSignalIdentity(oneSignal, lastKnownPushIdentity);
  };

  try {
    oneSignal.Notifications?.addEventListener?.('permissionChange', (granted) => {
      if (granted === true || getPushPermissionStatus() === 'granted') {
        resyncLatestIdentity();
      }
    });
  } catch {
    // ignore
  }

  try {
    oneSignal.User?.PushSubscription?.addEventListener?.('change', () => {
      resyncLatestIdentity();
    });
  } catch {
    // ignore
  }
}

/**
 * Safely initializes push notifications (OneSignal v16) once per page load.
 * Automatically attaches permissionChange and PushSubscription change listeners
 * to re-sync user/vendor tags as soon as push becomes active.
 */
export function initPushNotifications(): void {
  if (typeof window === 'undefined' || hasQueuedInit) return;
  hasQueuedInit = true;

  try {
    // Skip browser Service Worker registration inside third-party preview iframes
    // where Notification / PushManager registration is blocked by browser sandbox.
    if (isRunningInCrossOriginIframe()) return;
    if (!('serviceWorker' in navigator) || !('Notification' in window)) return;

    const appId = resolveClientAppId();
    enqueueOneSignalTask(async (oneSignal) => {
      await oneSignal.init({
        appId,
        allowLocalhostAsSecureOrigin: true,
        notifyButton: { enable: false },
        serviceWorkerPath: 'OneSignalSDKWorker.js',
      });
      attachOneSignalResyncListeners(oneSignal);
      if (lastKnownPushIdentity) {
        await applyOneSignalIdentity(oneSignal, lastKnownPushIdentity);
      }
    });
  } catch {
    // Non-blocking fail-safe
  }
}

/**
 * Reads current browser notification permission state safely.
 */
export function getPushPermissionStatus(): PushPermissionStatus {
  if (typeof window === 'undefined') return 'unsupported';
  try {
    if (!('Notification' in window)) return 'unsupported';
    const perm = window.Notification.permission;
    if (perm === 'granted') return 'granted';
    if (perm === 'denied') return 'denied';
    return 'default';
  } catch {
    return 'unsupported';
  }
}

/**
 * Requests browser push alert permission via our unobtrusive "Enable Alerts" button.
 * Re-syncs cached customer/vendor/admin tags immediately upon grant.
 */
export async function requestPushAlertPermission(): Promise<{
  granted: boolean;
  status: PushPermissionStatus;
}> {
  if (typeof window === 'undefined') {
    return { granted: false, status: 'unsupported' };
  }

  const optInAndResync = () => {
    enqueueOneSignalTask(async (oneSignal) => {
      if (oneSignal.User?.PushSubscription?.optIn) {
        try {
          await oneSignal.User.PushSubscription.optIn();
        } catch {
          // ignore
        }
      }
      if (lastKnownPushIdentity) {
        await applyOneSignalIdentity(oneSignal, lastKnownPushIdentity);
      }
    });
  };

  try {
    if (!('Notification' in window)) {
      return { granted: false, status: 'unsupported' };
    }

    if (window.Notification.permission === 'granted') {
      optInAndResync();
      return { granted: true, status: 'granted' };
    }

    // Attempt via OneSignal Notifications API first when available
    if (window.OneSignal?.Notifications?.requestPermission) {
      try {
        await window.OneSignal.Notifications.requestPermission();
        const after = getPushPermissionStatus();
        if (after === 'granted') {
          optInAndResync();
        }
        return { granted: after === 'granted', status: after };
      } catch {
        // Fallback to native Notification.requestPermission
      }
    }

    const result = await window.Notification.requestPermission();
    const granted = result === 'granted';
    if (granted) {
      optInAndResync();
    }
    return {
      granted,
      status: granted ? 'granted' : result === 'denied' ? 'denied' : 'default',
    };
  } catch {
    return { granted: false, status: 'unsupported' };
  }
}

/**
 * Tags & identifies a Customer/Retailer with:
 * - role: "customer"
 * - phone: last 10 digits (e.g. "9811223344")
 * - user_id: customer ID (when available)
 */
export function identifyCustomerPushUser(
  phone: string,
  customerId?: string
): void {
  const cleanPhone = normalizePhoneForPush(phone);
  const cleanUserId = String(customerId || '').trim();
  if (!cleanPhone && !cleanUserId) return;

  const tags: Record<string, string> = {
    role: 'customer',
  };
  if (cleanPhone.length === 10) {
    tags.phone = cleanPhone;
  } else if (cleanPhone) {
    tags.phone = cleanPhone;
  }
  if (cleanUserId) {
    tags.user_id = cleanUserId;
  }

  const externalId = cleanPhone || cleanUserId;
  lastKnownPushIdentity = { externalId, tags };

  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.HardwareHouseAndroid?.loginUser === 'function' &&
      externalId
    ) {
      window.HardwareHouseAndroid.loginUser(externalId);
    }
  } catch {
    // Fail-safe for Android WebView bridge
  }

  initPushNotifications();
  enqueueOneSignalTask(async (oneSignal) => {
    attachOneSignalResyncListeners(oneSignal);
    await applyOneSignalIdentity(oneSignal, { externalId, tags });
  });
}

/**
 * Tags & identifies a Vendor Partner with:
 * - role: "vendor"
 * - vendor_id: String(vendor.id) (when available)
 * - vendor_code: uppercase vendor code (e.g. "V001")
 * - phone: normalized 10-digit vendor phone (when available)
 * Accepts either a vendor code string (legacy) or a vendor object.
 */
export function identifyVendorPushUser(
  vendorOrCode: string | VendorPushIdentityInput
): void {
  const isString = typeof vendorOrCode === 'string';
  const cleanVendorId = isString
    ? ''
    : String(vendorOrCode.id || '').trim();
  const cleanCode = (
    isString
      ? vendorOrCode
      : vendorOrCode.vendorCode || vendorOrCode.code || ''
  )
    .trim()
    .toUpperCase();
  const cleanPhone = isString
    ? ''
    : normalizePhoneForPush(
        vendorOrCode.phone || vendorOrCode.whatsappNumber || ''
      );

  if (!cleanCode && !cleanVendorId && !cleanPhone) return;

  const tags: Record<string, string> = {
    role: 'vendor',
  };
  if (cleanVendorId) {
    tags.vendor_id = cleanVendorId;
  }
  if (cleanCode) {
    tags.vendor_code = cleanCode;
  }
  if (cleanPhone.length === 10) {
    tags.phone = cleanPhone;
  }

  const externalId = cleanCode || cleanVendorId || cleanPhone;
  lastKnownPushIdentity = { externalId, tags };

  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.HardwareHouseAndroid?.loginUser === 'function' &&
      externalId
    ) {
      window.HardwareHouseAndroid.loginUser(externalId);
    }
  } catch {
    // Fail-safe for Android WebView bridge
  }

  initPushNotifications();
  enqueueOneSignalTask(async (oneSignal) => {
    attachOneSignalResyncListeners(oneSignal);
    await applyOneSignalIdentity(oneSignal, { externalId, tags });
  });
}

/**
 * Tags & identifies the Super Admin.
 */
export function identifyAdminPushUser(): void {
  const identity: CachedPushIdentity = {
    externalId: 'SUPER_ADMIN',
    tags: { role: 'admin' },
  };
  lastKnownPushIdentity = identity;

  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.HardwareHouseAndroid?.loginUser === 'function'
    ) {
      window.HardwareHouseAndroid.loginUser('SUPER_ADMIN');
    }
  } catch {
    // Fail-safe for Android WebView bridge
  }
  initPushNotifications();
  enqueueOneSignalTask(async (oneSignal) => {
    attachOneSignalResyncListeners(oneSignal);
    await applyOneSignalIdentity(oneSignal, identity);
  });
}

/**
 * Clears push identity on logout (both Web OneSignal & Android APK bridge).
 */
export function logoutPushUser(): void {
  lastKnownPushIdentity = null;
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.HardwareHouseAndroid?.logoutUser === 'function'
    ) {
      window.HardwareHouseAndroid.logoutUser();
    }
  } catch {
    // Fail-safe for Android WebView bridge
  }
  enqueueOneSignalTask(async (oneSignal) => {
    if (typeof oneSignal.logout === 'function') {
      await oneSignal.logout();
    }
  });
}

/**
 * Sends a push notification securely through our server route `/api/send-notification`.
 * Strictly fail-safe: never throws unhandled exceptions.
 */
function formatPushErrorMessage(data: SendPushResult): string {
  if (typeof data.warning === 'string' && data.warning.trim()) {
    return data.warning.trim();
  }
  if (typeof data.error === 'string' && data.error.trim()) {
    return data.error.trim();
  }
  if (typeof data.errors === 'string' && data.errors.trim()) {
    return data.errors.trim();
  }
  if (Array.isArray(data.errors)) {
    const joined = data.errors
      .map((item) =>
        typeof item === 'string' ? item.trim() : JSON.stringify(item)
      )
      .filter(Boolean)
      .join('; ');
    if (joined) return joined;
  }
  if (data.errors && typeof data.errors === 'object') {
    try {
      const str = JSON.stringify(data.errors);
      if (str && str !== '{}') return str;
    } catch {
      // ignore
    }
  }
  return 'No recipients matched in OneSignal';
}

export async function sendPushNotification(
  payload: SendPushPayload
): Promise<SendPushResult> {
  try {
    const response = await fetch('/api/send-notification', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });

    const contentType = response.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      return {
        success: false,
        id: '',
        recipients: 0,
        error:
          'Alert delivery service is available after deploying your live site.',
      };
    }

    const data = (await response.json()) as SendPushResult;
    const notificationId = typeof data.id === 'string' ? data.id.trim() : '';

    if (data.noSubscribedRecipients) {
      const warningText =
        data.warning ||
        'No active push-subscribed device matched this target yet. Ask the customer/vendor to open the app once and allow notifications.';
      return {
        success: false,
        noSubscribedRecipients: true,
        id: notificationId,
        recipients: 0,
        warning: warningText,
        error: warningText,
        errors: data.errors,
      };
    }

    if (!response.ok || !data.success || !notificationId) {
      return {
        success: false,
        noSubscribedRecipients: false,
        id: '',
        recipients: 0,
        error: formatPushErrorMessage(data),
        errors: data.errors,
        raw: data.raw,
      };
    }

    return {
      success: true,
      noSubscribedRecipients: false,
      recipients: data.recipients,
      id: notificationId,
    };
  } catch {
    return {
      success: false,
      id: '',
      recipients: 0,
      error: 'Unable to reach notification delivery service right now.',
    };
  }
}

// ==================== AUTOMATED EVENT TRIGGERS (NON-BLOCKING) ====================

/**
 * Trigger 1: New Order Placed (Checkout Confirmed)
 * - Notifies Super Admin (`admins`)
 * - Notifies each Vendor in the Split Order (`specific_vendor` -> vendorId / vendorCode)
 */
export function triggerNewOrderPushAlerts(order: Order): void {
  try {
    const masterOrderId = order.id || order.orderId;
    const grandTotal = Math.round(order.grandTotal || order.totalAmount || 0);
    const advancePaid = Math.round(
      order.advancePayableNow ?? 2 * (order.deliveryCharge || 0)
    );

    void sendPushNotification({
      targetType: 'admins',
      title: 'New B2B Order Received',
      message: `Order ${masterOrderId} placed for ₹${grandTotal} (Advance Paid: ₹${advancePaid}).`,
      url: '/admin',
    });

    const subOrders = order.subOrders || [];
    subOrders.forEach((sub) => {
      const vCode = String(sub.vendorCode || '').trim().toUpperCase();
      const vId = String(sub.vendorId || '').trim();
      if (!vCode && !vId) return;
      const subOrderTotal = Math.round(sub.grandTotal || sub.subtotal || 0);
      void sendPushNotification({
        targetType: 'specific_vendor',
        vendorId: vId || undefined,
        vendorCode: vCode || undefined,
        title: `New Order — ${sub.subOrderId}`,
        message: `New order of ₹${subOrderTotal} received. Upload packing video to unlock your shipping label.`,
        url: '/vendor',
      });
    });
  } catch {
    // Non-blocking fail-safe
  }
}

/**
 * Trigger 2: Packing Video Uploaded (Vendor Portal)
 * - Notifies Super Admin (`admins`)
 */
export function triggerPackingVideoUploadedAlert(
  vendorCode: string,
  subOrderId: string
): void {
  try {
    const cleanCode = String(vendorCode || 'VENDOR').trim().toUpperCase();
    void sendPushNotification({
      targetType: 'admins',
      title: 'Packing Video Ready for Approval',
      message: `Vendor ${cleanCode} uploaded packing video for ${subOrderId}. Tap to review.`,
      url: '/admin',
    });
  } catch {
    // Non-blocking fail-safe
  }
}

/**
 * Trigger 3A: Packing Video Approved (Super Admin)
 * - Notifies Vendor (`specific_vendor` -> `vendorCode`)
 */
export function triggerPackingVideoApprovedAlert(
  vendorCode: string,
  subOrderId: string
): void {
  try {
    const cleanCode = String(vendorCode || '').trim().toUpperCase();
    if (!cleanCode) return;
    void sendPushNotification({
      targetType: 'specific_vendor',
      vendorCode: cleanCode,
      title: 'Packing Video Approved — Ready to Dispatch',
      message: `${subOrderId} approved! Your shipping label is now unlocked.`,
      url: '/vendor',
    });
  } catch {
    // Non-blocking fail-safe
  }
}

/**
 * Trigger 3B: Packing Video Rejected (Super Admin)
 * - Notifies Vendor (`specific_vendor` -> `vendorCode`)
 */
export function triggerPackingVideoRejectedAlert(
  vendorCode: string,
  subOrderId: string,
  rejectionNote: string
): void {
  try {
    const cleanCode = String(vendorCode || '').trim().toUpperCase();
    if (!cleanCode) return;
    const cleanNote =
      String(rejectionNote || '').trim() ||
      'Please re-upload a clear packing video';
    void sendPushNotification({
      targetType: 'specific_vendor',
      vendorCode: cleanCode,
      title: 'Action Needed: Packing Video Rejected',
      message: `${subOrderId} was rejected (${cleanNote}). Please re-upload the packing video.`,
      url: '/vendor',
    });
  } catch {
    // Non-blocking fail-safe
  }
}

/**
 * Trigger 4: Order Dispatched / In Transit / Delivered
 * - Notifies Customer (`specific_customer` -> normalized `customerPhone`)
 */
export function triggerOrderStatusPushAlert(
  customerPhone: string,
  subOrderId: string,
  newStatus: string
): void {
  try {
    const cleanPhone = normalizePhoneForPush(customerPhone);
    if (cleanPhone.length !== 10) return;
    void sendPushNotification({
      targetType: 'specific_customer',
      phone: cleanPhone,
      title: `Order Update — ${subOrderId}`,
      message: `Your order ${subOrderId} is now ${newStatus}.`,
      url: '/',
    });
  } catch {
    // Non-blocking fail-safe
  }
}
