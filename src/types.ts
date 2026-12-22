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

export type PaymentMethod = 'COD' | 'UPI' | 'PAYTM';

export type OrderStatus =
  | 'PLACED'
  | 'PAYMENT_SUBMITTED'
  | 'CONFIRMED'
  | 'SHIPPED'
  | 'DELIVERED'
  | 'CANCELLED';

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
  createdAt: string;
  updatedAt: string;
}
