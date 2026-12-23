import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  MapPin,
  Package,
  RefreshCw,
  Search,
  User as UserIcon,
  Mail,
  Phone,
  GraduationCap,
  Store,
  ShieldCheck,
  Percent,
  RotateCcw,
} from 'lucide-react';
import {
  adminFetchOrders,
  adminFetchUsers,
  adminUpdateOrderStatus,
  subscribeAdminOrders,
  subscribeAdminUsers,
} from '../cloudStore';
import {
  adminFetchAllProducts,
  adminFetchRefunds,
  adminFetchSellerPaymentAccounts,
  adminFetchSellers,
  adminFetchSettlements,
  adminModerateProduct,
  adminSaveCommissionRate,
  adminUpdateRefund,
  adminUpdateSellerStatus,
  adminUpdateSettlement,
  fetchCommissionRate,
} from '../marketplaceStore';
import { auth } from '../firebase';
import type {
  CloudOrderRecord,
  CloudUserRecord,
  MarketplaceProductRecord,
  OrderStatus,
  PaymentMethod,
  PaymentState,
  RefundRecord,
  RefundState,
  SellerPaymentAccountRecord,
  SellerProfileRecord,
  SettlementRecord,
  SettlementState,
} from '../types';

const STATUS_OPTIONS: OrderStatus[] = [
  'PLACED',
  'PAYMENT_SUBMITTED',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
  'REFUNDED',
];

const SETTLEMENT_OPTIONS: SettlementState[] = [
  'PENDING',
  'PROCESSING',
  'SETTLED',
  'FAILED',
  'REFUNDED',
];

const PAYMENT_OPTIONS: PaymentState[] = ['PENDING', 'SUCCESS', 'FAILED', 'REFUNDED'];

type AdminTab = 'orders' | 'sellers' | 'products' | 'commission' | 'refunds' | 'users';

function statusLabel(s: OrderStatus | string): string {
  switch (s) {
    case 'PLACED':
      return 'Placed (COD)';
    case 'PAYMENT_SUBMITTED':
      return 'Payment Submitted';
    case 'CONFIRMED':
      return 'Confirmed';
    case 'SHIPPED':
      return 'Shipped';
    case 'DELIVERED':
      return 'Delivered';
    case 'CANCELLED':
      return 'Cancelled';
    case 'REFUNDED':
      return 'Refunded';
    default:
      return s;
  }
}

function badgeTone(s: string): string {
  switch (s) {
    case 'APPROVED':
    case 'ACTIVE':
    case 'VERIFIED':
    case 'SETTLED':
    case 'SUCCESS':
    case 'PROCESSED':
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

function methodLabel(m: PaymentMethod): string {
  if (m === 'COD') return 'Cash on Delivery';
  if (m === 'PAYTM') return 'Paytm';
  if (m === 'GATEWAY') return 'Payment Gateway';
  return 'UPI';
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function parseReadableError(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Failed to load data';
  try {
    const parsed = JSON.parse(raw) as { error?: string };
    if (parsed?.error) return parsed.error;
  } catch {
    // Plain message
  }
  return raw;
}

export default function AdminPanel() {
  const [tab, setTab] = useState<AdminTab>('orders');
  const [orders, setOrders] = useState<CloudOrderRecord[]>([]);
  const [users, setUsers] = useState<CloudUserRecord[]>([]);
  const [sellers, setSellers] = useState<SellerProfileRecord[]>([]);
  const [sellerAccts, setSellerAccts] = useState<Record<string, SellerPaymentAccountRecord>>({});
  const [products, setProducts] = useState<MarketplaceProductRecord[]>([]);
  const [settlements, setSettlements] = useState<SettlementRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [commissionRate, setCommissionRate] = useState(2);
  const [rateInput, setRateInput] = useState('2');
  const [savingRate, setSavingRate] = useState(false);
  const [infoMsg, setInfoMsg] = useState('');

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [usersError, setUsersError] = useState('');
  const [queryText, setQueryText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [savingId, setSavingId] = useState<string | null>(null);
  const [rejectNotes, setRejectNotes] = useState<Record<string, string>>({});
  const [vendorIds, setVendorIds] = useState<Record<string, string>>({});
  const [transferRefs, setTransferRefs] = useState<Record<string, string>>({});

  const error = [ordersError, usersError].filter(Boolean).join(' · ');

  const loadMarketplaceData = useCallback(async () => {
    try {
      const [sList, accts, pList, stlList, rfdList, rate] = await Promise.all([
        adminFetchSellers().catch(() => [] as SellerProfileRecord[]),
        adminFetchSellerPaymentAccounts().catch(() => ({} as Record<string, SellerPaymentAccountRecord>)),
        adminFetchAllProducts().catch(() => [] as MarketplaceProductRecord[]),
        adminFetchSettlements().catch(() => [] as SettlementRecord[]),
        adminFetchRefunds().catch(() => [] as RefundRecord[]),
        fetchCommissionRate(),
      ]);
      setSellers(sList);
      setSellerAccts(accts);
      setProducts(pList);
      setSettlements(stlList);
      setRefunds(rfdList);
      setCommissionRate(rate);
      setRateInput(String(rate));
    } catch {
      // Keep existing state on transient errors
    }
  }, []);

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setOrdersError('');
    setUsersError('');
    try {
      const [fetchedOrders, fetchedUsers] = await Promise.all([
        adminFetchOrders(),
        adminFetchUsers(),
        loadMarketplaceData(),
      ]);
      setOrders(fetchedOrders);
      setUsers(fetchedUsers);
    } catch (err) {
      setOrdersError(parseReadableError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [loadMarketplaceData]);

  useEffect(() => {
    setLoading(true);
    let active = true;
    let unsubOrders: (() => void) | undefined;
    let unsubUsers: (() => void) | undefined;

    const cleanupSubs = () => {
      if (unsubOrders) {
        unsubOrders();
        unsubOrders = undefined;
      }
      if (unsubUsers) {
        unsubUsers();
        unsubUsers = undefined;
      }
    };

    const unsubAuth = onAuthStateChanged(auth, fbUser => {
      cleanupSubs();
      if (!active) return;
      if (!fbUser || !fbUser.emailVerified) {
        setLoading(false);
        setOrdersError('Please sign in with your verified Google admin account.');
        return;
      }

      void loadMarketplaceData();

      let ordersReady = false;
      let usersReady = false;
      const doneCheck = () => {
        if (active && ordersReady && usersReady) setLoading(false);
      };

      unsubOrders = subscribeAdminOrders(
        data => {
          if (!active) return;
          setOrders(data);
          setOrdersError('');
          ordersReady = true;
          doneCheck();
        },
        err => {
          if (!active) return;
          setOrdersError(parseReadableError(err));
          ordersReady = true;
          doneCheck();
        }
      );

      unsubUsers = subscribeAdminUsers(
        data => {
          if (!active) return;
          setUsers(data);
          setUsersError('');
          usersReady = true;
          doneCheck();
        },
        err => {
          if (!active) return;
          setUsersError(parseReadableError(err));
          usersReady = true;
          doneCheck();
        }
      );
    });

    return () => {
      active = false;
      cleanupSubs();
      unsubAuth();
    };
  }, [loadMarketplaceData]);

  const handleStatusChange = async (orderId: string, nextStatus: OrderStatus) => {
    setSavingId(orderId);
    setOrdersError('');
    try {
      await adminUpdateOrderStatus(orderId, nextStatus);
      setOrders(prev =>
        prev.map(o =>
          o.id === orderId ? { ...o, status: nextStatus, updatedAt: new Date().toISOString() } : o
        )
      );
    } catch (err) {
      setOrdersError(parseReadableError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleSaveCommission = async () => {
    const val = Number(rateInput);
    if (!Number.isFinite(val) || val < 0 || val > 50) {
      setOrdersError('Commission rate must be between 0% and 50%.');
      return;
    }
    setSavingRate(true);
    setInfoMsg('');
    setOrdersError('');
    try {
      const saved = await adminSaveCommissionRate(val);
      setCommissionRate(saved);
      setRateInput(String(saved));
      setInfoMsg(`CampusCart commission rate updated to ${saved}%.`);
    } catch (err) {
      setOrdersError(parseReadableError(err));
    } finally {
      setSavingRate(false);
    }
  };

  const handleSellerAction = async (
    seller: SellerProfileRecord,
    nextStatus: SellerProfileRecord['status'],
    nextOnboarding?: SellerProfileRecord['onboardingStatus']
  ) => {
    setSavingId(seller.uid);
    setOrdersError('');
    try {
      const vId = vendorIds[seller.uid] !== undefined ? vendorIds[seller.uid] : seller.gatewayVendorId;
      await adminUpdateSellerStatus(seller.uid, nextStatus, nextOnboarding, vId);
      setSellers(prev =>
        prev.map(s =>
          s.uid === seller.uid
            ? { ...s, status: nextStatus, onboardingStatus: nextOnboarding || s.onboardingStatus, gatewayVendorId: vId }
            : s
        )
      );
      setInfoMsg(`Seller "${seller.storeName}" updated.`);
    } catch (err) {
      setOrdersError(parseReadableError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleProductModeration = async (
    product: MarketplaceProductRecord,
    status: MarketplaceProductRecord['status']
  ) => {
    setSavingId(product.productId);
    setOrdersError('');
    try {
      const reason = rejectNotes[product.productId] || '';
      await adminModerateProduct(product, status, reason);
      setProducts(prev =>
        prev.map(p =>
          p.productId === product.productId
            ? { ...p, status, sold: status === 'SOLD', rejectionReason: status === 'REJECTED' ? reason : '' }
            : p
        )
      );
      setInfoMsg(`Product "${product.name}" marked ${status}.`);
    } catch (err) {
      setOrdersError(parseReadableError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleSettlementUpdate = async (
    s: SettlementRecord,
    nextSettlement: SettlementState,
    nextPayment: PaymentState
  ) => {
    setSavingId(s.id);
    setOrdersError('');
    try {
      const ref = transferRefs[s.id] !== undefined ? transferRefs[s.id] : s.gatewayTransferId;
      await adminUpdateSettlement(s, nextSettlement, nextPayment, ref);
      setSettlements(prev =>
        prev.map(x =>
          x.id === s.id ? { ...x, settlementStatus: nextSettlement, paymentStatus: nextPayment, gatewayTransferId: ref } : x
        )
      );
      setInfoMsg(`Settlement ${s.orderNumber} updated to ${nextSettlement}.`);
    } catch (err) {
      setOrdersError(parseReadableError(err));
    } finally {
      setSavingId(null);
    }
  };

  const handleRefundUpdate = async (r: RefundRecord, status: RefundState) => {
    setSavingId(r.id);
    setOrdersError('');
    try {
      const note = rejectNotes[r.id] || r.adminNote || '';
      await adminUpdateRefund(r, status, note);
      setRefunds(prev => prev.map(x => (x.id === r.id ? { ...x, status, adminNote: note } : x)));
      setInfoMsg(`Refund ${r.orderNumber} updated to ${status}.`);
    } catch (err) {
      setOrdersError(parseReadableError(err));
    } finally {
      setSavingId(null);
    }
  };

  const q = queryText.trim().toLowerCase();

  const filteredOrders = orders.filter(o => {
    if (statusFilter !== 'ALL' && o.status !== statusFilter) return false;
    if (!q) return true;
    return (
      o.orderNumber.toLowerCase().includes(q) ||
      o.customerName.toLowerCase().includes(q) ||
      o.customerEmail.toLowerCase().includes(q) ||
      o.customerPhone.toLowerCase().includes(q) ||
      o.itemsSummary.toLowerCase().includes(q) ||
      (o.sellerName || '').toLowerCase().includes(q) ||
      (o.sellerUpiId || '').toLowerCase().includes(q) ||
      o.utr.toLowerCase().includes(q) ||
      (o.commissionUtr || '').toLowerCase().includes(q)
    );
  });

  const filteredUsers = users.filter(u => {
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      u.college.toLowerCase().includes(q) ||
      u.phone.toLowerCase().includes(q)
    );
  });

  const filteredSellers = sellers.filter(s => {
    if (!q) return true;
    return (
      s.storeName.toLowerCase().includes(q) ||
      s.fullName.toLowerCase().includes(q) ||
      s.college.toLowerCase().includes(q)
    );
  });

  const filteredProducts = products.filter(p => {
    if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.sellerName.toLowerCase().includes(q) ||
      p.storeName.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q)
    );
  });

  const totalRevenue = orders
    .filter(o => o.status !== 'CANCELLED' && o.status !== 'REFUNDED')
    .reduce((sum, o) => sum + o.total, 0);
  const totalCommissionEarned = settlements
    .filter(s => s.paymentStatus !== 'FAILED' && s.paymentStatus !== 'REFUNDED')
    .reduce((sum, s) => sum + s.commissionAmount, 0);
  const totalSellerPayouts = settlements
    .filter(s => s.paymentStatus !== 'FAILED' && s.paymentStatus !== 'REFUNDED')
    .reduce((sum, s) => sum + s.sellerAmount, 0);
  const pendingVerify = orders.filter(
    o => o.status === 'PAYMENT_SUBMITTED' || o.status === 'PLACED'
  ).length;
  const maxBar = Math.max(1, totalRevenue, totalSellerPayouts, totalCommissionEarned);

  return (
    <section className="space-y-4 sm:space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-serif text-2xl font-bold text-[#6e1f35] sm:text-3xl">
            Admin Dashboard
          </h2>
          <p className="mt-0.5 text-xs text-[#6b5c60] sm:text-sm">
            Live cloud view of students, sellers, products, commissions, settlements &amp; orders
          </p>
        </div>
        <button
          type="button"
          disabled={refreshing}
          onClick={() => void loadAll(true)}
          className="inline-flex min-h-[42px] items-center justify-center gap-2 self-start whitespace-nowrap !border !border-[#eadcd8] !bg-white !px-4 text-sm !text-[#6e1f35] hover:!bg-[#f6e1e1]"
        >
          <RefreshCw className={`h-4 w-4 ${refreshing ? 'animate-spin' : ''}`} />
          {refreshing ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-[#eadcd8] bg-white p-4">
          <p className="text-xs font-medium text-[#6b5c60]">Users / Sellers</p>
          <p className="mt-1 text-2xl font-bold text-[#6e1f35] tabular-nums sm:text-3xl">
            {users.length} <span className="text-base font-semibold text-[#6b5c60]">/ {sellers.length}</span>
          </p>
        </div>
        <div className="rounded-2xl border border-[#eadcd8] bg-white p-4">
          <p className="text-xs font-medium text-[#6b5c60]">Total Orders</p>
          <p className="mt-1 text-2xl font-bold text-[#2b2628] tabular-nums sm:text-3xl">
            {orders.length}
          </p>
          <p className="text-[11px] text-[#6b5c60] tabular-nums">{pendingVerify} pending review</p>
        </div>
        <div className="rounded-2xl border border-[#eadcd8] bg-white p-4">
          <p className="text-xs font-medium text-[#6b5c60]">Gross Order Value</p>
          <p className="mt-1 text-2xl font-bold text-green-700 tabular-nums sm:text-3xl">
            ₹{totalRevenue}
          </p>
        </div>
        <div className="rounded-2xl border border-[#eadcd8] bg-white p-4">
          <p className="text-xs font-medium text-[#6b5c60]">CampusCart Commission ({commissionRate}%)</p>
          <p className="mt-1 text-2xl font-bold text-[#6e1f35] tabular-nums sm:text-3xl">
            ₹{totalCommissionEarned}
          </p>
        </div>
      </div>

      {infoMsg && (
        <p role="status" className="rounded-xl border border-green-200 bg-green-50 px-4 py-2 text-sm font-medium text-green-800">
          {infoMsg}
        </p>
      )}
      {error && (
        <p role="alert" className="break-words rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800">
          {error}
        </p>
      )}

      {/* Segmented Tabs + Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#eadcd8] bg-white p-3 sm:p-4">
        <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto rounded-xl bg-[#fdf5f2] p-1">
          {(
            [
              ['orders', `Orders (${orders.length})`],
              ['sellers', `Sellers (${sellers.length})`],
              ['products', `Products (${products.length})`],
              ['commission', `Commission (${settlements.length})`],
              ['refunds', `Refunds (${refunds.length})`],
              ['users', `Students (${users.length})`],
            ] as Array<[AdminTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setTab(id);
                setStatusFilter('ALL');
              }}
              className={`min-h-[38px] shrink-0 whitespace-nowrap !px-3.5 !py-1.5 text-xs sm:text-sm ${
                tab === id
                  ? '!bg-[#6e1f35] !text-white shadow-xs'
                  : '!bg-transparent !text-[#5c4f52] hover:!text-[#6e1f35]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(tab === 'orders' || tab === 'sellers' || tab === 'products' || tab === 'users') && (
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative min-w-0 sm:w-72">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b7a7e]" />
              <input
                value={queryText}
                onChange={e => setQueryText(e.target.value)}
                placeholder="Search name, seller, order ID, UTR..."
                className="!pl-9"
              />
            </div>
            {tab === 'orders' && (
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                aria-label="Filter orders by status"
                className="sm:w-44"
              >
                <option value="ALL">All statuses</option>
                {STATUS_OPTIONS.map(s => (
                  <option key={s} value={s}>{statusLabel(s)}</option>
                ))}
              </select>
            )}
            {tab === 'products' && (
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                aria-label="Filter products by status"
                className="sm:w-44"
              >
                <option value="ALL">All statuses</option>
                <option value="PENDING">Pending</option>
                <option value="ACTIVE">Active</option>
                <option value="SOLD">Sold</option>
                <option value="REJECTED">Rejected</option>
              </select>
            )}
          </div>
        )}
      </div>

      {loading ? (
        <div className="rounded-2xl border border-[#eadcd8] bg-white p-8 text-center text-sm text-[#6b5c60]">
          Loading cloud data...
        </div>
      ) : tab === 'orders' ? (
        filteredOrders.length === 0 ? (
          <div className="space-y-2 rounded-2xl border border-[#eadcd8] bg-white p-8 text-center text-sm text-[#6b5c60]">
            <Package className="mx-auto h-8 w-8 text-[#6e1f35]" />
            <p className="font-semibold text-[#2b2628]">No orders found</p>
            <p>Orders placed by Google-signed-in students on any device will appear here live.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            {filteredOrders.map(o => (
              <article
                key={o.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-[#eadcd8] bg-white p-4 shadow-xs"
              >
                <div className="space-y-2.5 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#f3e7e3] pb-2">
                    <div>
                      <p className="font-bold text-[#2b2628] tabular-nums">{o.orderNumber}</p>
                      <p className="text-xs text-[#6b5c60]">{formatDateTime(o.createdAt)}</p>
                    </div>
                    <p className="text-lg font-bold text-[#6e1f35] tabular-nums">₹{o.total}</p>
                  </div>

                  <div className="space-y-1 text-xs text-[#463b3e] sm:text-sm">
                    <p className="flex flex-wrap items-center gap-1.5 font-semibold text-[#2b2628]">
                      <UserIcon className="h-3.5 w-3.5 shrink-0 text-[#6e1f35]" />
                      <span>{o.customerName}</span>
                    </p>
                    <p className="flex flex-wrap items-center gap-1.5 break-all">
                      <Mail className="h-3.5 w-3.5 shrink-0 text-[#6e1f35]" />
                      <span>{o.customerEmail}</span>
                    </p>
                    <p className="flex items-center gap-1.5 tabular-nums">
                      <Phone className="h-3.5 w-3.5 shrink-0 text-[#6e1f35]" />
                      <span>{o.customerPhone}</span>
                    </p>
                  </div>

                  <div className="rounded-xl bg-[#fdf9f6] p-3 text-xs text-[#2b2628] sm:text-sm">
                    <p className="font-semibold text-[#6e1f35]">Items Ordered</p>
                    <p className="mt-0.5 break-words">{o.itemsSummary}</p>
                    {o.sellerName && (
                      <p className="mt-1 text-[11px] text-[#5c4f52]">
                        Seller: <b>{o.sellerName}</b>
                        {typeof o.commissionAmount === 'number' && typeof o.sellerAmount === 'number'
                          ? ` · Commission: ₹${o.commissionAmount} (${o.commissionRate ?? commissionRate}%) · Payout: ₹${o.sellerAmount}`
                          : ''}
                      </p>
                    )}
                  </div>

                  <p className="break-words text-xs text-[#5c4f52]">
                    <MapPin className="mr-1 inline h-3.5 w-3.5 text-[#6e1f35]" />
                    {o.address}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5c4f52]">
                    <span>
                      Payment: <b className="text-[#2b2628]">{methodLabel(o.method)}</b>
                    </span>
                    {o.sellerUpiId && (
                      <span className="font-mono text-[#5c4f52]">
                        Seller UPI: <b className="text-[#2b2628]">{o.sellerUpiId}</b>
                      </span>
                    )}
                    {o.utr && (
                      <span className="font-mono font-semibold text-[#2b2628]">
                        {o.commissionUtr ? `Seller UTR: ${o.utr}` : `UTR: ${o.utr}`}
                      </span>
                    )}
                    {o.commissionUtr && (
                      <span className="font-mono font-semibold text-[#6e1f35]">
                        Commission ({o.commissionRate ?? commissionRate}%) UTR: {o.commissionUtr}
                      </span>
                    )}
                  </div>
                </div>

                <label className="flex items-center justify-between gap-3 border-t border-[#f3e7e3] pt-3 text-xs font-semibold text-[#463b3e]">
                  <span>Order status</span>
                  <select
                    value={o.status}
                    disabled={savingId === o.id}
                    onChange={e => void handleStatusChange(o.id, e.target.value as OrderStatus)}
                    className="!w-48 !py-1.5 text-xs sm:text-sm"
                  >
                    {STATUS_OPTIONS.map(s => (
                      <option key={s} value={s}>{statusLabel(s)}</option>
                    ))}
                  </select>
                </label>
              </article>
            ))}
          </div>
        )
      ) : tab === 'sellers' ? (
        filteredSellers.length === 0 ? (
          <div className="space-y-2 rounded-2xl border border-[#eadcd8] bg-white p-8 text-center text-sm text-[#6b5c60]">
            <Store className="mx-auto h-8 w-8 text-[#6e1f35]" />
            <p className="font-semibold text-[#2b2628]">No registered sellers yet</p>
            <p>Students who register from Profile → Seller Dashboard appear here for approval and payout verification.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            {filteredSellers.map(s => {
              const acct = sellerAccts[s.uid];
              return (
                <article key={s.uid} className="space-y-3 rounded-2xl border border-[#eadcd8] bg-white p-4 text-sm shadow-xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-bold text-[#2b2628]">{s.storeName}</p>
                      <p className="text-xs text-[#6b5c60]">{s.fullName} · {s.college}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <span className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${badgeTone(s.status)}`}>
                        {s.status}
                      </span>
                      <span className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${badgeTone(s.onboardingStatus)}`}>
                        Payout: {s.onboardingStatus}
                      </span>
                    </div>
                  </div>
                  {s.bio && <p className="text-xs text-[#5c4f52]">{s.bio}</p>}
                  <div className="rounded-xl bg-[#fdf9f6] p-3 text-xs text-[#463b3e] space-y-1">
                    <p className="flex items-center gap-1.5 font-semibold text-[#6e1f35]">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Payment Onboarding (Admin Only)
                    </p>
                    <p>Method: <b>{acct?.payoutMethod || 'Not submitted'}</b></p>
                    {acct?.maskedUpiId && <p>UPI: <span className="font-mono">{acct.maskedUpiId}</span></p>}
                    {acct?.accountNumberLast4 && (
                      <p>Bank: {acct.bankName || 'Bank'} ••••{acct.accountNumberLast4} · IFSC: {acct.ifscCode}</p>
                    )}
                    <input
                      placeholder="Paytm Vendor / Payout ID (optional)"
                      value={vendorIds[s.uid] !== undefined ? vendorIds[s.uid] : s.gatewayVendorId || ''}
                      onChange={e => setVendorIds(prev => ({ ...prev, [s.uid]: e.target.value }))}
                      className="mt-1 !py-1.5 text-xs"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={savingId === s.uid}
                      onClick={() => void handleSellerAction(s, 'APPROVED', acct ? 'VERIFIED' : s.onboardingStatus)}
                      className="min-h-[36px] !px-3 !py-1 text-xs"
                    >
                      Approve Seller &amp; Payout
                    </button>
                    <button
                      type="button"
                      disabled={savingId === s.uid}
                      onClick={() => void handleSellerAction(s, 'SUSPENDED', s.onboardingStatus)}
                      className="min-h-[36px] !border !border-red-300 !bg-red-50 !px-3 !py-1 text-xs !text-red-800 hover:!bg-red-100"
                    >
                      Suspend
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : tab === 'products' ? (
        filteredProducts.length === 0 ? (
          <div className="rounded-2xl border border-[#eadcd8] bg-white p-8 text-center text-sm text-[#6b5c60]">
            No multi-vendor product listings found for this filter.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {filteredProducts.map(p => (
              <article key={p.productId} className="space-y-2.5 rounded-2xl border border-[#eadcd8] bg-white p-4 text-sm shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate font-bold text-[#2b2628]">{p.name}</p>
                    <p className="text-xs text-[#6b5c60]">
                      Seller: <b>{p.storeName}</b> ({p.sellerName})
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-lg border px-2 py-0.5 text-[11px] font-bold ${badgeTone(p.status)}`}>
                    {p.status}
                  </span>
                </div>
                <p className="text-xs text-[#463b3e] tabular-nums">
                  <b className="text-[#6e1f35]">₹{p.price}</b> · {p.category} · {p.condition} · Qty {p.quantity}
                </p>
                <p className="line-clamp-2 text-xs text-[#5c4f52]">{p.description}</p>
                <input
                  placeholder="Optional rejection reason"
                  value={rejectNotes[p.productId] || ''}
                  onChange={e => setRejectNotes(prev => ({ ...prev, [p.productId]: e.target.value }))}
                  className="!py-1.5 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={savingId === p.productId}
                    onClick={() => void handleProductModeration(p, 'ACTIVE')}
                    className="min-h-[34px] !px-3 !py-1 text-xs"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={savingId === p.productId}
                    onClick={() => void handleProductModeration(p, 'REJECTED')}
                    className="min-h-[34px] !border !border-red-300 !bg-red-50 !px-3 !py-1 text-xs !text-red-800 hover:!bg-red-100"
                  >
                    Reject
                  </button>
                </div>
              </article>
            ))}
          </div>
        )
      ) : tab === 'commission' ? (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-2xl border border-[#eadcd8] bg-white p-4 sm:p-5">
              <p className="flex items-center gap-2 font-serif text-xl font-bold text-[#6e1f35]">
                <Percent className="h-5 w-5" />
                Configurable Commission Rate
              </p>
              <p className="text-xs text-[#5c4f52]">
                Applies to every new multi-vendor checkout and seller payout calculation.
                Example: ₹300 × {commissionRate}% = ₹{Math.round((300 * commissionRate) / 100)} CampusCart fee · ₹
                {300 - Math.round((300 * commissionRate) / 100)} seller settlement.
              </p>
              <div className="flex flex-wrap items-center gap-2.5">
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={rateInput}
                  onChange={e => setRateInput(e.target.value)}
                  className="!w-32"
                />
                <span className="text-sm font-bold text-[#2b2628]">%</span>
                <button
                  type="button"
                  disabled={savingRate}
                  onClick={() => void handleSaveCommission()}
                  className="min-h-[42px] !px-5 text-sm"
                >
                  {savingRate ? 'Saving...' : 'Update Commission'}
                </button>
              </div>
            </div>

            <div className="space-y-3 rounded-2xl border border-[#eadcd8] bg-white p-4 sm:p-5">
              <p className="font-serif text-xl font-bold text-[#2b2628]">Revenue &amp; Split Analytics</p>
              <div className="space-y-2.5 text-xs tabular-nums">
                {[
                  ['Gross Sales (GMV)', totalRevenue, 'bg-[#6e1f35]'],
                  ['Seller Payouts', totalSellerPayouts, 'bg-green-700'],
                  ['CampusCart Commission', totalCommissionEarned, 'bg-amber-600'],
                ].map(([label, val, color]) => (
                  <div key={String(label)}>
                    <div className="mb-1 flex justify-between font-semibold text-[#463b3e]">
                      <span>{label}</span>
                      <span>₹{val}</span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#f3e7e3]">
                      <div
                        className={`h-full rounded-full ${color}`}
                        style={{ width: `${Math.min(100, Math.round((Number(val) / maxBar) * 100))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-2xl border border-[#eadcd8] bg-white p-4">
            <p className="font-bold text-[#2b2628]">Seller Settlements ({settlements.length})</p>
            {settlements.length === 0 ? (
              <p className="text-xs text-[#6b5c60]">No settlement records yet.</p>
            ) : (
              <div className="divide-y divide-[#f3e7e3] text-xs">
                {settlements.map(s => (
                  <div key={s.id} className="grid gap-2 py-3 sm:grid-cols-[1.2fr_1fr_auto] sm:items-center">
                    <div>
                      <p className="font-bold text-[#2b2628]">{s.orderNumber} · {s.sellerName}</p>
                      <p className="text-[#6b5c60] tabular-nums">
                        Gross ₹{s.grossAmount} · Fee ₹{s.commissionAmount} ({s.commissionRate}%) · Seller <b className="text-green-700">₹{s.sellerAmount}</b>
                      </p>
                    </div>
                    <input
                      placeholder="Transfer / UTR reference"
                      value={transferRefs[s.id] !== undefined ? transferRefs[s.id] : s.gatewayTransferId}
                      onChange={e => setTransferRefs(prev => ({ ...prev, [s.id]: e.target.value }))}
                      className="!py-1.5 text-xs"
                    />
                    <div className="flex flex-wrap gap-1.5">
                      <select
                        value={s.paymentStatus}
                        disabled={savingId === s.id}
                        onChange={e => void handleSettlementUpdate(s, s.settlementStatus, e.target.value as PaymentState)}
                        className="!w-28 !py-1 text-xs"
                      >
                        {PAYMENT_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                      <select
                        value={s.settlementStatus}
                        disabled={savingId === s.id}
                        onChange={e => void handleSettlementUpdate(s, e.target.value as SettlementState, s.paymentStatus)}
                        className="!w-32 !py-1 text-xs"
                      >
                        {SETTLEMENT_OPTIONS.map(opt => <option key={opt} value={opt}>{opt}</option>)}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : tab === 'refunds' ? (
        refunds.length === 0 ? (
          <div className="space-y-2 rounded-2xl border border-[#eadcd8] bg-white p-8 text-center text-sm text-[#6b5c60]">
            <RotateCcw className="mx-auto h-8 w-8 text-[#6e1f35]" />
            <p className="font-semibold text-[#2b2628]">No refund or dispute requests</p>
            <p>Buyer refund requests submitted from My Orders appear here for review.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            {refunds.map(r => (
              <article key={r.id} className="space-y-2.5 rounded-2xl border border-[#eadcd8] bg-white p-4 text-sm shadow-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-[#2b2628]">{r.orderNumber}</p>
                    <p className="text-xs text-[#6b5c60]">Buyer: {r.buyerName} · Amount: ₹{r.amount}</p>
                  </div>
                  <span className={`rounded-lg border px-2 py-0.5 text-[11px] font-bold ${badgeTone(r.status)}`}>
                    {r.status}
                  </span>
                </div>
                <p className="rounded-xl bg-[#fdf9f6] p-2.5 text-xs text-[#463b3e]">{r.reason}</p>
                <input
                  placeholder="Admin resolution note"
                  value={rejectNotes[r.id] !== undefined ? rejectNotes[r.id] : r.adminNote}
                  onChange={e => setRejectNotes(prev => ({ ...prev, [r.id]: e.target.value }))}
                  className="!py-1.5 text-xs"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={savingId === r.id}
                    onClick={() => void handleRefundUpdate(r, 'APPROVED')}
                    className="min-h-[34px] !px-3 !py-1 text-xs"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={savingId === r.id}
                    onClick={() => void handleRefundUpdate(r, 'PROCESSED')}
                    className="min-h-[34px] !border !border-green-300 !bg-green-50 !px-3 !py-1 text-xs !text-green-800"
                  >
                    Mark Processed
                  </button>
                  <button
                    type="button"
                    disabled={savingId === r.id}
                    onClick={() => void handleRefundUpdate(r, 'REJECTED')}
                    className="min-h-[34px] !border !border-red-300 !bg-red-50 !px-3 !py-1 text-xs !text-red-800"
                  >
                    Reject
                  </button>
                </div>
              </article>
            ))}
          </div>
        )
      ) : filteredUsers.length === 0 ? (
        <div className="rounded-2xl border border-[#eadcd8] bg-white p-8 text-center text-sm text-[#6b5c60]">
          No signed-up students match your search.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {filteredUsers.map(u => (
            <article
              key={u.uid}
              className="space-y-2 rounded-2xl border border-[#eadcd8] bg-white p-4 text-sm shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-bold text-[#2b2628]">{u.fullName}</p>
                <span className="text-xs font-medium text-[#6b5c60]">
                  {u.role} · {u.authProvider === 'google' ? 'Google' : 'Email'}
                </span>
              </div>
              <p className="flex items-center gap-1.5 break-all text-xs text-[#463b3e]">
                <Mail className="h-3.5 w-3.5 shrink-0 text-[#6e1f35]" />
                {u.email}
              </p>
              <p className="flex items-center gap-1.5 text-xs text-[#463b3e]">
                <GraduationCap className="h-3.5 w-3.5 shrink-0 text-[#6e1f35]" />
                {u.college || 'College not added yet'}
              </p>
              {u.phone && (
                <p className="flex items-center gap-1.5 text-xs text-[#463b3e] tabular-nums">
                  <Phone className="h-3.5 w-3.5 shrink-0 text-[#6e1f35]" />
                  {u.phone}
                </p>
              )}
              <div className="border-t border-[#f3e7e3] pt-2 text-[11px] text-[#6b5c60]">
                <p>Joined: {formatDateTime(u.createdAt)}</p>
                <p>Last login: {formatDateTime(u.lastLoginAt)}</p>
              </div>
            </article>
          ))}
        </div>
      )}

      <p className="text-xs text-[#6b5c60]">
        Tip: Private seller UPI IDs and bank numbers are never exposed publicly. Configure <b>PAYTM_MID</b> and <b>PAYTM_MERCHANT_KEY</b> in your server environment variables for automated Paytm gateway verification; track seller payouts and commission splits in the Commission tab.
      </p>
    </section>
  );
}
