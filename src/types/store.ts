export type TabId = 'home' | 'categories' | 'cart' | 'wallet' | 'profile';

export type PortalView =
  | 'storefront'
  | 'super-admin'
  | 'vendor-admin'
  | 'customer-login';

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
  | 'upvc-pipe'
  | 'opc-cement'
  | 'marine-plywood'
  | 'acrylic-paint'
  | 'cat-all'
  | 'cat-door-fitting'
  | 'cat-fasteners'
  | 'cat-locks'
  | 'cat-pipes'
  | 'cat-cement-plywood'
  | 'cat-paints';

export interface ProductSpec {
  key: string;
  value: string;
}

export type ProductSpecification = ProductSpec;

export type ApprovalStatus =
  | 'approved'
  | 'pending_approval'
  | 'pending'
  | 'rejected';

export type VendorStatus = 'pending' | 'approved' | 'blocked';

export type VendorDispatchMode =
  | 'hub_pickup'
  | 'courier_label'
  | 'self_transport';

export interface Vendor {
  id: string;
  vendorId: string;
  vendorCode: string; // Sequential e.g. "V001", "V002", "V003"
  shopName: string;
  ownerName: string;
  phone: string;
  whatsappNumber: string;
  address: string;
  city: string;
  pickupPincode: string;
  gstin?: string;
  bankAccountHolder?: string;
  bankName?: string;
  bankAccountNumber?: string;
  bankIfsc?: string;
  bankBranch?: string;
  bankUpiId?: string;
  status: VendorStatus;
  loginId: string;
  password: string;
  commissionPercent: number;
  customCommissionPercent?: number | null;
  dispatchMode?: VendorDispatchMode | null;
  isActive: boolean;
  createdAt: string;
}

export interface ProductVariant {
  id: string;
  label: string;
  unit: string;
  brand: string;
  price: number; // Always equals sellingPrice (customer-facing price)
  vendorPrice?: number; // Base price entered by vendor
  sellingPrice?: number; // Customer selling price set by Super Admin
  mrp: number;
  stock: number;
  sku: string;
}

export interface Product {
  id: string;
  productId?: string;
  vendorId: string;
  vendorCode?: string;
  vendorName: string;
  name: string;
  title?: string;
  categoryId: string;
  category: string;
  subCategory: string;
  price: number; // Always equals sellingPrice (customer-facing price)
  vendorPrice: number; // Base price entered by vendor (vendor_price)
  sellingPrice: number; // Customer-facing price set by Super Admin (selling_price)
  mrp: number;
  stock: number;
  sku?: string;
  unit: string;
  moq: number;
  inStock: boolean;
  isActive: boolean;
  approvalStatus: ApprovalStatus;
  rejectionReason?: string;
  gstPercent?: number;
  ordersPlaced: string;
  rating: string;
  deliveryText: string;
  description: string;
  specifications: ProductSpec[];
  variants: ProductVariant[];
  hsnCode?: string;
  imageUrl?: string;
  images?: string[];
  artworkKey: ArtworkKey;
  popular?: boolean;
  productViews?: number;
  addToCartCount?: number;
  unitsSold?: number;
  createdAt?: string;
}

export interface Category {
  id: string;
  name: string;
  artworkKey: ArtworkKey;
  subCategories: string[];
}

export interface CartItem {
  cartItemKey?: string;
  productId: string;
  variantId?: string;
  variantLabel?: string;
  unit?: string;
  brand?: string;
  sku?: string;
  hsnCode?: string;
  unitPrice?: number;
  vendorPrice?: number;
  sellingPrice?: number;
  mrp?: number;
  vendorId: string;
  vendorCode?: string;
  vendorName: string;
  quantity: number;
}

export type OrderStatus =
  | 'Pending'
  | 'Confirmed'
  | 'Packed'
  | 'Shipped'
  | 'Delivered'
  | 'Cancelled'
  | 'RTO Initiated'
  | 'RTO Received'
  | 'RTO Delivered';

export type VendorItemStatus =
  | 'pending'
  | 'packed'
  | 'shipped'
  | 'delivered'
  | 'cancelled';

export type SubOrderStatus =
  | 'New Order'
  | 'Pending Video Approval'
  | 'Video Rejected'
  | 'Packed'
  | 'Ready for Dispatch'
  | 'In Transit'
  | 'Delivered'
  | 'Cancelled'
  | 'RTO Initiated'
  | 'RTO Received'
  | 'RTO Delivered';

export type VendorPayoutMode = 'UPI' | 'Bank Transfer' | 'Cash';

export interface VendorPayout {
  id: string;
  vendorId: string;
  vendorCode: string;
  vendorName: string;
  amount: number;
  paymentMode: VendorPayoutMode;
  transactionRef: string;
  payoutDate: string;
  notes?: string;
  createdAt: string;
}

export type PaymentMode =
  | 'Partial COD'
  | 'Prepaid'
  | 'Partial COD (2x Delivery Advance)'
  | 'UPI Advance + COD'
  | 'Cash'
  | 'UPI'
  | 'Credit'
  | 'Cash on Delivery'
  | 'UPI on Delivery';

export type PaymentMethodChoice =
  | 'UPI app'
  | 'UPI QR'
  | 'Netbanking'
  | 'Debit card'
  | 'Credit card';

export type ItemAvailabilityStatus = 'available' | 'not_available';

export interface OrderItemSnapshot {
  productId: string;
  productName: string;
  name: string;
  title: string;
  variantId?: string;
  variantLabel: string;
  unit: string;
  brand?: string;
  sku?: string;
  hsnCode?: string;
  hsn_code?: string;
  gstPercent?: number;
  gst_percent?: number;
  vendorId: string;
  vendorCode?: string;
  vendorName: string;
  qty: number;
  quantity: number;
  unitPrice: number;
  price: number;
  vendorPrice?: number;
  vendor_price?: number;
  sellingPrice?: number;
  selling_price?: number;
  vendorTotal?: number;
  vendor_total?: number;
  total: number;
  subtotal: number;
  vendorItemStatus: VendorItemStatus;
  availabilityStatus?: ItemAvailabilityStatus;
  availability_status?: ItemAvailabilityStatus;
}

export type OrderItem = OrderItemSnapshot;

export interface InvoiceLineItemSnapshot {
  srNo: number;
  productId: string;
  productName: string;
  variantLabel: string;
  brand: string;
  unit: string;
  sku: string;
  hsnCode: string;
  qty: number;
  rateInclGst?: number;
  gstPercent?: number;
  unitRate: number;
  taxableValue: number;
  igstPercent?: number;
  igstAmount?: number;
  cgstPercent: number;
  cgstAmount: number;
  sgstPercent: number;
  sgstAmount: number;
  lineTotal: number;
}

export interface InvoiceSnapshot {
  invoiceNumber: string; // e.g. "HH/2627/00001"
  buyerInvoiceNo?: string; // e.g. "HH/2627/00001"
  vendorInvoiceNo?: string; // e.g. "V005/2627/00001"
  poRefNo?: string; // e.g. "PO/HH/V005/26-27/00001"
  invoiceType: 'TAX INVOICE' | 'BILL OF SUPPLY / ORDER INVOICE';
  masterOrderId: string; // e.g. "OD0001"
  subOrderId: string; // e.g. "OD0001-HH0001-V001" or "OD0001-COMBINED"
  orderDate: string;
  invoiceDate: string;
  paymentMethodLabel: string;
  // Store / Platform Branding Snapshot
  platformName: string;
  platformLegalName?: string;
  platformCin?: string;
  platformStateName?: string;
  platformStateCode?: string;
  platformLogoUrl?: string;
  platformEmail?: string;
  platformLocation: string;
  platformAddress?: string;
  platformSupportPhone: string;
  // Sold By (Vendor) Snapshot
  vendorDetails: {
    vendorId: string;
    vendorCode: string;
    shopName: string;
    address: string;
    pickupPincode: string;
    phone: string;
    gstin?: string;
  };
  // Billing & Shipping Address (Buyer / Retailer) Snapshot
  customerDetails: {
    name: string;
    shopName: string;
    address: string;
    phone: string;
    gstin?: string;
  };
  // Exact Line Items Snapshot
  items: InvoiceLineItemSnapshot[];
  // Exact GST State Snapshot at Time of Order
  gstState: {
    gstEnabled: boolean;
    gstPercent: number;
    supplyType?: 'interstate' | 'intrastate';
    igstAmount?: number;
    cgstAmount: number;
    sgstAmount: number;
    taxAmount: number;
    gstinNumber?: string;
    sellerStateCode?: string;
    sellerStateName?: string;
    buyerStateCode?: string;
    buyerStateName?: string;
  };
  // Exact Partial COD Breakdown Snapshot
  totals: {
    subtotal: number;
    subTotalExclGst?: number;
    deliveryCharge: number;
    shippingExclGst?: number;
    taxAmount: number;
    roundOff?: number;
    grandTotal: number;
    amountInWords: string;
    advancePaidOnline: number;
    codBalancePayable: number;
    advanceUpiRef?: string;
  };
}

export interface VendorSubOrder {
  id?: string; // Supabase UUID
  masterOrderRef?: string; // Supabase master_orders UUID
  subOrderId: string; // e.g. "OD0001-HH0001-V001"
  subOrderNumber?: string; // Mirror of subOrderId (DB column: sub_order_number)
  hhSeq?: number; // Global non-resetting HH sequence number (1, 2, 3, 4...)
  masterOrderId: string; // e.g. "OD0001"
  invoiceNumber: string; // e.g. "HH/2627/00001"
  buyerInvoiceNo?: string; // e.g. "HH/2627/00001"
  vendorInvoiceNo?: string; // e.g. "V005/2627/00001"
  poRefNo?: string; // e.g. "PO/HH/V005/26-27/00001"
  invoiceSnapshot?: InvoiceSnapshot;
  splitSequence: string | number;
  vendorId: string;
  vendorCode: string; // e.g. "V001"
  vendorName: string;
  vendorPhone: string;
  vendorAddress: string;
  vendorPincode?: string;
  vendorPickupPincode?: string;
  vendorGstin?: string;
  customerName?: string;
  customerShopName?: string;
  customerPhone?: string;
  customerAddress?: string;
  buyerGstin?: string;
  items: OrderItemSnapshot[];
  itemCount?: number;
  estimatedWeightKg: number;
  subtotal: number;
  vendorSubtotal?: number;
  taxAmount: number;
  deliveryCharge: number;
  grandTotal: number;
  advanceAllocated: number; // 2 x deliveryCharge for this vendor sub-order
  advancePaid?: number;
  codBalanceToCollect: number; // grandTotal - advanceAllocated
  codBalance?: number;
  status: SubOrderStatus;
  packingVideoUrl?: string;
  packingVideoPublicId?: string;
  packingVideoName?: string;
  packingVideoUploadedAt?: string;
  videoApprovedAt?: string;
  videoRejectionNote?: string;
  holdVideoForClaim?: boolean;
  videoAutoCleaned?: boolean;
  shippingLabelUnlocked: boolean;
  logisticsPartner?: string;
  courierPartner?: string;
  courierCode?: string;
  courierName?: string;
  courierLogoUrl?: string;
  awbCode?: string;
  awbNumber?: string;
  awbTrackingNumber?: string;
  routingCode?: string; // e.g. "JOR/POD"
  numBoxes?: number;
  paymentModeCode?: 'PREPAID' | 'PARTIAL_COD' | 'COD';
  codPayable?: number;
  razorpayPaymentId?: string;
  razorpayOrderId?: string;
  roundOff?: number;
  supplyType?: 'interstate' | 'intrastate';
  dispatchedAt?: string;
  deliveredAt?: string;
  commissionRate?: number;
  adminCommissionAmount?: number;
  vendorNetPayout?: number;
  rtoReason?: string;
  debitNoteNumber?: string; // e.g. "HH-DN/V001/2627/00001" (generated ONLY on RTO Delivered or Pre-Dispatch Cancel after Invoice)
  debitNoteDate?: string;
  ocnNumber?: string; // e.g. "OCN/2627/00001" (generated ONLY on Pre-Invoice Cancellation; hidden from Vendor Portal)
  ocnDate?: string;
  cancelledBy?: 'buyer' | 'vendor' | 'admin';
  cancellationReason?: string;
  stockConfirmed?: boolean;
  stockConfirmedAt?: string;
  isRestocked?: boolean;
  createdAt: string;
}

export interface Order {
  dbId?: string; // Supabase UUID
  id: string; // Sequential Master Order ID: "OD0001", "OD0002"...
  orderId: string;
  masterOrderNumber?: string; // Mirror of id (DB column: master_order_number)
  invoiceNumber: string;
  buyerInvoiceNo?: string;
  masterInvoiceSnapshot?: InvoiceSnapshot;
  createdAt: string;
  customerId?: string;
  customerName: string;
  customerShopName?: string;
  customerPhone: string;
  mobile: string;
  phone: string;
  customerAddress: string;
  address: string;
  customerPincode?: string;
  buyerGstin?: string;
  paymentMode: PaymentMode;
  paymentMethod: PaymentMode;
  paymentMethodChoice?: PaymentMethodChoice;
  items: OrderItemSnapshot[];
  subOrders: VendorSubOrder[];
  subtotal: number;
  taxAmount: number;
  gstEnabled?: boolean;
  gstPercent?: number;
  gstinNumber?: string;
  deliveryCharge: number;
  grandTotal: number;
  total: number;
  totalAmount: number;
  advancePayableNow: number; // 2 x deliveryCharge
  remainingCodBalance: number; // grandTotal - advancePayableNow
  advanceUpiRef?: string;
  status: OrderStatus;
  orderStatus: OrderStatus;
  courierName?: string;
  courierLogoUrl?: string;
  awbNumber?: string;
  numBoxes?: number;
  commissionRate?: number;
  adminCommissionAmount?: number;
  vendorNetPayout?: number;
  rtoReason?: string;
  isRestocked?: boolean;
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
  id?: string;
  name: string;
  email?: string;
  shopName?: string;
  gstin?: string;
  phone: string;
  address: string;
  pincode?: string;
  city?: string;
  referralCode: string;
}

export interface CustomerAuthSession {
  id?: string;
  phone: string;
  name: string;
  email: string;
  shop_name?: string;
  buyer_gstin?: string;
  address?: string;
  city?: string;
  pincode?: string;
  verifiedAt: string;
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

export interface ThemeSettings {
  brandName: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  logoUrl: string;
  contactPhone: string;
}

export interface LogisticsSettings {
  partnerName: string;
  serviceToken?: string;
  merchantCode?: string;
  callbackEndpoint?: string;
  callbackEndpointUrl?: string;
  dispatchAlertEndpoint?: string;
  pickupWarehouseName: string;
  pickupPincode: string;
  baseDeliveryChargePerVendor: number;
  perKgRate: number;
  minVendorOrderAmount?: number; // ₹1,500 B2B rule
  enableLiveTracking?: boolean;
}

export interface WhatsAppAutomationSettings {
  superAdminWhatsapp?: string;
  adminNotifyPhone?: string;
  automationEndpointUrl?: string;
  alertServiceEndpoint?: string;
  enableAutoOrderAlerts?: boolean;
  autoNotifyVendorOnOrder?: boolean;
  autoNotifyAdminOnOrder?: boolean;
}

export interface GstSettings {
  enableGst: boolean; // OFF by default
  gstinNumber: string;
  defaultGstPercent: number;
}

export interface CourierPartner {
  id: string;
  name: string;
  code: string;
  logoUrl: string;
  isActive?: boolean;
  createdAt?: string;
}

export type CourierAggregatorProvider =
  | 'manual'
  | 'shiprocket'
  | 'delhivery'
  | 'bluedart'
  | 'dtdc'
  | 'xpressbees';

export interface IntegrationSettings {
  courierProvider: CourierAggregatorProvider;
  courierMode: 'sandbox' | 'production';
  courierAccountId?: string;
  courierPickupLocation?: string;
  courierWebhookUrl?: string;
  courierAutoAssignAwb?: boolean;
  razorpayEnabled?: boolean;
  razorpayMode: 'test' | 'live';
  razorpayKeyId?: string; // Public key ID only (rzp_test_... / rzp_live_...)
  razorpayWebhookUrl?: string;
  razorpayEnablePartialCod?: boolean;
}

export interface StoreSettings {
  storeName: string;
  legalName?: string;
  companyCin?: string;
  companyStateName?: string;
  companyStateCode?: string;
  allowVendorPrintBuyerInvoice?: boolean;
  location: string;
  whatsappNumber: string;
  displayPhone: string;
  supportPhone: string;
  platformSupportPhone?: string;
  platformEmail?: string;
  address: string;
  platformAddress?: string;
  defaultDispatchMode?: VendorDispatchMode;
  courierPartners?: CourierPartner[];
  adminPin: string;
  adminPassword?: string;
  freeDeliveryThreshold: number;
  deliveryCharge: number;
  advanceDeliveryMultiplier?: number;
  requireProductApproval: boolean;
  defaultCommissionPercent: number;
  categoryCommissions?: Record<string, number>;
  announcementBanner: string;
  minVendorOrderAmount?: number; // default 1500
  minOrderValue?: number; // default 1500
  enableGST?: boolean;
  gstPercent?: number;
  otpProvider?: string;
  otpApiKey?: string;
  enablePackagingVideo?: boolean; // Feature flag: false by default (packaging video on hold)
  videoAutoDeleteDays?: number; // 7 | 10 | 15 (default 15)
  themeSettings: ThemeSettings;
  logisticsSettings: LogisticsSettings;
  whatsappSettings: WhatsAppAutomationSettings;
  gstSettings: GstSettings;
  integrationSettings?: IntegrationSettings;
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
  themeSettings: ThemeSettings;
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
    | 'cart-drawer'
    | 'checkout'
    | 'order-confirmed'
    | 'invoice'
    | 'edit-profile'
    | 'admin-pin'
    | 'logout-confirm'
    | 'search';
}
