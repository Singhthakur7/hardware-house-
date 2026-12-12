import {
  Category,
  GstSettings,
  LogisticsSettings,
  NotificationItem,
  Product,
  PromoBanner,
  StoreSettings,
  StoreState,
  ThemeSettings,
  UserProfile,
  Vendor,
  WhatsAppAutomationSettings,
} from '../types/store';

export const BRAND_LOGO_URL =
  '/assets/aistudio/file_00000000f88c82118f8805cfb3472f25_8afd71a6.png';

export const INITIAL_THEME_SETTINGS: ThemeSettings = {
  brandName: 'Hardware House',
  primaryColor: '#E85D1A',
  secondaryColor: '#0F172A',
  accentColor: '#F59E0B',
  logoUrl: '',
  contactPhone: '+91 7830831124',
};

export const INITIAL_LOGISTICS_SETTINGS: LogisticsSettings = {
  partnerName: 'Delhivery B2B Surface',
  serviceToken: '',
  callbackEndpoint: '',
  callbackEndpointUrl: '',
  pickupWarehouseName: 'Hardware House Central Hub, Sabji Mandi, Jaiganj, Aligarh',
  pickupPincode: '202001',
  baseDeliveryChargePerVendor: 150,
  perKgRate: 15,
  minVendorOrderAmount: 1500,
  enableLiveTracking: true,
};

export const INITIAL_WHATSAPP_SETTINGS: WhatsAppAutomationSettings = {
  superAdminWhatsapp: '917830831124',
  automationEndpointUrl: '',
  enableAutoOrderAlerts: true,
  autoNotifyVendorOnOrder: true,
  autoNotifyAdminOnOrder: true,
};

export const INITIAL_GST_SETTINGS: GstSettings = {
  enableGst: false,
  gstinNumber: '09ACOPA6092Q1ZU',
  defaultGstPercent: 18,
};

export const INITIAL_SETTINGS: StoreSettings = {
  storeName: 'Hardware House',
  legalName: 'M/S AGRAWAL INDUSTRIES',
  companyStateName: 'Uttar Pradesh',
  companyStateCode: '09',
  location: 'Sabji Mandi, Jaiganj, Aligarh, UP - 202001',
  whatsappNumber: '917830831124',
  displayPhone: '+91 7830831124',
  supportPhone: '+91 7830831124',
  address: 'Sabji Mandi, Jaiganj, Aligarh, UP - 202001',
  adminPin: '1234',
  adminPassword: '',
  freeDeliveryThreshold: 15000,
  deliveryCharge: 150,
  advanceDeliveryMultiplier: 2,
  requireProductApproval: false,
  defaultCommissionPercent: 10,
  announcementBanner: '',
  minVendorOrderAmount: 1500,
  enableGST: false,
  gstPercent: 18,
  otpProvider: 'Fast2SMS',
  otpApiKey: '',
  videoAutoDeleteDays: 15,
  themeSettings: INITIAL_THEME_SETTINGS,
  logisticsSettings: INITIAL_LOGISTICS_SETTINGS,
  whatsappSettings: INITIAL_WHATSAPP_SETTINGS,
  gstSettings: INITIAL_GST_SETTINGS,
};

// STRICT ZERO DUMMY DATA: All vendors, products, and orders come strictly from live database
export const INITIAL_VENDORS: Vendor[] = [];
export const INITIAL_PRODUCTS: Product[] = [];
export const INITIAL_NOTIFICATIONS: NotificationItem[] = [];

export const INITIAL_PROFILE: UserProfile = {
  name: '',
  shopName: '',
  phone: '',
  address: '',
  pincode: '',
  city: '',
  referralCode: 'HH2026',
};

export const INITIAL_CATEGORIES: Category[] = [
  {
    id: 'door-fitting',
    name: 'Door Fitting',
    artworkKey: 'cat-door-fitting',
    subCategories: ['Hinges', 'Tower Bolts', 'Door Closers', 'Aldrops'],
  },
  {
    id: 'fasteners',
    name: 'Fasteners',
    artworkKey: 'cat-fasteners',
    subCategories: [
      'Drywall Screws',
      'Nut & Bolts',
      'Metal Screws',
      'Anchors & Plugs',
    ],
  },
  {
    id: 'locks',
    name: 'Locks',
    artworkKey: 'cat-locks',
    subCategories: ['Mortise Locks', 'Padlocks', 'Rim Locks', 'Drawer Locks'],
  },
  {
    id: 'pipes',
    name: 'Pipes & Fittings',
    artworkKey: 'cat-pipes',
    subCategories: ['uPVC Pipes', 'CPVC Pipes', 'Brass Valves'],
  },
  {
    id: 'cement-plywood',
    name: 'Cement & Plywood',
    artworkKey: 'cat-cement-plywood',
    subCategories: ['OPC / PPC Cement', 'Marine Plywood', 'Block Boards'],
  },
  {
    id: 'paints',
    name: 'Paints & Primers',
    artworkKey: 'cat-paints',
    subCategories: [
      'Interior Emulsion',
      'Exterior Weather Coat',
      'Metal Primer',
    ],
  },
];

export const INITIAL_BANNERS: PromoBanner[] = [
  {
    id: 'banner-fasteners',
    badge: 'WHOLESALE DEALS',
    title: 'Bulk Fasteners & Drywall Screws',
    subtitle:
      'Factory-direct boxes for contractors across Dadri & Greater Noida',
    ctaText: 'Shop Fasteners',
    targetCategoryId: 'fasteners',
    accentFrom: '#FF7A00',
    accentTo: '#D9480F',
    artworkKey: 'drywall-screw',
  },
  {
    id: 'banner-pipes-cement',
    badge: 'MULTI-VENDOR DEPOT',
    title: 'uPVC Pipes, Cement & BWP Plywood',
    subtitle:
      'Compare sizes, brands & bulk rates from verified Dadri & Noida vendors',
    ctaText: 'Browse Building Supplies',
    targetCategoryId: 'pipes',
    accentFrom: '#1E293B',
    accentTo: '#334155',
    artworkKey: 'upvc-pipe',
  },
  {
    id: 'banner-fittings',
    badge: 'ARCHITECTURAL GRADE',
    title: 'SS 304 Hinges, Locks & Door Fittings',
    subtitle:
      'Rust-free tower bolts, hydraulic closers & mortise locks in stock',
    ctaText: 'View Fittings',
    targetCategoryId: 'door-fitting',
    accentFrom: '#EA580C',
    accentTo: '#9A3412',
    artworkKey: 'butt-hinge',
  },
];

export const SERVICEABLE_AREAS = [
  {
    name: 'Dadri',
    city: 'Greater Noida',
    eta: 'Same day / Next day',
    pin: '203207',
  },
  {
    name: 'Greater Noida',
    city: 'Gautam Buddha Nagar',
    eta: '1–2 days',
    pin: '201310',
  },
  {
    name: 'Greater Noida West',
    city: 'Noida Extension',
    eta: '1–2 days',
    pin: '201306',
  },
  { name: 'Noida', city: 'Sector 1–168', eta: '2–3 days', pin: '201301' },
  { name: 'Ghaziabad', city: 'NCR', eta: '2–3 days', pin: '201001' },
  {
    name: 'Surajpur',
    city: 'Greater Noida Industrial',
    eta: 'Same day / Next day',
    pin: '201306',
  },
];

export const HELP_FAQS = [
  {
    q: 'Why is there a ₹1,500 per-vendor minimum order rule?',
    a: 'Hardware House is a direct B2B Multi-Vendor Hardware Platform. Every vendor sub-order must total at least ₹1,500 to qualify for wholesale pricing and dispatch.',
  },
  {
    q: 'How does Partial COD (2× Delivery Advance) work?',
    a: 'To protect vendors from fake orders, buyers pay 2× the delivery charge upfront online, and the remaining balance is collected as Cash on Delivery (COD) upon delivery.',
  },
  {
    q: 'How do I download my A4 Tax or Order Invoice PDF?',
    a: 'As soon as you place an order, an official A4 PDF Invoice (INV-HH-2026-XXXX) is generated immediately for each vendor sub-order and can be downloaded from the confirmation screen or My Orders.',
  },
  {
    q: 'How does Packing Video Claim Protection work?',
    a: 'Every vendor records and uploads a packing video for their sub-order before dispatch. Super Admin verifies and approves the video before unlocking the courier shipping label.',
  },
];

export const INITIAL_STORE_STATE: StoreState = {
  vendors: [],
  products: [],
  categories: INITIAL_CATEGORIES,
  banners: INITIAL_BANNERS,
  cart: [],
  wishlist: [],
  orders: [],
  walletBalance: 0,
  transactions: [],
  profile: INITIAL_PROFILE,
  settings: INITIAL_SETTINGS,
  themeSettings: INITIAL_THEME_SETTINGS,
  notifications: [],
  suggestions: [],
};
