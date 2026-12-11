import { Order } from '../types/store';

export type NotificationTargetType =
  | 'all'
  | 'customers'
  | 'buyers'
  | 'vendors'
  | 'admins'
  | 'specific_user';

export type PushPermissionStatus =
  | 'granted'
  | 'default'
  | 'denied'
  | 'unsupported';

export interface SendPushPayload {
  targetType: NotificationTargetType;
  externalUserId?: string;
  title: string;
  message: string;
  url?: string;
}

export interface SendPushResult {
  success: boolean;
  recipients?: number;
  id?: string;
  error?: string;
  errors?: unknown;
  raw?: unknown;
}

interface OneSignalInstance {
  init: (options: Record<string, unknown>) => Promise<void>;
  login: (externalId: string) => Promise<void>;
  logout: () => Promise<void>;
  User?: {
    addTags?: (tags: Record<string, string>) => Promise<void> | void;
    PushSubscription?: {
      optedIn?: boolean;
      optIn?: () => Promise<void>;
    };
  };
  Notifications?: {
    permission?: boolean;
    isPushSupported?: () => boolean;
    requestPermission?: () => Promise<void>;
    addEventListener?: (event: string, cb: () => void) => void;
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
 * Safely initializes push notifications (OneSignal v16) once per page load.
 * Never throws in iframes, ad-blocked browsers, or restricted WebViews.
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
 * Returns true if permission is granted.
 */
export async function requestPushAlertPermission(): Promise<{
  granted: boolean;
  status: PushPermissionStatus;
}> {
  if (typeof window === 'undefined') {
    return { granted: false, status: 'unsupported' };
  }

  try {
    if (!('Notification' in window)) {
      return { granted: false, status: 'unsupported' };
    }

    if (window.Notification.permission === 'granted') {
      enqueueOneSignalTask(async (oneSignal) => {
        if (oneSignal.User?.PushSubscription?.optIn) {
          await oneSignal.User.PushSubscription.optIn();
        }
      });
      return { granted: true, status: 'granted' };
    }

    // Attempt via OneSignal Notifications API first when available
    if (window.OneSignal?.Notifications?.requestPermission) {
      try {
        await window.OneSignal.Notifications.requestPermission();
        const after = getPushPermissionStatus();
        return { granted: after === 'granted', status: after };
      } catch {
        // Fallback to native Notification.requestPermission
      }
    }

    const result = await window.Notification.requestPermission();
    const granted = result === 'granted';
    if (granted) {
      enqueueOneSignalTask(async (oneSignal) => {
        if (oneSignal.User?.PushSubscription?.optIn) {
          await oneSignal.User.PushSubscription.optIn();
        }
      });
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
 * Tags & identifies a Customer/Retailer by cleaned phone number.
 */
export function identifyCustomerPushUser(phone: string): void {
  const cleanPhone = normalizePhoneForPush(phone);
  if (!cleanPhone) return;
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.HardwareHouseAndroid?.loginUser === 'function'
    ) {
      window.HardwareHouseAndroid.loginUser(cleanPhone);
    }
  } catch {
    // Fail-safe for Android WebView bridge
  }
  initPushNotifications();
  enqueueOneSignalTask(async (oneSignal) => {
    await oneSignal.login(cleanPhone);
    if (oneSignal.User?.addTags) {
      await oneSignal.User.addTags({ role: 'customer', phone: cleanPhone });
    }
  });
}

/**
 * Tags & identifies a Vendor Partner by Vendor Code (e.g. V001).
 */
export function identifyVendorPushUser(vendorCode: string): void {
  const cleanCode = String(vendorCode || '').trim().toUpperCase();
  if (!cleanCode) return;
  try {
    if (
      typeof window !== 'undefined' &&
      typeof window.HardwareHouseAndroid?.loginUser === 'function'
    ) {
      window.HardwareHouseAndroid.loginUser(cleanCode);
    }
  } catch {
    // Fail-safe for Android WebView bridge
  }
  initPushNotifications();
  enqueueOneSignalTask(async (oneSignal) => {
    await oneSignal.login(cleanCode);
    if (oneSignal.User?.addTags) {
      await oneSignal.User.addTags({ role: 'vendor', vendor_code: cleanCode });
    }
  });
}

/**
 * Tags & identifies the Super Admin.
 */
export function identifyAdminPushUser(): void {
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
    await oneSignal.login('SUPER_ADMIN');
    if (oneSignal.User?.addTags) {
      await oneSignal.User.addTags({ role: 'admin' });
    }
  });
}

/**
 * Clears push identity on logout (both Web OneSignal & Android APK bridge).
 */
export function logoutPushUser(): void {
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
    await oneSignal.logout();
  });
}

/**
 * Sends a push notification securely through our server route `/api/send-notification`.
 * Strictly fail-safe: never throws unhandled exceptions.
 */
function formatPushErrorMessage(data: SendPushResult): string {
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

    if (!response.ok || !data.success || !notificationId) {
      return {
        success: false,
        id: '',
        recipients: 0,
        error: formatPushErrorMessage(data),
        errors: data.errors,
        raw: data.raw,
      };
    }

    return {
      success: true,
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
 * - Notifies each Vendor in the Split Order (`specific_user` -> `vendorCode`)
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
      if (!vCode) return;
      const subOrderTotal = Math.round(sub.grandTotal || sub.subtotal || 0);
      void sendPushNotification({
        targetType: 'specific_user',
        externalUserId: vCode,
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
 * - Notifies Vendor (`specific_user` -> `vendorCode`)
 */
export function triggerPackingVideoApprovedAlert(
  vendorCode: string,
  subOrderId: string
): void {
  try {
    const cleanCode = String(vendorCode || '').trim().toUpperCase();
    if (!cleanCode) return;
    void sendPushNotification({
      targetType: 'specific_user',
      externalUserId: cleanCode,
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
 * - Notifies Vendor (`specific_user` -> `vendorCode`)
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
      targetType: 'specific_user',
      externalUserId: cleanCode,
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
 * - Notifies Customer (`specific_user` -> normalized `customerPhone`)
 */
export function triggerOrderStatusPushAlert(
  customerPhone: string,
  subOrderId: string,
  newStatus: string
): void {
  try {
    const cleanPhone = normalizePhoneForPush(customerPhone);
    if (!cleanPhone) return;
    void sendPushNotification({
      targetType: 'specific_user',
      externalUserId: cleanPhone,
      title: `Order Update — ${subOrderId}`,
      message: `Your order ${subOrderId} is now ${newStatus}.`,
      url: '/',
    });
  } catch {
    // Non-blocking fail-safe
  }
}
