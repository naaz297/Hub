import {
  signInWithPopup,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  CloudOrderRecord,
  CloudUserRecord,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  User,
} from './types';

function toIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return new Date().toISOString();
}

function makeOrderId(): string {
  const ts = Date.now().toString(36).toUpperCase();
  const rnd = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `CC-${ts}-${rnd}`;
}

export function isAdminUser(user: User | null): boolean {
  if (!user) return false;
  return Boolean(
    user.firebaseUid &&
      user.verified &&
      user.email.trim().toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
}

const pendingProfileSyncs = new Map<string, Promise<User>>();

export function syncFirebaseUserProfile(fbUser: FirebaseUser): Promise<User> {
  const existingPromise = pendingProfileSyncs.get(fbUser.uid);
  if (existingPromise) return existingPromise;

  const task = runProfileSync(fbUser).finally(() => {
    pendingProfileSyncs.delete(fbUser.uid);
  });
  pendingProfileSyncs.set(fbUser.uid, task);
  return task;
}

async function runProfileSync(fbUser: FirebaseUser): Promise<User> {
  const uid = fbUser.uid;
  const rawEmail = (fbUser.email || '').trim().slice(0, 160);
  const emailLower = rawEmail.toLowerCase();
  const isAdminEmail = emailLower === ADMIN_EMAIL.toLowerCase();
  const fallbackName = (fbUser.displayName || emailLower.split('@')[0] || 'Student').trim().slice(0, 120);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  let college = '';
  let phone = '';

  const isRetryableAuthRace = (err: unknown): boolean => {
    const code = (err as { code?: string })?.code || '';
    const msg = err instanceof Error ? err.message : String(err);
    return (
      code === 'permission-denied' ||
      code === 'unavailable' ||
      msg.includes('Missing or insufficient permissions') ||
      msg.includes('client is offline')
    );
  };

  const syncOnce = async (): Promise<User> => {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data();
      college = (typeof existing.college === 'string' ? existing.college : '').slice(0, 140);
      phone = (typeof existing.phone === 'string' ? existing.phone : '').slice(0, 20);
      const fullName = (
        (typeof existing.fullName === 'string' && existing.fullName.trim()) ||
        fallbackName
      ).slice(0, 120);
      const existingRole = typeof existing.role === 'string' ? existing.role : 'STUDENT';
      const normalizedRole =
        existingRole === 'SELLER'
          ? 'SELLER'
          : existingRole === 'ADMIN' && isAdminEmail
            ? 'ADMIN'
            : 'STUDENT';

      const updates: Record<string, unknown> = {
        fullName,
        lastLoginAt: serverTimestamp(),
      };
      if (existingRole !== normalizedRole) {
        updates.role = normalizedRole;
      }
      if (typeof existing.college !== 'string') updates.college = college;
      if (typeof existing.phone !== 'string') updates.phone = phone;

      try {
        await updateDoc(ref, updates);
      } catch (updateErr) {
        // Don't lock out verified Google users if an older profile document has non-matching extra fields.
        console.warn('Profile timestamp update skipped:', updateErr);
      }

      return {
        id: 0,
        firebaseUid: uid,
        authProvider: 'google',
        fullName,
        email: emailLower,
        college,
        phone,
        role: isAdminEmail ? 'ADMIN' : normalizedRole,
        verified: fbUser.emailVerified,
      };
    }

    await setDoc(ref, {
      uid,
      fullName: fallbackName,
      email: rawEmail,
      college: '',
      phone: '',
      role: 'STUDENT',
      authProvider: 'google',
      createdAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    });

    return {
      id: 0,
      firebaseUid: uid,
      authProvider: 'google',
      fullName: fallbackName,
      email: emailLower,
      college,
      phone,
      role: isAdminEmail ? 'ADMIN' : 'STUDENT',
      verified: fbUser.emailVerified,
    };
  };

  try {
    await fbUser.getIdToken();
    return await syncOnce();
  } catch (firstErr) {
    if (isRetryableAuthRace(firstErr)) {
      try {
        await fbUser.getIdToken(true);
        return await syncOnce();
      } catch (retryErr) {
        handleFirestoreError(retryErr, OperationType.WRITE, path);
      }
    }
    handleFirestoreError(firstErr, OperationType.WRITE, path);
  }
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  if (!cred.user.email || !cred.user.emailVerified) {
    throw new Error('Your Google account must have a verified email address.');
  }
  await cred.user.getIdToken(true).catch(() => {});
  return syncFirebaseUserProfile(cred.user);
}

export async function signOutFirebase(): Promise<void> {
  if (auth.currentUser) {
    await signOut(auth);
  }
}

export async function updateCloudProfile(
  uid: string,
  updates: { fullName: string; college: string; phone: string }
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      fullName: updates.fullName.trim().slice(0, 120) || 'Student',
      college: updates.college.trim().slice(0, 140),
      phone: updates.phone.trim().slice(0, 20),
      lastLoginAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface CreateCloudOrderInput {
  user: User;
  customerName: string;
  customerPhone: string;
  address: string;
  itemsSummary: string;
  lineItems: OrderItem[];
  total: number;
  method: PaymentMethod;
  utr: string;
  upiId: string;
  sellerId?: string;
  sellerName?: string;
  sellerUpiId?: string;
  commissionRate?: number;
  commissionAmount?: number;
  commissionUtr?: string;
  sellerAmount?: number;
  gatewayOrderId?: string;
  idempotencyKey?: string;
}

export async function createCloudOrder(input: CreateCloudOrderInput): Promise<Order> {
  const fbUser = auth.currentUser;
  if (!fbUser || !fbUser.emailVerified || !fbUser.email) {
    throw new Error('Please sign in with Google to save your order.');
  }
  if (input.user.firebaseUid && fbUser.uid !== input.user.firebaseUid) {
    throw new Error('Your sign-in session changed. Please refresh and sign in with Google again.');
  }

  const orderId = makeOrderId();
  const path = `orders/${orderId}`;
  const cleanMethod: PaymentMethod =
    input.method === 'UPI' || input.method === 'PAYTM' || input.method === 'GATEWAY' ? input.method : 'COD';
  const cleanUtr =
    cleanMethod === 'UPI' || cleanMethod === 'PAYTM'
      ? input.utr.replace(/\D/g, '').slice(0, 12)
      : '';
  const initialStatus: OrderStatus = cleanMethod === 'COD' ? 'PLACED' : 'PAYMENT_SUBMITTED';
  const cleanItems = input.lineItems.slice(0, 25).map(item => ({
    productId: Number(item.productId) || 0,
    name: String(item.name || '').trim().slice(0, 120),
    price: Math.max(1, Math.round(Number(item.price) || 1)),
    quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
    ...(item.sellerId ? { sellerId: String(item.sellerId).slice(0, 128) } : {}),
    ...(item.sellerName ? { sellerName: String(item.sellerName).slice(0, 120) } : {}),
  }));
  const cleanTotal = Math.max(1, Math.round(Number(input.total) || 1));

  const cleanCommUtr = input.commissionUtr
    ? input.commissionUtr.replace(/\D/g, '').slice(0, 12)
    : '';
  const keepUpiId =
    cleanMethod === 'UPI' ||
    cleanMethod === 'PAYTM' ||
    (cleanMethod === 'COD' && Boolean(cleanCommUtr || input.sellerUpiId));
  const payloadUpiId = keepUpiId ? input.upiId.trim().slice(0, 80) : '';
  const payload: Record<string, unknown> = {
    orderNumber: orderId,
    userId: fbUser.uid,
    customerName: input.customerName.trim().slice(0, 120),
    customerEmail: fbUser.email.trim().slice(0, 160),
    customerPhone: input.customerPhone.replace(/\D/g, '').slice(0, 15),
    address: input.address.trim().slice(0, 500),
    itemsSummary: input.itemsSummary.trim().slice(0, 800),
    lineItems: cleanItems,
    total: cleanTotal,
    method: cleanMethod,
    utr: cleanUtr,
    upiId: payloadUpiId,
    status: initialStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.sellerId) payload.sellerId = input.sellerId.trim().slice(0, 128);
  if (input.sellerName) payload.sellerName = input.sellerName.trim().slice(0, 120);
  if (input.sellerUpiId) payload.sellerUpiId = input.sellerUpiId.trim().slice(0, 100);
  if (typeof input.commissionRate === 'number') payload.commissionRate = input.commissionRate;
  if (typeof input.commissionAmount === 'number') payload.commissionAmount = input.commissionAmount;
  if (cleanCommUtr) payload.commissionUtr = cleanCommUtr;
  if (typeof input.sellerAmount === 'number') payload.sellerAmount = input.sellerAmount;
  payload.paymentStatus = 'PENDING';
  payload.settlementStatus = 'PENDING';
  if (input.gatewayOrderId) payload.gatewayOrderId = input.gatewayOrderId.trim().slice(0, 100);
  if (input.idempotencyKey) payload.idempotencyKey = input.idempotencyKey.trim().slice(0, 100);

  try {
    await setDoc(doc(db, 'orders', orderId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: orderId,
    orderNumber: orderId,
    total: cleanTotal,
    method: cleanMethod,
    status: initialStatus,
    address: input.address,
    utr: cleanUtr || null,
    upiId: payloadUpiId || null,
    sellerId: input.sellerId,
    sellerName: input.sellerName,
    sellerUpiId: input.sellerUpiId ? input.sellerUpiId.trim().slice(0, 100) : undefined,
    commissionRate: input.commissionRate,
    commissionAmount: input.commissionAmount,
    commissionUtr: cleanCommUtr || null,
    sellerAmount: input.sellerAmount,
    paymentStatus: 'PENDING',
    settlementStatus: 'PENDING',
    gatewayOrderId: input.gatewayOrderId,
    items: input.itemsSummary,
    lineItems: cleanItems,
    createdAt: new Date().toISOString(),
  };
}

export async function listMyCloudOrders(uid: string): Promise<Order[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), where('userId', '==', uid), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map(d => {
        const x = d.data();
        return {
          id: typeof x.orderNumber === 'string' ? x.orderNumber : d.id,
          orderNumber: typeof x.orderNumber === 'string' ? x.orderNumber : d.id,
          total: Number(x.total) || 0,
          method: (x.method === 'UPI' || x.method === 'PAYTM' || x.method === 'GATEWAY' ? x.method : 'COD') as PaymentMethod,
          status: String(x.status || 'PLACED'),
          address: String(x.address || ''),
          utr: typeof x.utr === 'string' && x.utr ? x.utr : null,
          upiId: typeof x.upiId === 'string' && x.upiId ? x.upiId : null,
          sellerId: typeof x.sellerId === 'string' ? x.sellerId : undefined,
          sellerName: typeof x.sellerName === 'string' ? x.sellerName : undefined,
          sellerUpiId: typeof x.sellerUpiId === 'string' ? x.sellerUpiId : undefined,
          commissionRate: typeof x.commissionRate === 'number' ? x.commissionRate : undefined,
          commissionAmount: typeof x.commissionAmount === 'number' ? x.commissionAmount : undefined,
          commissionUtr: typeof x.commissionUtr === 'string' && x.commissionUtr ? x.commissionUtr : null,
          sellerAmount: typeof x.sellerAmount === 'number' ? x.sellerAmount : undefined,
          paymentStatus: typeof x.paymentStatus === 'string' ? (x.paymentStatus as CloudOrderRecord['paymentStatus']) : undefined,
          settlementStatus: typeof x.settlementStatus === 'string' ? (x.settlementStatus as CloudOrderRecord['settlementStatus']) : undefined,
          gatewayOrderId: typeof x.gatewayOrderId === 'string' ? x.gatewayOrderId : undefined,
          items: String(x.itemsSummary || ''),
          lineItems: Array.isArray(x.lineItems) ? (x.lineItems as OrderItem[]) : [],
          createdAt: toIso(x.createdAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminFetchUsers(): Promise<CloudUserRecord[]> {
  const path = 'users';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map(d => {
        const x = d.data();
        return {
          uid: String(x.uid || d.id),
          fullName: String(x.fullName || 'Student'),
          email: String(x.email || ''),
          college: String(x.college || ''),
          phone: String(x.phone || ''),
          role: String(x.role || 'STUDENT'),
          authProvider: (x.authProvider === 'password' ? 'password' : 'google') as 'google' | 'password',
          createdAt: toIso(x.createdAt),
          lastLoginAt: toIso(x.lastLoginAt),
        };
      })
      .sort((a, b) => new Date(b.lastLoginAt).getTime() - new Date(a.lastLoginAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminFetchOrders(): Promise<CloudOrderRecord[]> {
  const path = 'orders';
  try {
    const q = query(collection(db, path), limit(200));
    const snap = await getDocs(q);
    return snap.docs
      .map(d => {
        const x = d.data();
        return {
          id: d.id,
          orderNumber: String(x.orderNumber || d.id),
          userId: String(x.userId || ''),
          customerName: String(x.customerName || ''),
          customerEmail: String(x.customerEmail || ''),
          customerPhone: String(x.customerPhone || ''),
          address: String(x.address || ''),
          itemsSummary: String(x.itemsSummary || ''),
          lineItems: Array.isArray(x.lineItems) ? (x.lineItems as OrderItem[]) : [],
          total: Number(x.total) || 0,
          method: (x.method === 'UPI' || x.method === 'PAYTM' || x.method === 'GATEWAY' ? x.method : 'COD') as PaymentMethod,
          utr: typeof x.utr === 'string' ? x.utr : '',
          upiId: typeof x.upiId === 'string' ? x.upiId : '',
          status: (x.status || 'PLACED') as OrderStatus,
          sellerId: typeof x.sellerId === 'string' ? x.sellerId : undefined,
          sellerName: typeof x.sellerName === 'string' ? x.sellerName : undefined,
          sellerUpiId: typeof x.sellerUpiId === 'string' ? x.sellerUpiId : undefined,
          commissionRate: typeof x.commissionRate === 'number' ? x.commissionRate : undefined,
          commissionAmount: typeof x.commissionAmount === 'number' ? x.commissionAmount : undefined,
          commissionUtr: typeof x.commissionUtr === 'string' ? x.commissionUtr : undefined,
          sellerAmount: typeof x.sellerAmount === 'number' ? x.sellerAmount : undefined,
          paymentStatus: typeof x.paymentStatus === 'string' ? (x.paymentStatus as CloudOrderRecord['paymentStatus']) : undefined,
          settlementStatus: typeof x.settlementStatus === 'string' ? (x.settlementStatus as CloudOrderRecord['settlementStatus']) : undefined,
          gatewayOrderId: typeof x.gatewayOrderId === 'string' ? x.gatewayOrderId : undefined,
          createdAt: toIso(x.createdAt),
          updatedAt: toIso(x.updatedAt),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function adminUpdateOrderStatus(orderDocId: string, status: OrderStatus): Promise<void> {
  const path = `orders/${orderDocId}`;
  try {
    await updateDoc(doc(db, 'orders', orderDocId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

function mapUserDoc(id: string, x: Record<string, unknown>): CloudUserRecord {
  return {
    uid: String(x.uid || id),
    fullName: String(x.fullName || 'Student'),
    email: String(x.email || ''),
    college: String(x.college || ''),
    phone: String(x.phone || ''),
    role: String(x.role || 'STUDENT'),
    authProvider: (x.authProvider === 'password' ? 'password' : 'google') as 'google' | 'password',
    createdAt: toIso(x.createdAt),
    lastLoginAt: toIso(x.lastLoginAt),
  };
}

function mapOrderDoc(id: string, x: Record<string, unknown>): CloudOrderRecord {
  return {
    id,
    orderNumber: String(x.orderNumber || id),
    userId: String(x.userId || ''),
    customerName: String(x.customerName || ''),
    customerEmail: String(x.customerEmail || ''),
    customerPhone: String(x.customerPhone || ''),
    address: String(x.address || ''),
    itemsSummary: String(x.itemsSummary || ''),
    lineItems: Array.isArray(x.lineItems) ? (x.lineItems as OrderItem[]) : [],
    total: Number(x.total) || 0,
    method: (x.method === 'UPI' || x.method === 'PAYTM' || x.method === 'GATEWAY' ? x.method : 'COD') as PaymentMethod,
    utr: typeof x.utr === 'string' ? x.utr : '',
    upiId: typeof x.upiId === 'string' ? x.upiId : '',
    status: (x.status || 'PLACED') as OrderStatus,
    sellerId: typeof x.sellerId === 'string' ? x.sellerId : undefined,
    sellerName: typeof x.sellerName === 'string' ? x.sellerName : undefined,
    sellerUpiId: typeof x.sellerUpiId === 'string' ? x.sellerUpiId : undefined,
    commissionRate: typeof x.commissionRate === 'number' ? x.commissionRate : undefined,
    commissionAmount: typeof x.commissionAmount === 'number' ? x.commissionAmount : undefined,
    commissionUtr: typeof x.commissionUtr === 'string' ? x.commissionUtr : undefined,
    sellerAmount: typeof x.sellerAmount === 'number' ? x.sellerAmount : undefined,
    paymentStatus: typeof x.paymentStatus === 'string' ? (x.paymentStatus as CloudOrderRecord['paymentStatus']) : undefined,
    settlementStatus: typeof x.settlementStatus === 'string' ? (x.settlementStatus as CloudOrderRecord['settlementStatus']) : undefined,
    gatewayOrderId: typeof x.gatewayOrderId === 'string' ? x.gatewayOrderId : undefined,
    createdAt: toIso(x.createdAt),
    updatedAt: toIso(x.updatedAt),
  };
}

export function subscribeAdminUsers(
  onData: (users: CloudUserRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'users';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    snap => {
      const list = snap.docs
        .map(d => mapUserDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => new Date(b.lastLoginAt).getTime() - new Date(a.lastLoginAt).getTime());
      onData(list);
    },
    err => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}

export function subscribeAdminOrders(
  onData: (orders: CloudOrderRecord[]) => void,
  onError: (err: unknown) => void
): () => void {
  const path = 'orders';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    snap => {
      const list = snap.docs
        .map(d => mapOrderDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
      onData(list);
    },
    err => {
      try {
        handleFirestoreError(err, OperationType.LIST, path);
      } catch (wrapped) {
        onError(wrapped);
      }
    }
  );
}
