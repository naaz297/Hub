export interface User {
  id: number;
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
  id: number;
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
