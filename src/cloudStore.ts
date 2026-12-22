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
  const rawEmail = (fbUser.email || '').trim();
  const emailLower = rawEmail.toLowerCase();
  const fallbackName = (fbUser.displayName || emailLower.split('@')[0] || 'Student').trim().slice(0, 120);
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);

  let college = '';
  let phone = '';

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const existing = snap.data();
      college = typeof existing.college === 'string' ? existing.college : '';
      phone = typeof existing.phone === 'string' ? existing.phone : '';
      const fullName = (
        (typeof existing.fullName === 'string' && existing.fullName.trim()) ||
        fallbackName
      ).slice(0, 120);
      await updateDoc(ref, {
        fullName,
        lastLoginAt: serverTimestamp(),
      });
      return {
        id: 0,
        firebaseUid: uid,
        authProvider: 'google',
        fullName,
        email: emailLower,
        college,
        phone,
        role: emailLower === ADMIN_EMAIL.toLowerCase() ? 'ADMIN' : 'STUDENT',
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
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  return {
    id: 0,
    firebaseUid: uid,
    authProvider: 'google',
    fullName: fallbackName,
    email: emailLower,
    college,
    phone,
    role: emailLower === ADMIN_EMAIL.toLowerCase() ? 'ADMIN' : 'STUDENT',
    verified: fbUser.emailVerified,
  };
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  if (!cred.user.email || !cred.user.emailVerified) {
    throw new Error('Your Google account must have a verified email address.');
  }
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
    input.method === 'UPI' || input.method === 'PAYTM' ? input.method : 'COD';
  const cleanUtr = cleanMethod === 'COD' ? '' : input.utr.replace(/\D/g, '').slice(0, 12);
  const initialStatus: OrderStatus = cleanMethod === 'COD' ? 'PLACED' : 'PAYMENT_SUBMITTED';
  const cleanItems = input.lineItems.slice(0, 25).map(item => ({
    productId: Number(item.productId) || 0,
    name: String(item.name || '').trim().slice(0, 120),
    price: Math.max(1, Math.round(Number(item.price) || 1)),
    quantity: Math.max(1, Math.round(Number(item.quantity) || 1)),
  }));
  const cleanTotal = Math.max(1, Math.round(Number(input.total) || 1));

  try {
    await setDoc(doc(db, 'orders', orderId), {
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
      upiId: cleanMethod === 'COD' ? '' : input.upiId.trim().slice(0, 80),
      status: initialStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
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
    upiId: cleanMethod === 'COD' ? null : input.upiId,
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
          method: (x.method === 'UPI' || x.method === 'PAYTM' ? x.method : 'COD') as PaymentMethod,
          status: String(x.status || 'PLACED'),
          address: String(x.address || ''),
          utr: typeof x.utr === 'string' && x.utr ? x.utr : null,
          upiId: typeof x.upiId === 'string' && x.upiId ? x.upiId : null,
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
          method: (x.method === 'UPI' || x.method === 'PAYTM' ? x.method : 'COD') as PaymentMethod,
          utr: typeof x.utr === 'string' ? x.utr : '',
          upiId: typeof x.upiId === 'string' ? x.upiId : '',
          status: (x.status || 'PLACED') as OrderStatus,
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
    method: (x.method === 'UPI' || x.method === 'PAYTM' ? x.method : 'COD') as PaymentMethod,
    utr: typeof x.utr === 'string' ? x.utr : '',
    upiId: typeof x.upiId === 'string' ? x.upiId : '',
    status: (x.status || 'PLACED') as OrderStatus,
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
