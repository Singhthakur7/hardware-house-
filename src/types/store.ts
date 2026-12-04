export type TabId = 'home' | 'categories' | 'cart' | 'wallet' | 'profile';

export type PortalView = 'storefront' | 'super-admin' | 'vendor-admin';

export type ProfileSubScreen =
  | 'orders'
  | 'transactions'
  | 'help'
  | 'suggest'
  | 'wishlist'
  | 'serviceable'
  | 'refer'
  | 'terms';

export type ArtworkKey =
  | 'drywall-screw'
  | 'butt-hinge'
  | 'tower-bolt'
  | 'door-closer'
  | 'ss-aldrop'
  | 'hex-bolt'
  | 'self-drilling-screw'
  | 'anchor-fastener'
  | 'wall-plug'
  | 'mortise-lock'
  | 'brass-padlock'
  | 'rim-lock'
  | 'drawer-lock'
  | 'cat-all'
  | 'cat-door-fitting'
  | 'cat-fasteners'
  | 'cat-locks';

export interface ProductSpec {
  key: string;
  value: string;
}

export type ApprovalStatus = 'approved' | 'pending' | 'rejected';

export interface Vendor {
  vendorId: string;
  shopName: string;
  ownerName: string;
  phone: string;
  city: string;
  loginId: string;
  password: string;
  commissionPercent: number;
  isActive: boolean;
  createdAt: string;
}

export interface Product {
  id: string;
  productId?: string;
  vendorId: string;
  vendorName: string;
  name: string;
  title?: string;
  categoryId: string;
  category?: string;
  subCategory: string;
  price: number;
  mrp: number;
  stock: number;
  unit: string;
  moq: number;
  inStock: boolean;
  isActive: boolean;
  approvalStatus: ApprovalStatus;
  ordersPlaced: string;
  rating: string;
  deliveryText: string;
  description: string;
  specifications: ProductSpec[];
  imageUrl?: string;
  images?: string[];
  artworkKey: ArtworkKey;
  popular?: boolean;
  createdAt?: string;
}

export interface Category {
  id: string;
  name: string;
  artworkKey: ArtworkKey;
  subCategories: string[];
}

export interface CartItem {
  productId: string;
  vendorId: string;
  vendorName: string;
  quantity: number;
}

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled';

export type VendorItemStatus =
  | 'pending'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type PaymentMode = 'Cash on Delivery' | 'UPI on Delivery';

export interface OrderItemSnapshot {
  productId: string;
  vendorId: string;
  vendorName: string;
  name: string;
  title: string;
  unit: string;
  price: number;
  quantity: number;
  qty: number;
  subtotal: number;
  vendorItemStatus: VendorItemStatus;
}

export interface Order {
  id: string;
  orderId: string;
  createdAt: string;
  customerName: string;
  mobile: string;
  phone: string;
  address: string;
  paymentMode: PaymentMode;
  paymentMethod: PaymentMode;
  items: OrderItemSnapshot[];
  subtotal: number;
  deliveryCharge: number;
  total: number;
  totalAmount: number;
  status: OrderStatus;
  orderStatus: OrderStatus;
}

export interface WalletTransaction {
  id: string;
  type: 'credit' | 'debit';
  amount: number;
  bonus?: number;
  title: string;
  createdAt: string;
}

export interface UserProfile {
  name: string;
  phone: string;
  address: string;
  referralCode: string;
}

export interface PromoBanner {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  ctaText: string;
  targetCategoryId: string;
  accentFrom: string;
  accentTo: string;
  artworkKey: ArtworkKey;
}

export interface StoreSettings {
  storeName: string;
  location: string;
  whatsappNumber: string; // e.g. "917830831124"
  displayPhone: string;   // e.g. "+91 7830831124"
  supportPhone: string;   // mirrors displayPhone for /storeSettings schema
  address: string;
  adminPin: string;
  freeDeliveryThreshold: number;
  deliveryCharge: number;
  requireProductApproval: boolean;
  defaultCommissionPercent: number;
  announcementBanner: string;
}

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  time: string;
  read: boolean;
}

export interface ProductSuggestion {
  id: string;
  productName: string;
  brand: string;
  notes: string;
  createdAt: string;
}

export interface StoreState {
  vendors: Vendor[];
  products: Product[];
  categories: Category[];
  banners: PromoBanner[];
  cart: CartItem[];
  wishlist: string[];
  orders: Order[];
  walletBalance: number;
  transactions: WalletTransaction[];
  profile: UserProfile;
  settings: StoreSettings;
  notifications: NotificationItem[];
  suggestions: ProductSuggestion[];
}

export interface RouteState {
  tab: TabId;
  categoryId: string;
  subCategory: string;
  productId: string | null;
  profileSubScreen: ProfileSubScreen | null;
  adminOpen: boolean;
  modal:
    | null
    | 'notifications'
    | 'offers'
    | 'checkout'
    | 'order-confirmed'
    | 'edit-profile'
    | 'admin-pin'
    | 'logout-confirm'
    | 'search';
}
