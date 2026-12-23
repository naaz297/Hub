import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Bell,
  CheckCircle2,
  CreditCard,
  IndianRupee,
  Package,
  ShieldCheck,
  Store,
} from 'lucide-react';
import {
  computeSplit,
  fetchCommissionRate,
  fetchMyNotifications,
  fetchMyPaymentAccount,
  fetchMySellerProducts,
  fetchMySellerProfile,
  fetchMySellerSettlements,
  markNotificationRead,
  registerOrUpdateSellerProfile,
  saveSellerPaymentAccount,
} from '../marketplaceStore';
import type {
  MarketplaceProductRecord,
  NotificationRecord,
  SellerPaymentAccountRecord,
  SellerProfileRecord,
  SettlementRecord,
  User,
} from '../types';

const box = 'rounded-2xl border border-[#eadcd8] bg-white p-4 sm:p-5';
const soft = '!border !border-[#eadcd8] !bg-white !text-[#6e1f35] hover:!bg-[#f6e1e1]';

function statusBadge(status: string): string {
  switch (status) {
    case 'APPROVED':
    case 'ACTIVE':
    case 'VERIFIED':
    case 'SETTLED':
    case 'SUCCESS':
      return 'bg-green-50 text-green-800 border-green-200';
    case 'SUSPENDED':
    case 'REJECTED':
    case 'FAILED':
      return 'bg-red-50 text-red-800 border-red-200';
    case 'SOLD':
    case 'PROCESSING':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

interface SellerDashboardProps {
  user: User;
  onStartSelling: () => void;
  onMessage: (text: string) => void;
}

export default function SellerDashboard({ user, onStartSelling, onMessage }: SellerDashboardProps) {
  const uid = user.firebaseUid;
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<SellerProfileRecord | null>(null);
  const [paymentAcct, setPaymentAcct] = useState<SellerPaymentAccountRecord | null>(null);
  const [products, setProducts] = useState<MarketplaceProductRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [commissionRate, setCommissionRate] = useState(2);

  const [storeName, setStoreName] = useState('');
  const [college, setCollege] = useState(user.college || '');
  const [bio, setBio] = useState('');
  const [savingSeller, setSavingSeller] = useState(false);

  const [payoutMethod, setPayoutMethod] = useState<'UPI' | 'BANK' | 'BOTH'>('UPI');
  const [upiId, setUpiId] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [ifscCode, setIfscCode] = useState('');
  const [savingPayout, setSavingPayout] = useState(false);

  const [showSetup, setShowSetup] = useState(false);

  const loadSellerData = useCallback(async () => {
    if (!uid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [p, acct, prods, stls, notifs, rate] = await Promise.all([
        fetchMySellerProfile(uid),
        fetchMyPaymentAccount(uid),
        fetchMySellerProducts(uid).catch(() => [] as MarketplaceProductRecord[]),
        fetchMySellerSettlements(uid),
        fetchMyNotifications(uid),
        fetchCommissionRate(),
      ]);
      setProfile(p);
      setPaymentAcct(acct);
      setProducts(prods);
      setSettlements(stls);
      setNotifications(notifs);
      setCommissionRate(rate);
      if (p) {
        setStoreName(p.storeName);
        setCollege(p.college || user.college || '');
        setBio(p.bio || '');
      }
      if (acct) {
        setPayoutMethod(acct.payoutMethod);
        setUpiId(acct.upiId || '');
        setAccountHolder(acct.accountHolder || '');
        setBankName(acct.bankName || '');
        setIfscCode(acct.ifscCode || '');
      }
    } finally {
      setLoading(false);
    }
  }, [uid, user.college]);

  useEffect(() => {
    void loadSellerData();
  }, [loadSellerData]);

  if (!uid) {
    return (
      <section className="mt-8">
        <div className={box + ' space-y-2 text-sm text-[#5c4f52]'}>
          <p className="flex items-center gap-2 font-serif text-xl font-bold text-[#6e1f35]">
            <Store className="h-5 w-5" />
            Seller Dashboard
          </p>
          <p>
            Sign in with <b>Continue with Google</b> to register as a CampusCart seller, add your
            payout UPI/bank details securely, track commissions, and receive live order alerts.
          </p>
        </div>
      </section>
    );
  }

  async function handleSaveSeller(e: FormEvent) {
    e.preventDefault();
    if (!uid) return;
    setSavingSeller(true);
    try {
      const saved = await registerOrUpdateSellerProfile({
        uid,
        storeName,
        fullName: user.fullName,
        college,
        bio,
      });
      setProfile(saved);
      onMessage(
        profile
          ? 'Seller profile updated.'
          : 'Seller registration submitted! Add your UPI or bank settlement details below.'
      );
      setShowSetup(true);
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Could not save seller profile.');
    } finally {
      setSavingSeller(false);
    }
  }

  async function handleSavePayout(e: FormEvent) {
    e.preventDefault();
    if (!uid) return;
    setSavingPayout(true);
    try {
      const saved = await saveSellerPaymentAccount({
        uid,
        payoutMethod,
        upiId,
        accountHolder,
        bankName,
        accountNumber,
        ifscCode,
      });
      setPaymentAcct(saved);
      setAccountNumber('');
      setProfile(prev =>
        prev
          ? {
              ...prev,
              onboardingStatus: 'PENDING',
              maskedUpiHint: saved.maskedUpiId,
              hasBankAccount: payoutMethod === 'BANK' || payoutMethod === 'BOTH',
            }
          : prev
      );
      onMessage('Private settlement details saved securely for verification.');
    } catch (err) {
      onMessage(err instanceof Error ? err.message : 'Could not save payout details.');
    } finally {
      setSavingPayout(false);
    }
  }

  async function handleMarkRead(id: string) {
    await markNotificationRead(id);
    setNotifications(prev => prev.map(n => (n.id === id ? { ...n, read: true } : n)));
  }

  const totalListed = products.length;
  const totalSold = products.filter(p => p.sold || p.status === 'SOLD').length;
  const grossSales = settlements
    .filter(s => s.paymentStatus !== 'FAILED' && s.paymentStatus !== 'REFUNDED')
    .reduce((sum, s) => sum + s.grossAmount, 0);
  const totalCommission = settlements
    .filter(s => s.paymentStatus !== 'FAILED' && s.paymentStatus !== 'REFUNDED')
    .reduce((sum, s) => sum + s.commissionAmount, 0);
  const netEarnings = settlements
    .filter(s => s.paymentStatus !== 'FAILED' && s.paymentStatus !== 'REFUNDED')
    .reduce((sum, s) => sum + s.sellerAmount, 0);
  const unreadNotifs = notifications.filter(n => !n.read).length;
  const exampleSplit = computeSplit(300, commissionRate);

  return (
    <section className="mt-8 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-2 font-serif text-2xl font-bold text-[#6e1f35]">
            <Store className="h-5 w-5" />
            Seller Dashboard
          </h3>
          <p className="text-xs text-[#6b5c60] sm:text-sm">
            Manage your student store, payout account, product statuses, and earnings
          </p>
        </div>
        {profile && (
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-lg border px-2.5 py-1 text-xs font-bold ${statusBadge(profile.status)}`}>
              Store: {profile.status}
            </span>
            <button type="button" onClick={onStartSelling} className="min-h-[38px] !px-4 !py-1.5 text-xs">
              + Add Product
            </button>
          </div>
        )}
      </div>

      {loading ? (
        <div className={box + ' text-sm text-[#6b5c60]'}>Loading seller dashboard...</div>
      ) : !profile ? (
        <form onSubmit={handleSaveSeller} className={box + ' grid gap-3'}>
          <p className="text-sm font-semibold text-[#2b2628]">
            Become a CampusCart Seller
          </p>
          <p className="text-xs text-[#5c4f52]">
            Register as a seller to list items for campus students. Platform commission is{' '}
            <b>{commissionRate}%</b> (e.g. ₹300 item → ₹{exampleSplit.commissionAmount} fee,{' '}
            <b>₹{exampleSplit.sellerAmount}</b> seller payout).
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="text-xs font-medium text-[#463b3e] sm:text-sm">
              <span className="mb-1 block">Store Name *</span>
              <input
                required
                minLength={2}
                maxLength={80}
                value={storeName}
                onChange={e => setStoreName(e.target.value)}
                placeholder="e.g. Naaz Campus Finds"
              />
            </label>
            <label className="text-xs font-medium text-[#463b3e] sm:text-sm">
              <span className="mb-1 block">College *</span>
              <input
                required
                maxLength={140}
                value={college}
                onChange={e => setCollege(e.target.value)}
                placeholder="Your college name"
              />
            </label>
          </div>
          <label className="text-xs font-medium text-[#463b3e] sm:text-sm">
            <span className="mb-1 block">Short Bio (optional)</span>
            <textarea
              rows={2}
              maxLength={400}
              value={bio}
              onChange={e => setBio(e.target.value)}
              placeholder="Books, hostel essentials, electronics..."
            />
          </label>
          <button type="submit" disabled={savingSeller} className="min-h-[42px] sm:w-52">
            {savingSeller ? 'Registering...' : 'Register as Seller'}
          </button>
        </form>
      ) : (
        <>
          {/* Seller KPI Summary */}
          <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#eadcd8] bg-white p-3.5">
              <p className="text-xs font-medium text-[#6b5c60]">Listed Products</p>
              <p className="mt-1 text-2xl font-bold text-[#2b2628] tabular-nums">{totalListed}</p>
            </div>
            <div className="rounded-2xl border border-[#eadcd8] bg-white p-3.5">
              <p className="text-xs font-medium text-[#6b5c60]">Sold Products</p>
              <p className="mt-1 text-2xl font-bold text-[#6e1f35] tabular-nums">{totalSold}</p>
            </div>
            <div className="rounded-2xl border border-[#eadcd8] bg-white p-3.5">
              <p className="text-xs font-medium text-[#6b5c60]">Net Earnings</p>
              <p className="mt-1 text-2xl font-bold text-green-700 tabular-nums">₹{netEarnings}</p>
              <p className="text-[11px] text-[#6b5c60] tabular-nums">
                Gross ₹{grossSales} · Fee ₹{totalCommission}
              </p>
            </div>
            <div className="rounded-2xl border border-[#eadcd8] bg-white p-3.5">
              <p className="text-xs font-medium text-[#6b5c60]">Payout Setup</p>
              <p className={`mt-1 inline-block rounded-lg border px-2 py-0.5 text-xs font-bold ${statusBadge(profile.onboardingStatus)}`}>
                {profile.onboardingStatus}
              </p>
              {profile.maskedUpiHint && (
                <p className="mt-1 truncate font-mono text-[11px] text-[#5c4f52]">{profile.maskedUpiHint}</p>
              )}
            </div>
          </div>

          {/* Toggle Setup / Edit Forms */}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setShowSetup(s => !s)}
              className={soft + ' inline-flex min-h-[38px] items-center gap-1.5 !px-3.5 !py-1.5 text-xs'}
            >
              <CreditCard className="h-3.5 w-3.5" />
              {showSetup ? 'Hide Payment & Store Settings' : 'Manage Store & Payment Account'}
            </button>
            <button
              type="button"
              onClick={() => void loadSellerData()}
              className={soft + ' min-h-[38px] !px-3.5 !py-1.5 text-xs'}
            >
              Refresh Seller Data
            </button>
          </div>

          {showSetup && (
            <div className="grid gap-4 lg:grid-cols-2">
              <form onSubmit={handleSaveSeller} className={box + ' space-y-3'}>
                <p className="font-bold text-[#2b2628]">Seller Profile</p>
                <label className="block text-xs font-medium text-[#463b3e] sm:text-sm">
                  <span className="mb-1 block">Store Name *</span>
                  <input required maxLength={80} value={storeName} onChange={e => setStoreName(e.target.value)} />
                </label>
                <label className="block text-xs font-medium text-[#463b3e] sm:text-sm">
                  <span className="mb-1 block">College *</span>
                  <input required maxLength={140} value={college} onChange={e => setCollege(e.target.value)} />
                </label>
                <label className="block text-xs font-medium text-[#463b3e] sm:text-sm">
                  <span className="mb-1 block">Bio</span>
                  <textarea rows={2} maxLength={400} value={bio} onChange={e => setBio(e.target.value)} />
                </label>
                <button type="submit" disabled={savingSeller} className="min-h-[40px] w-full sm:w-44 text-xs">
                  {savingSeller ? 'Saving...' : 'Update Store'}
                </button>
              </form>

              <form onSubmit={handleSavePayout} className={box + ' space-y-3'}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="flex items-center gap-1.5 font-bold text-[#2b2628]">
                    <ShieldCheck className="h-4 w-4 text-green-700" />
                    Private Settlement Account
                  </p>
                  {paymentAcct && (
                    <span className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${statusBadge(paymentAcct.verificationStatus)}`}>
                      {paymentAcct.verificationStatus}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-[#6b5c60]">
                  Stored privately — never shown to buyers or other students. We never ask for UPI PINs, OTPs, or banking passwords.
                </p>

                <label className="block text-xs font-medium text-[#463b3e] sm:text-sm">
                  <span className="mb-1 block">Payout Method</span>
                  <select
                    value={payoutMethod}
                    onChange={e => setPayoutMethod(e.target.value as 'UPI' | 'BANK' | 'BOTH')}
                  >
                    <option value="UPI">UPI ID</option>
                    <option value="BANK">Bank Account (NEFT/IMPS)</option>
                    <option value="BOTH">Both UPI &amp; Bank</option>
                  </select>
                </label>

                {(payoutMethod === 'UPI' || payoutMethod === 'BOTH') && (
                  <label className="block text-xs font-medium text-[#463b3e] sm:text-sm">
                    <span className="mb-1 block">UPI ID *</span>
                    <input
                      required
                      placeholder="yourname@oksbi"
                      value={upiId}
                      onChange={e => setUpiId(e.target.value)}
                    />
                  </label>
                )}

                {(payoutMethod === 'BANK' || payoutMethod === 'BOTH') && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="text-xs font-medium text-[#463b3e]">
                      <span className="mb-1 block">Account Holder *</span>
                      <input required value={accountHolder} onChange={e => setAccountHolder(e.target.value)} />
                    </label>
                    <label className="text-xs font-medium text-[#463b3e]">
                      <span className="mb-1 block">Bank Name</span>
                      <input value={bankName} onChange={e => setBankName(e.target.value)} />
                    </label>
                    <label className="text-xs font-medium text-[#463b3e]">
                      <span className="mb-1 block">
                        Account Number * {paymentAcct?.accountNumberLast4 ? `(Saved ••••${paymentAcct.accountNumberLast4})` : ''}
                      </span>
                      <input
                        required
                        inputMode="numeric"
                        placeholder="9–18 digits"
                        value={accountNumber}
                        onChange={e => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 18))}
                      />
                    </label>
                    <label className="text-xs font-medium text-[#463b3e]">
                      <span className="mb-1 block">IFSC Code *</span>
                      <input
                        required
                        maxLength={11}
                        placeholder="SBIN0001234"
                        value={ifscCode}
                        onChange={e => setIfscCode(e.target.value.toUpperCase().slice(0, 11))}
                      />
                    </label>
                  </div>
                )}

                <button type="submit" disabled={savingPayout} className="min-h-[40px] w-full sm:w-52 text-xs">
                  {savingPayout ? 'Saving securely...' : 'Save Payment Details'}
                </button>
              </form>
            </div>
          )}

          {/* Product Moderation Statuses */}
          {products.length > 0 && (
            <div className={box + ' space-y-2.5'}>
              <p className="flex items-center gap-1.5 font-bold text-[#2b2628]">
                <Package className="h-4 w-4 text-[#6e1f35]" />
                Listing Statuses ({products.length})
              </p>
              <div className="divide-y divide-[#f3e7e3] text-xs sm:text-sm">
                {products.slice(0, 20).map(p => (
                  <div key={p.productId} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#2b2628]">{p.name}</p>
                      <p className="text-[11px] text-[#6b5c60] tabular-nums">
                        ₹{p.price} · Qty {p.quantity}
                        {p.rejectionReason ? ` · Note: ${p.rejectionReason}` : ''}
                      </p>
                    </div>
                    <span className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${statusBadge(p.status)}`}>
                      {p.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Notifications & Settlements */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className={box + ' space-y-2.5'}>
              <p className="flex items-center gap-1.5 font-bold text-[#2b2628]">
                <Bell className="h-4 w-4 text-[#6e1f35]" />
                Notifications {unreadNotifs > 0 ? `(${unreadNotifs} unread)` : ''}
              </p>
              {notifications.length === 0 ? (
                <p className="text-xs text-[#6b5c60]">No seller alerts yet. Order alerts appear here live.</p>
              ) : (
                <div className="divide-y divide-[#f3e7e3] text-xs">
                  {notifications.slice(0, 10).map(n => (
                    <div key={n.id} className={`flex items-start justify-between gap-2 py-2 ${n.read ? 'opacity-70' : ''}`}>
                      <div className="min-w-0">
                        <p className="font-semibold text-[#2b2628]">{n.title}</p>
                        <p className="break-words text-[#5c4f52]">{n.message}</p>
                      </div>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(n.id)}
                          className={soft + ' shrink-0 !px-2 !py-1 text-[10px]'}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className={box + ' space-y-2.5'}>
              <p className="flex items-center gap-1.5 font-bold text-[#2b2628]">
                <IndianRupee className="h-4 w-4 text-green-700" />
                Recent Settlements ({settlements.length})
              </p>
              {settlements.length === 0 ? (
                <p className="text-xs text-[#6b5c60]">No sales yet. Commission split &amp; payout records appear here after a purchase.</p>
              ) : (
                <div className="divide-y divide-[#f3e7e3] text-xs">
                  {settlements.slice(0, 10).map(s => (
                    <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 tabular-nums">
                      <div>
                        <p className="font-semibold text-[#2b2628]">{s.orderNumber}</p>
                        <p className="text-[11px] text-[#6b5c60]">
                          Sale ₹{s.grossAmount} · Fee ₹{s.commissionAmount} ({s.commissionRate}%)
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-green-700">₹{s.sellerAmount}</p>
                        <span className={`inline-block rounded border px-1.5 py-0.5 text-[10px] font-bold ${statusBadge(s.settlementStatus)}`}>
                          {s.settlementStatus}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  );
}
