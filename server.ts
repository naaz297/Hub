import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import nodemailer from 'nodemailer';
import { seedProducts } from './src/catalogue.ts';
import {
  calculateCommissionSplit,
  isValidUpiId,
  registerMarketplaceRoutes,
  type EncryptedPaymentRecord,
  type GatewayTransactionLog,
} from './server/marketplace.ts';

type PaymentMethod = 'COD' | 'UPI' | 'PAYTM';

interface StoredUser {
  id: number;
  fullName: string;
  email: string;
  passwordHash: string;
  college: string;
  phone: string;
  role: string;
  verified: boolean;
  createdAt: string;
}

interface StoredToken {
  hash: string;
  otpHash?: string;
  attempts?: number;
  userId: number;
  type: 'VERIFY' | 'RESET' | 'REFRESH';
  expiresAt: number;
}

interface StoredProduct {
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
  sellerUpiId?: string;
  images: string[];
  sold: boolean;
  active: boolean;
  createdAt: string;
}

interface StoredDeliveryAddress {
  fullName: string;
  phone: string;
  pincode: string;
  houseNo: string;
  area: string;
  city: string;
  state: string;
  type: 'Hostel' | 'Home' | 'Campus';
}

interface StoredOrderItem {
  productId: number;
  name: string;
  price: number;
  quantity: number;
  image?: string;
}

interface StoredOrder {
  id: number;
  userId: number;
  total: number;
  method: PaymentMethod;
  status: string;
  address: string;
  deliveryAddress?: StoredDeliveryAddress;
  utr: string | null;
  upiId: string | null;
  sellerUpiId?: string | null;
  commissionRate?: number;
  commissionAmount?: number;
  commissionUtr?: string | null;
  sellerAmount?: number;
  lineItems: StoredOrderItem[];
  createdAt: string;
}

interface DbState {
  nextUserId: number;
  nextProductId: number;
  nextOrderId: number;
  users: StoredUser[];
  tokens: StoredToken[];
  products: StoredProduct[];
  carts: Array<{ userId: number; productId: number }>;
  wishlists: Array<{ userId: number; productId: number }>;
  orders: StoredOrder[];
  commissionRate: number;
  sellerPayments: Record<string, EncryptedPaymentRecord>;
  gatewayTransactions: GatewayTransactionLog[];
  processedWebhookEvents: string[];
}

interface AuthRequest extends Request {
  authUserId?: number;
  authRole?: string;
}

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DATA_FILE = path.resolve(DATA_DIR, 'campuscart.json');
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');
const REFRESH_COOKIE = 'cc_refresh';
const DEFAULT_UPI_ID = '9134579844@ptyes';
const DEFAULT_SENDER_EMAIL = 'naazparween942@gmail.com';

function getUpiId(): string {
  return process.env.UPI_ID?.trim() || DEFAULT_UPI_ID;
}

function getSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim() || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const user = (
    process.env.SMTP_USER ||
    process.env.MAIL_USERNAME ||
    process.env.GMAIL_USER ||
    process.env.EMAIL_USER ||
    DEFAULT_SENDER_EMAIL
  ).trim();
  const pass = (
    process.env.SMTP_PASSWORD ||
    process.env.SMTP_PASS ||
    process.env.MAIL_PASSWORD ||
    process.env.GMAIL_APP_PASSWORD ||
    ''
  ).replace(/\s+/g, '');
  const from = (process.env.MAIL_FROM || process.env.SMTP_FROM || user || DEFAULT_SENDER_EMAIL).trim();
  const missing: string[] = [];
  if (!user) missing.push('SMTP_USER');
  if (!pass) missing.push('SMTP_PASSWORD');
  if (!from) missing.push('MAIL_FROM');
  return { host, port, user, pass, from, missing, configured: missing.length === 0 };
}

function ensureSafeDataFile(): string {
  const resolved = path.resolve(DATA_FILE);
  if (!resolved.startsWith(DATA_DIR + path.sep)) {
    throw new Error('Invalid data file path');
  }
  return resolved;
}

function createInitialState(): DbState {
  const now = new Date().toISOString();
  const demoSeller: StoredUser = {
    id: 1,
    fullName: 'Demo data',
    email: 'demo@campuscart.invalid',
    passwordHash: 'disabled',
    college: 'Demo College',
    phone: '',
    role: 'STUDENT',
    verified: false,
    createdAt: now,
  };
  const products: StoredProduct[] = seedProducts.map(p => ({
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
    createdAt: now,
  }));
  return {
    nextUserId: 2,
    nextProductId: products.length + 1,
    nextOrderId: 1001,
    users: [demoSeller],
    tokens: [],
    products,
    carts: [],
    wishlists: [],
    orders: [],
    commissionRate: Math.min(50, Math.max(0, Number(process.env.DEFAULT_COMMISSION_RATE || 2))),
    sellerPayments: {},
    gatewayTransactions: [],
    processedWebhookEvents: [],
  };
}

function loadDb(): DbState {
  try {
    const file = ensureSafeDataFile();
    if (!fs.existsSync(file)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      const initial = createInitialState();
      fs.writeFileSync(file, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<DbState>;
    if (!Array.isArray(parsed.users) || !Array.isArray(parsed.products)) {
      return createInitialState();
    }
    const validDemoIds = new Set(seedProducts.map(p => p.id));
    const filteredProducts = parsed.products.filter(
      p => p.seller !== 'Demo data' || validDemoIds.has(p.id)
    );
    const validProductIds = new Set(filteredProducts.filter(p => p.active).map(p => p.id));
    return {
      nextUserId: parsed.nextUserId || 2,
      nextProductId: Math.max(parsed.nextProductId || 51, 51),
      nextOrderId: parsed.nextOrderId || 1001,
      users: parsed.users,
      tokens: Array.isArray(parsed.tokens) ? parsed.tokens : [],
      products: filteredProducts,
      carts: Array.isArray(parsed.carts) ? parsed.carts.filter(c => validProductIds.has(c.productId)) : [],
      wishlists: Array.isArray(parsed.wishlists) ? parsed.wishlists.filter(w => validProductIds.has(w.productId)) : [],
      orders: Array.isArray(parsed.orders) ? parsed.orders : [],
      commissionRate:
        typeof parsed.commissionRate === 'number' && parsed.commissionRate >= 0 && parsed.commissionRate <= 50
          ? parsed.commissionRate
          : Math.min(50, Math.max(0, Number(process.env.DEFAULT_COMMISSION_RATE || 2))),
      sellerPayments:
        parsed.sellerPayments && typeof parsed.sellerPayments === 'object' ? parsed.sellerPayments : {},
      gatewayTransactions: Array.isArray(parsed.gatewayTransactions) ? parsed.gatewayTransactions : [],
      processedWebhookEvents: Array.isArray(parsed.processedWebhookEvents) ? parsed.processedWebhookEvents : [],
    };
  } catch (err) {
    console.error('Failed to load DB, initializing fresh state:', err);
    return createInitialState();
  }
}

const db = loadDb();

function saveDb() {
  try {
    const file = ensureSafeDataFile();
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmp, file);
  } catch (err) {
    console.error('Failed to persist DB:', err);
  }
}

function cleanEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 160;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function base64url(input: Buffer | string): string {
  return Buffer.from(input).toString('base64url');
}

function signAccessToken(user: StoredUser): string {
  const header = base64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload = base64url(JSON.stringify({
    sub: String(user.id),
    role: user.role,
    iat: now,
    exp: now + 60 * 60, // 1 hour
  }));
  const signature = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  return `${header}.${payload}.${signature}`;
}

function verifyAccessToken(token: string): number | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, payload, signature] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(`${header}.${payload}`)
    .digest('base64url');
  const a = Buffer.from(signature, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub?: string; exp?: number };
    if (!parsed.sub || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) return null;
    const id = Number(parsed.sub);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

function issueToken(userId: number, type: StoredToken['type'], ttlMs: number): string {
  db.tokens = db.tokens.filter(t => !(t.userId === userId && t.type === type) && t.expiresAt > Date.now());
  const raw = crypto.randomBytes(32).toString('base64url');
  db.tokens.push({
    hash: sha256(raw),
    userId,
    type,
    expiresAt: Date.now() + ttlMs,
  });
  saveDb();
  return raw;
}

function issueAuthChallenge(
  userId: number,
  type: 'VERIFY' | 'RESET',
  ttlMs: number
): { token: string; otp: string } {
  db.tokens = db.tokens.filter(t => !(t.userId === userId && t.type === type) && t.expiresAt > Date.now());
  const token = crypto.randomBytes(32).toString('base64url');
  const otp = crypto.randomInt(100000, 1000000).toString();
  db.tokens.push({
    hash: sha256(token),
    otpHash: sha256(`${userId}:${otp}`),
    attempts: 0,
    userId,
    type,
    expiresAt: Date.now() + ttlMs,
  });
  saveDb();
  return { token, otp };
}

function consumeToken(raw: unknown, type: StoredToken['type']): StoredUser | null {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const hash = sha256(raw.trim());
  const idx = db.tokens.findIndex(t => t.hash === hash && t.type === type && t.expiresAt > Date.now());
  if (idx === -1) return null;
  const [entry] = db.tokens.splice(idx, 1);
  saveDb();
  return db.users.find(u => u.id === entry.userId) || null;
}

function consumeOtp(email: string, rawOtp: unknown, type: 'VERIFY' | 'RESET'): StoredUser | null {
  const otp = typeof rawOtp === 'string' ? rawOtp.replace(/\D/g, '').trim() : '';
  if (!/^\d{6}$/.test(otp)) return null;
  const user = db.users.find(u => u.email === email && u.passwordHash !== 'disabled');
  if (!user) return null;

  const idx = db.tokens.findIndex(
    t => t.userId === user.id && t.type === type && t.otpHash && t.expiresAt > Date.now()
  );
  if (idx === -1) return null;
  const entry = db.tokens[idx];
  const expected = Buffer.from(entry.otpHash!, 'hex');
  const actual = Buffer.from(sha256(`${user.id}:${otp}`), 'hex');
  if (expected.length === actual.length && crypto.timingSafeEqual(expected, actual)) {
    db.tokens.splice(idx, 1);
    saveDb();
    return user;
  }

  entry.attempts = (entry.attempts || 0) + 1;
  if (entry.attempts >= 5) {
    db.tokens.splice(idx, 1);
  }
  saveDb();
  return null;
}

function parseCookies(req: Request): Record<string, string> {
  const header = req.headers.cookie;
  if (!header) return {};
  const result: Record<string, string> = {};
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

function isSecureRequest(req: Request): boolean {
  const forwardedProto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim().toLowerCase();
  if (forwardedProto === 'https') return true;
  if (req.secure) return true;
  const origin = req.headers.origin;
  if (origin && origin.startsWith('https://')) return true;
  return process.env.NODE_ENV === 'production';
}

function setRefreshCookie(req: Request, res: Response, value: string, maxAgeSec: number) {
  const attrs = isSecureRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE}=${encodeURIComponent(value)}; Path=/api/auth; Max-Age=${maxAgeSec}; ${attrs}`
  );
}

function clearRefreshCookie(req: Request, res: Response) {
  const attrs = isSecureRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.setHeader(
    'Set-Cookie',
    `${REFRESH_COOKIE}=; Path=/api/auth; Max-Age=0; ${attrs}`
  );
}

function checkSameOrigin(req: Request): boolean {
  const origin = req.headers.origin;
  if (!origin) return true; // Non-browser or same-origin navigation without Origin header
  try {
    const originHost = new URL(origin).host;
    const forwardedHost = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim();
    const host = req.headers.host;
    return originHost === host || (Boolean(forwardedHost) && originHost === forwardedHost);
  } catch {
    return false;
  }
}

function getAppBaseUrl(req: Request): string {
  const envUrl = process.env.APP_URL?.trim();
  if (envUrl && envUrl !== 'MY_APP_URL') {
    return envUrl.replace(/\/+$/, '');
  }
  const forwardedProto = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const proto = forwardedProto || req.protocol || 'http';
  const host = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.headers.host || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

async function sendAuthEmail(
  req: Request,
  user: StoredUser,
  type: 'VERIFY' | 'RESET',
  subject: string,
  ttlMs: number
): Promise<{ sent: boolean; reason?: string }> {
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    return {
      sent: false,
      reason: 'SMTP_NOT_CONFIGURED',
    };
  }
  const { token, otp } = issueAuthChallenge(user.id, type, ttlMs);
  const baseUrl = getAppBaseUrl(req);
  const param = type === 'RESET' ? 'reset' : 'verify';
  const actionUrl = `${baseUrl}/?${param}=${encodeURIComponent(token)}`;
  const isReset = type === 'RESET';
  const heading = isReset ? 'Reset your CampusCart password' : 'Verify your CampusCart email';
  const expiryLabel = isReset ? '30 minutes' : '24 hours';
  const intro = isReset
    ? `Enter this 6-digit code in CampusCart or tap the button below to reset your password. Valid for ${expiryLabel}.`
    : `Enter this 6-digit code in CampusCart or tap the button below to verify your email address. Valid for ${expiryLabel}.`;
  const buttonLabel = isReset ? 'Reset Password' : 'Verify Email';
  const safeName = escapeHtml(user.fullName);
  const safeActionUrl = escapeHtml(actionUrl);

  const transporter = nodemailer.createTransport({
    host: smtp.host,
    port: smtp.port,
    secure: smtp.port === 465,
    auth: {
      user: smtp.user,
      pass: smtp.pass,
    },
  });

  await transporter.sendMail({
    from: `"Naaz Parween (CampusCart)" <${smtp.from}>`,
    replyTo: smtp.from,
    to: user.email,
    subject: `${subject} — Code: ${otp}`,
    text: `${heading}\n\nHi ${user.fullName},\n\nYour 6-digit code: ${otp}\n\n${intro}\n\nDirect link:\n${actionUrl}\n\nIf you did not request this, you can safely ignore this email.\n\n— CampusCart`,
    html: `
      <div style="font-family:Georgia,serif;background:#fdf9f6;padding:32px 16px;color:#2b2628;">
        <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #eadcd8;border-radius:20px;padding:32px;">
          <h1 style="margin:0 0 8px;color:#6e1f35;font-size:28px;">CampusCart</h1>
          <h2 style="margin:0 0 14px;font-size:20px;color:#2b2628;">${heading}</h2>
          <p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;margin:0 0 14px;">Hi ${safeName},</p>
          <p style="font-family:Arial,sans-serif;font-size:15px;line-height:1.6;margin:0 0 18px;">${intro}</p>
          <div style="margin:0 0 22px;padding:16px;background:#fdf5f2;border:2px dashed #6e1f35;border-radius:14px;text-align:center;">
            <div style="font-family:Arial,sans-serif;font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#6e1f35;margin-bottom:6px;">Your 6-digit code</div>
            <div style="font-family:'Courier New',monospace;font-size:34px;font-weight:700;letter-spacing:0.25em;color:#2b2628;">${otp}</div>
          </div>
          <p style="margin:0 0 22px;text-align:center;">
            <a href="${safeActionUrl}" style="display:inline-block;background:#6e1f35;color:#ffffff;text-decoration:none;font-family:Arial,sans-serif;font-weight:700;padding:12px 26px;border-radius:12px;">${buttonLabel}</a>
          </p>
          <p style="font-family:Arial,sans-serif;font-size:12px;color:#6b5c60;word-break:break-all;margin:0 0 12px;">Opening on a phone? Simply copy the 6-digit code above into CampusCart, or open this link:<br />${safeActionUrl}</p>
          <hr style="border:none;border-top:1px solid #eadcd8;margin:20px 0;" />
          <p style="font-family:Arial,sans-serif;font-size:12px;color:#6b5c60;margin:0;">Sent securely from CampusCart (${escapeHtml(smtp.from)}). If you didn't request this email, please ignore it.</p>
        </div>
      </div>
    `,
  });
  return { sent: true };
}

function publicUser(u: StoredUser) {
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

function listProductsForUser(userId: number) {
  const cartSet = new Set(db.carts.filter(c => c.userId === userId).map(c => c.productId));
  const wishSet = new Set(db.wishlists.filter(w => w.userId === userId).map(w => w.productId));
  const popMap = new Map<number, number>();
  for (const c of db.carts) popMap.set(c.productId, (popMap.get(c.productId) || 0) + 1);
  for (const w of db.wishlists) popMap.set(w.productId, (popMap.get(w.productId) || 0) + 2);
  for (const o of db.orders) {
    for (const item of o.lineItems) {
      popMap.set(item.productId, (popMap.get(item.productId) || 0) + 3);
    }
  }

  return db.products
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
      sellerUpiId: p.sellerUpiId || undefined,
      images: p.images || [],
      sold: p.sold || p.quantity <= 0,
      mine: p.sellerId === userId,
      inCart: cartSet.has(p.id),
      wished: wishSet.has(p.id),
      popular: popMap.get(p.id) || ((p.id * 7) % 13),
    }));
}

function sanitizeImageDataUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value) && value.length <= 2_000_000) {
    return value;
  }
  return null;
}

function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ detail: 'Please log in to continue' });
    return;
  }
  const userId = verifyAccessToken(header.slice(7).trim());
  const user = db.users.find(u => u.id === userId);
  if (!userId || !user) {
    res.status(401).json({ detail: 'Session expired. Please log in again.' });
    return;
  }
  req.authUserId = userId;
  req.authRole = user.email.toLowerCase() === DEFAULT_SENDER_EMAIL ? 'ADMIN' : user.role;
  next();
}

function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (req.authRole !== 'ADMIN') {
    res.status(403).json({ detail: 'Admin access required' });
    return;
  }
  next();
}

const app = express();
app.set('trust proxy', 1);
app.use(
  express.json({
    limit: '8mb',
    verify: (req, _res, buf) => {
      (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
    },
  })
);

registerMarketplaceRoutes(
  app,
  {
    get commissionRate() {
      return db.commissionRate;
    },
    set commissionRate(val: number) {
      db.commissionRate = val;
    },
    sellerPayments: db.sellerPayments,
    gatewayTransactions: db.gatewayTransactions,
    processedWebhookEvents: db.processedWebhookEvents,
    save: saveDb,
  },
  requireAuth,
  requireAdmin
);

// Public config status (never returns any secret values)
app.get('/api/config/status', (_req, res) => {
  const smtp = getSmtpConfig();
  res.json({
    smtpConfigured: smtp.configured,
    upiId: getUpiId(),
  });
});

app.get('/api/upi', (_req, res) => {
  res.json({
    upiId: getUpiId(),
    merchantName: 'CampusCart',
  });
});

// Auth routes
app.post('/api/auth/register', async (req, res) => {
  try {
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : '';
    const email = cleanEmail(req.body?.email);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    const confirmPassword = typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';
    const college = typeof req.body?.college === 'string' ? req.body.college.trim() : '';
    const phone = typeof req.body?.phone === 'string' ? req.body.phone.trim() : '';

    if (fullName.length < 2 || fullName.length > 100) {
      res.status(400).json({ detail: 'Enter your full name' });
      return;
    }
    if (!isValidEmail(email)) {
      res.status(400).json({ detail: 'Enter a valid email address' });
      return;
    }
    if (password.length < 8 || password.length > 128) {
      res.status(400).json({ detail: 'Password must be at least 8 characters' });
      return;
    }
    if (password !== confirmPassword) {
      res.status(400).json({ detail: 'Passwords do not match' });
      return;
    }
    if (college.length < 2 || college.length > 150) {
      res.status(400).json({ detail: 'Enter your college name' });
      return;
    }
    if (db.users.some(u => u.email === email)) {
      res.status(409).json({ detail: 'This email is already registered' });
      return;
    }

    const smtp = getSmtpConfig();
    const user: StoredUser = {
      id: db.nextUserId++,
      fullName,
      email,
      passwordHash: hashPassword(password),
      college,
      phone: phone.slice(0, 20),
      role: 'STUDENT',
      verified: !smtp.configured, // Require verification when SMTP is configured
      createdAt: new Date().toISOString(),
    };
    db.users.push(user);
    saveDb();

    if (smtp.configured) {
      try {
        await sendAuthEmail(req, user, 'VERIFY', 'Verify your CampusCart account', 24 * 60 * 60 * 1000);
        res.status(201).json({
          message: `Account created! Enter the 6-digit code sent to ${user.email} (or tap the link in the email).`,
          needsVerification: true,
          email: user.email,
        });
        return;
      } catch (mailErr) {
        console.error('Verification email failed:', mailErr);
        user.verified = true;
        saveDb();
        res.status(201).json({
          message: 'Account created! Could not deliver the verification email right now, so you can log in directly.',
          needsVerification: false,
          email: user.email,
        });
        return;
      }
    }

    res.status(201).json({
      message: 'Account created! You can now log in.',
      needsVerification: false,
      email: user.email,
    });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ detail: 'Could not create account. Please try again.' });
  }
});

app.post('/api/auth/verify', (req, res) => {
  const email = cleanEmail(req.body?.email);
  const user = req.body?.token
    ? consumeToken(req.body.token, 'VERIFY')
    : email
      ? consumeOtp(email, req.body?.otp, 'VERIFY')
      : null;

  if (!user) {
    res.status(401).json({
      detail: 'Invalid or expired verification code/link. Please request a new code.',
    });
    return;
  }
  user.verified = true;
  saveDb();
  const accessToken = signAccessToken(user);
  const refreshToken = issueToken(user.id, 'REFRESH', 7 * 24 * 60 * 60 * 1000);
  setRefreshCookie(req, res, refreshToken, 7 * 24 * 60 * 60);
  res.json({
    message: 'Email verified! Welcome to CampusCart.',
    accessToken,
    user: publicUser(user),
  });
});

app.post('/api/auth/resend-verification', async (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (!isValidEmail(email)) {
    res.status(400).json({ detail: 'Enter a valid email address' });
    return;
  }
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    res.status(503).json({
      detail: 'Email verification is not configured yet. Please set SMTP_USER, SMTP_PASSWORD, and MAIL_FROM.',
    });
    return;
  }
  const user = db.users.find(u => u.email === email && u.passwordHash !== 'disabled');
  if (user && !user.verified) {
    try {
      await sendAuthEmail(req, user, 'VERIFY', 'Verify your CampusCart account', 24 * 60 * 60 * 1000);
    } catch (err) {
      console.error('Resend verification error:', err);
      res.status(502).json({
        detail: 'Could not send verification email. Please try again in a moment.',
      });
      return;
    }
  }
  res.json({
    message: 'If this email needs verification, a fresh 6-digit code and link have been sent.',
  });
});

app.post('/api/auth/login', (req, res) => {
  const email = cleanEmail(req.body?.email);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const user = db.users.find(u => u.email === email && u.passwordHash !== 'disabled');
  if (!user || !verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ detail: 'Incorrect email or password' });
    return;
  }
  if (!user.verified) {
    res.status(403).json({
      detail: 'Verify your email first using the 6-digit code or link sent to your inbox.',
      code: 'EMAIL_NOT_VERIFIED',
      email: user.email,
    });
    return;
  }
  const accessToken = signAccessToken(user);
  const refreshToken = issueToken(user.id, 'REFRESH', 7 * 24 * 60 * 60 * 1000);
  setRefreshCookie(req, res, refreshToken, 7 * 24 * 60 * 60);
  res.json({ accessToken, user: publicUser(user) });
});

app.post('/api/auth/refresh', (req, res) => {
  if (!checkSameOrigin(req)) {
    res.status(403).json({ detail: 'Invalid request origin' });
    return;
  }
  const cookies = parseCookies(req);
  const rawRefresh = cookies[REFRESH_COOKIE];
  const user = consumeToken(rawRefresh, 'REFRESH');
  if (!user) {
    clearRefreshCookie(req, res);
    res.status(401).json({ detail: 'Please log in again' });
    return;
  }
  const accessToken = signAccessToken(user);
  const nextRefresh = issueToken(user.id, 'REFRESH', 7 * 24 * 60 * 60 * 1000);
  setRefreshCookie(req, res, nextRefresh, 7 * 24 * 60 * 60);
  res.json({ accessToken, user: publicUser(user) });
});

app.post('/api/auth/logout', (req, res) => {
  if (!checkSameOrigin(req)) {
    res.status(403).json({ detail: 'Invalid request origin' });
    return;
  }
  const cookies = parseCookies(req);
  const rawRefresh = cookies[REFRESH_COOKIE];
  if (rawRefresh) {
    const hash = sha256(rawRefresh);
    db.tokens = db.tokens.filter(t => t.hash !== hash);
    saveDb();
  }
  clearRefreshCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/forgot', async (req, res) => {
  const email = cleanEmail(req.body?.email);
  if (!isValidEmail(email)) {
    res.status(400).json({ detail: 'Enter a valid email address' });
    return;
  }
  const smtp = getSmtpConfig();
  if (!smtp.configured) {
    res.status(503).json({
      detail: 'Email reset is not configured yet. Please set SMTP_USER, SMTP_PASSWORD, and MAIL_FROM in your server secrets / Netlify environment variables.',
    });
    return;
  }
  const user = db.users.find(u => u.email === email && u.passwordHash !== 'disabled');
  if (user) {
    try {
      await sendAuthEmail(req, user, 'RESET', 'Reset your CampusCart password', 30 * 60 * 1000);
    } catch (err) {
      console.error('Password reset email error:', err);
      res.status(502).json({
        detail: 'Could not send reset email. Please verify your Gmail SMTP_USER and App Password (SMTP_PASSWORD) settings.',
      });
      return;
    }
  }
  res.json({
    message: 'If this email is registered, a 6-digit reset code and link have been sent from CampusCart.',
    email,
  });
});

app.post('/api/auth/reset', (req, res) => {
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ detail: 'Password must be at least 8 characters' });
    return;
  }
  const email = cleanEmail(req.body?.email);
  const user = req.body?.token
    ? consumeToken(req.body.token, 'RESET')
    : email
      ? consumeOtp(email, req.body?.otp, 'RESET')
      : null;

  if (!user) {
    res.status(401).json({ detail: 'Invalid or expired reset code/link. Please request a new one.' });
    return;
  }
  user.passwordHash = hashPassword(password);
  user.verified = true;
  db.tokens = db.tokens.filter(t => !(t.userId === user.id && (t.type === 'REFRESH' || t.type === 'VERIFY')));
  saveDb();
  res.json({ message: 'Password changed! Log in with your new password.', email: user.email });
});

// Authenticated routes
app.get('/api/me', requireAuth, (req: AuthRequest, res) => {
  const user = db.users.find(u => u.id === req.authUserId);
  if (!user) {
    res.status(404).json({ detail: 'User not found' });
    return;
  }
  res.json(publicUser(user));
});

app.get('/api/products', requireAuth, (req: AuthRequest, res) => {
  res.json(listProductsForUser(req.authUserId!));
});

app.post('/api/products', requireAuth, (req: AuthRequest, res) => {
  const user = db.users.find(u => u.id === req.authUserId)!;
  const b = req.body || {};
  const name = typeof b.name === 'string' ? b.name.trim() : '';
  const description = typeof b.description === 'string' ? b.description.trim() : '';
  const category = typeof b.category === 'string' ? b.category.trim() : '';
  const sub = typeof b.sub === 'string' ? b.sub.trim() : '';
  const condition = typeof b.condition === 'string' ? b.condition.trim() : 'Good';
  const college = typeof b.college === 'string' ? b.college.trim() : user.college;
  const contact = typeof b.contact === 'string' && b.contact.trim() ? b.contact.trim().slice(0, 100) : null;
  const rawSellerUpi = typeof b.sellerUpiId === 'string' ? b.sellerUpiId.trim().slice(0, 100) : '';
  if (rawSellerUpi && !isValidUpiId(rawSellerUpi)) {
    res.status(400).json({ detail: 'Enter a valid Seller UPI ID (e.g. name@paytm)' });
    return;
  }
  const price = Math.round(Number(b.price));
  const original = b.original ? Math.round(Number(b.original)) : null;
  const quantity = Math.max(1, Math.round(Number(b.quantity) || 1));
  const images = Array.isArray(b.images)
    ? b.images.map(sanitizeImageDataUrl).filter((x: string | null): x is string => Boolean(x)).slice(0, 4)
    : [];

  if (!name || name.length > 120) {
    res.status(400).json({ detail: 'Enter a valid product name' });
    return;
  }
  if (!description || description.length > 1000) {
    res.status(400).json({ detail: 'Enter a product description' });
    return;
  }
  if (!Number.isFinite(price) || price <= 0) {
    res.status(400).json({ detail: 'Selling price must be greater than 0' });
    return;
  }

  const rawSeller = typeof b.seller === 'string' && b.seller.trim() ? b.seller.trim().slice(0, 80) : '';
  db.products.push({
    id: db.nextProductId++,
    sellerId: user.id,
    seller: rawSeller || user.fullName,
    name,
    description,
    category: category || 'Gifts & Others',
    sub,
    price,
    original: original && original > 0 ? original : null,
    condition,
    quantity,
    college,
    contact,
    ...(rawSellerUpi ? { sellerUpiId: rawSellerUpi } : {}),
    images,
    sold: Boolean(b.sold),
    active: true,
    createdAt: new Date().toISOString(),
  });
  saveDb();
  res.json(listProductsForUser(user.id));
});

app.put('/api/products/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const product = db.products.find(p => p.id === id && p.active && p.sellerId === req.authUserId);
  if (!product) {
    res.status(404).json({ detail: 'Listing not found' });
    return;
  }
  const b = req.body || {};
  if (typeof b.name !== 'string') {
    product.sold = Boolean(b.sold);
    if (!product.sold) product.quantity = Math.max(product.quantity, 1);
  } else {
    const price = Math.round(Number(b.price));
    if (!Number.isFinite(price) || price <= 0) {
      res.status(400).json({ detail: 'Selling price must be greater than 0' });
      return;
    }
    product.name = b.name.trim().slice(0, 120);
    if (typeof b.seller === 'string' && b.seller.trim().length >= 2) {
      product.seller = b.seller.trim().slice(0, 80);
    }
    product.description = typeof b.description === 'string' ? b.description.trim().slice(0, 1000) : product.description;
    product.category = typeof b.category === 'string' ? b.category.trim() : product.category;
    product.sub = typeof b.sub === 'string' ? b.sub.trim() : product.sub;
    product.price = price;
    product.original = b.original && Number(b.original) > 0 ? Math.round(Number(b.original)) : null;
    product.condition = typeof b.condition === 'string' ? b.condition.trim() : product.condition;
    product.quantity = Math.max(1, Math.round(Number(b.quantity) || 1));
    product.college = typeof b.college === 'string' ? b.college.trim() : product.college;
    product.contact = typeof b.contact === 'string' && b.contact.trim() ? b.contact.trim().slice(0, 100) : null;
    if (typeof b.sellerUpiId === 'string') {
      const nextUpi = b.sellerUpiId.trim().slice(0, 100);
      if (nextUpi && !isValidUpiId(nextUpi)) {
        res.status(400).json({ detail: 'Enter a valid Seller UPI ID (e.g. name@paytm)' });
        return;
      }
      product.sellerUpiId = nextUpi || undefined;
    }
    product.sold = Boolean(b.sold);
    if (Array.isArray(b.images)) {
      product.images = b.images.map(sanitizeImageDataUrl).filter((x: string | null): x is string => Boolean(x)).slice(0, 4);
    }
  }
  saveDb();
  res.json(listProductsForUser(req.authUserId!));
});

app.delete('/api/products/:id', requireAuth, (req: AuthRequest, res) => {
  const id = Number(req.params.id);
  const product = db.products.find(p => p.id === id && p.active && p.sellerId === req.authUserId);
  if (!product) {
    res.status(404).json({ detail: 'Listing not found' });
    return;
  }
  product.active = false;
  saveDb();
  res.json(listProductsForUser(req.authUserId!));
});

app.post('/api/:kind(cart|wish)/:id', requireAuth, (req: AuthRequest, res) => {
  const kind = req.params.kind;
  const productId = Number(req.params.id);
  const product = db.products.find(p => p.id === productId && p.active);
  if (!product) {
    res.json(listProductsForUser(req.authUserId!));
    return;
  }
  const list = kind === 'cart' ? db.carts : db.wishlists;
  if (!list.some(x => x.userId === req.authUserId && x.productId === productId)) {
    list.push({ userId: req.authUserId!, productId });
    saveDb();
  }
  res.json(listProductsForUser(req.authUserId!));
});

app.delete('/api/:kind(cart|wish)/:id', requireAuth, (req: AuthRequest, res) => {
  const kind = req.params.kind;
  const productId = Number(req.params.id);
  if (kind === 'cart') {
    db.carts = db.carts.filter(x => !(x.userId === req.authUserId && x.productId === productId));
  } else {
    db.wishlists = db.wishlists.filter(x => !(x.userId === req.authUserId && x.productId === productId));
  }
  saveDb();
  res.json(listProductsForUser(req.authUserId!));
});

app.get('/api/orders', requireAuth, (req: AuthRequest, res) => {
  const orders = db.orders
    .filter(o => o.userId === req.authUserId)
    .sort((a, b) => b.id - a.id)
    .map(o => ({
      ...o,
      items: o.lineItems.map(i => (i.quantity > 1 ? `${i.name} × ${i.quantity}` : i.name)).join(', '),
    }));
  res.json(orders);
});

app.post('/api/orders', requireAuth, (req: AuthRequest, res) => {
  const userId = req.authUserId!;
  const b = req.body || {};
  const method: PaymentMethod = b.method === 'UPI' || b.method === 'PAYTM' ? b.method : b.method === 'COD' ? 'COD' : 'COD';
  if (!['COD', 'UPI', 'PAYTM'].includes(b.method)) {
    res.status(400).json({ detail: 'Choose Cash on Delivery, UPI, or Paytm' });
    return;
  }

  const utr = typeof b.utr === 'string' ? b.utr.trim() : '';
  const commissionUtr = typeof b.commissionUtr === 'string' ? b.commissionUtr.trim() : '';
  const upiId = getUpiId();
  const isUtrUsed = (val: string) =>
    Boolean(val) && db.orders.some(o => (o.utr && o.utr === val) || (o.commissionUtr && o.commissionUtr === val));

  let formattedAddress = typeof b.address === 'string' ? b.address.trim() : '';
  let deliveryAddress: StoredDeliveryAddress | undefined;
  if (b.deliveryAddress && typeof b.deliveryAddress === 'object') {
    const a = b.deliveryAddress;
    const fullName = typeof a.fullName === 'string' ? a.fullName.trim() : '';
    const phone = typeof a.phone === 'string' ? a.phone.replace(/\D/g, '').slice(0, 10) : '';
    const pincode = typeof a.pincode === 'string' ? a.pincode.replace(/\D/g, '').slice(0, 6) : '';
    const houseNo = typeof a.houseNo === 'string' ? a.houseNo.trim() : '';
    const area = typeof a.area === 'string' ? a.area.trim() : '';
    const city = typeof a.city === 'string' ? a.city.trim() : '';
    const state = typeof a.state === 'string' ? a.state.trim() : '';
    const type: 'Hostel' | 'Home' | 'Campus' = a.type === 'Home' || a.type === 'Campus' ? a.type : 'Hostel';

    if (fullName.length < 2) {
      res.status(400).json({ detail: 'Enter recipient full name' });
      return;
    }
    if (phone.length !== 10) {
      res.status(400).json({ detail: 'Enter a valid 10-digit mobile number' });
      return;
    }
    if (pincode.length !== 6) {
      res.status(400).json({ detail: 'Enter a valid 6-digit pincode' });
      return;
    }
    if (houseNo.length < 2 || area.length < 2 || city.length < 2 || state.length < 2) {
      res.status(400).json({ detail: 'Please complete all delivery address fields' });
      return;
    }
    deliveryAddress = { fullName, phone, pincode, houseNo, area, city, state, type };
    formattedAddress = `${fullName} (${phone}) — ${houseNo}, ${area}, ${city}, ${state} - ${pincode} [${type}]`;
  }

  if (formattedAddress.length < 5 || formattedAddress.length > 500) {
    res.status(400).json({ detail: 'Enter your complete delivery address' });
    return;
  }

  const productId = b.productId ? Number(b.productId) : null;
  const qtyMap = new Map<number, number>();
  if (b.quantities && typeof b.quantities === 'object') {
    for (const [k, v] of Object.entries(b.quantities as Record<string, unknown>)) {
      const pid = Number(k);
      const q = Math.max(1, Math.round(Number(v) || 1));
      if (Number.isInteger(pid) && pid > 0) qtyMap.set(pid, q);
    }
  }

  const candidates = productId
    ? db.products.filter(p => p.id === productId && p.active && !p.sold && p.quantity > 0)
    : db.carts
        .filter(c => c.userId === userId)
        .map(c => db.products.find(p => p.id === c.productId && p.active && !p.sold && p.quantity > 0))
        .filter((p): p is StoredProduct => Boolean(p));

  if (candidates.length === 0) {
    res.status(400).json({ detail: 'This item is no longer available' });
    return;
  }

  const lineItems: StoredOrderItem[] = [];
  for (const p of candidates) {
    const requested = qtyMap.get(p.id) || (productId && Number(b.quantity) > 0 ? Math.round(Number(b.quantity)) : 1);
    const qty = Math.min(Math.max(1, requested), p.quantity);
    const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    lineItems.push({
      productId: p.id,
      name: p.name,
      price: p.price,
      quantity: qty,
      image: p.images?.[0] || (p.seller === 'Demo data' ? `/products/${slug}.jpg` : undefined),
    });
  }

  const total = lineItems.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const split = calculateCommissionSplit(total, db.commissionRate);
  const uniqueSellerUpis = Array.from(
    new Set(candidates.map(p => (p.sellerUpiId || '').trim()).filter(Boolean))
  );
  const sellerUpiId = uniqueSellerUpis.length === 1 && isValidUpiId(uniqueSellerUpis[0]) ? uniqueSellerUpis[0] : '';
  const isSplitUpi =
    Boolean(sellerUpiId) &&
    sellerUpiId.toLowerCase() !== upiId.toLowerCase() &&
    split.commissionAmount > 0;

  if (isSplitUpi && method === 'COD') {
    if (!/^\d{12}$/.test(commissionUtr)) {
      res.status(400).json({
        detail: `Mandatory: Pay CampusCart ${split.commissionRate}% commission (₹${split.commissionAmount}) to ${upiId} and enter the 12-digit UTR number`,
      });
      return;
    }
    if (isUtrUsed(commissionUtr)) {
      res.status(400).json({ detail: 'This 12-digit Commission UTR number has already been used' });
      return;
    }
  }

  if (method === 'UPI' || method === 'PAYTM') {
    if (!/^\d{12}$/.test(utr)) {
      res.status(400).json({
        detail: isSplitUpi
          ? `Complete Step 1 (seller ${method} payment) and enter the 12-digit UTR number`
          : `Complete the ${method} payment and enter the 12-digit UTR number`,
      });
      return;
    }
    if (isUtrUsed(utr)) {
      res.status(400).json({ detail: 'This 12-digit UTR number has already been used' });
      return;
    }
    if (isSplitUpi) {
      if (!/^\d{12}$/.test(commissionUtr)) {
        res.status(400).json({
          detail: `Complete Step 2 (CampusCart ${split.commissionRate}% commission payment) and enter the 12-digit UTR number`,
        });
        return;
      }
      if (commissionUtr === utr) {
        res.status(400).json({ detail: 'Seller UTR and Commission UTR must be different transactions' });
        return;
      }
      if (isUtrUsed(commissionUtr)) {
        res.status(400).json({ detail: 'This 12-digit Commission UTR number has already been used' });
        return;
      }
    }
  }

  const status = method === 'COD' ? 'PLACED' : 'PAYMENT_SUBMITTED';

  // Decrement stock & clear from cart
  for (const item of lineItems) {
    const product = db.products.find(p => p.id === item.productId);
    if (product) {
      product.quantity = Math.max(0, product.quantity - item.quantity);
      if (product.quantity === 0) product.sold = true;
    }
    db.carts = db.carts.filter(c => !(c.userId === userId && c.productId === item.productId));
  }

  const order: StoredOrder = {
    id: db.nextOrderId++,
    userId,
    total,
    method,
    status,
    address: formattedAddress,
    deliveryAddress,
    utr: method === 'COD' ? null : utr,
    upiId: method === 'COD' && !isSplitUpi ? null : upiId,
    sellerUpiId: sellerUpiId || null,
    commissionRate: split.commissionRate,
    commissionAmount: split.commissionAmount,
    commissionUtr: !isSplitUpi ? null : commissionUtr,
    sellerAmount: split.sellerAmount,
    lineItems,
    createdAt: new Date().toISOString(),
  };
  db.orders.push(order);
  saveDb();

  res.status(201).json({
    ...order,
    items: order.lineItems.map(i => (i.quantity > 1 ? `${i.name} × ${i.quantity}` : i.name)).join(', '),
  });
});

// Ensure API errors always return JSON instead of HTML error pages
app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('API error:', err);
  if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.parse.failed') {
    res.status(400).json({ detail: 'Invalid request format' });
    return;
  }
  res.status(500).json({ detail: 'Something went wrong on the server. Please try again.' });
});

async function start() {
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ detail: 'API endpoint not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const smtp = getSmtpConfig();
    console.log(`CampusCart server running on http://localhost:${PORT}`);
    console.log(`UPI ID configured: ${getUpiId()}`);
    console.log(`SMTP email reset configured: ${smtp.configured ? 'YES (' + smtp.from + ')' : 'NO (set SMTP_USER, SMTP_PASSWORD, MAIL_FROM)'}`);
  });
}

start().catch(err => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
