import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  MarketplaceProductRecord,
  NotificationRecord,
  OnboardingStatus,
  PaymentMethod,
  PaymentState,
  ProductListingStatus,
  RefundRecord,
  RefundState,
  SellerApprovalStatus,
  SellerPaymentAccountRecord,
  SellerProfileRecord,
  SettlementRecord,
  SettlementState,
} from './types';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function makeDocId(prefix: string): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `${prefix}-${ts}-${rnd}`;
}

export function maskUpi(upi: string): string {
  const clean = upi.trim();
  const [user, handle] = clean.split('@');
  if (!user || !handle) return '';
  if (user.length <= 3) return `${user[0]}***@${handle}`;
  return `${user.slice(0, 2)}***${user.slice(-1)}@${handle}`;
}

export function validateUpiHandle(upi: string): boolean {
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,32}$/.test(upi.trim());
}

export function validateIfscCode(ifsc: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.trim().toUpperCase());
}

export function computeSplit(grossAmount: number, commissionRate: number) {
  const gross = Math.max(0, Math.round(Number(grossAmount) || 0));
  const rate = Math.min(50, Math.max(0, Number(commissionRate) || 0));
  const commissionAmount = Math.round((gross * rate) / 100);
  const sellerAmount = Math.max(0, gross - commissionAmount);
  return { grossAmount: gross, commissionRate: rate, commissionAmount, sellerAmount };
}

// --- Platform Commission Settings ---
export async function fetchCommissionRate(): Promise<number> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'platform'));
    if (snap.exists() && typeof snap.data().commissionRate === 'number') {
      return snap.data().commissionRate;
    }
    return 2;
  } catch {
    return 2;
  }
}

export async function adminSaveCommissionRate(rate: number): Promise<number> {
  const fbUser = auth.currentUser;
  if (!fbUser) throw new Error('Admin sign-in required.');
  const safeRate = Math.min(50, Math.max(0, Math.round(Number(rate) * 100) / 100));
  const path = 'settings/platform';
  try {
    await setDoc(doc(db, 'settings', 'platform'), {
      commissionRate: safeRate,
      updatedBy: fbUser.uid,
      updatedAt: serverTimestamp(),
    });
    return safeRate;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Seller Registration & Profile ---
function mapSellerProfile(id: string, x: Record<string, unknown>): SellerProfileRecord {
  return {
    uid: String(x.uid || id),
    storeName: String(x.storeName || ''),
    fullName: String(x.fullName || ''),
    college: String(x.college || ''),
    bio: String(x.bio || ''),
    status: (x.status || 'PENDING') as SellerApprovalStatus,
    onboardingStatus: (x.onboardingStatus || 'NOT_STARTED') as OnboardingStatus,
    maskedUpiHint: String(x.maskedUpiHint || ''),
    hasBankAccount: Boolean(x.hasBankAccount),
    gatewayVendorId: typeof x.gatewayVendorId === 'string' ? x.gatewayVendorId : '',
    createdAt: toIso(x.createdAt),
    updatedAt: toIso(x.updatedAt),
  };
}

export async function fetchMySellerProfile(uid: string): Promise<SellerProfileRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'sellerProfiles', uid));
    if (!snap.exists()) return null;
    return mapSellerProfile(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function registerOrUpdateSellerProfile(input: {
  uid: string;
  storeName: string;
  fullName: string;
  college: string;
  bio: string;
}): Promise<SellerProfileRecord> {
  const path = `sellerProfiles/${input.uid}`;
  const ref = doc(db, 'sellerProfiles', input.uid);
  const storeName = input.storeName.trim().slice(0, 80);
  const fullName = input.fullName.trim().slice(0, 120);
  const college = input.college.trim().slice(0, 140);
  const bio = input.bio.trim().slice(0, 400);

  if (storeName.length < 2) throw new Error('Store name must be at least 2 characters.');

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      const data = existing.data();
      await updateDoc(ref, {
        storeName,
        fullName,
        college,
        bio,
        updatedAt: serverTimestamp(),
      });
      return mapSellerProfile(input.uid, { ...data, storeName, fullName, college, bio, updatedAt: new Date().toISOString() });
    }
    await setDoc(ref, {
      uid: input.uid,
      storeName,
      fullName,
      college,
      bio,
      status: 'PENDING',
      onboardingStatus: 'NOT_STARTED',
      maskedUpiHint: '',
      hasBankAccount: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    // Promote own user profile role marker to SELLER (never ADMIN)
    await updateDoc(doc(db, 'users', input.uid), {
      role: 'SELLER',
      lastLoginAt: serverTimestamp(),
    }).catch(() => {});
    const created = await getDoc(ref);
    return mapSellerProfile(input.uid, (created.data() || {}) as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Private Seller Payment Accounts (Owner / Admin Only) ---
function mapPaymentAccount(id: string, x: Record<string, unknown>): SellerPaymentAccountRecord {
  return {
    sellerId: String(x.sellerId || id),
    payoutMethod: (x.payoutMethod === 'BANK' || x.payoutMethod === 'BOTH' ? x.payoutMethod : 'UPI'),
    upiId: String(x.upiId || ''),
    maskedUpiId: String(x.maskedUpiId || ''),
    accountHolder: String(x.accountHolder || ''),
    bankName: String(x.bankName || ''),
    accountNumberLast4: String(x.accountNumberLast4 || ''),
    ifscCode: String(x.ifscCode || ''),
    gatewayVendorId: typeof x.gatewayVendorId === 'string' ? x.gatewayVendorId : '',
    verificationStatus: (x.verificationStatus || 'PENDING') as 'PENDING' | 'VERIFIED' | 'REJECTED',
    updatedAt: toIso(x.updatedAt),
  };
}

export async function fetchMyPaymentAccount(uid: string): Promise<SellerPaymentAccountRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'sellerPaymentAccounts', uid));
    if (!snap.exists()) return null;
    return mapPaymentAccount(snap.id, snap.data() as Record<string, unknown>);
  } catch {
    return null;
  }
}

export async function saveSellerPaymentAccount(input: {
  uid: string;
  payoutMethod: 'UPI' | 'BANK' | 'BOTH';
  upiId: string;
  accountHolder: string;
  bankName: string;
  accountNumber: string;
  ifscCode: string;
}): Promise<SellerPaymentAccountRecord> {
  const cleanUpi = input.upiId.trim();
  const cleanAcc = input.accountNumber.replace(/\D/g, '');
  const cleanIfsc = input.ifscCode.trim().toUpperCase();

  if ((input.payoutMethod === 'UPI' || input.payoutMethod === 'BOTH') && !validateUpiHandle(cleanUpi)) {
    throw new Error('Enter a valid UPI ID (e.g. yourname@oksbi).');
  }
  if (input.payoutMethod === 'BANK' || input.payoutMethod === 'BOTH') {
    if (cleanAcc.length < 9 || cleanAcc.length > 18) {
      throw new Error('Enter a valid 9–18 digit bank account number.');
    }
    if (!validateIfscCode(cleanIfsc)) {
      throw new Error('Enter a valid 11-character IFSC code (e.g. SBIN0001234).');
    }
    if (input.accountHolder.trim().length < 2) {
      throw new Error('Enter the account holder name.');
    }
  }

  const masked = cleanUpi ? maskUpi(cleanUpi) : '';
  const last4 = cleanAcc ? cleanAcc.slice(-4) : '';
  const path = `sellerPaymentAccounts/${input.uid}`;
  try {
    await setDoc(doc(db, 'sellerPaymentAccounts', input.uid), {
      sellerId: input.uid,
      payoutMethod: input.payoutMethod,
      upiId: input.payoutMethod === 'BANK' ? '' : cleanUpi.slice(0, 100),
      maskedUpiId: input.payoutMethod === 'BANK' ? '' : masked.slice(0, 100),
      accountHolder: input.payoutMethod === 'UPI' ? '' : input.accountHolder.trim().slice(0, 100),
      bankName: input.payoutMethod === 'UPI' ? '' : input.bankName.trim().slice(0, 100),
      accountNumberLast4: input.payoutMethod === 'UPI' ? '' : last4,
      ifscCode: input.payoutMethod === 'UPI' ? '' : cleanIfsc.slice(0, 15),
      verificationStatus: 'PENDING',
      updatedAt: serverTimestamp(),
    });
    // Sync public-safe masked indicator to sellerProfiles (never raw UPI/bank number)
    const profileRef = doc(db, 'sellerProfiles', input.uid);
    const profileSnap = await getDoc(profileRef);
    if (profileSnap.exists()) {
      await updateDoc(profileRef, {
        onboardingStatus: 'PENDING',
        maskedUpiHint: input.payoutMethod === 'BANK' ? '' : masked.slice(0, 80),
        hasBankAccount: input.payoutMethod === 'BANK' || input.payoutMethod === 'BOTH',
        updatedAt: serverTimestamp(),
      });
    }
    const fresh = await getDoc(doc(db, 'sellerPaymentAccounts', input.uid));
    return mapPaymentAccount(input.uid, (fresh.data() || {}) as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

// --- Multi-Vendor Product Listings ---
function mapProduct(id: string, x: Record<string, unknown>): MarketplaceProductRecord {
  return {
    productId: String(x.productId || id),
    numericId: Number(x.numericId) || Date.now(),
    sellerId: String(x.sellerId || ''),
    sellerName: String(x.sellerName || ''),
    storeName: String(x.storeName || x.sellerName || ''),
    name: String(x.name || ''),
    description: String(x.description || ''),
    category: String(x.category || ''),
    sub: String(x.sub || ''),
    price: Number(x.price) || 0,
    original: Number(x.original) || 0,
    condition: String(x.condition || 'Good'),
    quantity: Number(x.quantity) || 1,
    college: String(x.college || ''),
    contact: String(x.contact || ''),
    sellerUpiId: typeof x.sellerUpiId === 'string' ? x.sellerUpiId : '',
    images: Array.isArray(x.images) ? (x.images as string[]).slice(0, 4) : [],
    status: (x.status || 'PENDING') as ProductListingStatus,
    rejectionReason: String(x.rejectionReason || ''),
    sold: Boolean(x.sold),
    createdAt: toIso(x.createdAt),
    updatedAt: toIso(x.updatedAt),
  };
}

export async function fetchActiveMarketplaceProducts(): Promise<MarketplaceProductRecord[]> {
  try {
    const q = query(
      collection(db, 'marketplaceProducts'),
      where('status', 'in', ['ACTIVE', 'SOLD', 'PENDING']),
      limit(120)
    );
    const snap = await getDocs(q);
    return snap.docs.map(d => mapProduct(d.id, d.data() as Record<string, unknown>));
  } catch (err) {
    console.warn('Could not load marketplace products:', err);
    return [];
  }
}

export async function fetchMySellerProducts(uid: string): Promise<MarketplaceProductRecord[]> {
  const path = 'marketplaceProducts';
  try {
    const q = query(collection(db, path), where('sellerId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map(d => mapProduct(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveMarketplaceProduct(input: {
  existingDocId?: string;
  numericId?: number;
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
  sold: boolean;
  isAdmin?: boolean;
}): Promise<MarketplaceProductRecord> {
  const docId = input.existingDocId || makeDocId('PRD');
  const numericId = input.numericId || Math.floor(100000 + (Date.now() % 899999));
  const safeImages = input.images.slice(0, 4).filter(img => img.length <= 120000);
  const cleanSellerUpi = (input.sellerUpiId || '').trim().slice(0, 100);
  if (cleanSellerUpi && !validateUpiHandle(cleanSellerUpi)) {
    throw new Error('Enter a valid Seller UPI ID (e.g. 9876543210@paytm or name@oksbi).');
  }
  const path = `marketplaceProducts/${docId}`;
  try {
    if (input.existingDocId) {
      await updateDoc(doc(db, 'marketplaceProducts', docId), {
        sellerName: input.sellerName.trim().slice(0, 120) || 'Student',
        storeName: input.storeName.trim().slice(0, 80) || input.sellerName.trim().slice(0, 80) || 'Campus Store',
        name: input.name.trim().slice(0, 120),
        description: input.description.trim().slice(0, 1000),
        category: input.category.trim().slice(0, 80),
        sub: input.sub.trim().slice(0, 80),
        price: Math.max(1, Math.round(Number(input.price) || 1)),
        original: Math.max(0, Math.round(Number(input.original) || 0)),
        condition: input.condition.trim().slice(0, 40),
        quantity: Math.max(1, Math.round(Number(input.quantity) || 1)),
        college: input.college.trim().slice(0, 140),
        contact: input.contact.trim().slice(0, 100),
        sellerUpiId: cleanSellerUpi,
        images: safeImages,
        sold: Boolean(input.sold),
        status: input.sold ? 'SOLD' : 'ACTIVE',
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'marketplaceProducts', docId), {
        productId: docId,
        numericId,
        sellerId: input.sellerId,
        sellerName: input.sellerName.trim().slice(0, 120) || 'Student',
        storeName: input.storeName.trim().slice(0, 80) || input.sellerName.trim().slice(0, 80) || 'Campus Store',
        name: input.name.trim().slice(0, 120),
        description: input.description.trim().slice(0, 1000),
        category: input.category.trim().slice(0, 80),
        sub: input.sub.trim().slice(0, 80),
        price: Math.max(1, Math.round(Number(input.price) || 1)),
        original: Math.max(0, Math.round(Number(input.original) || 0)),
        condition: input.condition.trim().slice(0, 40),
        quantity: Math.max(1, Math.round(Number(input.quantity) || 1)),
        college: input.college.trim().slice(0, 140),
        contact: input.contact.trim().slice(0, 100),
        sellerUpiId: cleanSellerUpi,
        images: safeImages,
        status: input.sold ? 'SOLD' : 'ACTIVE',
        rejectionReason: '',
        sold: Boolean(input.sold),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    const fresh = await getDoc(doc(db, 'marketplaceProducts', docId));
    return mapProduct(docId, (fresh.data() || {}) as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function toggleSellerProductSold(docId: string, sold: boolean): Promise<void> {
  const path = `marketplaceProducts/${docId}`;
  try {
    await updateDoc(doc(db, 'marketplaceProducts', docId), {
      sold,
      status: sold ? 'SOLD' : 'ACTIVE',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteMarketplaceProduct(docId: string): Promise<void> {
  const path = `marketplaceProducts/${docId}`;
  try {
    await deleteDoc(doc(db, 'marketplaceProducts', docId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

// --- Settlements, Notifications & Refunds ---
function mapSettlement(id: string, x: Record<string, unknown>): SettlementRecord {
  return {
    id,
    orderId: String(x.orderId || ''),
    orderNumber: String(x.orderNumber || ''),
    buyerId: String(x.buyerId || ''),
    sellerId: String(x.sellerId || ''),
    sellerName: String(x.sellerName || ''),
    grossAmount: Number(x.grossAmount) || 0,
    commissionRate: Number(x.commissionRate) || 0,
    commissionAmount: Number(x.commissionAmount) || 0,
    sellerAmount: Number(x.sellerAmount) || 0,
    paymentMethod: (x.paymentMethod || 'COD') as PaymentMethod,
    paymentStatus: (x.paymentStatus || 'PENDING') as PaymentState,
    settlementStatus: (x.settlementStatus || 'PENDING') as SettlementState,
    gatewayTransferId: String(x.gatewayTransferId || ''),
    createdAt: toIso(x.createdAt),
    updatedAt: toIso(x.updatedAt),
  };
}

export async function createSettlementRecord(input: {
  orderId: string;
  orderNumber: string;
  buyerId: string;
  sellerId: string;
  sellerName: string;
  grossAmount: number;
  commissionRate: number;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentState;
}): Promise<SettlementRecord> {
  const split = computeSplit(input.grossAmount, input.commissionRate);
  const id = makeDocId('STL');
  const path = `sellerSettlements/${id}`;
  try {
    await setDoc(doc(db, 'sellerSettlements', id), {
      orderId: input.orderId,
      orderNumber: input.orderNumber,
      buyerId: input.buyerId,
      sellerId: input.sellerId || 'CAMPUSCART_PLATFORM',
      sellerName: input.sellerName.trim().slice(0, 120) || 'CampusCart Store',
      grossAmount: split.grossAmount,
      commissionRate: split.commissionRate,
      commissionAmount: split.commissionAmount,
      sellerAmount: split.sellerAmount,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      settlementStatus: 'PENDING',
      gatewayTransferId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      orderId: input.orderId,
      orderNumber: input.orderNumber,
      buyerId: input.buyerId,
      sellerId: input.sellerId || 'CAMPUSCART_PLATFORM',
      sellerName: input.sellerName || 'CampusCart Store',
      ...split,
      paymentMethod: input.paymentMethod,
      paymentStatus: input.paymentStatus,
      settlementStatus: 'PENDING',
      gatewayTransferId: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function fetchMySellerSettlements(sellerId: string): Promise<SettlementRecord[]> {
  try {
    const q = query(collection(db, 'sellerSettlements'), where('sellerId', '==', sellerId), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map(d => mapSettlement(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export async function sendNotification(input: {
  recipientId: string;
  senderId: string;
  type: NotificationRecord['type'];
  title: string;
  message: string;
  orderNumber?: string;
}): Promise<void> {
  if (!input.recipientId || input.recipientId === 'CAMPUSCART_PLATFORM') return;
  const id = makeDocId('NTF');
  try {
    await setDoc(doc(db, 'notifications', id), {
      recipientId: input.recipientId,
      senderId: input.senderId,
      type: input.type,
      title: input.title.trim().slice(0, 120),
      message: input.message.trim().slice(0, 400),
      orderNumber: (input.orderNumber || '').trim().slice(0, 40),
      read: false,
      createdAt: serverTimestamp(),
    });
  } catch {
    // Non-blocking notification write
  }
}

export async function fetchMyNotifications(uid: string): Promise<NotificationRecord[]> {
  try {
    const q = query(collection(db, 'notifications'), where('recipientId', '==', uid), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map(d => {
        const x = d.data();
        return {
          id: d.id,
          recipientId: String(x.recipientId || ''),
          senderId: String(x.senderId || ''),
          type: (x.type || 'ORDER_PLACED') as NotificationRecord['type'],
          title: String(x.title || ''),
          message: String(x.message || ''),
          orderNumber: String(x.orderNumber || ''),
          read: Boolean(x.read),
          createdAt: toIso(x.createdAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch {
    return [];
  }
}

export async function markNotificationRead(notifId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notifId), { read: true });
  } catch {
    // Ignore
  }
}

export async function createRefundRequest(input: {
  orderId: string;
  orderNumber: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  amount: number;
  reason: string;
}): Promise<RefundRecord> {
  const id = makeDocId('RFD');
  const reason = input.reason.trim().slice(0, 400);
  if (reason.length < 5) throw new Error('Please explain the issue (at least 5 characters).');
  const path = `refunds/${id}`;
  try {
    await setDoc(doc(db, 'refunds', id), {
      orderId: input.orderId,
      orderNumber: input.orderNumber,
      buyerId: input.buyerId,
      buyerName: input.buyerName.trim().slice(0, 120),
      sellerId: input.sellerId || '',
      amount: Math.max(1, Math.round(Number(input.amount) || 1)),
      reason,
      status: 'REQUESTED',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      orderId: input.orderId,
      orderNumber: input.orderNumber,
      buyerId: input.buyerId,
      buyerName: input.buyerName,
      sellerId: input.sellerId,
      amount: input.amount,
      reason,
      status: 'REQUESTED',
      adminNote: '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

// --- Admin Marketplace Operations ---
export async function adminFetchSellers(): Promise<SellerProfileRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'sellerProfiles'), limit(200)));
    return snap.docs
      .map(d => mapSellerProfile(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sellerProfiles');
  }
}

export async function adminFetchSellerPaymentAccounts(): Promise<Record<string, SellerPaymentAccountRecord>> {
  try {
    const snap = await getDocs(query(collection(db, 'sellerPaymentAccounts'), limit(200)));
    const map: Record<string, SellerPaymentAccountRecord> = {};
    for (const d of snap.docs) {
      map[d.id] = mapPaymentAccount(d.id, d.data() as Record<string, unknown>);
    }
    return map;
  } catch {
    return {};
  }
}

export async function adminUpdateSellerStatus(
  sellerId: string,
  status: SellerApprovalStatus,
  onboardingStatus?: OnboardingStatus,
  gatewayVendorId?: string
): Promise<void> {
  const path = `sellerProfiles/${sellerId}`;
  try {
    const updates: Record<string, unknown> = { status, updatedAt: serverTimestamp() };
    if (onboardingStatus) updates.onboardingStatus = onboardingStatus;
    if (gatewayVendorId !== undefined) updates.gatewayVendorId = gatewayVendorId.trim().slice(0, 80);
    await updateDoc(doc(db, 'sellerProfiles', sellerId), updates);
    if (onboardingStatus === 'VERIFIED' || onboardingStatus === 'REJECTED') {
      const acctRef = doc(db, 'sellerPaymentAccounts', sellerId);
      const acctSnap = await getDoc(acctRef);
      if (acctSnap.exists()) {
        const acctUpdates: Record<string, unknown> = {
          verificationStatus: onboardingStatus,
          updatedAt: serverTimestamp(),
        };
        if (gatewayVendorId !== undefined) acctUpdates.gatewayVendorId = gatewayVendorId.trim().slice(0, 80);
        await updateDoc(acctRef, acctUpdates);
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminFetchAllProducts(): Promise<MarketplaceProductRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'marketplaceProducts'), limit(250)));
    return snap.docs
      .map(d => mapProduct(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'marketplaceProducts');
  }
}

export async function adminModerateProduct(
  product: MarketplaceProductRecord,
  status: ProductListingStatus,
  rejectionReason = ''
): Promise<void> {
  const path = `marketplaceProducts/${product.productId}`;
  try {
    await updateDoc(doc(db, 'marketplaceProducts', product.productId), {
      status,
      sold: status === 'SOLD',
      rejectionReason: status === 'REJECTED' ? rejectionReason.trim().slice(0, 240) : '',
      updatedAt: serverTimestamp(),
    });
    const sender = auth.currentUser?.uid;
    if (sender && (status === 'ACTIVE' || status === 'REJECTED')) {
      await sendNotification({
        recipientId: product.sellerId,
        senderId: sender,
        type: status === 'ACTIVE' ? 'PRODUCT_APPROVED' : 'PRODUCT_REJECTED',
        title: status === 'ACTIVE' ? 'Product Approved!' : 'Product Listing Rejected',
        message:
          status === 'ACTIVE'
            ? `"${product.name}" is now live on CampusCart.`
            : `"${product.name}" was rejected${rejectionReason ? `: ${rejectionReason}` : '.'}`,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminFetchSettlements(): Promise<SettlementRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'sellerSettlements'), limit(250)));
    return snap.docs
      .map(d => mapSettlement(d.id, d.data() as Record<string, unknown>))
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'sellerSettlements');
  }
}

export async function adminUpdateSettlement(
  settlement: SettlementRecord,
  settlementStatus: SettlementState,
  paymentStatus: PaymentState,
  gatewayTransferId = ''
): Promise<void> {
  const path = `sellerSettlements/${settlement.id}`;
  try {
    await updateDoc(doc(db, 'sellerSettlements', settlement.id), {
      settlementStatus,
      paymentStatus,
      gatewayTransferId: gatewayTransferId.trim().slice(0, 100),
      updatedAt: serverTimestamp(),
    });
    const sender = auth.currentUser?.uid;
    if (sender && settlementStatus === 'SETTLED') {
      await sendNotification({
        recipientId: settlement.sellerId,
        senderId: sender,
        type: 'PAYOUT_SETTLED',
        title: `Payout Settled (₹${settlement.sellerAmount})`,
        message: `Order ${settlement.orderNumber} payout of ₹${settlement.sellerAmount} (after ₹${settlement.commissionAmount} commission) has been settled.`,
        orderNumber: settlement.orderNumber,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function adminFetchRefunds(): Promise<RefundRecord[]> {
  try {
    const snap = await getDocs(query(collection(db, 'refunds'), limit(200)));
    return snap.docs
      .map(d => {
        const x = d.data();
        return {
          id: d.id,
          orderId: String(x.orderId || ''),
          orderNumber: String(x.orderNumber || ''),
          buyerId: String(x.buyerId || ''),
          buyerName: String(x.buyerName || ''),
          sellerId: String(x.sellerId || ''),
          amount: Number(x.amount) || 0,
          reason: String(x.reason || ''),
          status: (x.status || 'REQUESTED') as RefundState,
          adminNote: String(x.adminNote || ''),
          createdAt: toIso(x.createdAt),
          updatedAt: toIso(x.updatedAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'refunds');
  }
}

export async function adminUpdateRefund(
  refund: RefundRecord,
  status: RefundState,
  adminNote: string
): Promise<void> {
  const path = `refunds/${refund.id}`;
  try {
    await updateDoc(doc(db, 'refunds', refund.id), {
      status,
      adminNote: adminNote.trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    const sender = auth.currentUser?.uid;
    if (sender) {
      await sendNotification({
        recipientId: refund.buyerId,
        senderId: sender,
        type: 'REFUND_UPDATE',
        title: `Refund ${status} (${refund.orderNumber})`,
        message: adminNote.trim() || `Your refund request of ₹${refund.amount} is now ${status}.`,
        orderNumber: refund.orderNumber,
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
