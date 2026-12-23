import crypto from 'node:crypto';
import type { Request, Response, NextFunction, Express } from 'express';

export type MarketplaceRole = 'STUDENT' | 'SELLER' | 'ADMIN';
export type SellerApprovalStatus = 'PENDING' | 'APPROVED' | 'SUSPENDED';
export type OnboardingStatus = 'NOT_STARTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
export type PaymentGatewayType = 'paytm' | 'cashfree';
export type SettlementStatus = 'PENDING' | 'PROCESSING' | 'SETTLED' | 'FAILED' | 'REFUNDED';
export type GatewayPaymentStatus = 'PENDING' | 'SUCCESS' | 'FAILED' | 'REFUNDED';

export interface MarketplaceOrderSplit {
  grossAmount: number;
  commissionRate: number;
  commissionAmount: number;
  sellerAmount: number;
}

export interface EncryptedPaymentRecord {
  sellerId: string;
  payoutMethod: 'UPI' | 'BANK' | 'BOTH';
  encryptedUpiId?: string;
  maskedUpiId: string;
  accountHolder?: string;
  bankName?: string;
  encryptedAccountNumber?: string;
  accountNumberLast4: string;
  ifscCode?: string;
  gatewayVendorId?: string;
  verificationStatus: OnboardingStatus;
  updatedAt: string;
}

export interface GatewayTransactionLog {
  id: string;
  idempotencyKey: string;
  gateway: PaymentGatewayType;
  gatewayOrderId: string;
  gatewayPaymentId?: string;
  orderNumber: string;
  sellerId: string;
  buyerId: string;
  amount: number;
  commissionRate: number;
  commissionAmount: number;
  sellerAmount: number;
  paymentStatus: GatewayPaymentStatus;
  settlementStatus: SettlementStatus;
  rawEventType?: string;
  createdAt: string;
  updatedAt: string;
}

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
  authUserId?: number;
  authRole?: string;
}

const EPHEMERAL_ENC_KEY = crypto.randomBytes(32);
// Standard Paytm checksum IV specified by Paytm PG checksum docs
const PAYTM_IV = '@@@@&&&&####$$$$';

function getEncryptionKey(): Buffer {
  const configured = process.env.PAYMENT_ENCRYPTION_KEY?.trim();
  if (configured) {
    if (/^[0-9a-fA-F]{64}$/.test(configured)) {
      return Buffer.from(configured, 'hex');
    }
    return crypto.createHash('sha256').update(configured, 'utf8').digest();
  }
  return EPHEMERAL_ENC_KEY;
}

/**
 * Encrypts sensitive payment fields (UPI ID, bank account number) using AES-256-GCM.
 * Never store UPI PINs, OTPs, or banking passwords.
 */
export function encryptSensitiveField(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${authTag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptSensitiveField(ciphertext: string): string | null {
  try {
    const parts = ciphertext.split(':');
    if (parts.length !== 3) return null;
    const [ivB64, tagB64, dataB64] = parts;
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      getEncryptionKey(),
      Buffer.from(ivB64, 'base64')
    );
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function isValidUpiId(upi: string): boolean {
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z][a-zA-Z0-9]{1,32}$/.test(upi.trim());
}

export function maskUpiId(upi: string): string {
  const trimmed = upi.trim();
  const [handle, provider] = trimmed.split('@');
  if (!handle || !provider) return '';
  if (handle.length <= 3) return `${handle[0]}***@${provider}`;
  return `${handle.slice(0, 2)}***${handle.slice(-1)}@${provider}`;
}

export function isValidBankAccount(accountNumber: string): boolean {
  return /^\d{9,18}$/.test(accountNumber.replace(/\s+/g, ''));
}

export function isValidIfsc(ifsc: string): boolean {
  return /^[A-Z]{4}0[A-Z0-9]{6}$/.test(ifsc.trim().toUpperCase());
}

export function calculateCommissionSplit(grossAmount: number, commissionRate: number): MarketplaceOrderSplit {
  const safeGross = Math.max(0, Math.round(Number(grossAmount) || 0));
  const safeRate = Math.min(50, Math.max(0, Number(commissionRate) || 0));
  const commissionAmount = Math.round((safeGross * safeRate) / 100);
  const sellerAmount = Math.max(0, safeGross - commissionAmount);
  return {
    grossAmount: safeGross,
    commissionRate: safeRate,
    commissionAmount,
    sellerAmount,
  };
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Generates Paytm official AES-128-CBC / AES-256-CBC checksum signature (SHA-256 + 4-char salt).
 */
export function generatePaytmSignature(payloadString: string, merchantKey: string): string {
  const salt = crypto.randomBytes(3).toString('base64').slice(0, 4);
  const hash = crypto.createHash('sha256').update(`${payloadString}|${salt}`, 'utf8').digest('hex');
  const finalStr = `${hash}${salt}`;
  const keyBuf = Buffer.from(merchantKey, 'utf8');
  const cipherAlgo = keyBuf.length === 16 ? 'aes-128-cbc' : keyBuf.length === 24 ? 'aes-192-cbc' : 'aes-256-cbc';
  const normalizedKey =
    keyBuf.length === 16 || keyBuf.length === 24 || keyBuf.length === 32
      ? keyBuf
      : crypto.createHash('sha256').update(merchantKey, 'utf8').digest();
  const cipher = crypto.createCipheriv(cipherAlgo, normalizedKey, Buffer.from(PAYTM_IV, 'utf8'));
  let encrypted = cipher.update(finalStr, 'utf8', 'base64');
  encrypted += cipher.final('base64');
  return encrypted;
}

/**
 * Verifies Paytm callback / webhook CHECKSUMHASH server-side.
 */
export function verifyPaytmSignature(payloadString: string, merchantKey: string, checksum: string): boolean {
  if (!payloadString || !merchantKey || !checksum) return false;
  try {
    const keyBuf = Buffer.from(merchantKey, 'utf8');
    const cipherAlgo = keyBuf.length === 16 ? 'aes-128-cbc' : keyBuf.length === 24 ? 'aes-192-cbc' : 'aes-256-cbc';
    const normalizedKey =
      keyBuf.length === 16 || keyBuf.length === 24 || keyBuf.length === 32
        ? keyBuf
        : crypto.createHash('sha256').update(merchantKey, 'utf8').digest();
    const decipher = crypto.createDecipheriv(cipherAlgo, normalizedKey, Buffer.from(PAYTM_IV, 'utf8'));
    let decrypted = decipher.update(checksum.trim(), 'base64', 'utf8');
    decrypted += decipher.final('utf8');
    if (decrypted.length < 5) return false;
    const salt = decrypted.slice(-4);
    const expectedHash = crypto.createHash('sha256').update(`${payloadString}|${salt}`, 'utf8').digest('hex');
    const receivedHash = decrypted.slice(0, -4);
    return timingSafeEqualStr(expectedHash, receivedHash);
  } catch {
    return false;
  }
}

export function verifyCashfreeWebhookSignature(
  rawBody: Buffer,
  timestamp: string,
  signature: string,
  webhookSecret: string
): boolean {
  if (!rawBody || !timestamp || !signature || !webhookSecret) return false;
  const signedPayload = Buffer.concat([Buffer.from(timestamp, 'utf8'), rawBody]);
  const expected = crypto.createHmac('sha256', webhookSecret).update(signedPayload).digest('base64');
  return timingSafeEqualStr(expected, signature.trim());
}

export function getGatewayConfig() {
  const preferred = (process.env.PAYMENT_GATEWAY || 'paytm').trim().toLowerCase();
  const paytmMid = process.env.PAYTM_MID?.trim() || '';
  const paytmMerchantKey = process.env.PAYTM_MERCHANT_KEY?.trim() || '';
  const paytmEnv = (process.env.PAYTM_ENV || 'staging').trim().toLowerCase() === 'production'
    ? 'production'
    : 'staging';
  const paytmWebsite = process.env.PAYTM_WEBSITE?.trim() || (paytmEnv === 'production' ? 'DEFAULT' : 'WEBSTAGING');
  const paytmCallbackUrl = process.env.PAYTM_CALLBACK_URL?.trim() || '';

  const cashfreeAppId = process.env.CASHFREE_APP_ID?.trim() || '';
  const cashfreeSecretKey = process.env.CASHFREE_SECRET_KEY?.trim() || '';
  const cashfreeWebhookSecret = process.env.CASHFREE_WEBHOOK_SECRET?.trim() || '';
  const cashfreeEnv = (process.env.CASHFREE_ENV || 'sandbox').trim().toLowerCase() === 'production'
    ? 'production'
    : 'sandbox';

  const paytmReady = Boolean(paytmMid && paytmMerchantKey);
  const cashfreeReady = Boolean(cashfreeAppId && cashfreeSecretKey);

  let activeGateway: PaymentGatewayType | null = null;
  if (preferred === 'cashfree' && cashfreeReady) activeGateway = 'cashfree';
  else if (paytmReady) activeGateway = 'paytm';
  else if (cashfreeReady) activeGateway = 'cashfree';

  return {
    activeGateway,
    paytmReady,
    paytmMid,
    paytmMerchantKey,
    paytmEnv,
    paytmWebsite,
    paytmCallbackUrl,
    cashfreeReady,
    cashfreeAppId,
    cashfreeSecretKey,
    cashfreeWebhookSecret,
    cashfreeEnv,
    defaultCommissionRate: Math.min(50, Math.max(0, Number(process.env.DEFAULT_COMMISSION_RATE || 2))),
    encryptionKeyConfigured: Boolean(process.env.PAYMENT_ENCRYPTION_KEY?.trim()),
  };
}

interface MarketplaceStateStore {
  commissionRate: number;
  sellerPayments: Record<string, EncryptedPaymentRecord>;
  gatewayTransactions: GatewayTransactionLog[];
  processedWebhookEvents: string[];
  save: () => void;
}

export function registerMarketplaceRoutes(
  app: Express,
  store: MarketplaceStateStore,
  requireAuth: (req: RawBodyRequest, res: Response, next: NextFunction) => void,
  requireAdmin: (req: RawBodyRequest, res: Response, next: NextFunction) => void
) {
  // Public marketplace config (never exposes secrets)
  app.get('/api/marketplace/config', (_req, res) => {
    const gw = getGatewayConfig();
    res.json({
      commissionRate: store.commissionRate ?? gw.defaultCommissionRate,
      gatewayConfigured: Boolean(gw.activeGateway),
      activeGateway: gw.activeGateway,
      paytmReady: gw.paytmReady,
      paytmEnv: gw.paytmEnv,
      cashfreeReady: gw.cashfreeReady,
      cashfreeEnv: gw.cashfreeEnv,
      encryptionKeyConfigured: gw.encryptionKeyConfigured,
    });
  });

  // Commission preview endpoint
  app.post('/api/marketplace/commission/preview', (req, res) => {
    const amount = Number(req.body?.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000) {
      res.status(400).json({ detail: 'Enter a valid product price between ₹1 and ₹10,00,000' });
      return;
    }
    res.json(calculateCommissionSplit(amount, store.commissionRate));
  });

  // Seller Payment Account setup (AES-256-GCM encryption + strict validation)
  app.post('/api/seller/payment-account', requireAuth, (req: RawBodyRequest, res) => {
    const b = req.body || {};
    const sellerKey = String(req.authUserId || '');
    if (!sellerKey) {
      res.status(401).json({ detail: 'Authentication required' });
      return;
    }
    if (b.upiPin || b.pin || b.otp || b.bankPassword || b.password) {
      res.status(400).json({ detail: 'Never send UPI PIN, OTP, or banking passwords.' });
      return;
    }

    const payoutMethod: 'UPI' | 'BANK' | 'BOTH' =
      b.payoutMethod === 'BANK' || b.payoutMethod === 'BOTH' ? b.payoutMethod : 'UPI';
    const rawUpi = typeof b.upiId === 'string' ? b.upiId.trim() : '';
    const rawAcc = typeof b.accountNumber === 'string' ? b.accountNumber.replace(/\s+/g, '') : '';
    const rawIfsc = typeof b.ifscCode === 'string' ? b.ifscCode.trim().toUpperCase() : '';
    const accountHolder = typeof b.accountHolder === 'string' ? b.accountHolder.trim().slice(0, 100) : '';
    const bankName = typeof b.bankName === 'string' ? b.bankName.trim().slice(0, 100) : '';

    if ((payoutMethod === 'UPI' || payoutMethod === 'BOTH') && !isValidUpiId(rawUpi)) {
      res.status(400).json({ detail: 'Enter a valid Paytm / UPI ID (e.g. 9876543210@paytm)' });
      return;
    }
    if (payoutMethod === 'BANK' || payoutMethod === 'BOTH') {
      if (!isValidBankAccount(rawAcc)) {
        res.status(400).json({ detail: 'Enter a valid 9–18 digit bank account number' });
        return;
      }
      if (!isValidIfsc(rawIfsc)) {
        res.status(400).json({ detail: 'Enter a valid 11-character IFSC code (e.g. PYTM0123456)' });
        return;
      }
      if (accountHolder.length < 2) {
        res.status(400).json({ detail: 'Enter the bank account holder name' });
        return;
      }
    }

    const record: EncryptedPaymentRecord = {
      sellerId: sellerKey,
      payoutMethod,
      encryptedUpiId: rawUpi ? encryptSensitiveField(rawUpi) : undefined,
      maskedUpiId: rawUpi ? maskUpiId(rawUpi) : '',
      accountHolder: accountHolder || undefined,
      bankName: bankName || undefined,
      encryptedAccountNumber: rawAcc ? encryptSensitiveField(rawAcc) : undefined,
      accountNumberLast4: rawAcc ? rawAcc.slice(-4) : '',
      ifscCode: rawIfsc || undefined,
      gatewayVendorId: typeof b.gatewayVendorId === 'string' ? b.gatewayVendorId.trim().slice(0, 80) : undefined,
      verificationStatus: 'PENDING',
      updatedAt: new Date().toISOString(),
    };

    store.sellerPayments[sellerKey] = record;
    store.save();

    res.json({
      sellerId: record.sellerId,
      payoutMethod: record.payoutMethod,
      maskedUpiId: record.maskedUpiId,
      accountNumberLast4: record.accountNumberLast4,
      ifscCode: record.ifscCode || '',
      accountHolder: record.accountHolder || '',
      bankName: record.bankName || '',
      verificationStatus: record.verificationStatus,
      updatedAt: record.updatedAt,
    });
  });

  // Real Paytm Payment Gateway Order Creation (NO fake/dummy success)
  app.post('/api/payments/create-order', requireAuth, async (req: RawBodyRequest, res) => {
    const gw = getGatewayConfig();
    if (!gw.activeGateway) {
      res.status(503).json({
        code: 'GATEWAY_NOT_CONFIGURED',
        detail:
          'Paytm Payment Gateway is not configured on the server yet. Add PAYTM_MID and PAYTM_MERCHANT_KEY in your environment variables, or use Paytm UPI QR + 12-digit UTR / Cash on Delivery.',
      });
      return;
    }

    const b = req.body || {};
    const orderNumber = typeof b.orderNumber === 'string' ? b.orderNumber.trim().slice(0, 40) : '';
    const sellerId = typeof b.sellerId === 'string' ? b.sellerId.trim().slice(0, 128) : '';
    const buyerId = String(req.authUserId || b.buyerId || '');
    const idempotencyKey = typeof b.idempotencyKey === 'string' ? b.idempotencyKey.trim().slice(0, 80) : '';
    const amount = Math.round(Number(b.amount) || 0);
    const sellerVendorId = typeof b.gatewayVendorId === 'string' ? b.gatewayVendorId.trim() : '';

    if (!orderNumber || !idempotencyKey || amount <= 0 || amount > 1_000_000) {
      res.status(400).json({ detail: 'Valid orderNumber, idempotencyKey, and amount are required.' });
      return;
    }

    // Duplicate order / payment prevention
    const existing = store.gatewayTransactions.find(t => t.idempotencyKey === idempotencyKey);
    if (existing) {
      res.json({
        duplicatePrevented: true,
        gateway: existing.gateway,
        gatewayOrderId: existing.gatewayOrderId,
        split: {
          grossAmount: existing.amount,
          commissionRate: existing.commissionRate,
          commissionAmount: existing.commissionAmount,
          sellerAmount: existing.sellerAmount,
        },
        paymentStatus: existing.paymentStatus,
      });
      return;
    }

    const split = calculateCommissionSplit(amount, store.commissionRate);

    try {
      if (gw.activeGateway === 'paytm') {
        const host = gw.paytmEnv === 'production' ? 'https://securegw.paytm.in' : 'https://securegw-stage.paytm.in';
        const baseUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
        const callbackUrl = gw.paytmCallbackUrl || `${baseUrl}/api/payments/webhook/paytm`;

        const paytmBody: Record<string, unknown> = {
          requestType: 'Payment',
          mid: gw.paytmMid,
          websiteName: gw.paytmWebsite,
          orderId: orderNumber,
          callbackUrl,
          txnAmount: {
            value: split.grossAmount.toFixed(2),
            currency: 'INR',
          },
          userInfo: {
            custId: buyerId || `CUST_${orderNumber}`,
            mobile: typeof b.customerPhone === 'string' ? b.customerPhone.replace(/\D/g, '').slice(-10) : undefined,
            email: typeof b.customerEmail === 'string' ? b.customerEmail.trim() : undefined,
          },
        };

        const signature = generatePaytmSignature(JSON.stringify(paytmBody), gw.paytmMerchantKey);
        const upstream = await fetch(
          `${host}/theia/api/v1/initiateTransaction?mid=${encodeURIComponent(gw.paytmMid)}&orderId=${encodeURIComponent(orderNumber)}`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              body: paytmBody,
              head: { signature },
            }),
          }
        );
        const data = (await upstream.json()) as {
          body?: { txnToken?: string; resultInfo?: { resultStatus?: string; resultMsg?: string } };
        };
        const txnToken = data?.body?.txnToken;
        if (!upstream.ok || !txnToken) {
          res.status(502).json({
            detail:
              data?.body?.resultInfo?.resultMsg ||
              'Paytm order initiation failed. Check PAYTM_MID, PAYTM_MERCHANT_KEY, and PAYTM_ENV.',
          });
          return;
        }

        const now = new Date().toISOString();
        const tx: GatewayTransactionLog = {
          id: `tx_${crypto.randomBytes(6).toString('hex')}`,
          idempotencyKey,
          gateway: 'paytm',
          gatewayOrderId: orderNumber,
          orderNumber,
          sellerId,
          buyerId,
          amount: split.grossAmount,
          commissionRate: split.commissionRate,
          commissionAmount: split.commissionAmount,
          sellerAmount: split.sellerAmount,
          paymentStatus: 'PENDING',
          settlementStatus: 'PENDING',
          createdAt: now,
          updatedAt: now,
        };
        store.gatewayTransactions.push(tx);
        store.save();

        res.status(201).json({
          gateway: 'paytm',
          gatewayOrderId: orderNumber,
          mid: gw.paytmMid,
          txnToken,
          environment: gw.paytmEnv,
          checkoutHost: host,
          split,
          paymentStatus: 'PENDING',
        });
        return;
      }

      // Optional Cashfree Easy Split fallback
      const cfBase =
        gw.cashfreeEnv === 'production'
          ? 'https://api.cashfree.com/pg/orders'
          : 'https://sandbox.cashfree.com/pg/orders';
      const cfPayload: Record<string, unknown> = {
        order_id: orderNumber,
        order_amount: split.grossAmount,
        order_currency: 'INR',
        customer_details: {
          customer_id: buyerId || `cust_${orderNumber}`,
          customer_phone: typeof b.customerPhone === 'string' && b.customerPhone.length >= 10
            ? b.customerPhone.replace(/\D/g, '').slice(-10)
            : '9999999999',
          customer_email: typeof b.customerEmail === 'string' ? b.customerEmail.trim() : undefined,
        },
        order_note: `CampusCart multi-vendor order ${orderNumber}`,
      };
      if (sellerVendorId) {
        cfPayload.order_splits = [{ vendor_id: sellerVendorId, amount: split.sellerAmount }];
      }
      const upstream = await fetch(cfBase, {
        method: 'POST',
        headers: {
          'x-client-id': gw.cashfreeAppId,
          'x-client-secret': gw.cashfreeSecretKey,
          'x-api-version': '2023-08-01',
          'x-idempotency-key': idempotencyKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(cfPayload),
      });
      const data = (await upstream.json()) as {
        cf_order_id?: string | number;
        payment_session_id?: string;
        message?: string;
      };
      if (!upstream.ok || !data.payment_session_id) {
        res.status(502).json({ detail: data?.message || 'Cashfree order creation failed.' });
        return;
      }
      const now = new Date().toISOString();
      const tx: GatewayTransactionLog = {
        id: `tx_${crypto.randomBytes(6).toString('hex')}`,
        idempotencyKey,
        gateway: 'cashfree',
        gatewayOrderId: String(data.cf_order_id || orderNumber),
        orderNumber,
        sellerId,
        buyerId,
        amount: split.grossAmount,
        commissionRate: split.commissionRate,
        commissionAmount: split.commissionAmount,
        sellerAmount: split.sellerAmount,
        paymentStatus: 'PENDING',
        settlementStatus: 'PENDING',
        createdAt: now,
        updatedAt: now,
      };
      store.gatewayTransactions.push(tx);
      store.save();

      res.status(201).json({
        gateway: 'cashfree',
        gatewayOrderId: tx.gatewayOrderId,
        paymentSessionId: data.payment_session_id,
        environment: gw.cashfreeEnv,
        split,
        paymentStatus: 'PENDING',
      });
    } catch (err) {
      console.error('Payment gateway order error:', err);
      res.status(502).json({ detail: 'Could not reach Paytm gateway. Please try again.' });
    }
  });

  // Server-side Webhook / Callback: Paytm (verifies CHECKSUMHASH + NEVER trusts frontend success)
  app.post('/api/payments/webhook/paytm', (req: RawBodyRequest, res) => {
    const gw = getGatewayConfig();
    if (!gw.paytmMerchantKey) {
      res.status(503).json({ detail: 'PAYTM_MERCHANT_KEY is not configured' });
      return;
    }
    const body = (req.body || {}) as Record<string, string>;
    const checksum = String(body.CHECKSUMHASH || '');
    const sortedEntries = Object.keys(body)
      .filter(k => k !== 'CHECKSUMHASH')
      .sort()
      .map(k => (body[k] === null || body[k] === undefined ? '' : String(body[k])));
    const payloadStr = sortedEntries.join('|');

    if (!verifyPaytmSignature(payloadStr, gw.paytmMerchantKey, checksum)) {
      res.status(401).json({ detail: 'Invalid Paytm checksum signature' });
      return;
    }

    const orderId = String(body.ORDERID || '');
    const txnId = String(body.TXNID || '');
    const status = String(body.STATUS || '');
    const eventKey = `paytm:${orderId}:${txnId}:${status}`;
    if (store.processedWebhookEvents.includes(eventKey)) {
      res.json({ ok: true, duplicate: true });
      return;
    }

    const tx = store.gatewayTransactions.find(t => t.orderNumber === orderId || t.gatewayOrderId === orderId);
    if (tx) {
      tx.gatewayPaymentId = txnId || tx.gatewayPaymentId;
      tx.rawEventType = status;
      tx.updatedAt = new Date().toISOString();
      if (status === 'TXN_SUCCESS') {
        tx.paymentStatus = 'SUCCESS';
        tx.settlementStatus = 'PROCESSING';
      } else if (status === 'TXN_FAILURE') {
        tx.paymentStatus = 'FAILED';
        tx.settlementStatus = 'FAILED';
      } else if (status === 'PENDING') {
        tx.paymentStatus = 'PENDING';
      }
      store.processedWebhookEvents.push(eventKey);
      if (store.processedWebhookEvents.length > 500) {
        store.processedWebhookEvents = store.processedWebhookEvents.slice(-500);
      }
      store.save();
    }
    res.json({ ok: true, status });
  });

  // Server-side Webhook: Cashfree (optional fallback)
  app.post('/api/payments/webhook/cashfree', (req: RawBodyRequest, res) => {
    const gw = getGatewayConfig();
    if (!gw.cashfreeWebhookSecret) {
      res.status(503).json({ detail: 'CASHFREE_WEBHOOK_SECRET is not configured' });
      return;
    }
    const sig = String(req.headers['x-webhook-signature'] || '');
    const ts = String(req.headers['x-webhook-timestamp'] || '');
    if (!req.rawBody || !verifyCashfreeWebhookSignature(req.rawBody, ts, sig, gw.cashfreeWebhookSecret)) {
      res.status(401).json({ detail: 'Invalid webhook signature' });
      return;
    }
    const body = req.body || {};
    const eventType = String(body.type || '');
    const orderId = String(body?.data?.order?.order_id || '');
    const cfPaymentId = String(body?.data?.payment?.cf_payment_id || '');
    const eventKey = `cf:${eventType}:${orderId}:${cfPaymentId}`;
    if (orderId && store.processedWebhookEvents.includes(eventKey)) {
      res.json({ ok: true, duplicate: true });
      return;
    }

    const tx = store.gatewayTransactions.find(t => t.orderNumber === orderId || t.gatewayOrderId === orderId);
    if (tx) {
      tx.gatewayPaymentId = cfPaymentId || tx.gatewayPaymentId;
      tx.rawEventType = eventType;
      tx.updatedAt = new Date().toISOString();
      if (eventType === 'PAYMENT_SUCCESS_WEBHOOK') {
        tx.paymentStatus = 'SUCCESS';
        tx.settlementStatus = 'PROCESSING';
      } else if (eventType === 'PAYMENT_FAILED_WEBHOOK') {
        tx.paymentStatus = 'FAILED';
        tx.settlementStatus = 'FAILED';
      } else if (eventType === 'REFUND_STATUS_WEBHOOK') {
        tx.paymentStatus = 'REFUNDED';
        tx.settlementStatus = 'REFUNDED';
      } else if (eventType === 'TRANSFER_SETTLED' || eventType === 'SETTLEMENT_WEBHOOK') {
        tx.settlementStatus = 'SETTLED';
      }
      store.processedWebhookEvents.push(eventKey);
      if (store.processedWebhookEvents.length > 500) {
        store.processedWebhookEvents = store.processedWebhookEvents.slice(-500);
      }
      store.save();
    }
    res.json({ ok: true });
  });

  // Server-side Paytm Transaction Status API verification
  app.get('/api/payments/status/:orderNumber', requireAuth, async (req: RawBodyRequest, res) => {
    const orderNumber = String(req.params.orderNumber || '').trim();
    const tx = store.gatewayTransactions.find(t => t.orderNumber === orderNumber);
    if (!tx) {
      res.status(404).json({ detail: 'Transaction not found' });
      return;
    }
    const requester = String(req.authUserId || '');
    if (req.authRole !== 'ADMIN' && tx.buyerId !== requester && tx.sellerId !== requester) {
      res.status(403).json({ detail: 'Access denied' });
      return;
    }
    const gw = getGatewayConfig();
    if (tx.gateway === 'paytm' && gw.paytmReady && tx.paymentStatus === 'PENDING') {
      try {
        const host = gw.paytmEnv === 'production' ? 'https://securegw.paytm.in' : 'https://securegw-stage.paytm.in';
        const body = { mid: gw.paytmMid, orderId: tx.orderNumber };
        const signature = generatePaytmSignature(JSON.stringify(body), gw.paytmMerchantKey);
        const upstream = await fetch(`${host}/v3/order/status`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ body, head: { signature } }),
        });
        const data = (await upstream.json()) as {
          body?: { txnId?: string; resultInfo?: { resultStatus?: string } };
        };
        const resultStatus = data?.body?.resultInfo?.resultStatus;
        if (resultStatus === 'TXN_SUCCESS') {
          tx.paymentStatus = 'SUCCESS';
          tx.settlementStatus = 'PROCESSING';
          tx.gatewayPaymentId = data.body?.txnId || tx.gatewayPaymentId;
          tx.updatedAt = new Date().toISOString();
          store.save();
        } else if (resultStatus === 'TXN_FAILURE') {
          tx.paymentStatus = 'FAILED';
          tx.settlementStatus = 'FAILED';
          tx.updatedAt = new Date().toISOString();
          store.save();
        }
      } catch {
        // Return last stored status if Paytm status API is temporarily unreachable
      }
    }
    res.json(tx);
  });

  // Admin: update commission rate
  app.put('/api/admin/commission', requireAuth, requireAdmin, (req: RawBodyRequest, res) => {
    const rate = Number(req.body?.commissionRate);
    if (!Number.isFinite(rate) || rate < 0 || rate > 50) {
      res.status(400).json({ detail: 'Commission rate must be between 0% and 50%' });
      return;
    }
    store.commissionRate = Math.round(rate * 100) / 100;
    store.save();
    res.json({ commissionRate: store.commissionRate });
  });

  // Admin: list gateway transactions & settlements
  app.get('/api/admin/transactions', requireAuth, requireAdmin, (_req, res) => {
    res.json(store.gatewayTransactions.slice(-200).reverse());
  });
}
