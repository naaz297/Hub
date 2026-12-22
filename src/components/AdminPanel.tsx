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
} from 'lucide-react';
import {
  adminFetchOrders,
  adminFetchUsers,
  adminUpdateOrderStatus,
  subscribeAdminOrders,
  subscribeAdminUsers,
} from '../cloudStore';
import { auth } from '../firebase';
import type { CloudOrderRecord, CloudUserRecord, OrderStatus, PaymentMethod } from '../types';

const STATUS_OPTIONS: OrderStatus[] = [
  'PLACED',
  'PAYMENT_SUBMITTED',
  'CONFIRMED',
  'SHIPPED',
  'DELIVERED',
  'CANCELLED',
];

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
    default:
      return s;
  }
}

function methodLabel(m: PaymentMethod): string {
  if (m === 'COD') return 'Cash on Delivery';
  if (m === 'PAYTM') return 'Paytm';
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
  const [tab, setTab] = useState<'orders' | 'users'>('orders');
  const [orders, setOrders] = useState<CloudOrderRecord[]>([]);
  const [users, setUsers] = useState<CloudUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [ordersError, setOrdersError] = useState('');
  const [usersError, setUsersError] = useState('');
  const [queryText, setQueryText] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [savingId, setSavingId] = useState<string | null>(null);

  const error = [ordersError, usersError].filter(Boolean).join(' · ');

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setOrdersError('');
    setUsersError('');
    try {
      const [fetchedOrders, fetchedUsers] = await Promise.all([
        adminFetchOrders(),
        adminFetchUsers(),
      ]);
      setOrders(fetchedOrders);
      setUsers(fetchedUsers);
    } catch (err) {
      setOrdersError(parseReadableError(err));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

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
  }, []);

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
      o.utr.toLowerCase().includes(q)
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

  const totalRevenue = orders
    .filter(o => o.status !== 'CANCELLED')
    .reduce((sum, o) => sum + o.total, 0);
  const pendingVerify = orders.filter(
    o => o.status === 'PAYMENT_SUBMITTED' || o.status === 'PLACED'
  ).length;

  return (
    <section className="space-y-4 sm:space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-serif text-2xl font-bold text-[#6e1f35] sm:text-3xl">
            Admin Dashboard
          </h2>
          <p className="mt-0.5 text-xs text-[#6b5c60] sm:text-sm">
            Live cloud view of signed-up students and customer orders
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
          <p className="text-xs font-medium text-[#6b5c60]">Signed-up Users</p>
          <p className="mt-1 text-2xl font-bold text-[#6e1f35] tabular-nums sm:text-3xl">
            {users.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#eadcd8] bg-white p-4">
          <p className="text-xs font-medium text-[#6b5c60]">Total Orders</p>
          <p className="mt-1 text-2xl font-bold text-[#2b2628] tabular-nums sm:text-3xl">
            {orders.length}
          </p>
        </div>
        <div className="rounded-2xl border border-[#eadcd8] bg-white p-4">
          <p className="text-xs font-medium text-[#6b5c60]">Order Value</p>
          <p className="mt-1 text-2xl font-bold text-green-700 tabular-nums sm:text-3xl">
            ₹{totalRevenue}
          </p>
        </div>
        <div className="rounded-2xl border border-[#eadcd8] bg-white p-4">
          <p className="text-xs font-medium text-[#6b5c60]">Pending Orders</p>
          <p className="mt-1 text-2xl font-bold text-[#6e1f35] tabular-nums sm:text-3xl">
            {pendingVerify}
          </p>
        </div>
      </div>

      {error && (
        <p role="alert" className="break-words rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm font-medium text-red-800">
          {error}
        </p>
      )}

      {/* Segmented Tabs + Search */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#eadcd8] bg-white p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4">
        <div className="flex items-center gap-1.5 rounded-xl bg-[#fdf5f2] p-1">
          <button
            type="button"
            onClick={() => setTab('orders')}
            className={`min-h-[38px] flex-1 whitespace-nowrap !px-4 !py-1.5 text-sm sm:flex-none ${
              tab === 'orders'
                ? '!bg-[#6e1f35] !text-white shadow-xs'
                : '!bg-transparent !text-[#5c4f52] hover:!text-[#6e1f35]'
            }`}
          >
            Orders ({orders.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('users')}
            className={`min-h-[38px] flex-1 whitespace-nowrap !px-4 !py-1.5 text-sm sm:flex-none ${
              tab === 'users'
                ? '!bg-[#6e1f35] !text-white shadow-xs'
                : '!bg-transparent !text-[#5c4f52] hover:!text-[#6e1f35]'
            }`}
          >
            Students ({users.length})
          </button>
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative min-w-0 sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8b7a7e]" />
            <input
              value={queryText}
              onChange={e => setQueryText(e.target.value)}
              placeholder={tab === 'orders' ? 'Search name, order ID, UTR...' : 'Search name, email, college...'}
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
                <option key={s} value={s}>
                  {statusLabel(s)}
                </option>
              ))}
            </select>
          )}
        </div>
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
                  </div>

                  <p className="break-words text-xs text-[#5c4f52]">
                    <MapPin className="mr-1 inline h-3.5 w-3.5 text-[#6e1f35]" />
                    {o.address}
                  </p>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5c4f52]">
                    <span>
                      Payment: <b className="text-[#2b2628]">{methodLabel(o.method)}</b>
                    </span>
                    {o.utr && (
                      <span className="font-mono font-semibold text-[#2b2628]">
                        UTR: {o.utr}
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
                      <option key={s} value={s}>
                        {statusLabel(s)}
                      </option>
                    ))}
                  </select>
                </label>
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
                  {u.authProvider === 'google' ? 'Google' : 'Email'}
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
        Tip: Ask students to use <b>Continue with Google</b> on the login screen so their profile details and orders sync here from every phone and computer.
      </p>
    </section>
  );
}
