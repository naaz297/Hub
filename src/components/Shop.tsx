import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Heart,
  LogOut,
  PlusSquare,
  ShieldCheck,
  ShoppingCart,
  Store,
  User as UserIcon,
  X,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { catalogue, conditions, seedProducts, subsOf } from '../catalogue';
import { isAdminUser, updateCloudProfile } from '../cloudStore';
import {
  computeSplit,
  deleteMarketplaceProduct,
  fetchActiveMarketplaceProducts,
  fetchCommissionRate,
  fetchMyPaymentAccount,
  fetchMySellerProducts,
  saveMarketplaceProduct,
  toggleSellerProductSold,
  validateUpiHandle,
} from '../marketplaceStore';
import { categoryPhoto, photos } from '../photo';
import AdminPanel from './AdminPanel';
import { Checkout, Orders } from './Checkout';
import ProductDetailModal from './ProductDetailModal';
import SellerDashboard from './SellerDashboard';
import banner from '../assets/banner.jpg';
import type { MarketplaceProductRecord, Order, Product, User } from '../types';

const box = 'rounded-2xl border border-[#eadcd8] bg-white p-4';
const soft = '!border !border-[#eadcd8] !bg-white !text-[#6e1f35] hover:!bg-[#f6e1e1]';
const off = (p: Product) =>
  p.original && p.original > p.price ? Math.round((1 - p.price / p.original) * 100) : 0;

type Page = 'buy' | 'sell' | 'cart' | 'wish' | 'me' | 'admin' | 'checkout';

interface Filters {
  q: string;
  category: string;
  sub: string;
  max: string;
  condition: string;
  availability: string;
  sort: string;
}

const none: Filters = {
  q: '',
  category: '',
  sub: '',
  max: '',
  condition: '',
  availability: '',
  sort: 'new',
};

interface SellForm {
  id?: number;
  cloudDocId?: string;
  sellerName: string;
  name: string;
  description: string;
  category: string;
  sub: string;
  original: string;
  price: string;
  condition: string;
  quantity: string;
  college: string;
  contact: string;
  sellerUpiId: string;
  sold: boolean;
  images: string[];
}

const blankForm = (college: string, sellerName = ''): SellForm => ({
  sellerName,
  name: '',
  description: '',
  category: catalogue[0][0],
  sub: subsOf(catalogue[0][0])[0],
  original: '',
  price: '',
  condition: 'Good',
  quantity: '1',
  college,
  contact: '',
  sellerUpiId: '',
  sold: false,
  images: [],
});

async function shrink(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 800 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), {
    width: Math.max(1, Math.round(img.width * k)),
    height: Math.max(1, Math.round(img.height * k)),
  });
  c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.75);
}

interface CardProps {
  p: Product;
  act: (path: string, method: string, body?: unknown) => Promise<void>;
  onBuyNow: (p: Product) => void;
  onOpen: (p: Product) => void;
  edit: (p: Product) => void;
}

function Card({ p, act, onBuyNow, onOpen, edit }: CardProps) {
  const imgs = photos(p);
  const [imgFailed, setImgFailed] = useState(false);
  const discount = off(p);

  return (
    <article className="flex h-full w-full flex-col justify-between gap-2 rounded-2xl border border-[#eadcd8] bg-white p-2.5 transition duration-200 hover:-translate-y-0.5 hover:shadow-md sm:p-3">
      <div className="space-y-1.5">
        <div className="relative">
          <button
            type="button"
            onClick={() => onOpen(p)}
            aria-label={`View ${p.name}`}
            className="block aspect-square w-full overflow-hidden rounded-xl !bg-[#f6e1e1] !p-0"
          >
            {imgs[0] && !imgFailed ? (
              <img
                src={imgs[0]}
                alt={p.name}
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover transition duration-300 hover:scale-105"
              />
            ) : (
              <span className="grid h-full w-full place-items-center text-4xl">🛍️</span>
            )}
          </button>

          <button
            type="button"
            onClick={() => act('/wish/' + p.id, p.wished ? 'DELETE' : 'POST')}
            aria-label={p.wished ? 'Remove from wishlist' : 'Add to wishlist'}
            className="absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-full !border !border-[#eadcd8] !bg-white/95 !p-0 !text-[#6e1f35] shadow-sm hover:!bg-[#f6e1e1]"
          >
            <Heart className={`h-4 w-4 ${p.wished ? 'fill-[#6e1f35]' : ''}`} />
          </button>

          {discount > 0 && !p.sold && (
            <span className="pointer-events-none absolute left-2 top-2 rounded-lg bg-green-700 px-2 py-0.5 text-[11px] font-bold text-white tabular-nums">
              {discount}% OFF
            </span>
          )}

          {p.sold && (
            <span className="pointer-events-none absolute inset-x-0 bottom-0 rounded-b-xl bg-black/65 py-1 text-center text-xs font-bold text-white">
              SOLD
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpen(p)}
          className="line-clamp-2 min-h-[2.45rem] w-full !bg-transparent !p-0 text-left text-[13px] font-bold leading-snug !text-[#2b2628] hover:!text-[#6e1f35] sm:text-sm"
        >
          {p.name}
        </button>

        <div className="flex flex-wrap items-baseline gap-1.5 tabular-nums">
          <b className="text-base text-[#6e1f35]">₹{p.price}</b>
          {p.original && p.original > p.price && (
            <span className="text-xs text-gray-500 line-through">₹{p.original}</span>
          )}
        </div>

        <p className="truncate text-[11px] text-[#6b5c60] sm:text-xs">
          {p.condition} · {p.seller}
        </p>
      </div>

      <div className="grid gap-1.5 pt-1">
        <button
          type="button"
          className={`flex min-h-[36px] items-center justify-center gap-1 whitespace-nowrap !px-2 !py-1.5 text-xs ${
            p.wished
              ? '!border !border-[#6e1f35] !bg-[#f6e1e1] !text-[#6e1f35]'
              : soft
          }`}
          onClick={() => act('/wish/' + p.id, p.wished ? 'DELETE' : 'POST')}
        >
          <Heart className={`h-3.5 w-3.5 shrink-0 ${p.wished ? 'fill-[#6e1f35]' : ''}`} />
          {p.wished ? 'Wishlisted' : 'Wishlist'}
        </button>
        {!p.sold && (
          <>
            <button
              type="button"
              className={soft + ' flex min-h-[36px] items-center justify-center gap-1 whitespace-nowrap !px-2 !py-1.5 text-xs'}
              onClick={() => act('/cart/' + p.id, p.inCart ? 'DELETE' : 'POST')}
            >
              <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
              {p.inCart ? 'In cart' : 'Add to cart'}
            </button>
            <button
              type="button"
              className="flex min-h-[38px] items-center justify-center gap-1 whitespace-nowrap !px-2 !py-2 text-xs shadow-sm"
              onClick={() => onBuyNow(p)}
            >
              <Zap className="h-3.5 w-3.5 shrink-0 fill-current" />
              Buy now
            </button>
          </>
        )}
        {p.mine && (
          <div className="mt-1 grid grid-cols-3 gap-1 border-t border-[#f3e7e3] pt-1.5">
            <button
              type="button"
              className={soft + ' min-h-[30px] !px-1 !py-1 text-[10px]'}
              onClick={() => edit(p)}
            >
              Edit
            </button>
            <button
              type="button"
              className={soft + ' min-h-[30px] !px-1 !py-1 text-[10px]'}
              onClick={() => act('/products/' + p.id, 'PUT', { sold: !p.sold })}
            >
              {p.sold ? 'Open' : 'Sold'}
            </button>
            <button
              type="button"
              className="min-h-[30px] !border !border-red-200 !bg-red-50 !px-1 !py-1 text-[10px] !text-red-800 hover:!bg-red-100"
              onClick={() => act('/products/' + p.id, 'DELETE')}
            >
              Delete
            </button>
          </div>
        )}
      </div>
    </article>
  );
}

interface CloudBagState {
  cartIds: number[];
  wishIds: number[];
  customProducts: Product[];
}

function loadCloudBag(uid: string): CloudBagState {
  try {
    const raw = localStorage.getItem(`campuscart_bag_${uid}`);
    if (!raw) return { cartIds: [], wishIds: [], customProducts: [] };
    const parsed = JSON.parse(raw) as Partial<CloudBagState>;
    return {
      cartIds: Array.isArray(parsed.cartIds) ? parsed.cartIds : [],
      wishIds: Array.isArray(parsed.wishIds) ? parsed.wishIds : [],
      customProducts: Array.isArray(parsed.customProducts) ? parsed.customProducts : [],
    };
  } catch {
    return { cartIds: [], wishIds: [], customProducts: [] };
  }
}

function saveCloudBag(uid: string, bag: CloudBagState) {
  try {
    localStorage.setItem(`campuscart_bag_${uid}`, JSON.stringify(bag));
  } catch {
    // Ignore storage quota errors
  }
}

function mapCloudProductToUi(
  rec: MarketplaceProductRecord,
  uid: string,
  cartSet: Set<number>,
  wishSet: Set<number>
): Product {
  return {
    id: rec.numericId,
    cloudDocId: rec.productId,
    sellerId: rec.sellerId,
    storeName: rec.storeName,
    listingStatus: rec.status,
    rejectionReason: rec.rejectionReason,
    name: rec.name,
    description: rec.description,
    category: rec.category,
    sub: rec.sub,
    price: rec.price,
    original: rec.original > 0 ? rec.original : null,
    condition: rec.condition,
    quantity: rec.quantity,
    college: rec.college,
    contact: rec.contact || null,
    sellerUpiId: rec.sellerUpiId || undefined,
    seller: rec.storeName || rec.sellerName,
    images: rec.images || [],
    sold: rec.sold || rec.status === 'SOLD',
    mine: rec.sellerId === uid,
    inCart: cartSet.has(rec.numericId),
    wished: wishSet.has(rec.numericId),
    popular: 8,
  };
}

function buildCloudProducts(
  bag: CloudBagState,
  cloudRecords: MarketplaceProductRecord[] = [],
  uid = ''
): Product[] {
  const cartSet = new Set(bag.cartIds);
  const wishSet = new Set(bag.wishIds);
  const base: Product[] = seedProducts.map(p => ({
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
    contact: null,
    seller: p.seller,
    images: [],
    sold: false,
    mine: false,
    inCart: cartSet.has(p.id),
    wished: wishSet.has(p.id),
    popular: (p.id * 7) % 13,
  }));
  const seenIds = new Set<string>();
  const remote: Product[] = [];
  for (const r of cloudRecords) {
    if (seenIds.has(r.productId)) continue;
    seenIds.add(r.productId);
    remote.push(mapCloudProductToUi(r, uid, cartSet, wishSet));
  }
  const custom: Product[] = bag.customProducts.map(p => ({
    ...p,
    mine: true,
    inCart: cartSet.has(p.id),
    wished: wishSet.has(p.id),
  }));
  return [...remote, ...custom, ...base].sort((a, b) => b.id - a.id);
}

interface ShopProps {
  user: User;
  onUserChange?: (u: User) => void;
  logout: () => Promise<void>;
}

export default function Shop({ user, onUserChange, logout }: ShopProps) {
  const showAdmin = isAdminUser(user);
  const [page, setPage] = useState<Page>('buy');
  const [items, setItems] = useState<Product[]>([]);
  const [f, setF] = useState<Filters>(none);
  const [limit, setLimit] = useState(24);
  const [form, setForm] = useState<SellForm>(() => blankForm(user.college));
  const [msg, setMsg] = useState('');
  const [buyId, setBuyId] = useState<number | null>(null);
  const [buyQuantities, setBuyQuantities] = useState<Record<number, number>>({});
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [profileName, setProfileName] = useState(user.fullName);
  const [profileCollege, setProfileCollege] = useState(user.college || '');
  const [profilePhone, setProfilePhone] = useState(user.phone || '');
  const [profileSaving, setProfileSaving] = useState(false);
  const [cloudProducts, setCloudProducts] = useState<MarketplaceProductRecord[]>([]);
  const [commissionRate, setCommissionRate] = useState(2);
  const [platformUpiId, setPlatformUpiId] = useState('9134579844@ptyes');

  useEffect(() => {
    setProfileName(user.fullName);
    setProfileCollege(user.college || '');
    setProfilePhone(user.phone || '');
  }, [user.fullName, user.college, user.phone]);

  useEffect(() => {
    api<{ upiId?: string }>('/upi')
      .then(d => {
        if (d.upiId && d.upiId.trim()) setPlatformUpiId(d.upiId.trim());
      })
      .catch(() => {});
  }, []);

  const refreshCloudMarketplace = (uid: string) => {
    void Promise.all([
      fetchActiveMarketplaceProducts(),
      fetchMySellerProducts(uid).catch(() => [] as MarketplaceProductRecord[]),
      fetchCommissionRate(),
    ]).then(([activeList, mineList, rate]) => {
      const merged = [...mineList, ...activeList];
      setCloudProducts(merged);
      setCommissionRate(rate);
      setItems(buildCloudProducts(loadCloudBag(uid), merged, uid));
    });
  };

  useEffect(() => {
    if (user.firebaseUid) {
      const uid = user.firebaseUid;
      const bag = loadCloudBag(uid);
      setItems(buildCloudProducts(bag, [], uid));
      refreshCloudMarketplace(uid);
      return;
    }
    api<Product[]>('/products')
      .then(setItems)
      .catch(e => setMsg(e instanceof Error ? e.message : 'Failed to load products'));
  }, [user.firebaseUid]);

  const act = async (path: string, method: string, body?: unknown) => {
    if (user.firebaseUid) {
      const bag = loadCloudBag(user.firebaseUid);
      const saveMatch = path.match(/^\/(cart|wish)\/(\d+)$/);
      const prodMatch = path.match(/^\/products\/(\d+)$/);
      if (saveMatch) {
        const id = Number(saveMatch[2]);
        if (saveMatch[1] === 'cart') {
          bag.cartIds = bag.cartIds.filter(x => x !== id);
          if (method === 'POST') bag.cartIds.push(id);
        } else {
          bag.wishIds = bag.wishIds.filter(x => x !== id);
          if (method === 'POST') bag.wishIds.push(id);
        }
      } else if (prodMatch) {
        const id = Number(prodMatch[1]);
        const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
        const cloudMatch = cloudProducts.find(x => x.numericId === id && x.sellerId === user.firebaseUid);
        if (cloudMatch) {
          try {
            if (method === 'DELETE') {
              await deleteMarketplaceProduct(cloudMatch.productId);
              const nextCloud = cloudProducts.filter(x => x.productId !== cloudMatch.productId);
              setCloudProducts(nextCloud);
              const updated = buildCloudProducts(bag, nextCloud, user.firebaseUid);
              setItems(updated);
              if (detailProduct) setDetailProduct(null);
              return;
            } else if (method === 'PUT') {
              const nextSold = Boolean(b.sold);
              await toggleSellerProductSold(cloudMatch.productId, nextSold);
              const nextCloud = cloudProducts.map(x =>
                x.productId === cloudMatch.productId
                  ? { ...x, sold: nextSold, status: (nextSold ? 'SOLD' : 'ACTIVE') as MarketplaceProductRecord['status'] }
                  : x
              );
              setCloudProducts(nextCloud);
              const updated = buildCloudProducts(bag, nextCloud, user.firebaseUid);
              setItems(updated);
              if (detailProduct) setDetailProduct(updated.find(x => x.id === detailProduct.id) || null);
              return;
            }
          } catch (err) {
            setMsg(err instanceof Error ? err.message : 'Could not update cloud listing');
            return;
          }
        }
        if (method === 'DELETE') {
          bag.customProducts = bag.customProducts.filter(x => x.id !== id);
        } else if (method === 'PUT') {
          bag.customProducts = bag.customProducts.map(x =>
            x.id === id ? { ...x, sold: Boolean(b.sold) } : x
          );
        }
      }
      saveCloudBag(user.firebaseUid, bag);
      const updated = buildCloudProducts(bag, cloudProducts, user.firebaseUid);
      setItems(updated);
      if (detailProduct) {
        setDetailProduct(updated.find(x => x.id === detailProduct.id) || null);
      }
      return;
    }

    try {
      const updated = await api<Product[]>(path, method, body);
      setItems(updated);
      if (detailProduct) {
        const match = updated.find(x => x.id === detailProduct.id);
        setDetailProduct(match || null);
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Action failed');
    }
  };

  const go = (p: Page, id: number | null = null, qtyMap: Record<number, number> = {}) => {
    setBuyId(id);
    setBuyQuantities(qtyMap);
    setPage(p);
    setMsg('');
    if (p === 'buy' && user.firebaseUid) {
      refreshCloudMarketplace(user.firebaseUid);
    }
    if (p !== 'sell') {
      setForm(blankForm(user.college));
    } else if (user.firebaseUid && !form.id && !form.sellerUpiId) {
      void fetchMyPaymentAccount(user.firebaseUid)
        .then(acct => {
          if (acct?.upiId) {
            setForm(prev => (prev.id || prev.sellerUpiId ? prev : { ...prev, sellerUpiId: acct.upiId }));
          }
        })
        .catch(() => {});
    }
    setDetailProduct(null);
    scrollTo({ top: 0, behavior: 'smooth' });
  };

  const openBuyNow = (p: Product, qty = 1) => {
    go('checkout', p.id, { [p.id]: Math.max(1, Math.min(qty, Math.max(1, p.quantity))) });
  };

  const filter = (k: keyof Filters, v: string) => {
    setF(prev => ({
      ...prev,
      [k]: v,
      ...(k === 'category' ? { sub: '' } : {}),
    }));
    setLimit(24);
  };

  const resetFilters = () => {
    setF(none);
    setLimit(24);
  };

  const edit = (p: Product) => {
    setDetailProduct(null);
    setForm({
      id: p.id,
      cloudDocId: p.cloudDocId,
      sellerName: p.seller || '',
      name: p.name,
      description: p.description,
      category: p.category,
      sub: p.sub || subsOf(p.category)[0] || '',
      original: p.original ? String(p.original) : '',
      price: String(p.price),
      condition: p.condition,
      quantity: String(p.quantity),
      college: p.college,
      contact: p.contact || '',
      sellerUpiId: p.sellerUpiId || '',
      sold: p.sold,
      images: p.images || [],
    });
    setPage('sell');
    scrollTo({ top: 0, behavior: 'smooth' });
  };

  const setField = <K extends keyof SellForm>(k: K, v: SellForm[K]) => {
    setForm(prev => ({
      ...prev,
      [k]: v,
      ...(k === 'category' ? { sub: subsOf(String(v))[0] || '' } : {}),
    }));
  };

  function addPhotos(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files || []);
    for (const file of files) {
      shrink(file)
        .then(s =>
          setForm(prev => ({
            ...prev,
            images: [...prev.images, s].slice(0, 4),
          }))
        )
        .catch(() => setMsg('Could not read that photo'));
    }
    e.target.value = '';
  }

  async function publish(e: FormEvent) {
    e.preventDefault();
    const cleanSellerUpi = form.sellerUpiId.trim();
    if (cleanSellerUpi && !validateUpiHandle(cleanSellerUpi)) {
      setMsg('Enter a valid Seller UPI ID (e.g. yourname@paytm or yourname@oksbi)');
      return;
    }
    const cleanSellerName = form.sellerName.trim();
    if (!cleanSellerName || cleanSellerName.length < 2) {
      setMsg('Enter a seller name (at least 2 characters)');
      return;
    }
    if (user.firebaseUid) {
      const uid = user.firebaseUid;
      try {
        const paymentAcct = cleanSellerUpi ? null : await fetchMyPaymentAccount(uid);
        const effectiveSellerUpi = cleanSellerUpi || paymentAcct?.upiId?.trim() || '';
        const savedRecord = await saveMarketplaceProduct({
          existingDocId: form.cloudDocId,
          numericId: form.id,
          sellerId: uid,
          sellerName: cleanSellerName,
          storeName: cleanSellerName,
          name: form.name,
          description: form.description,
          category: form.category,
          sub: form.sub,
          price: Number(form.price) || 1,
          original: form.original ? Number(form.original) : 0,
          condition: form.condition,
          quantity: Math.max(1, Number(form.quantity) || 1),
          college: form.college.trim() || user.college,
          contact: form.contact.trim(),
          sellerUpiId: effectiveSellerUpi || undefined,
          images: form.images,
          sold: form.sold,
          isAdmin: showAdmin,
        });
        const nextCloud = [
          savedRecord,
          ...cloudProducts.filter(x => x.productId !== savedRecord.productId),
        ];
        setCloudProducts(nextCloud);
        setItems(buildCloudProducts(loadCloudBag(uid), nextCloud, uid));
        go('buy');
        setMsg('Listing published and live for all buyers on CampusCart!');
        return;
      } catch (err) {
        setMsg(err instanceof Error ? err.message : 'Could not save listing to cloud marketplace.');
        return;
      }
    }

    const body = {
      ...form,
      sellerUpiId: cleanSellerUpi,
      price: Number(form.price),
      original: form.original ? Number(form.original) : 0,
      quantity: Math.max(1, Number(form.quantity) || 1),
      seller: cleanSellerName,
    };
    try {
      const updated = await api<Product[]>(
        form.id ? '/products/' + form.id : '/products',
        form.id ? 'PUT' : 'POST',
        body
      );
      setItems(updated);
      go(form.id ? 'me' : 'buy');
      setMsg(form.id ? 'Listing updated.' : 'Your listing is live on the Buy page.');
    } catch (x) {
      setMsg(x instanceof Error ? x.message : 'Could not save listing');
    }
  }

  async function saveProfileDetails(e: FormEvent) {
    e.preventDefault();
    if (!user.firebaseUid) return;
    setProfileSaving(true);
    try {
      await updateCloudProfile(user.firebaseUid, {
        fullName: profileName,
        college: profileCollege,
        phone: profilePhone,
      });
      onUserChange?.({
        ...user,
        fullName: profileName.trim() || user.fullName,
        college: profileCollege.trim(),
        phone: profilePhone.trim(),
      });
      setMsg('Profile details saved.');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not save profile');
    } finally {
      setProfileSaving(false);
    }
  }

  const cartCount = items.filter(p => p.inCart).length;
  const wishCount = items.filter(p => p.wished).length;

  const grid = (list: Product[]) => (
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3.5 lg:grid-cols-4 xl:grid-cols-5">
      {list.map(p => (
        <Card
          key={p.id}
          p={p}
          act={act}
          onBuyNow={item => openBuyNow(item, 1)}
          onOpen={setDetailProduct}
          edit={edit}
        />
      ))}
    </div>
  );

  const filtering = (Object.keys(none) as Array<keyof Filters>).some(k => f[k] !== none[k]);
  const results = items.filter(
    p =>
      p.name.toLowerCase().includes(f.q.toLowerCase()) &&
      (!f.category || p.category === f.category) &&
      (!f.sub || p.sub === f.sub) &&
      (!f.max || p.price <= Number(f.max)) &&
      (!f.condition || p.condition === f.condition) &&
      (!f.availability || p.sold === (f.availability === 'sold'))
  );

  if (f.sort !== 'new') {
    results.sort((a, b) =>
      f.sort === 'low' ? a.price - b.price : f.sort === 'high' ? b.price - a.price : b.popular - a.popular
    );
  }

  const open = items.filter(p => !p.sold);
  const liked = new Set(items.filter(p => p.wished || p.inCart).map(p => p.category));
  const sections: Array<[string, Product[]]> = (
    [
      ['Trending products', [...open].sort((a, b) => b.popular - a.popular)],
      ['Recently added', open],
      ['Best deals', [...open].sort((a, b) => off(b) - off(a))],
      ['Under ₹100', open.filter(p => p.price < 100)],
      ['Second-hand treasures', open.filter(p => p.condition !== 'New')],
      ['Recommended for you', open.filter(p => !liked.size || liked.has(p.category))],
    ] as Array<[string, Product[]]>
  ).filter(([, list]) => list.length > 0);

  const pick = (
    value: string,
    onChange: (v: string) => void,
    options: Array<string | [string, string]>,
    label: string
  ) => (
    <label className="min-w-0 text-xs font-medium text-[#463b3e] sm:text-sm">
      <span className="mb-1 block truncate">{label}</span>
      <select value={value} onChange={e => onChange(e.target.value)}>
        {options.map(o =>
          Array.isArray(o) ? (
            <option key={o[0]} value={o[0]}>{o[1]}</option>
          ) : (
            <option key={o} value={o}>{o}</option>
          )
        )}
      </select>
    </label>
  );

  const navItems: Array<{ id: Page; label: string; shortLabel: string; count?: number; Icon: typeof Store }> = [
    { id: 'buy', label: 'Buy', shortLabel: 'Buy', Icon: Store },
    { id: 'sell', label: 'Sell', shortLabel: 'Sell', Icon: PlusSquare },
    { id: 'cart', label: cartCount > 0 ? `Cart (${cartCount})` : 'Cart', shortLabel: 'Cart', count: cartCount, Icon: ShoppingCart },
    { id: 'wish', label: wishCount > 0 ? `Wishlist (${wishCount})` : 'Wishlist', shortLabel: 'Wishlist', count: wishCount, Icon: Heart },
    { id: 'me', label: 'My profile', shortLabel: 'Profile', Icon: UserIcon },
    ...(showAdmin ? [{ id: 'admin' as Page, label: 'Admin', shortLabel: 'Admin', Icon: ShieldCheck }] : []),
  ];

  const checkoutItems = items.filter(p => !p.sold && (buyId ? p.id === buyId : p.inCart));

  return (
    <div className="flex min-h-dvh flex-col bg-[#fdf9f6] text-[#2b2628]">
      {/* Single-row sticky top bar across phone, tablet, and desktop */}
      <header className="sticky top-0 z-30 border-b border-[#eadcd8] bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-3 sm:px-5 lg:px-8">
          <button
            type="button"
            onClick={() => go('buy')}
            className="shrink-0 whitespace-nowrap !bg-transparent !p-0 font-serif text-xl font-bold tracking-tight !text-[#6e1f35] sm:text-2xl"
          >
            CampusCart
          </button>

          {/* Desktop & Tablet Navigation */}
          <nav aria-label="Primary navigation" className="hidden items-center gap-5 md:flex lg:gap-7">
            {navItems.map(item => {
              const active = page === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(item.id)}
                  className={`relative shrink-0 whitespace-nowrap !rounded-none !bg-transparent !px-1 !py-1.5 text-sm font-semibold transition ${
                    active
                      ? '!text-[#6e1f35] after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:bg-[#6e1f35]'
                      : '!text-[#5c4f52] hover:!text-[#6e1f35]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Primary Action: Log out */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={logout}
              className={soft + ' hidden whitespace-nowrap !px-3.5 !py-1.5 text-sm md:inline-flex'}
            >
              Log out
            </button>
            <button
              type="button"
              onClick={logout}
              aria-label="Log out"
              className={soft + ' grid h-10 w-10 place-items-center !p-0 md:hidden'}
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>

      <main className={`mx-auto w-full max-w-7xl flex-1 px-3 py-3 sm:px-5 sm:py-5 lg:px-8 ${page === 'checkout' ? 'pb-6' : 'pb-24 md:pb-10'}`}>
        {msg && (
          <div
            role="status"
            className="mb-3 flex items-center justify-between gap-2 rounded-xl border border-[#eadcd8] bg-white px-4 py-2.5 text-sm font-medium text-[#6e1f35] shadow-xs"
          >
            <span className="min-w-0 break-words">{msg}</span>
            <button
              type="button"
              aria-label="Dismiss message"
              onClick={() => setMsg('')}
              className="grid h-7 w-7 shrink-0 place-items-center !bg-transparent !p-0 !text-[#6e1f35] hover:!bg-[#f6e1e1]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {page === 'buy' && (
          <>
            <section className="relative mb-4 overflow-hidden rounded-2xl border border-[#eadcd8] sm:mb-6 sm:rounded-3xl">
              <img
                src={banner}
                alt="University campus"
                className="absolute inset-0 h-full w-full object-cover"
              />
              <div className="relative bg-gradient-to-t from-[#fdf9f6]/95 via-[#fdf9f6]/88 to-[#fdf9f6]/45 p-5 sm:bg-gradient-to-r sm:from-[#fdf9f6]/95 sm:via-[#fdf9f6]/85 sm:to-transparent sm:p-8 lg:p-12">
                <p className="max-w-lg text-balance font-serif text-2xl font-bold leading-tight text-[#6e1f35] sm:text-4xl lg:text-5xl">
                  Everything for college life
                </p>
                <p className="mt-2 max-w-md text-sm font-medium text-[#463b3e] sm:text-base">
                  Buy and sell at any university · COD, UPI &amp; Paytm accepted
                </p>
              </div>
            </section>

            {/* Category Grid */}
            <nav
              aria-label="Categories"
              className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-2.5 lg:grid-cols-6 lg:gap-3"
            >
              {catalogue.map(([c]) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => filter('category', f.category === c ? '' : c)}
                  className={`min-w-0 !p-1.5 sm:!p-2 ${f.category === c ? '' : soft}`}
                >
                  <img
                    src={categoryPhoto(c)}
                    alt=""
                    loading="lazy"
                    className="mb-1 aspect-[4/3] w-full rounded-lg object-cover"
                  />
                  <span className="block truncate text-[11px] font-semibold sm:text-xs">{c}</span>
                </button>
              ))}
            </nav>

            {f.category && (
              <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto pb-1">
                {['', ...subsOf(f.category)].map(s => (
                  <button
                    key={s || 'all'}
                    type="button"
                    className={`min-h-[36px] shrink-0 whitespace-nowrap !px-3.5 !py-1.5 text-xs sm:text-sm ${f.sub === s ? '' : soft}`}
                    onClick={() => filter('sub', s)}
                  >
                    {s || 'All'}
                  </button>
                ))}
              </div>
            )}

            {/* Filter Bar */}
            <div className={box + ' my-4 p-3 sm:my-5 sm:p-4'}>
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-3 lg:grid-cols-6 lg:gap-3">
                <label className="col-span-2 min-w-0 text-xs font-medium text-[#463b3e] md:col-span-3 lg:col-span-1 sm:text-sm">
                  <span className="mb-1 block truncate">Search</span>
                  <input
                    value={f.q}
                    onChange={e => filter('q', e.target.value)}
                    placeholder="Search products..."
                  />
                </label>
                {pick(
                  f.category,
                  v => filter('category', v),
                  [['', 'All'], ...catalogue.map(c => [c[0], c[0]] as [string, string])],
                  'Category'
                )}
                <label className="min-w-0 text-xs font-medium text-[#463b3e] sm:text-sm">
                  <span className="mb-1 block truncate">Max price (₹)</span>
                  <input
                    type="number"
                    min="0"
                    inputMode="numeric"
                    value={f.max}
                    onChange={e => filter('max', e.target.value)}
                    placeholder="Any"
                  />
                </label>
                {pick(
                  f.condition,
                  v => filter('condition', v),
                  [['', 'Any'], ...conditions.map(c => [c, c] as [string, string])],
                  'Condition'
                )}
                {pick(
                  f.availability,
                  v => filter('availability', v),
                  [['', 'All'], ['open', 'Available'], ['sold', 'Sold']],
                  'Availability'
                )}
                {pick(
                  f.sort,
                  v => filter('sort', v),
                  [['new', 'Latest'], ['low', 'Price: low to high'], ['high', 'Price: high to low'], ['popular', 'Popularity']],
                  'Sort by'
                )}
              </div>
              {filtering && (
                <div className="mt-3 flex items-center justify-between gap-2 border-t border-[#f3e7e3] pt-2.5 text-xs sm:text-sm">
                  <span className="text-[#5c4f52] tabular-nums">
                    Showing <b>{results.length}</b> matching product{results.length === 1 ? '' : 's'}
                  </span>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className={soft + ' min-h-[34px] whitespace-nowrap !px-3 !py-1 text-xs'}
                  >
                    Clear filters
                  </button>
                </div>
              )}
            </div>

            {!filtering &&
              sections.map(([title, list]) => (
                <section key={title} className="mb-6 sm:mb-8">
                  <h2 className="mb-2.5 font-serif text-xl font-bold text-[#2b2628] sm:mb-3 sm:text-2xl">
                    {title}
                  </h2>
                  <div className="no-scrollbar flex snap-x snap-mandatory gap-2.5 overflow-x-auto pb-2 sm:gap-3.5">
                    {list.slice(0, 8).map(p => (
                      <div key={p.id} className="flex w-[166px] shrink-0 snap-start sm:w-48 lg:w-52">
                        <Card
                          p={p}
                          act={act}
                          onBuyNow={item => openBuyNow(item, 1)}
                          onOpen={setDetailProduct}
                          edit={edit}
                        />
                      </div>
                    ))}
                  </div>
                </section>
              ))}

            <section>
              <h2 className="mb-2.5 font-serif text-xl font-bold text-[#2b2628] sm:mb-3 sm:text-2xl">
                {filtering ? `${results.length} products` : 'All products'}
              </h2>
              {results.length > 0 ? (
                grid(results.slice(0, limit))
              ) : (
                <div className={box + ' space-y-3 text-center text-sm text-[#6b5c60]'}>
                  <p>No products match your filters.</p>
                  {filtering && (
                    <button type="button" onClick={resetFilters} className={soft + ' !px-4 !py-2 text-xs'}>
                      Show all products
                    </button>
                  )}
                </div>
              )}
              {results.length > limit && (
                <button
                  type="button"
                  className="mx-auto mt-6 block min-w-44"
                  onClick={() => setLimit(prev => prev + 24)}
                >
                  Show more
                </button>
              )}
            </section>
          </>
        )}

        {page === 'sell' && (
          <form onSubmit={publish} className={box + ' mx-auto grid max-w-2xl gap-3.5 p-4 sm:p-6'}>
            <h2 className="font-serif text-2xl font-bold text-[#6e1f35] sm:text-3xl">
              {form.id ? 'Edit listing' : 'Sell your product'}
            </h2>
            <div className="grid grid-cols-1 gap-2.5 text-center sm:grid-cols-2">
              <label className="flex min-h-[46px] cursor-pointer items-center justify-center rounded-xl bg-[#6e1f35] px-4 py-3 text-sm font-semibold text-white transition hover:bg-[#561729]">
                Take photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={addPhotos}
                  className="sr-only"
                />
              </label>
              <label className="flex min-h-[46px] cursor-pointer items-center justify-center rounded-xl border border-[#6e1f35] bg-white px-4 py-3 text-sm font-semibold text-[#6e1f35] transition hover:bg-[#f6e1e1]">
                Upload photos
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={addPhotos}
                  className="sr-only"
                />
              </label>
            </div>
            {form.images.length > 0 && (
              <div className="flex flex-wrap gap-3">
                {form.images.map((s, i) => (
                  <div key={i} className="space-y-1.5">
                    <img src={s} alt={`Photo ${i + 1}`} className="h-24 w-24 rounded-xl border border-[#eadcd8] object-cover" />
                    <button
                      type="button"
                      className={soft + ' w-24 !py-1 text-xs'}
                      onClick={() => setField('images', form.images.filter((_, j) => j !== i))}
                    >
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            )}
            <label className="text-sm font-medium">
              <span className="mb-1 block">Product name</span>
              <input
                required
                value={form.name}
                onChange={e => setField('name', e.target.value)}
              />
            </label>
            <label className="text-sm font-medium">
              <span className="mb-1 block">Description</span>
              <textarea
                required
                rows={3}
                value={form.description}
                onChange={e => setField('description', e.target.value)}
              />
            </label>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {pick(
                form.category,
                v => setField('category', v),
                catalogue.map(c => c[0]),
                'Main category'
              )}
              {pick(form.sub, v => setField('sub', v), subsOf(form.category), 'Subcategory')}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">
                <span className="mb-1 block">Original price (optional)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  value={form.original}
                  onChange={e => setField('original', e.target.value)}
                />
              </label>
              <label className="text-sm font-medium">
                <span className="mb-1 block">Selling price (₹)</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  required
                  value={form.price}
                  onChange={e => setField('price', e.target.value)}
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {pick(form.condition, v => setField('condition', v), [...conditions], 'Condition')}
              <label className="text-sm font-medium">
                <span className="mb-1 block">Quantity</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  required
                  value={form.quantity}
                  onChange={e => setField('quantity', e.target.value)}
                />
              </label>
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <label className="text-sm font-medium">
                <span className="mb-1 block">College name</span>
                <input
                  required
                  value={form.college}
                  onChange={e => setField('college', e.target.value)}
                />
              </label>
              <label className="text-sm font-medium">
                <span className="mb-1 block">Seller contact (optional)</span>
                <input
                  value={form.contact}
                  onChange={e => setField('contact', e.target.value)}
                  placeholder="Shown to buyers"
                />
              </label>
            </div>
            <label className="text-sm font-medium">
              <span className="mb-1 block">
                Your UPI ID (to receive {100 - commissionRate}% directly from buyer)
              </span>
              <input
                value={form.sellerUpiId}
                onChange={e => setField('sellerUpiId', e.target.value)}
                placeholder="e.g. 9876543210@paytm or name@oksbi"
              />
              <span className="mt-1 block text-xs font-normal text-[#6b5c60]">
                Buyers pay {100 - commissionRate}% straight to this UPI ID and {commissionRate}% CampusCart commission separately at checkout.
              </span>
            </label>
            {pick(
              form.sold ? 'sold' : 'open',
              v => setField('sold', v === 'sold'),
              [['open', 'Available'], ['sold', 'Sold']],
              'Availability'
            )}
            {Number(form.price) > 0 && (() => {
              const split = computeSplit(Number(form.price), commissionRate);
              return (
                <p className="rounded-xl border border-[#eadcd8] bg-[#fdf9f6] px-3 py-2 text-xs text-[#463b3e] tabular-nums">
                  Price <b>₹{split.grossAmount}</b> → Seller UPI ({100 - split.commissionRate}%):{' '}
                  <b className="text-green-700">₹{split.sellerAmount}</b> · CampusCart Commission ({split.commissionRate}%):{' '}
                  <b>₹{split.commissionAmount}</b>
                </p>
              );
            })()}
            <label className="text-sm font-medium">
              <span className="mb-1 block">Seller name *</span>
              <input
                required
                minLength={2}
                maxLength={80}
                value={form.sellerName}
                onChange={e => setField('sellerName', e.target.value)}
                placeholder="Enter your seller or store name"
              />
              <span className="mt-1 block text-xs font-normal text-[#6b5c60]">
                This name will be shown to buyers on your listing.
              </span>
            </label>
            <button type="submit" className="min-h-[46px] text-base">
              {form.id ? 'Save changes' : 'Publish listing'}
            </button>
          </form>
        )}

        {page === 'admin' && showAdmin && <AdminPanel />}

        {page === 'checkout' && (
          <Checkout
            items={checkoutItems}
            productId={buyId}
            initialQuantities={buyQuantities}
            user={user}
            fail={setMsg}
            onBackToShop={() => go('buy')}
            onOrderPlaced={async (order: Order) => {
              if (user.firebaseUid) {
                const bag = loadCloudBag(user.firebaseUid);
                const orderedIds = new Set(order.lineItems.map(i => i.productId));
                bag.cartIds = bag.cartIds.filter(id => !orderedIds.has(id));
                saveCloudBag(user.firebaseUid, bag);
                setItems(buildCloudProducts(bag, cloudProducts, user.firebaseUid));
              } else {
                const refreshed = await api<Product[]>('/products');
                setItems(refreshed);
              }
            }}
          />
        )}

        {(page === 'cart' || page === 'wish' || page === 'me') && (() => {
          const list = items.filter(p =>
            page === 'cart' ? p.inCart : page === 'wish' ? p.wished : p.mine
          );
          const cartTotal = list.reduce((s, p) => s + p.price, 0);
          return (
            <section>
              <div className="mb-4">
                <h2 className="font-serif text-2xl font-bold text-[#6e1f35] sm:text-3xl">
                  {page === 'cart' ? 'Your cart' : page === 'wish' ? 'Your wishlist' : user.fullName}
                </h2>
                {page === 'me' && (
                  <p className="mt-1 break-words text-sm text-[#6b5c60]">
                    {user.email}
                    {user.college ? ` · ${user.college}` : ''}
                  </p>
                )}
              </div>

              {page === 'me' && user.firebaseUid && (
                <form
                  onSubmit={saveProfileDetails}
                  className={box + ' mb-5 grid max-w-2xl grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end'}
                >
                  <label className="text-xs font-medium text-[#463b3e] sm:text-sm">
                    <span className="mb-1 block">Full name</span>
                    <input
                      required
                      value={profileName}
                      onChange={e => setProfileName(e.target.value)}
                    />
                  </label>
                  <label className="text-xs font-medium text-[#463b3e] sm:text-sm">
                    <span className="mb-1 block">College</span>
                    <input
                      value={profileCollege}
                      placeholder="Your college name"
                      onChange={e => setProfileCollege(e.target.value)}
                    />
                  </label>
                  <label className="text-xs font-medium text-[#463b3e] sm:text-sm">
                    <span className="mb-1 block">Phone</span>
                    <input
                      type="tel"
                      inputMode="numeric"
                      value={profilePhone}
                      placeholder="10-digit number"
                      onChange={e => setProfilePhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={profileSaving}
                    className="min-h-[42px] sm:col-span-3 sm:w-44"
                  >
                    {profileSaving ? 'Saving...' : 'Save profile'}
                  </button>
                </form>
              )}

              {list.length ? (
                grid(list)
              ) : (
                <p className={box + ' text-sm text-[#6b5c60]'}>
                  {page === 'me'
                    ? 'You have not listed anything yet.'
                    : page === 'wish'
                      ? 'Your wishlist is empty. Tap the heart icon on any product to save it here.'
                      : 'Your cart is empty. Add products to buy them together.'}
                </p>
              )}
              {page === 'cart' && list.length > 0 && (
                <div className={box + ' mt-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between'}>
                  <div className="tabular-nums">
                    <p className="text-sm text-[#6b5c60]">
                      Cart Total ({list.length} item{list.length > 1 ? 's' : ''})
                    </p>
                    <p className="text-2xl font-bold text-[#6e1f35]">₹{cartTotal}</p>
                  </div>
                  {list.some(p => !p.sold) && (
                    <button
                      type="button"
                      className="min-h-[46px] w-full sm:w-auto sm:min-w-56"
                      onClick={() => go('checkout')}
                    >
                      Continue to Checkout
                    </button>
                  )}
                </div>
              )}
              {page === 'me' && (
                <SellerDashboard
                  user={user}
                  onStartSelling={() => go('sell')}
                  onMessage={setMsg}
                />
              )}
              {page === 'me' && <Orders user={user} />}
            </section>
          );
        })()}
      </main>

      <footer className={`px-4 pt-6 text-center ${page === 'checkout' ? 'pb-8' : 'pb-24 md:pb-8'}`}>
        <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#1f0d13]">
          Designed &amp; Built by
        </p>
        <p className="mt-0.5 font-serif text-2xl font-bold italic tracking-wide text-[#4a0e20]">
          Naaz Parween
        </p>
        <span className="mx-auto mt-1.5 block h-[1.5px] w-14 bg-[#4a0e20]" />
      </footer>

      {/* Mobile Bottom Tab Bar (hidden on desktop and during checkout) */}
      {page !== 'checkout' && (
        <nav
          aria-label="Mobile navigation"
          className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t border-[#eadcd8] bg-white/95 backdrop-blur-md md:hidden"
        >
          <div className={`grid h-[60px] items-center ${showAdmin ? 'grid-cols-6' : 'grid-cols-5'}`}>
            {navItems.map(item => {
              const active = page === item.id;
              const Icon = item.Icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(item.id)}
                  className={`relative flex h-full flex-col items-center justify-center gap-0.5 !rounded-none !bg-transparent !p-1 ${
                    active ? '!text-[#6e1f35]' : '!text-[#6b5c60]'
                  }`}
                >
                  <span className="relative">
                    <Icon className={`h-5 w-5 ${active && item.id === 'wish' ? 'fill-[#6e1f35]' : ''}`} />
                    {item.count !== undefined && item.count > 0 && (
                      <span className="absolute -right-2.5 -top-1.5 grid h-4 min-w-[16px] place-items-center rounded-full bg-[#6e1f35] px-1 text-[10px] font-bold leading-none text-white tabular-nums">
                        {item.count > 9 ? '9+' : item.count}
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] font-semibold leading-none">{item.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </nav>
      )}

      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
          upiId={platformUpiId}
          commissionRate={commissionRate}
          onClose={() => setDetailProduct(null)}
          onToggleWish={p => act('/wish/' + p.id, p.wished ? 'DELETE' : 'POST')}
          onToggleCart={p => act('/cart/' + p.id, p.inCart ? 'DELETE' : 'POST')}
          onBuyNow={(p, q) => openBuyNow(p, q)}
          onEdit={edit}
          onToggleSold={p => act('/products/' + p.id, 'PUT', { sold: !p.sold })}
          onDelete={p => act('/products/' + p.id, 'DELETE')}
        />
      )}
    </div>
  );
}
