import { seedProducts } from './catalogue';
import type { DeliveryAddress, Order, OrderItem, PaymentMethod, Product, User } from './types';

const STORE_KEY = 'campuscart_standalone_v1';
const DEFAULT_UPI_ID = '9134579844@ptyes';

interface LocalUser extends User {
  passwordHash: string;
}

interface LocalProduct {
  id: number;
  sellerId: number;
  seller: string;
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
  images: string[];
  sold: boolean;
  active: boolean;
}

interface LocalState {
  nextUserId: number;
  nextProductId: number;
  nextOrderId: number;
  currentUserId: number | null;
  users: LocalUser[];
  products: LocalProduct[];
  carts: Array<{ userId: number; productId: number }>;
  wishlists: Array<{ userId: number; productId: number }>;
  orders: Array<Order & { userId: number }>;
}

function initialState(): LocalState {
  return {
    nextUserId: 2,
    nextProductId: seedProducts.length + 1,
    nextOrderId: 1001,
    currentUserId: null,
    users: [],
    products: seedProducts.map(p => ({
      id: p.id,
      sellerId: 1,
      seller: p.seller,
      name: p.name,
      description: p.description,
      category: p.category,
      sub: p.sub,
      price: p.price,
      original: p.original,
      condition: p.condition,
      quantity: p.quantity,
      college: p.college,
      contact: null,
      images: [],
      sold: false,
      active: true,
    })),
    carts: [],
    wishlists: [],
    orders: [],
  };
}

function loadState(): LocalState {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return initialState();
    const parsed = JSON.parse(raw) as Partial<LocalState>;
    if (!Array.isArray(parsed.products) || !Array.isArray(parsed.users)) {
      return initialState();
    }
    const validDemoIds = new Set(seedProducts.map(p => p.id));
    const cleanedProducts = parsed.products.filter(
      p => p.seller !== 'Demo data' || validDemoIds.has(p.id)
    );
    const validIds = new Set(cleanedProducts.filter(p => p.active).map(p => p.id));
    return {
      ...initialState(),
      ...parsed,
      products: cleanedProducts,
      carts: Array.isArray(parsed.carts) ? parsed.carts.filter(c => validIds.has(c.productId)) : [],
      wishlists: Array.isArray(parsed.wishlists) ? parsed.wishlists.filter(w => validIds.has(w.productId)) : [],
    };
  } catch {
    return initialState();
  }
}

function saveState(state: LocalState) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

async function hashPass(password: string, existingSalt?: string): Promise<string> {
  const saltBytes = existingSalt
    ? Uint8Array.from(existingSalt.match(/.{2}/g)?.map(b => parseInt(b, 16)) || [])
    : crypto.getRandomValues(new Uint8Array(16));
  const saltHex = Array.from(saltBytes, b => b.toString(16).padStart(2, '0')).join('');
  const data = new TextEncoder().encode(`${saltHex}:${password}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  const hashHex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  return `${saltHex}:${hashHex}`;
}

async function verifyPass(password: string, stored: string): Promise<boolean> {
  const [salt] = stored.split(':');
  if (!salt) return false;
  const candidate = await hashPass(password, salt);
  return candidate === stored;
}

function toPublicUser(u: LocalUser): User {
  return {
    id: u.id,
    fullName: u.fullName,
    email: u.email,
    college: u.college,
    phone: u.phone,
    role: u.role,
    verified: u.verified,
  };
}

function listProducts(state: LocalState, userId: number): Product[] {
  const cartSet = new Set(state.carts.filter(c => c.userId === userId).map(c => c.productId));
  const wishSet = new Set(state.wishlists.filter(w => w.userId === userId).map(w => w.productId));
  return state.products
    .filter(p => p.active)
    .sort((a, b) => b.id - a.id)
    .map(p => ({
      id: p.id,
      name: p.name,
      description: p.description,
      category: p.category,
      sub: p.sub,
      price: p.price,
      original: p.original,
      condition: p.condition,
      quantity: p.quantity,
      college: p.college,
      contact: p.contact,
      seller: p.seller,
      images: p.images || [],
      sold: p.sold || p.quantity <= 0,
      mine: p.sellerId === userId,
      inCart: cartSet.has(p.id),
      wished: wishSet.has(p.id),
      popular: (p.id * 7) % 13,
    }));
}

async function verifyServerChallenge(payload: Record<string, unknown>, type: 'VERIFY' | 'RESET') {
  const res = await fetch('/api/auth/verify-challenge', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...payload, type }),
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as { ok?: boolean; email?: string; detail?: string }) : {};
  if (!res.ok) {
    throw new Error(data.detail || 'Invalid or expired code/link.');
  }
  return data;
}

export async function localApi(
  path: string,
  method: string,
  body?: unknown
): Promise<unknown> {
  const state = loadState();
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;

  if (path === '/upi' && method === 'GET') {
    return { upiId: DEFAULT_UPI_ID, merchantName: 'CampusCart' };
  }

  if (path === '/auth/refresh' && method === 'POST') {
    if (!state.currentUserId) throw new Error('Please log in');
    const user = state.users.find(u => u.id === state.currentUserId);
    if (!user) throw new Error('Please log in');
    return { accessToken: 'local-session', user: toPublicUser(user) };
  }

  if (path === '/auth/logout' && method === 'POST') {
    state.currentUserId = null;
    saveState(state);
    return { ok: true };
  }

  if (path === '/auth/register' && method === 'POST') {
    const fullName = String(b.fullName || '').trim();
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');
    const confirmPassword = String(b.confirmPassword || '');
    const college = String(b.college || '').trim();
    const phone = String(b.phone || '').trim();
    if (fullName.length < 2) throw new Error('Enter your full name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address');
    if (password.length < 8) throw new Error('Password must be at least 8 characters');
    if (password !== confirmPassword) throw new Error('Passwords do not match');
    if (college.length < 2) throw new Error('Enter your college name');
    if (state.users.some(u => u.email === email)) throw new Error('This email is already registered');

    const user: LocalUser = {
      id: state.nextUserId++,
      fullName,
      email,
      college,
      phone,
      role: 'STUDENT',
      verified: true,
      passwordHash: await hashPass(password),
    };

    // Try sending a real verification email via Netlify SMTP if configured
    let challenge: string | undefined;
    let needsVerification = false;
    try {
      const mailRes = await fetch('/api/auth/resend-verification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email }),
      });
      if (mailRes.ok) {
        const d = (await mailRes.json()) as { challenge?: string };
        challenge = d.challenge;
        user.verified = false;
        needsVerification = true;
      }
    } catch {
      // Allow direct login if SMTP is not configured on Netlify yet
    }

    state.users.push(user);
    saveState(state);
    return {
      message: needsVerification
        ? `Account created! Enter the 6-digit code sent to ${email}.`
        : 'Account created! You can now log in.',
      needsVerification,
      email,
      challenge,
    };
  }

  if (path === '/auth/verify' && method === 'POST') {
    const verified = await verifyServerChallenge(b, 'VERIFY');
    const user = state.users.find(u => u.email === verified.email);
    if (user) {
      user.verified = true;
      state.currentUserId = user.id;
      saveState(state);
      return {
        message: 'Email verified! Welcome to CampusCart.',
        accessToken: 'local-session',
        user: toPublicUser(user),
      };
    }
    return { message: 'Email verified! Please log in.' };
  }

  if (path === '/auth/reset' && method === 'POST') {
    const password = String(b.password || '');
    if (password.length < 8) throw new Error('Password must be at least 8 characters');
    const verified = await verifyServerChallenge(b, 'RESET');
    const user = state.users.find(u => u.email === verified.email);
    if (!user) {
      throw new Error('No account found for this email on this device. Please create an account first.');
    }
    user.passwordHash = await hashPass(password);
    user.verified = true;
    saveState(state);
    return { message: 'Password changed! Log in with your new password.', email: user.email };
  }

  if (path === '/auth/login' && method === 'POST') {
    const email = String(b.email || '').trim().toLowerCase();
    const password = String(b.password || '');
    const user = state.users.find(u => u.email === email);
    if (!user || !(await verifyPass(password, user.passwordHash))) {
      throw new Error('Incorrect email or password');
    }
    if (!user.verified) {
      const err = new Error('Verify your email first using the 6-digit code sent to your inbox.') as Error & {
        code?: string;
        email?: string;
      };
      err.code = 'EMAIL_NOT_VERIFIED';
      err.email = user.email;
      throw err;
    }
    state.currentUserId = user.id;
    saveState(state);
    return { accessToken: 'local-session', user: toPublicUser(user) };
  }

  const user = state.users.find(u => u.id === state.currentUserId);
  if (!user) throw new Error('Please log in to continue');

  if (path === '/me' && method === 'GET') {
    return toPublicUser(user);
  }

  if (path === '/products' && method === 'GET') {
    return listProducts(state, user.id);
  }

  if (path === '/products' && method === 'POST') {
    const price = Math.round(Number(b.price));
    if (!Number.isFinite(price) || price <= 0) throw new Error('Selling price must be greater than 0');
    state.products.push({
      id: state.nextProductId++,
      sellerId: user.id,
      seller: user.fullName,
      name: String(b.name || '').trim().slice(0, 120),
      description: String(b.description || '').trim().slice(0, 1000),
      category: String(b.category || 'Gifts & Others'),
      sub: String(b.sub || ''),
      price,
      original: b.original && Number(b.original) > 0 ? Math.round(Number(b.original)) : null,
      condition: String(b.condition || 'Good'),
      quantity: Math.max(1, Math.round(Number(b.quantity) || 1)),
      college: String(b.college || user.college),
      contact: b.contact ? String(b.contact).trim().slice(0, 100) : null,
      images: Array.isArray(b.images) ? (b.images as string[]).slice(0, 4) : [],
      sold: Boolean(b.sold),
      active: true,
    });
    saveState(state);
    return listProducts(state, user.id);
  }

  const prodMatch = path.match(/^\/products\/(\d+)$/);
  if (prodMatch) {
    const id = Number(prodMatch[1]);
    const prod = state.products.find(p => p.id === id && p.active && p.sellerId === user.id);
    if (!prod) throw new Error('Listing not found');
    if (method === 'DELETE') {
      prod.active = false;
    } else if (method === 'PUT') {
      if (typeof b.name !== 'string') {
        prod.sold = Boolean(b.sold);
        if (!prod.sold) prod.quantity = Math.max(prod.quantity, 1);
      } else {
        prod.name = b.name.trim().slice(0, 120);
        prod.description = String(b.description || prod.description).slice(0, 1000);
        prod.category = String(b.category || prod.category);
        prod.sub = String(b.sub || prod.sub);
        prod.price = Math.max(1, Math.round(Number(b.price) || prod.price));
        prod.original = b.original && Number(b.original) > 0 ? Math.round(Number(b.original)) : null;
        prod.condition = String(b.condition || prod.condition);
        prod.quantity = Math.max(1, Math.round(Number(b.quantity) || 1));
        prod.college = String(b.college || prod.college);
        prod.contact = b.contact ? String(b.contact).trim().slice(0, 100) : null;
        prod.sold = Boolean(b.sold);
        if (Array.isArray(b.images)) prod.images = (b.images as string[]).slice(0, 4);
      }
    }
    saveState(state);
    return listProducts(state, user.id);
  }

  const saveMatch = path.match(/^\/(cart|wish)\/(\d+)$/);
  if (saveMatch) {
    const kind = saveMatch[1];
    const productId = Number(saveMatch[2]);
    if (kind === 'cart') {
      state.carts = state.carts.filter(c => !(c.userId === user.id && c.productId === productId));
      if (method === 'POST') state.carts.push({ userId: user.id, productId });
    } else {
      state.wishlists = state.wishlists.filter(w => !(w.userId === user.id && w.productId === productId));
      if (method === 'POST') state.wishlists.push({ userId: user.id, productId });
    }
    saveState(state);
    return listProducts(state, user.id);
  }

  if (path === '/orders' && method === 'GET') {
    return state.orders
      .filter(o => o.userId === user.id)
      .sort((a, b) => Number(b.id) - Number(a.id));
  }

  if (path === '/orders' && method === 'POST') {
    const payMethod: PaymentMethod = b.method === 'UPI' || b.method === 'PAYTM' ? b.method : 'COD';
    const utr = typeof b.utr === 'string' ? b.utr.trim() : '';
    if ((payMethod === 'UPI' || payMethod === 'PAYTM') && !/^\d{12}$/.test(utr)) {
      throw new Error(`Complete the ${payMethod} payment and enter the 12-digit UTR number`);
    }
    if ((payMethod === 'UPI' || payMethod === 'PAYTM') && state.orders.some(o => o.utr === utr)) {
      throw new Error('This 12-digit UTR number has already been used');
    }

    const productId = b.productId ? Number(b.productId) : null;
    const qtyMap = (b.quantities && typeof b.quantities === 'object' ? b.quantities : {}) as Record<string, number>;
    const candidates = productId
      ? state.products.filter(p => p.id === productId && p.active && !p.sold && p.quantity > 0)
      : state.carts
          .filter(c => c.userId === user.id)
          .map(c => state.products.find(p => p.id === c.productId && p.active && !p.sold && p.quantity > 0))
          .filter((p): p is LocalProduct => Boolean(p));

    if (!candidates.length) throw new Error('This item is no longer available');

    const lineItems: OrderItem[] = candidates.map(p => {
      const qty = Math.min(Math.max(1, Number(qtyMap[String(p.id)]) || 1), p.quantity);
      const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      return {
        productId: p.id,
        name: p.name,
        price: p.price,
        quantity: qty,
        image: p.images?.[0] || (p.seller === 'Demo data' ? `/products/${slug}.jpg` : undefined),
      };
    });

    const total = lineItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
    for (const item of lineItems) {
      const p = state.products.find(x => x.id === item.productId);
      if (p) {
        p.quantity = Math.max(0, p.quantity - item.quantity);
        if (p.quantity === 0) p.sold = true;
      }
      state.carts = state.carts.filter(c => !(c.userId === user.id && c.productId === item.productId));
    }

    const order: Order & { userId: number } = {
      id: state.nextOrderId++,
      userId: user.id,
      total,
      method: payMethod,
      status: payMethod === 'COD' ? 'PLACED' : 'PAYMENT_SUBMITTED',
      address: String(b.address || ''),
      deliveryAddress: b.deliveryAddress as DeliveryAddress | undefined,
      utr: payMethod === 'COD' ? null : utr,
      upiId: payMethod === 'COD' ? null : DEFAULT_UPI_ID,
      items: lineItems.map(i => (i.quantity > 1 ? `${i.name} × ${i.quantity}` : i.name)).join(', '),
      lineItems,
      createdAt: new Date().toISOString(),
    };

    state.orders.push(order);
    saveState(state);
    return order;
  }

  throw new Error('Request not supported');
}
