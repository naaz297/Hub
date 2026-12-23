import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  CheckCircle2,
  Copy,
  Check,
  MapPin,
  Smartphone,
  Wallet,
  Banknote,
  ShieldCheck,
  ArrowLeft,
  Package,
  Truck,
  ExternalLink,
} from 'lucide-react';
import { api } from '../api';
import { createCloudOrder, listMyCloudOrders } from '../cloudStore';
import {
  computeSplit,
  createRefundRequest,
  createSettlementRecord,
  fetchCommissionRate,
  sendNotification,
} from '../marketplaceStore';
import { photos } from '../photo';
import type { DeliveryAddress, GatewayConfigStatus, Order, PaymentMethod, Product, User } from '../types';

const box = 'rounded-2xl border border-[#eadcd8] bg-white p-4 sm:p-5';
const DEFAULT_UPI_ID = '9134579844@ptyes';

interface CheckoutProps {
  items: Product[];
  productId: number | null;
  initialQuantities?: Record<number, number>;
  user: User;
  onOrderPlaced: (order: Order) => Promise<void>;
  onBackToShop: () => void;
  fail: (msg: string) => void;
}

const INDIAN_STATES = [
  'Andhra Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh', 'Delhi',
  'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jharkhand', 'Karnataka',
  'Kerala', 'Madhya Pradesh', 'Maharashtra', 'Odisha', 'Punjab', 'Rajasthan',
  'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

function paymentLabel(method: PaymentMethod): string {
  if (method === 'COD') return 'Cash on Delivery';
  if (method === 'PAYTM') return 'Paytm (UPI / Wallet)';
  if (method === 'GATEWAY') return 'Paytm Payment Gateway';
  return 'UPI (PhonePe / GPay / BHIM)';
}

function CheckoutThumb({ product }: { product: Product }) {
  const img = photos(product)[0];
  const [failed, setFailed] = useState(false);

  return (
    <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#f6e1e1] sm:h-24 sm:w-24">
      {img && !failed ? (
        <img
          src={img}
          alt={product.name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span className="text-3xl">🛍️</span>
      )}
    </div>
  );
}

export function Checkout({
  items,
  productId,
  initialQuantities,
  user,
  onOrderPlaced,
  onBackToShop,
  fail,
}: CheckoutProps) {
  const [step, setStep] = useState<'review' | 'payment' | 'confirmed'>('review');
  const [quantities, setQuantities] = useState<Record<number, number>>(() => {
    const map: Record<number, number> = {};
    for (const p of items) {
      map[p.id] = Math.min(Math.max(1, initialQuantities?.[p.id] || 1), Math.max(1, p.quantity));
    }
    return map;
  });

  const [address, setAddress] = useState<DeliveryAddress>({
    fullName: user.fullName || '',
    phone: (user.phone || '').replace(/\D/g, '').slice(0, 10),
    pincode: '',
    houseNo: '',
    area: user.college || '',
    city: '',
    state: 'Delhi',
    type: 'Hostel',
  });

  const [method, setMethod] = useState<PaymentMethod>('COD');
  const [upiId, setUpiId] = useState<string>(DEFAULT_UPI_ID);
  const [qr, setQr] = useState<string>('');
  const [sellerQr, setSellerQr] = useState<string>('');
  const [commQr, setCommQr] = useState<string>('');
  const [utr, setUtr] = useState<string>('');
  const [commissionUtr, setCommissionUtr] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [copiedSeller, setCopiedSeller] = useState(false);
  const [copiedComm, setCopiedComm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);
  const [commissionRate, setCommissionRate] = useState(2);
  const [gatewayCfg, setGatewayCfg] = useState<GatewayConfigStatus | null>(null);
  const [idempotencyKey] = useState(() => `idem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`);

  useEffect(() => {
    api<{ upiId?: string }>('/upi')
      .then(d => {
        if (d.upiId && d.upiId.trim()) setUpiId(d.upiId.trim());
      })
      .catch(() => {
        setUpiId(DEFAULT_UPI_ID);
      });
    void fetchCommissionRate().then(setCommissionRate);
    api<GatewayConfigStatus>('/marketplace/config')
      .then(cfg => setGatewayCfg(cfg))
      .catch(() => setGatewayCfg(null));
  }, []);

  const qtyOf = (p: Product) => quantities[p.id] || 1;
  const totalItems = items.reduce((s, p) => s + qtyOf(p), 0);
  const total = items.reduce((sum, p) => sum + p.price * qtyOf(p), 0);
  const mrp = items.reduce((sum, p) => sum + Math.max(p.original || 0, p.price) * qtyOf(p), 0);
  const discount = Math.max(0, mrp - total);
  const split = computeSplit(total, commissionRate);
  const primarySellerId = items[0]?.sellerId || '';
  const primarySellerName = items[0]?.storeName || items[0]?.seller || 'CampusCart Store';
  const uniqueSellerUpis = Array.from(
    new Set(items.map(p => (p.sellerUpiId || '').trim()).filter(Boolean))
  );
  const primarySellerUpi = uniqueSellerUpis.length === 1 ? uniqueSellerUpis[0] : '';
  const isSplitUpi = Boolean(
    primarySellerUpi &&
      primarySellerUpi.toLowerCase() !== upiId.toLowerCase() &&
      split.commissionAmount > 0
  );

  const encAdminUpi = encodeURIComponent(upiId).replace('%40', '@');
  const encSellerUpi = encodeURIComponent(primarySellerUpi).replace('%40', '@');
  const upiLink = `upi://pay?pa=${encAdminUpi}&pn=CampusCart&am=${total}&cu=INR&tn=${encodeURIComponent('CampusCart Order')}`;
  const paytmLink = `paytmmp://pay?pa=${encAdminUpi}&pn=CampusCart&am=${total}&cu=INR&tn=${encodeURIComponent('CampusCart Order')}`;
  const sellerUpiLink = `upi://pay?pa=${encSellerUpi}&pn=${encodeURIComponent(primarySellerName)}&am=${split.sellerAmount}&cu=INR&tn=${encodeURIComponent('CampusCart Seller Payment')}`;
  const sellerPaytmLink = `paytmmp://pay?pa=${encSellerUpi}&pn=${encodeURIComponent(primarySellerName)}&am=${split.sellerAmount}&cu=INR&tn=${encodeURIComponent('CampusCart Seller Payment')}`;
  const commUpiLink = `upi://pay?pa=${encAdminUpi}&pn=CampusCart&am=${split.commissionAmount}&cu=INR&tn=${encodeURIComponent(`CampusCart ${split.commissionRate}% Commission`)}`;
  const commPaytmLink = `paytmmp://pay?pa=${encAdminUpi}&pn=CampusCart&am=${split.commissionAmount}&cu=INR&tn=${encodeURIComponent(`CampusCart ${split.commissionRate}% Commission`)}`;

  useEffect(() => {
    if (total <= 0) return;
    const opts = {
      width: 240,
      margin: 1,
      color: { dark: '#2b2628', light: '#ffffff' },
    };
    if (isSplitUpi) {
      if (method === 'UPI' || method === 'PAYTM') {
        QRCode.toDataURL(sellerUpiLink, opts).then(setSellerQr).catch(() => setSellerQr(''));
      }
      if (method === 'UPI' || method === 'PAYTM' || method === 'COD') {
        QRCode.toDataURL(commUpiLink, opts).then(setCommQr).catch(() => setCommQr(''));
      }
    } else if ((method === 'UPI' || method === 'PAYTM') && upiId) {
      QRCode.toDataURL(upiLink, opts).then(setQr).catch(() => setQr(''));
    }
  }, [upiLink, sellerUpiLink, commUpiLink, isSplitUpi, method, upiId, total]);

  const setAddrField = <K extends keyof DeliveryAddress>(key: K, val: DeliveryAddress[K]) => {
    setAddress(prev => ({ ...prev, [key]: val }));
  };

  const updateQty = (p: Product, delta: number) => {
    const next = Math.min(Math.max(1, qtyOf(p) + delta), Math.max(1, p.quantity));
    setQuantities(prev => ({ ...prev, [p.id]: next }));
  };

  const copyText = async (text: string, onDone: (v: boolean) => void) => {
    try {
      await navigator.clipboard.writeText(text);
      onDone(true);
      setTimeout(() => onDone(false), 2000);
    } catch {
      fail('Copy failed. Please copy manually: ' + text);
    }
  };

  const validateAddress = (): boolean => {
    if (address.fullName.trim().length < 2) {
      fail('Enter recipient full name');
      return false;
    }
    if (address.phone.replace(/\D/g, '').length !== 10) {
      fail('Enter a valid 10-digit mobile number');
      return false;
    }
    if (address.pincode.replace(/\D/g, '').length !== 6) {
      fail('Enter a valid 6-digit pincode');
      return false;
    }
    if (address.houseNo.trim().length < 2) {
      fail('Enter House / Flat / Hostel Room number');
      return false;
    }
    if (address.area.trim().length < 2) {
      fail('Enter Road / Area / Campus name');
      return false;
    }
    if (address.city.trim().length < 2) {
      fail('Enter your city');
      return false;
    }
    if (address.state.trim().length < 2) {
      fail('Select your state');
      return false;
    }
    fail('');
    return true;
  };

  const continueToPayment = () => {
    if (!validateAddress()) return;
    setStep('payment');
    scrollTo({ top: 0, behavior: 'smooth' });
  };

  const placeOrder = async () => {
    if (!validateAddress()) {
      setStep('review');
      return;
    }
    if (isSplitUpi && method === 'COD') {
      if (!/^\d{12}$/.test(commissionUtr.trim())) {
        fail(`Mandatory: Pay CampusCart ${split.commissionRate}% commission (₹${split.commissionAmount}) to ${upiId} and enter the 12-digit UTR number to place order`);
        return;
      }
    }
    if (method === 'UPI' || method === 'PAYTM') {
      if (isSplitUpi) {
        if (!/^\d{12}$/.test(utr.trim())) {
          fail(`Step 1: Scan Seller QR & pay ₹${split.sellerAmount} to ${primarySellerUpi}, then enter the 12-digit Seller UTR`);
          return;
        }
        if (!/^\d{12}$/.test(commissionUtr.trim())) {
          fail(`Step 2 (Mandatory): Pay ₹${split.commissionAmount} (${split.commissionRate}% commission) to ${upiId}, then enter the 12-digit Commission UTR`);
          return;
        }
        if (commissionUtr.trim() === utr.trim()) {
          fail('Seller UTR and Commission UTR must be two separate payment transactions');
          return;
        }
      } else if (!/^\d{12}$/.test(utr.trim())) {
        fail(`Pay ₹${total} to ${upiId} first, then enter the 12-digit UTR number`);
        return;
      }
    }
    if (method === 'GATEWAY' && !gatewayCfg?.gatewayConfigured) {
      fail(
        'Paytm Payment Gateway keys (PAYTM_MID & PAYTM_MERCHANT_KEY) are not added on the server yet. Please use Paytm (UPI / Wallet) QR + 12-digit UTR or Cash on Delivery.'
      );
      return;
    }
    setBusy(true);
    fail('');
    try {
      const formattedAddress = `${address.fullName.trim()} (${address.phone.trim()}) — ${address.houseNo.trim()}, ${address.area.trim()}, ${address.city.trim()}, ${address.state.trim()} - ${address.pincode.trim()} [${address.type}]`;
      let order: Order;
      if (user.firebaseUid) {
        const lineItems = items.map(p => ({
          productId: p.id,
          name: p.name,
          price: p.price,
          quantity: qtyOf(p),
          sellerId: p.sellerId,
          sellerName: p.storeName || p.seller,
        }));
        const itemsSummary = lineItems
          .map(i => (i.quantity > 1 ? `${i.name} × ${i.quantity}` : i.name))
          .join(', ');

        let gatewayOrderId: string | undefined;
        if (method === 'GATEWAY') {
          const gwOrder = await api<{ gatewayOrderId: string }>('/payments/create-order', 'POST', {
            orderNumber: `CC-${Date.now().toString(36).toUpperCase()}`,
            sellerId: primarySellerId || 'CAMPUSCART_PLATFORM',
            buyerId: user.firebaseUid,
            amount: total,
            idempotencyKey,
            customerPhone: address.phone.trim(),
            customerEmail: user.email,
          });
          gatewayOrderId = gwOrder.gatewayOrderId;
        }

        order = await createCloudOrder({
          user,
          customerName: address.fullName.trim(),
          customerPhone: address.phone.trim(),
          address: formattedAddress,
          itemsSummary,
          lineItems,
          total,
          method,
          utr: method === 'COD' || method === 'GATEWAY' ? '' : utr.trim(),
          upiId,
          sellerId: primarySellerId || undefined,
          sellerName: primarySellerName,
          sellerUpiId: primarySellerUpi || undefined,
          commissionRate: split.commissionRate,
          commissionAmount: split.commissionAmount,
          commissionUtr:
            method === 'GATEWAY' || !isSplitUpi ? undefined : commissionUtr.trim(),
          sellerAmount: split.sellerAmount,
          gatewayOrderId,
          idempotencyKey,
        });

        await createSettlementRecord({
          orderId: String(order.id),
          orderNumber: order.orderNumber || String(order.id),
          buyerId: user.firebaseUid,
          sellerId: primarySellerId || 'CAMPUSCART_PLATFORM',
          sellerName: primarySellerName,
          grossAmount: total,
          commissionRate: split.commissionRate,
          paymentMethod: method,
          paymentStatus: 'PENDING',
        }).catch(() => {});

        if (primarySellerId && primarySellerId !== user.firebaseUid) {
          await sendNotification({
            recipientId: primarySellerId,
            senderId: user.firebaseUid,
            type: 'ORDER_PLACED',
            title: `New Order (${order.orderNumber || order.id})`,
            message: `${address.fullName.trim()} ordered ${itemsSummary}. Gross ₹${total} · Payout ₹${split.sellerAmount} (after ${split.commissionRate}% fee).`,
            orderNumber: order.orderNumber || String(order.id),
          });
        }
      } else {
        order = await api<Order>('/orders', 'POST', {
          method: method === 'GATEWAY' ? 'UPI' : method,
          address: formattedAddress,
          deliveryAddress: address,
          productId,
          quantities,
          utr: method === 'COD' ? null : utr.trim(),
          commissionUtr: !isSplitUpi ? null : commissionUtr.trim(),
        });
      }
      setPlacedOrder(order);
      setStep('confirmed');
      scrollTo({ top: 0, behavior: 'smooth' });
      await onOrderPlaced(order);
    } catch (e) {
      let readable = e instanceof Error ? e.message : 'Could not place order';
      try {
        const parsed = JSON.parse(readable) as { error?: string };
        if (parsed?.error) readable = parsed.error;
      } catch {
        // Keep plain error
      }
      fail(readable);
    } finally {
      setBusy(false);
    }
  };

  // Confirmation view
  if (step === 'confirmed' && placedOrder) {
    return (
      <div className="mx-auto max-w-xl py-4 sm:py-8">
        <div className={box + ' space-y-5 p-5 text-center shadow-sm sm:p-7'}>
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-green-100 text-green-700">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <div>
            <h2 className="font-serif text-3xl font-bold text-[#6e1f35]">Order Placed!</h2>
            <p className="mt-1 text-sm text-[#5c4f52]">
              Order ID <b className="tabular-nums">#{placedOrder.id}</b> · Thank you for shopping with CampusCart
            </p>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-[#eadcd8] bg-[#fdf9f6] p-4 text-left text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#6b5c60]">Payment Method</span>
              <span className="font-bold text-[#2b2628]">{paymentLabel(placedOrder.method)}</span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[#6b5c60]">Status</span>
              <span className="font-bold text-green-800">
                {placedOrder.status === 'PLACED' ? 'Confirmed (COD)' : 'Payment Submitted'}
              </span>
            </div>
            {placedOrder.utr && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[#6b5c60]">
                  {placedOrder.commissionUtr ? 'Seller UTR (Ref 1)' : 'UTR / Ref ID'}
                </span>
                <span className="font-mono font-semibold text-[#2b2628]">{placedOrder.utr}</span>
              </div>
            )}
            {placedOrder.commissionUtr && (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-[#6b5c60]">
                  Commission ({placedOrder.commissionRate ?? commissionRate}%) UTR
                </span>
                <span className="font-mono font-semibold text-[#2b2628]">{placedOrder.commissionUtr}</span>
              </div>
            )}
            <div className="border-t border-[#eadcd8] pt-2.5">
              <p className="mb-1 flex items-center gap-1.5 font-semibold text-[#6e1f35]">
                <MapPin className="h-4 w-4 shrink-0" /> Delivery Address
              </p>
              <p className="break-words text-[#463b3e]">{placedOrder.address}</p>
            </div>
            <div className="space-y-1.5 border-t border-[#eadcd8] pt-2.5">
              <p className="font-semibold text-[#6e1f35]">Items Ordered</p>
              {placedOrder.lineItems?.map(item => (
                <div key={item.productId} className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-words">{item.name} × {item.quantity}</span>
                  <b className="shrink-0 tabular-nums">₹{item.price * item.quantity}</b>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-[#eadcd8] pt-2 text-base font-bold tabular-nums">
                <span>Order Total</span>
                <span className="text-[#6e1f35]">₹{placedOrder.total}</span>
              </div>
            </div>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-xs text-[#6b5c60]">
            <Truck className="h-4 w-4 shrink-0 text-green-700" />
            <span>
              {placedOrder.method === 'COD'
                ? placedOrder.commissionUtr
                  ? `Commission (${placedOrder.upiId || upiId}) will be verified shortly. Pay remaining ₹${placedOrder.sellerAmount ?? placedOrder.total} cash on delivery.`
                  : 'Pay cash when your order is delivered.'
                : placedOrder.commissionUtr && placedOrder.sellerUpiId
                  ? `Both payments (${placedOrder.sellerUpiId} & ${placedOrder.upiId || upiId}) will be verified shortly.`
                  : `Payment to ${placedOrder.upiId || upiId} will be verified shortly.`}
            </span>
          </p>

          <div className="grid gap-2.5 sm:grid-cols-2">
            <button type="button" className="min-h-[46px]" onClick={onBackToShop}>
              Continue Shopping
            </button>
            <button
              type="button"
              className="min-h-[46px] !border !border-[#6e1f35] !bg-white !text-[#6e1f35] hover:!bg-[#f6e1e1]"
              onClick={onBackToShop}
            >
              Done
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!items.length) {
    return (
      <div className="mx-auto max-w-md py-10 text-center">
        <div className={box + ' space-y-3'}>
          <Package className="mx-auto h-10 w-10 text-[#6e1f35]" />
          <p className="font-semibold">This item is no longer available.</p>
          <button type="button" onClick={onBackToShop}>Back to Shop</button>
        </div>
      </div>
    );
  }

  const validSellerUtr = /^\d{12}$/.test(utr.trim());
  const validCommUtr = /^\d{12}$/.test(commissionUtr.trim());
  const paymentReady =
    step !== 'payment'
      ? true
      : isSplitUpi
        ? method === 'COD'
          ? validCommUtr
          : method === 'UPI' || method === 'PAYTM'
            ? validSellerUtr && validCommUtr && utr.trim() !== commissionUtr.trim()
            : true
        : method === 'UPI' || method === 'PAYTM'
          ? validSellerUtr
          : true;

  const primaryCtaLabel = busy
    ? 'Placing order...'
    : step === 'review'
      ? 'Continue to Payment'
      : 'Place Order';

  return (
    <div className="mx-auto max-w-5xl pb-24 lg:pb-8">
      {/* Responsive Stepper Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
        <button
          type="button"
          className="flex min-h-[40px] shrink-0 items-center gap-1 whitespace-nowrap !border !border-[#eadcd8] !bg-white !px-3 !py-1.5 text-sm !text-[#6e1f35] hover:!bg-[#f6e1e1]"
          onClick={() => (step === 'payment' ? setStep('review') : onBackToShop())}
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <div className="flex items-center gap-1.5 text-xs font-semibold sm:gap-2 sm:text-sm">
          <span className={`whitespace-nowrap ${step === 'review' ? 'text-[#6e1f35]' : 'text-green-700'}`}>
            1. <span className="hidden sm:inline">Review &amp; </span>Address
          </span>
          <span className="h-0.5 w-3 bg-[#eadcd8] sm:w-6" />
          <span className={`whitespace-nowrap ${step === 'payment' ? 'text-[#6e1f35]' : 'text-gray-400'}`}>
            2. Payment
          </span>
          <span className="h-0.5 w-3 bg-[#eadcd8] sm:w-6" />
          <span className="whitespace-nowrap text-gray-400">3. Placed</span>
        </div>
      </div>

      {/* 1 column on mobile/tablet, 2 columns on desktop with sticky summary */}
      {!user.firebaseUid && (
        <p className="mb-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs font-medium text-amber-900 sm:text-sm">
          Note: You are signed in with a local email/password session. To sync this order to the cloud Admin dashboard across devices, please sign in using <b>Continue with Google</b>.
        </p>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_340px] lg:items-start lg:gap-6">
        <div className="grid min-w-0 gap-4">
          {step === 'review' ? (
            <>
              {/* Selected Products Summary */}
              <div className={box + ' space-y-3'}>
                <h2 className="font-serif text-xl font-bold text-[#6e1f35] sm:text-2xl">
                  {productId ? 'Buy Now — Product Summary' : 'Order Review'}
                </h2>
                {items.map(p => {
                  const q = qtyOf(p);
                  const maxQ = Math.max(1, p.quantity);
                  const itemDiscount =
                    p.original && p.original > p.price
                      ? Math.round((1 - p.price / p.original) * 100)
                      : 0;
                  return (
                    <div
                      key={p.id}
                      className="flex gap-3 border-t border-[#f3e7e3] pt-3 first:border-t-0 first:pt-0"
                    >
                      <CheckoutThumb product={p} />
                      <div className="min-w-0 flex-1">
                        <p className="line-clamp-2 text-sm font-bold text-[#2b2628] sm:text-base">{p.name}</p>
                        <p className="truncate text-xs text-[#6b5c60]">
                          {p.condition} · Seller: {p.seller}
                        </p>
                        <div className="mt-1 flex flex-wrap items-baseline gap-2 tabular-nums">
                          <span className="text-lg font-bold text-[#6e1f35]">₹{p.price * q}</span>
                          {p.original && p.original > p.price && (
                            <>
                              <span className="text-xs text-gray-500 line-through">
                                ₹{p.original * q}
                              </span>
                              <span className="text-xs font-bold text-green-700">
                                {itemDiscount}% off
                              </span>
                            </>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[#5c4f52]">Qty:</span>
                          <div className="flex items-center overflow-hidden rounded-lg border border-[#eadcd8] bg-[#fdf9f6]">
                            <button
                              type="button"
                              aria-label={`Decrease quantity for ${p.name}`}
                              className="min-h-[34px] min-w-[34px] !rounded-none !bg-transparent !px-2 !py-0.5 text-sm !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                              onClick={() => updateQty(p, -1)}
                            >
                              −
                            </button>
                            <span className="min-w-7 text-center text-xs font-bold tabular-nums">{q}</span>
                            <button
                              type="button"
                              aria-label={`Increase quantity for ${p.name}`}
                              className="min-h-[34px] min-w-[34px] !rounded-none !bg-transparent !px-2 !py-0.5 text-sm !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                              onClick={() => updateQty(p, 1)}
                            >
                              +
                            </button>
                          </div>
                          <span className="text-[11px] text-[#6b5c60] tabular-nums">({maxQ} in stock)</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Delivery Address Form */}
              <div className={box + ' space-y-3'}>
                <h3 className="flex items-center gap-2 font-serif text-xl font-bold text-[#2b2628]">
                  <MapPin className="h-5 w-5 shrink-0 text-[#6e1f35]" />
                  Delivery Address
                </h3>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-sm font-medium">
                    <span className="mb-1 block">Full Name *</span>
                    <input
                      required
                      maxLength={80}
                      autoComplete="name"
                      placeholder="Enter full name"
                      value={address.fullName}
                      onChange={e => setAddrField('fullName', e.target.value)}
                    />
                  </label>
                  <label className="text-sm font-medium">
                    <span className="mb-1 block">Mobile Number *</span>
                    <input
                      required
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel"
                      maxLength={10}
                      placeholder="10-digit mobile number"
                      value={address.phone}
                      onChange={e => setAddrField('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-sm font-medium">
                    <span className="mb-1 block">House / Flat / Hostel Room *</span>
                    <input
                      required
                      maxLength={120}
                      placeholder="Room 204, Girls Hostel / House no."
                      value={address.houseNo}
                      onChange={e => setAddrField('houseNo', e.target.value)}
                    />
                  </label>
                  <label className="text-sm font-medium">
                    <span className="mb-1 block">Pincode *</span>
                    <input
                      required
                      inputMode="numeric"
                      autoComplete="postal-code"
                      maxLength={6}
                      placeholder="6-digit pincode"
                      value={address.pincode}
                      onChange={e => setAddrField('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                    />
                  </label>
                </div>

                <label className="block text-sm font-medium">
                  <span className="mb-1 block">Road Name / Area / College Campus *</span>
                  <input
                    required
                    maxLength={140}
                    placeholder="Sector, street, landmark or college name"
                    value={address.area}
                    onChange={e => setAddrField('area', e.target.value)}
                  />
                </label>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="text-sm font-medium">
                    <span className="mb-1 block">City *</span>
                    <input
                      required
                      maxLength={60}
                      placeholder="City"
                      value={address.city}
                      onChange={e => setAddrField('city', e.target.value)}
                    />
                  </label>
                  <label className="text-sm font-medium">
                    <span className="mb-1 block">State *</span>
                    <select
                      value={address.state}
                      onChange={e => setAddrField('state', e.target.value)}
                    >
                      {INDIAN_STATES.map(st => (
                        <option key={st} value={st}>{st}</option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs font-semibold text-[#5c4f52]">Address Type:</span>
                  {(['Hostel', 'Home', 'Campus'] as const).map(t => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setAddrField('type', t)}
                      className={`min-h-[38px] !px-4 !py-1.5 text-xs ${
                        address.type === t
                          ? ''
                          : '!border !border-[#eadcd8] !bg-[#fdf9f6] !text-[#2b2628] hover:!bg-[#f6e1e1]'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Saved Address Preview */}
              <div className={box + ' flex flex-col gap-3 text-sm sm:flex-row sm:items-start sm:justify-between'}>
                <div className="min-w-0">
                  <p className="font-bold text-[#2b2628]">
                    Deliver to: {address.fullName} · {address.phone}
                  </p>
                  <p className="mt-0.5 break-words text-[#5c4f52]">
                    {address.houseNo}, {address.area}, {address.city}, {address.state} - {address.pincode}{' '}
                    <span className="font-semibold text-[#6e1f35]">({address.type})</span>
                  </p>
                </div>
                <button
                  type="button"
                  className="min-h-[38px] shrink-0 self-start !border !border-[#6e1f35] !bg-white !px-3.5 !py-1.5 text-xs !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                  onClick={() => setStep('review')}
                >
                  Change
                </button>
              </div>

              {/* Payment Method Selector */}
              <div className={box + ' space-y-3'}>
                <h3 className="font-serif text-xl font-bold text-[#2b2628]">Select Payment Method</h3>

                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 transition ${
                    method === 'COD' ? 'border-[#6e1f35] bg-[#fdf5f2]' : 'border-[#eadcd8] bg-white hover:bg-[#fdf9f6]'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    className="mt-1 !w-auto shrink-0 accent-[#6e1f35]"
                    checked={method === 'COD'}
                    onChange={() => setMethod('COD')}
                  />
                  <Banknote className="mt-0.5 h-5 w-5 shrink-0 text-green-700" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#2b2628]">Cash on Delivery (COD)</p>
                    <p className="text-xs text-[#6b5c60]">
                      {isSplitUpi
                        ? `Pay ₹${split.commissionAmount} (${split.commissionRate}% fee) now via UPI; remaining ₹${split.sellerAmount} cash on delivery.`
                        : 'Pay in cash when your order arrives at your hostel or door.'}
                    </p>
                  </div>
                  <b className="shrink-0 text-sm text-[#6e1f35] tabular-nums">₹{total}</b>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 transition ${
                    method === 'UPI' ? 'border-[#6e1f35] bg-[#fdf5f2]' : 'border-[#eadcd8] bg-white hover:bg-[#fdf9f6]'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    className="mt-1 !w-auto shrink-0 accent-[#6e1f35]"
                    checked={method === 'UPI'}
                    onChange={() => setMethod('UPI')}
                  />
                  <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-[#6e1f35]" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#2b2628]">UPI (PhonePe / GPay / BHIM)</p>
                    <p className="break-all text-xs text-[#6b5c60]">
                      {isSplitUpi
                        ? `Split: ₹${split.sellerAmount} to seller (${primarySellerUpi}) + ₹${split.commissionAmount} (${split.commissionRate}%) to ${upiId}`
                        : <>Instant transfer to <b>{upiId}</b></>}
                    </p>
                  </div>
                  <b className="shrink-0 text-sm text-[#6e1f35] tabular-nums">₹{total}</b>
                </label>

                <label
                  className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 transition ${
                    method === 'PAYTM' ? 'border-[#6e1f35] bg-[#fdf5f2]' : 'border-[#eadcd8] bg-white hover:bg-[#fdf9f6]'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    className="mt-1 !w-auto shrink-0 accent-[#6e1f35]"
                    checked={method === 'PAYTM'}
                    onChange={() => setMethod('PAYTM')}
                  />
                  <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-[#0070ba]" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-[#2b2628]">Paytm (UPI / Wallet)</p>
                    <p className="break-all text-xs text-[#6b5c60]">
                      {isSplitUpi
                        ? `Split: ₹${split.sellerAmount} to seller + ₹${split.commissionAmount} (${split.commissionRate}%) to ${upiId}`
                        : <>Pay directly via Paytm to <b>{upiId}</b></>}
                    </p>
                  </div>
                  <b className="shrink-0 text-sm text-[#6e1f35] tabular-nums">₹{total}</b>
                </label>

                {gatewayCfg?.gatewayConfigured && (
                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 transition ${
                      method === 'GATEWAY' ? 'border-[#6e1f35] bg-[#fdf5f2]' : 'border-[#eadcd8] bg-white hover:bg-[#fdf9f6]'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      className="mt-1 !w-auto shrink-0 accent-[#6e1f35]"
                      checked={method === 'GATEWAY'}
                      onChange={() => setMethod('GATEWAY')}
                    />
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#6e1f35]" />
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-[#2b2628]">Paytm Payment Gateway (Verified)</p>
                      <p className="text-xs text-[#6b5c60]">
                        {`Active: ${gatewayCfg.activeGateway} · ${split.commissionRate}% platform fee (₹${split.commissionAmount}) · Seller payout ₹${split.sellerAmount}`}
                      </p>
                    </div>
                    <b className="shrink-0 text-sm text-[#6e1f35] tabular-nums">₹{total}</b>
                  </label>
                )}

                {method === 'COD' && isSplitUpi && (
                  <div className="grid justify-items-center gap-3 rounded-2xl border-2 border-[#6e1f35]/30 bg-[#fdf9f6] p-4 text-center">
                    <p className="text-sm font-bold text-[#2b2628]">
                      Required: Pay CampusCart Commission ({split.commissionRate}%) —{' '}
                      <span className="text-[#6e1f35] tabular-nums">₹{split.commissionAmount}</span>
                    </p>
                    <p className="text-xs text-[#5c4f52]">
                      Pay <b>₹{split.commissionAmount}</b> now to CampusCart UPI. Remaining{' '}
                      <b>₹{split.sellerAmount}</b> cash pay to seller ({primarySellerName} ·{' '}
                      <span className="font-mono font-semibold">{primarySellerUpi}</span>) on delivery.
                    </p>

                    {commQr && (
                      <div className="rounded-2xl border border-[#eadcd8] bg-white p-2.5 shadow-sm">
                        <img
                          src={commQr}
                          alt={`CampusCart commission QR code for ₹${split.commissionAmount}`}
                          className="h-36 w-36 sm:h-44 sm:w-44"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#eadcd8] bg-white px-3 py-2">
                      <span className="text-xs text-[#6b5c60]">CampusCart UPI:</span>
                      <b className="break-all font-mono text-sm text-[#2b2628]">{upiId}</b>
                      <button
                        type="button"
                        onClick={() => void copyText(upiId, setCopiedComm)}
                        className="flex min-h-[34px] items-center gap-1 !bg-[#f6e1e1] !px-2.5 !py-1 text-xs !text-[#6e1f35] hover:!bg-[#ead0d0]"
                      >
                        {copiedComm ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copiedComm ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    <a
                      href={commUpiLink}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#6e1f35] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#561729]"
                    >
                      <ExternalLink className="h-4 w-4 shrink-0" />
                      Pay Commission ₹{split.commissionAmount}
                    </a>

                    <div className="w-full max-w-sm text-left">
                      <label className="text-xs font-semibold text-[#463b3e]">
                        Commission 12-digit UTR (Required to place order) *
                        <input
                          inputMode="numeric"
                          maxLength={12}
                          placeholder="e.g. 412345678902"
                          value={commissionUtr}
                          onChange={e => setCommissionUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                          className="mt-1 font-mono"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {(method === 'UPI' || method === 'PAYTM') && isSplitUpi && (
                  <div className="grid gap-4">
                    <div className="grid justify-items-center gap-3 rounded-2xl border border-[#eadcd8] bg-[#fdf9f6] p-4 text-center">
                      <p className="text-sm font-bold text-[#2b2628]">
                        Step 1: Pay Seller ({100 - split.commissionRate}%) —{' '}
                        <span className="text-[#6e1f35] tabular-nums">₹{split.sellerAmount}</span>
                      </p>
                      <p className="text-xs text-[#6b5c60]">
                        Directly to <b>{primarySellerName}</b> via {method === 'PAYTM' ? 'Paytm' : 'any UPI app'}
                      </p>

                      {sellerQr && (
                        <div className="rounded-2xl border border-[#eadcd8] bg-white p-2.5 shadow-sm">
                          <img
                            src={sellerQr}
                            alt={`Seller ${method} QR code for ₹${split.sellerAmount}`}
                            className="h-36 w-36 sm:h-44 sm:w-44"
                          />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#eadcd8] bg-white px-3 py-2">
                        <span className="text-xs text-[#6b5c60]">Seller UPI:</span>
                        <b className="break-all font-mono text-sm text-[#2b2628]">{primarySellerUpi}</b>
                        <button
                          type="button"
                          onClick={() => void copyText(primarySellerUpi, setCopiedSeller)}
                          className="flex min-h-[34px] items-center gap-1 !bg-[#f6e1e1] !px-2.5 !py-1 text-xs !text-[#6e1f35] hover:!bg-[#ead0d0]"
                        >
                          {copiedSeller ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedSeller ? 'Copied' : 'Copy'}
                        </button>
                      </div>

                      <a
                        href={method === 'PAYTM' ? sellerPaytmLink : sellerUpiLink}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#6e1f35] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#561729]"
                      >
                        <ExternalLink className="h-4 w-4 shrink-0" />
                        Pay Seller ₹{split.sellerAmount}
                      </a>

                      <div className="w-full max-w-sm text-left">
                        <label className="text-xs font-semibold text-[#463b3e]">
                          Step 1 — Seller Payment 12-digit UTR *
                          <input
                            inputMode="numeric"
                            maxLength={12}
                            placeholder="e.g. 412345678901"
                            value={utr}
                            onChange={e => setUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                            className="mt-1 font-mono"
                          />
                        </label>
                      </div>
                    </div>

                    <div className="grid justify-items-center gap-3 rounded-2xl border border-[#eadcd8] bg-[#fdf9f6] p-4 text-center">
                      <p className="text-sm font-bold text-[#2b2628]">
                        Step 2: Pay CampusCart Commission ({split.commissionRate}%) —{' '}
                        <span className="text-[#6e1f35] tabular-nums">₹{split.commissionAmount}</span>
                      </p>
                      <p className="text-xs text-[#6b5c60]">
                        Platform fee to CampusCart via {method === 'PAYTM' ? 'Paytm' : 'any UPI app'}
                      </p>

                      {commQr && (
                        <div className="rounded-2xl border border-[#eadcd8] bg-white p-2.5 shadow-sm">
                          <img
                            src={commQr}
                            alt={`CampusCart commission ${method} QR code for ₹${split.commissionAmount}`}
                            className="h-36 w-36 sm:h-44 sm:w-44"
                          />
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#eadcd8] bg-white px-3 py-2">
                        <span className="text-xs text-[#6b5c60]">CampusCart UPI:</span>
                        <b className="break-all font-mono text-sm text-[#2b2628]">{upiId}</b>
                        <button
                          type="button"
                          onClick={() => void copyText(upiId, setCopiedComm)}
                          className="flex min-h-[34px] items-center gap-1 !bg-[#f6e1e1] !px-2.5 !py-1 text-xs !text-[#6e1f35] hover:!bg-[#ead0d0]"
                        >
                          {copiedComm ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                          {copiedComm ? 'Copied' : 'Copy'}
                        </button>
                      </div>

                      <a
                        href={method === 'PAYTM' ? commPaytmLink : commUpiLink}
                        className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl bg-[#6e1f35] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#561729]"
                      >
                        <ExternalLink className="h-4 w-4 shrink-0" />
                        Pay Commission ₹{split.commissionAmount}
                      </a>

                      <div className="w-full max-w-sm text-left">
                        <label className="text-xs font-semibold text-[#463b3e]">
                          Step 2 — Commission 12-digit UTR *
                          <input
                            inputMode="numeric"
                            maxLength={12}
                            placeholder="e.g. 412345678902"
                            value={commissionUtr}
                            onChange={e => setCommissionUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                            className="mt-1 font-mono"
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                )}

                {(method === 'UPI' || method === 'PAYTM') && !isSplitUpi && (
                  <div className="grid justify-items-center gap-3 rounded-2xl border border-[#eadcd8] bg-[#fdf9f6] p-4 text-center">
                    <p className="text-sm font-semibold text-[#2b2628]">
                      Scan QR or pay <b className="text-[#6e1f35] tabular-nums">₹{total}</b> via{' '}
                      <b>{method === 'PAYTM' ? 'Paytm' : 'any UPI app'}</b>
                    </p>

                    {qr && (
                      <div className="rounded-2xl border border-[#eadcd8] bg-white p-2.5 shadow-sm">
                        <img
                          src={qr}
                          alt={`${method} QR code for ₹${total}`}
                          className="h-40 w-40 sm:h-48 sm:w-48"
                        />
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#eadcd8] bg-white px-3 py-2">
                      <span className="text-xs text-[#6b5c60]">UPI ID:</span>
                      <b className="break-all font-mono text-sm text-[#2b2628]">{upiId}</b>
                      <button
                        type="button"
                        onClick={() => void copyText(upiId, setCopied)}
                        className="flex min-h-[34px] items-center gap-1 !bg-[#f6e1e1] !px-2.5 !py-1 text-xs !text-[#6e1f35] hover:!bg-[#ead0d0]"
                      >
                        {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>

                    <a
                      href={method === 'PAYTM' ? paytmLink : upiLink}
                      className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#6e1f35] px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-[#561729]"
                    >
                      <ExternalLink className="h-4 w-4 shrink-0" />
                      {method === 'PAYTM' ? 'Open Paytm App' : 'Open UPI App'} to Pay ₹{total}
                    </a>

                    <div className="w-full max-w-sm text-left">
                      <label className="text-xs font-semibold text-[#463b3e]">
                        Enter 12-digit UTR / Reference Number after paying *
                        <input
                          inputMode="numeric"
                          maxLength={12}
                          placeholder="e.g. 412345678901"
                          value={utr}
                          onChange={e => setUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                          className="mt-1 font-mono"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>
            </>
          )}
        </div>

        {/* Sticky Price Details Sidebar on desktop, stacked card on mobile */}
        <aside className={box + ' space-y-2.5 text-sm lg:sticky lg:top-20'}>
          <h3 className="text-base font-bold text-[#2b2628]">Price Details</h3>
          <p className="flex justify-between gap-2 text-[#5c4f52] tabular-nums">
            <span>
              Total Product Price ({totalItems} item{totalItems > 1 ? 's' : ''})
            </span>
            <span>₹{mrp}</span>
          </p>
          <p className="flex justify-between gap-2 text-green-700 tabular-nums">
            <span>Total Discount</span>
            <span>− ₹{discount}</span>
          </p>
          <p className="flex justify-between gap-2 text-green-700">
            <span>Delivery Charges</span>
            <span>FREE</span>
          </p>
          <p className="flex justify-between gap-2 border-t border-[#eadcd8] pt-2.5 text-lg font-bold text-[#2b2628] tabular-nums">
            <span>Order Total</span>
            <span className="text-[#6e1f35]">₹{total}</span>
          </p>

          {isSplitUpi && (
            <div className="space-y-1 rounded-xl border border-[#eadcd8] bg-[#fdf9f6] p-3 text-xs text-[#463b3e] tabular-nums">
              <p className="font-bold text-[#6e1f35]">Payment Split (COD / UPI / Paytm)</p>
              <p>
                Seller ({100 - split.commissionRate}% · <b>₹{split.sellerAmount}</b>):{' '}
                <b className="break-all font-mono">{primarySellerUpi}</b>
              </p>
              <p>
                Commission ({split.commissionRate}% · <b>₹{split.commissionAmount}</b>):{' '}
                <b className="break-all font-mono text-[#6e1f35]">{upiId}</b>
              </p>
            </div>
          )}

          <button
            type="button"
            disabled={busy || !paymentReady}
            className="mt-2 hidden min-h-[48px] w-full text-base shadow-sm disabled:cursor-not-allowed disabled:opacity-50 lg:block"
            onClick={step === 'review' ? continueToPayment : placeOrder}
          >
            {primaryCtaLabel}
          </button>

          {step === 'payment' && !paymentReady && (
            <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">
              {isSplitUpi
                ? method === 'COD'
                  ? `Pay ₹${split.commissionAmount} (${split.commissionRate}% commission) to ${upiId} and enter the 12-digit UTR to place your order.`
                  : `Scan both QRs (Seller ₹${split.sellerAmount} + Commission ₹${split.commissionAmount}) and enter both 12-digit UTRs to place your order.`
                : `Pay ₹${total} to ${upiId} and enter the 12-digit UTR to place your order.`}
            </p>
          )}

          <p className="flex items-center gap-1.5 pt-1 text-xs text-[#6b5c60]">
            <ShieldCheck className="h-4 w-4 shrink-0 text-green-700" />
            100% Safe Payments · Verified CampusCart Checkout
          </p>
        </aside>
      </div>

      {/* Sticky Bottom Bar on Mobile & Tablet only */}
      <div className="pb-safe fixed inset-x-0 bottom-0 z-20 border-t border-[#eadcd8] bg-white/95 shadow-lg backdrop-blur-md lg:hidden">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div className="tabular-nums">
            <p className="text-xl font-bold leading-tight text-[#2b2628]">₹{total}</p>
            <p className="text-xs font-semibold text-green-700">
              {discount > 0 ? `You save ₹${discount}` : 'Free delivery'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy || !paymentReady}
            className="min-h-[46px] min-w-40 px-5 text-sm shadow-md disabled:cursor-not-allowed disabled:opacity-50 sm:min-w-48 sm:text-base"
            onClick={step === 'review' ? continueToPayment : placeOrder}
          >
            {busy ? 'Placing order...' : step === 'review' ? 'Continue' : 'Place Order'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Orders({ user }: { user?: User }) {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refundOrderId, setRefundOrderId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundMsg, setRefundMsg] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);

  useEffect(() => {
    const loader = user?.firebaseUid
      ? listMyCloudOrders(user.firebaseUid)
      : api<Order[]>('/orders');
    loader
      .then(setOrders)
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, [user?.firebaseUid]);

  const submitRefund = async (o: Order) => {
    if (!user?.firebaseUid) return;
    setRefundBusy(true);
    setRefundMsg('');
    try {
      await createRefundRequest({
        orderId: String(o.id),
        orderNumber: o.orderNumber || String(o.id),
        buyerId: user.firebaseUid,
        buyerName: user.fullName,
        sellerId: o.sellerId || '',
        amount: o.total,
        reason: refundReason,
      });
      setRefundMsg(`Refund request submitted for ${o.orderNumber || o.id}.`);
      setRefundOrderId(null);
      setRefundReason('');
    } catch (err) {
      setRefundMsg(err instanceof Error ? err.message : 'Could not submit refund request.');
    } finally {
      setRefundBusy(false);
    }
  };

  return (
    <section className="mt-8 space-y-3">
      <h3 className="font-serif text-2xl font-bold text-[#6e1f35]">My orders</h3>
      {refundMsg && (
        <p className="rounded-xl border border-[#eadcd8] bg-white px-4 py-2 text-xs font-medium text-[#6e1f35]">
          {refundMsg}
        </p>
      )}
      {loading && <p className="text-sm text-[#6b5c60]">Loading orders...</p>}
      {!loading && orders.length === 0 && (
        <p className={box + ' text-sm text-[#6b5c60]'}>
          No orders yet. Click Buy Now on any product to place your first order!
        </p>
      )}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {orders.map(o => (
          <div key={String(o.id)} className={box + ' space-y-1.5 text-sm shadow-xs'}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[#2b2628] tabular-nums">Order #{o.id}</span>
              <span className="text-xs font-bold text-green-800">
                {o.status === 'PLACED'
                  ? 'Confirmed'
                  : o.status === 'PAYMENT_SUBMITTED'
                    ? 'Payment Submitted'
                    : o.status}
              </span>
            </div>
            <p className="break-words font-medium text-[#463b3e]">{o.items}</p>
            {o.sellerName && (
              <p className="text-[11px] text-[#6b5c60]">
                Seller: <b>{o.sellerName}</b>
                {o.paymentStatus ? ` · Payment: ${o.paymentStatus}` : ''}
                {o.settlementStatus ? ` · Settlement: ${o.settlementStatus}` : ''}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6b5c60]">
              <span className="tabular-nums">
                <b className="text-[#6e1f35]">₹{o.total}</b> · {paymentLabel(o.method)}
                {o.utr ? (o.commissionUtr ? ` · Seller UTR: ${o.utr}` : ` · UTR: ${o.utr}`) : ''}
                {o.commissionUtr ? ` · Fee UTR: ${o.commissionUtr}` : ''}
              </span>
              {o.createdAt && (
                <span>
                  {new Date(o.createdAt).toLocaleDateString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric',
                  })}
                </span>
              )}
            </div>
            {o.address && (
              <p className="break-words border-t border-[#f3e7e3] pt-1.5 text-xs text-[#6b5c60]">
                <MapPin className="mr-1 inline h-3.5 w-3.5 text-[#6e1f35]" />
                {o.address}
              </p>
            )}
            {user?.firebaseUid && o.status !== 'CANCELLED' && o.status !== 'REFUNDED' && (
              <div className="pt-1">
                {refundOrderId === String(o.id) ? (
                  <div className="space-y-2 rounded-xl border border-[#eadcd8] bg-[#fdf9f6] p-2.5">
                    <input
                      placeholder="Reason for refund / dispute..."
                      value={refundReason}
                      onChange={e => setRefundReason(e.target.value)}
                      className="!py-1.5 text-xs"
                    />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={refundBusy}
                        onClick={() => void submitRefund(o)}
                        className="min-h-[32px] !px-3 !py-1 text-xs"
                      >
                        {refundBusy ? 'Submitting...' : 'Submit'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setRefundOrderId(null);
                          setRefundReason('');
                        }}
                        className="min-h-[32px] !border !border-[#eadcd8] !bg-white !px-3 !py-1 text-xs !text-[#6e1f35]"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setRefundOrderId(String(o.id))}
                    className="min-h-[30px] !border !border-[#eadcd8] !bg-white !px-2.5 !py-0.5 text-[11px] !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                  >
                    Request Refund / Dispute
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
