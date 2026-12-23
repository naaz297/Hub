export interface User {
  id: number;
  firebaseUid?: string;
  authProvider?: 'google' | 'password';
  fullName: string;
  email: string;
  college: string;
  phone?: string;
  role: string;
  verified: boolean;
}

export interface Product {
  id: number;
  cloudDocId?: string;
  sellerId?: string;
  storeName?: string;
  sellerUpiId?: string;
  listingStatus?: ProductListingStatus;
  rejectionReason?: string;
  name: string;
  description: string;
  category: string;
  sub: string;
  price: number;
  original: number | null;
  condition: string;
  quantity: number;
  college: string;
  contact: string | null;
  seller: string;
  images: string[];
  sold: boolean;
  mine: boolean;
  inCart: boolean;
  wished: boolean;
  popular: number;
}

export type PaymentMethod = 'COD' | 'UPI' | 'PAYTM' | 'GATEWAY';

export type ProductListingStatus = 'PENDING' | 'ACTIVE' | 'SOLD' | 'REJECTED';
export type SellerApprovalStatus = 'PENDING' | 'APPROVED' | 'SUSPENDED';
export type OnboardingStatus = 'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
export type PaymentState = 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED';
export type SettlementState = 'PENDING' | 'PROCESSING' | 'SETTLED' | 'FAILED' | 'REFUNDED';
export type RefundState = 'REQUESTED' | 'APPROVED' | 'PROCESSED' | 'REJECTED';

export type OrderStatus =
  | 'PLACED'
  | 'PAYMENT_SUBMITTED'
  | 'CONFIRMED'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED'
  | 'REFUNDED';

export interface DeliveryAddress {
  fullName: string;
  phone: string;
  pincode: string;
  houseNo: string;
  area: string;
  city: string;
  state: string;
  type: 'Hostel' | 'Home' | 'Campus';
}

export interface OrderItem {
  productId: number;
  name: string;
  price: number;
  quantity: number;
  image?: string;
  sellerId?: string;
  sellerName?: string;
}

export interface Order {
  id: number | string;
  orderNumber?: string;
  total: number;
  method: PaymentMethod;
  status: string;
  address: string;
  deliveryAddress?: DeliveryAddress;
  utr?: string | null;
  upiId?: string | null;
  sellerId?: string;
  sellerName?: string;
  sellerUpiId?: string;
  commissionRate?: number;
  commissionAmount?: number;
  commissionUtr?: string | null;
  sellerAmount?: number;
  paymentStatus?: PaymentState;
  settlementStatus?: SettlementState;
  gatewayOrderId?: string;
  items: string;
  lineItems: OrderItem[];
  createdAt: string;
}

export interface CloudUserRecord {
  uid: string;
  fullName: string;
  email: string;
  college: string;
  phone: string;
  role: string;
  authProvider: 'google' | 'password';
  createdAt: string;
  lastLoginAt: string;
}

export interface CloudOrderRecord {
  id: string;
  orderNumber: string;
  userId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  address: string;
  itemsSummary: string;
  lineItems: OrderItem[];
  total: number;
  method: PaymentMethod;
  utr: string;
  upiId: string;
  status: OrderStatus;
  sellerId?: string;
  sellerName?: string;
  sellerUpiId?: string;
  commissionRate?: number;
  commissionAmount?: number;
  commissionUtr?: string;
  sellerAmount?: number;
  paymentStatus?: PaymentState;
  settlementStatus?: SettlementState;
  gatewayOrderId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SellerProfileRecord {
  uid: string;
  storeName: string;
  fullName: string;
  college: string;
  bio: string;
  status: SellerApprovalStatus;
  onboardingStatus: OnboardingStatus;
  maskedUpiHint: string;
  hasBankAccount: boolean;
  gatewayVendorId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SellerPaymentAccountRecord {
  sellerId: string;
  payoutMethod: 'UPI' | 'BANK' | 'BOTH';
  upiId: string;
  maskedUpiId: string;
  accountHolder: string;
  bankName: string;
  accountNumberLast4: string;
  ifscCode: string;
  gatewayVendorId?: string;
  verificationStatus: 'PENDING' | 'VERIFIED' | 'REJECTED';
  updatedAt: string;
}

export interface MarketplaceProductRecord {
  productId: string;
  numericId: number;
  sellerId: string;
  sellerName: string;
  storeName: string;
  name: string;
  description: string;
  category: string;
  sub: string;
  price: number;
  original: number;
  condition: string;
  quantity: number;
  college: string;
  contact: string;
  sellerUpiId?: string;
  images: string[];
  status: ProductListingStatus;
  rejectionReason: string;
  sold: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SettlementRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  buyerId: string;
  sellerId: string;
  sellerName: string;
  grossAmount: number;
  commissionRate: number;
  commissionAmount: number;
  sellerAmount: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentState;
  settlementStatus: SettlementState;
  gatewayTransferId: string;
  createdAt: string;
  updatedAt: string;
}

export interface NotificationRecord {
  id: string;
  recipientId: string;
  senderId: string;
  type: 'ORDER_PLACED' | 'ORDER_UPDATED' | 'PRODUCT_APPROVED' | 'PRODUCT_REJECTED' | 'PAYOUT_SETTLED' | 'REFUND_UPDATE';
  title: string;
  message: string;
  orderNumber: string;
  read: boolean;
  createdAt: string;
}

export interface RefundRecord {
  id: string;
  orderId: string;
  orderNumber: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  amount: number;
  reason: string;
  status: RefundState;
  adminNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface GatewayConfigStatus {
  commissionRate: number;
  gatewayConfigured: boolean;
  activeGateway: 'paytm' | 'cashfree' | null;
  paytmReady: boolean;
  paytmEnv: string;
  cashfreeReady: boolean;
  cashfreeEnv: string;
  encryptionKeyConfigured: boolean;
}
