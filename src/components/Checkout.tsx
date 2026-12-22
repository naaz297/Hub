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
import { photos } from '../photo';
import type { DeliveryAddress, Order, PaymentMethod, Product, User } from '../types';

const box = 'rounded-2xl border border-[#eadcd8] bg-white p-4';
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
  return 'UPI (PhonePe / GPay / BHIM)';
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
  const [utr, setUtr] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [placedOrder, setPlacedOrder] = useState<Order | null>(null);

  useEffect(() => {
    api<{ upiId?: string }>('/upi')
      .then(d => {
        if (d.upiId && d.upiId.trim()) setUpiId(d.upiId.trim());
      })
      .catch(() => {
        setUpiId(DEFAULT_UPI_ID);
      });
  }, []);

  const qtyOf = (p: Product) => quantities[p.id] || 1;
  const total = items.reduce((sum, p) => sum + p.price * qtyOf(p), 0);
  const mrp = items.reduce((sum, p) => sum + Math.max(p.original || 0, p.price) * qtyOf(p), 0);
  const discount = Math.max(0, mrp - total);

  const upiLink = `upi://pay?pa=${encodeURIComponent(upiId).replace('%40', '@')}&pn=CampusCart&am=${total}&cu=INR&tn=${encodeURIComponent('CampusCart Order')}`;
  const paytmLink = `paytmmp://pay?pa=${encodeURIComponent(upiId).replace('%40', '@')}&pn=CampusCart&am=${total}&cu=INR&tn=${encodeURIComponent('CampusCart Order')}`;

  useEffect(() => {
    if ((method === 'UPI' || method === 'PAYTM') && upiId && total > 0) {
      QRCode.toDataURL(method === 'PAYTM' ? upiLink : upiLink, {
        width: 220,
        margin: 1,
        color: { dark: '#2b2628', light: '#ffffff' },
      })
        .then(setQr)
        .catch(() => setQr(''));
    }
  }, [upiLink, method, upiId, total]);

  const setAddrField = <K extends keyof DeliveryAddress>(key: K, val: DeliveryAddress[K]) => {
    setAddress(prev => ({ ...prev, [key]: val }));
  };

  const updateQty = (p: Product, delta: number) => {
    const next = Math.min(Math.max(1, qtyOf(p) + delta), Math.max(1, p.quantity));
    setQuantities(prev => ({ ...prev, [p.id]: next }));
  };

  const copyUpi = async () => {
    try {
      await navigator.clipboard.writeText(upiId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      fail('Copy failed. Please copy manually: ' + upiId);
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
    if ((method === 'UPI' || method === 'PAYTM') && !/^\d{12}$/.test(utr.trim())) {
      fail(`Pay ₹${total} to ${upiId} first, then enter the 12-digit UTR number`);
      return;
    }
    setBusy(true);
    fail('');
    try {
      const formattedAddress = `${address.fullName.trim()} (${address.phone.trim()}) — ${address.houseNo.trim()}, ${address.area.trim()}, ${address.city.trim()}, ${address.state.trim()} - ${address.pincode.trim()} [${address.type}]`;
      const order = await api<Order>('/orders', 'POST', {
        method,
        address: formattedAddress,
        deliveryAddress: address,
        productId,
        quantities,
        utr: method === 'COD' ? null : utr.trim(),
      });
      setPlacedOrder(order);
      setStep('confirmed');
      scrollTo({ top: 0, behavior: 'smooth' });
      await onOrderPlaced(order);
    } catch (e) {
      fail(e instanceof Error ? e.message : 'Could not place order');
    } finally {
      setBusy(false);
    }
  };

  // Confirmation view (Meesho-style Order Placed screen)
  if (step === 'confirmed' && placedOrder) {
    return (
      <div className="mx-auto max-w-lg py-6">
        <div className={box + ' space-y-5 p-6 text-center shadow-sm'}>
          <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-green-100 text-green-700">
            <CheckCircle2 className="h-10 w-10" />
          </div>
          <div>
            <h2 className="font-serif text-3xl font-bold text-[#6e1f35]">Order Placed!</h2>
            <p className="mt-1 text-sm text-[#5c4f52]">
              Order ID <b>#{placedOrder.id}</b> · Thank you for shopping with CampusCart
            </p>
          </div>

          <div className="rounded-2xl border border-[#eadcd8] bg-[#fdf9f6] p-4 text-left text-sm space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[#6b5c60]">Payment Method</span>
              <span className="font-bold text-[#2b2628]">{paymentLabel(placedOrder.method)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#6b5c60]">Status</span>
              <span className="rounded-lg bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800">
                {placedOrder.status === 'PLACED' ? 'Confirmed (COD)' : 'Payment Submitted'}
              </span>
            </div>
            {placedOrder.utr && (
              <div className="flex items-center justify-between">
                <span className="text-[#6b5c60]">UTR / Ref ID</span>
                <span className="font-mono font-semibold text-[#2b2628]">{placedOrder.utr}</span>
              </div>
            )}
            <div className="border-t border-[#eadcd8] pt-2.5">
              <p className="mb-1 flex items-center gap-1.5 font-semibold text-[#6e1f35]">
                <MapPin className="h-4 w-4" /> Delivery Address
              </p>
              <p className="text-[#463b3e]">{placedOrder.address}</p>
            </div>
            <div className="border-t border-[#eadcd8] pt-2.5 space-y-1.5">
              <p className="font-semibold text-[#6e1f35]">Items Ordered</p>
              {placedOrder.lineItems?.map(item => (
                <div key={item.productId} className="flex items-center justify-between">
                  <span>{item.name} × {item.quantity}</span>
                  <b>₹{item.price * item.quantity}</b>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-[#eadcd8] pt-2 text-base font-bold">
                <span>Order Total</span>
                <span className="text-[#6e1f35]">₹{placedOrder.total}</span>
              </div>
            </div>
          </div>

          <p className="flex items-center justify-center gap-1.5 text-xs text-[#6b5c60]">
            <Truck className="h-4 w-4 text-green-700" />
            {placedOrder.method === 'COD'
              ? 'Pay cash when your order is delivered.'
              : `Payment to ${placedOrder.upiId || upiId} will be verified shortly.`}
          </p>

          <div className="grid gap-2 sm:grid-cols-2">
            <button type="button" onClick={onBackToShop}>
              Continue Shopping
            </button>
            <button
              type="button"
              className="!border !border-[#6e1f35] !bg-white !text-[#6e1f35] hover:!bg-[#f6e1e1]"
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

  return (
    <div className="mx-auto max-w-2xl pb-28">
      {/* Meesho-style Stepper Header */}
      <div className="mb-4 flex items-center justify-between gap-2">
        <button
          type="button"
          className="flex items-center gap-1 !border !border-[#eadcd8] !bg-white !px-3 !py-2 text-sm !text-[#6e1f35] hover:!bg-[#f6e1e1]"
          onClick={() => (step === 'payment' ? setStep('review') : onBackToShop())}
        >
          <ArrowLeft className="h-4 w-4" />
          Back
        </button>
        <div className="flex items-center gap-2 text-xs font-semibold sm:text-sm">
          <span className={step === 'review' ? 'text-[#6e1f35]' : 'text-green-700'}>
            1. Review & Address
          </span>
          <span className="h-0.5 w-6 bg-[#eadcd8]" />
          <span className={step === 'payment' ? 'text-[#6e1f35]' : 'text-gray-400'}>
            2. Payment
          </span>
          <span className="h-0.5 w-6 bg-[#eadcd8]" />
          <span className="text-gray-400">3. Placed</span>
        </div>
      </div>

      <div className="grid gap-3">
        {step === 'review' ? (
          <>
            {/* Selected Products Summary */}
            <div className={box + ' space-y-3'}>
              <h2 className="font-serif text-xl font-bold text-[#6e1f35]">
                {productId ? 'Buy Now — Product Summary' : 'Order Review'}
              </h2>
              {items.map(p => {
                const img = photos(p)[0];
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
                    <div className="grid h-24 w-24 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#f6e1e1]">
                      {img ? (
                        <img
                          src={img}
                          onError={e => e.currentTarget.remove()}
                          alt={p.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="text-3xl">🛍️</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-bold text-[#2b2628]">{p.name}</p>
                      <p className="text-xs text-[#6b5c60]">
                        {p.condition} · Seller: {p.seller}
                      </p>
                      <div className="mt-1 flex flex-wrap items-baseline gap-2">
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
                      <div className="mt-2 flex items-center gap-2">
                        <span className="text-xs font-semibold text-[#5c4f52]">Qty:</span>
                        <div className="flex items-center overflow-hidden rounded-lg border border-[#eadcd8] bg-[#fdf9f6]">
                          <button
                            type="button"
                            className="!rounded-none !bg-transparent !px-2.5 !py-0.5 text-sm !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                            onClick={() => updateQty(p, -1)}
                          >
                            −
                          </button>
                          <span className="min-w-7 text-center text-xs font-bold">{q}</span>
                          <button
                            type="button"
                            className="!rounded-none !bg-transparent !px-2.5 !py-0.5 text-sm !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                            onClick={() => updateQty(p, 1)}
                          >
                            +
                          </button>
                        </div>
                        <span className="text-[11px] text-[#6b5c60]">({maxQ} in stock)</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Meesho-style Delivery Address Form */}
            <div className={box + ' space-y-3'}>
              <h3 className="flex items-center gap-2 font-serif text-xl font-bold text-[#2b2628]">
                <MapPin className="h-5 w-5 text-[#6e1f35]" />
                Delivery Address
              </h3>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  Full Name *
                  <input
                    required
                    maxLength={80}
                    placeholder="Enter full name"
                    value={address.fullName}
                    onChange={e => setAddrField('fullName', e.target.value)}
                  />
                </label>
                <label className="text-sm font-medium">
                  Mobile Number *
                  <input
                    required
                    inputMode="numeric"
                    maxLength={10}
                    placeholder="10-digit mobile number"
                    value={address.phone}
                    onChange={e => setAddrField('phone', e.target.value.replace(/\D/g, '').slice(0, 10))}
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  House / Flat / Hostel Room *
                  <input
                    required
                    maxLength={120}
                    placeholder="Room 204, Girls Hostel / House no."
                    value={address.houseNo}
                    onChange={e => setAddrField('houseNo', e.target.value)}
                  />
                </label>
                <label className="text-sm font-medium">
                  Pincode *
                  <input
                    required
                    inputMode="numeric"
                    maxLength={6}
                    placeholder="6-digit pincode"
                    value={address.pincode}
                    onChange={e => setAddrField('pincode', e.target.value.replace(/\D/g, '').slice(0, 6))}
                  />
                </label>
              </div>

              <label className="block text-sm font-medium">
                Road Name / Area / College Campus *
                <input
                  required
                  maxLength={140}
                  placeholder="Sector, street, landmark or college name"
                  value={address.area}
                  onChange={e => setAddrField('area', e.target.value)}
                />
              </label>

              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  City *
                  <input
                    required
                    maxLength={60}
                    placeholder="City"
                    value={address.city}
                    onChange={e => setAddrField('city', e.target.value)}
                  />
                </label>
                <label className="text-sm font-medium">
                  State *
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
                    className={`!px-3.5 !py-1.5 text-xs ${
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
            <div className={box + ' flex items-start justify-between gap-3 text-sm'}>
              <div>
                <p className="font-bold text-[#2b2628]">
                  Deliver to: {address.fullName} · {address.phone}
                </p>
                <p className="mt-0.5 text-[#5c4f52]">
                  {address.houseNo}, {address.area}, {address.city}, {address.state} - {address.pincode}{' '}
                  <span className="font-semibold text-[#6e1f35]">({address.type})</span>
                </p>
              </div>
              <button
                type="button"
                className="shrink-0 !border !border-[#6e1f35] !bg-white !px-3 !py-1 text-xs !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                onClick={() => setStep('review')}
              >
                Change
              </button>
            </div>

            {/* Payment Method Selector */}
            <div className={box + ' space-y-3'}>
              <h3 className="font-serif text-xl font-bold text-[#2b2628]">Select Payment Method</h3>

              {/* Cash on Delivery */}
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 transition ${
                  method === 'COD' ? 'border-[#6e1f35] bg-[#fdf5f2]' : 'border-[#eadcd8] bg-white hover:bg-[#fdf9f6]'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  className="mt-1 !w-auto accent-[#6e1f35]"
                  checked={method === 'COD'}
                  onChange={() => setMethod('COD')}
                />
                <Banknote className="mt-0.5 h-5 w-5 shrink-0 text-green-700" />
                <div className="flex-1">
                  <p className="font-bold text-[#2b2628]">Cash on Delivery (COD)</p>
                  <p className="text-xs text-[#6b5c60]">Pay in cash when your order arrives at your hostel or door.</p>
                </div>
                <b className="text-sm text-[#6e1f35]">₹{total}</b>
              </label>

              {/* UPI */}
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 transition ${
                  method === 'UPI' ? 'border-[#6e1f35] bg-[#fdf5f2]' : 'border-[#eadcd8] bg-white hover:bg-[#fdf9f6]'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  className="mt-1 !w-auto accent-[#6e1f35]"
                  checked={method === 'UPI'}
                  onChange={() => setMethod('UPI')}
                />
                <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-[#6e1f35]" />
                <div className="flex-1">
                  <p className="font-bold text-[#2b2628]">UPI (PhonePe / GPay / BHIM / Any App)</p>
                  <p className="text-xs text-[#6b5c60]">Instant transfer to <b>{upiId}</b></p>
                </div>
                <b className="text-sm text-[#6e1f35]">₹{total}</b>
              </label>

              {/* Paytm */}
              <label
                className={`flex cursor-pointer items-start gap-3 rounded-2xl border-2 p-3.5 transition ${
                  method === 'PAYTM' ? 'border-[#6e1f35] bg-[#fdf5f2]' : 'border-[#eadcd8] bg-white hover:bg-[#fdf9f6]'
                }`}
              >
                <input
                  type="radio"
                  name="paymentMethod"
                  className="mt-1 !w-auto accent-[#6e1f35]"
                  checked={method === 'PAYTM'}
                  onChange={() => setMethod('PAYTM')}
                />
                <Wallet className="mt-0.5 h-5 w-5 shrink-0 text-[#0070ba]" />
                <div className="flex-1">
                  <p className="font-bold text-[#2b2628]">Paytm (UPI / Wallet)</p>
                  <p className="text-xs text-[#6b5c60]">Pay directly via Paytm to <b>{upiId}</b></p>
                </div>
                <b className="text-sm text-[#6e1f35]">₹{total}</b>
              </label>

              {/* UPI / Paytm Details Panel */}
              {(method === 'UPI' || method === 'PAYTM') && (
                <div className="grid justify-items-center gap-3 rounded-2xl border border-[#eadcd8] bg-[#fdf9f6] p-4 text-center">
                  <p className="text-sm font-semibold text-[#2b2628]">
                    Scan QR or pay <b className="text-[#6e1f35]">₹{total}</b> via{' '}
                    <b>{method === 'PAYTM' ? 'Paytm' : 'any UPI app'}</b>
                  </p>

                  {qr && (
                    <div className="rounded-2xl border border-[#eadcd8] bg-white p-2.5 shadow-sm">
                      <img src={qr} alt={`${method} QR code for ₹${total}`} className="h-44 w-44" />
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-center gap-2 rounded-xl border border-[#eadcd8] bg-white px-3 py-2">
                    <span className="text-xs text-[#6b5c60]">UPI ID:</span>
                    <b className="font-mono text-sm text-[#2b2628]">{upiId}</b>
                    <button
                      type="button"
                      onClick={copyUpi}
                      className="flex items-center gap-1 !bg-[#f6e1e1] !px-2.5 !py-1 text-xs !text-[#6e1f35] hover:!bg-[#ead0d0]"
                    >
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  <a
                    href={method === 'PAYTM' ? paytmLink : upiLink}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-[#6e1f35] px-4 py-2 text-sm font-semibold text-white hover:bg-[#561729]"
                  >
                    <ExternalLink className="h-4 w-4" />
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

        {/* Price Details Breakdown */}
        <div className={box + ' space-y-2 text-sm'}>
          <h3 className="text-base font-bold text-[#2b2628]">Price Details</h3>
          <p className="flex justify-between text-[#5c4f52]">
            <span>Total Product Price ({items.reduce((s, p) => s + qtyOf(p), 0)} item{items.reduce((s, p) => s + qtyOf(p), 0) > 1 ? 's' : ''})</span>
            <span>₹{mrp}</span>
          </p>
          <p className="flex justify-between text-green-700">
            <span>Total Discount</span>
            <span>− ₹{discount}</span>
          </p>
          <p className="flex justify-between text-green-700">
            <span>Delivery Charges</span>
            <span>FREE</span>
          </p>
          <p className="flex justify-between border-t border-[#eadcd8] pt-2.5 text-lg font-bold text-[#2b2628]">
            <span>Order Total</span>
            <span className="text-[#6e1f35]">₹{total}</span>
          </p>
          <p className="flex items-center gap-1.5 pt-1 text-xs text-[#6b5c60]">
            <ShieldCheck className="h-4 w-4 text-green-700" />
            100% Safe Payments · Verified CampusCart Checkout
          </p>
        </div>
      </div>

      {/* Sticky Bottom Bar (Meesho style) */}
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[#eadcd8] bg-white/95 px-4 py-3 shadow-lg backdrop-blur-sm">
        <div className="mx-auto flex max-w-2xl items-center justify-between gap-4">
          <div>
            <p className="text-xl font-bold leading-tight text-[#2b2628]">₹{total}</p>
            <p className="text-xs font-semibold text-green-700">
              {discount > 0 ? `You save ₹${discount}` : 'Free delivery'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            className="min-w-44 py-3 text-base shadow-md"
            onClick={step === 'review' ? continueToPayment : placeOrder}
          >
            {busy
              ? 'Placing order...'
              : step === 'review'
                ? 'Continue'
                : 'Place Order'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function Orders() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<Order[]>('/orders')
      .then(setOrders)
      .catch(() => setOrders([]))
      .finally(() => setLoading(false));
  }, []);

  return (
    <section className="mt-6 space-y-3">
      <h3 className="font-serif text-2xl font-bold text-[#6e1f35]">My orders</h3>
      {loading && <p className="text-sm text-[#6b5c60]">Loading orders...</p>}
      {!loading && orders.length === 0 && (
        <p className={box + ' text-sm text-[#6b5c60]'}>No orders yet. Click Buy Now on any product to place your first order!</p>
      )}
      {orders.map(o => (
        <div key={o.id} className={box + ' space-y-1.5 text-sm shadow-sm'}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-[#2b2628]">Order #{o.id}</span>
            <span className="rounded-lg bg-green-100 px-2.5 py-0.5 text-xs font-bold text-green-800">
              {o.status === 'PLACED' ? 'Confirmed' : o.status === 'PAYMENT_SUBMITTED' ? 'Payment Submitted' : o.status}
            </span>
          </div>
          <p className="font-medium text-[#463b3e]">{o.items}</p>
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#6b5c60]">
            <span>
              <b className="text-[#6e1f35]">₹{o.total}</b> · {paymentLabel(o.method)}
              {o.utr ? ` · UTR: ${o.utr}` : ''}
            </span>
            {o.createdAt && (
              <span>{new Date(o.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
            )}
          </div>
          {o.address && (
            <p className="border-t border-[#f3e7e3] pt-1.5 text-xs text-[#6b5c60]">
              <MapPin className="mr-1 inline h-3.5 w-3.5 text-[#6e1f35]" />
              {o.address}
            </p>
          )}
        </div>
      ))}
    </section>
  );
}
