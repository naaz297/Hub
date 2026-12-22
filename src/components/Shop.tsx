import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Heart, ShoppingCart, Zap } from 'lucide-react';
import { api } from '../api';
import { catalogue, conditions, subsOf } from '../catalogue';
import { categoryPhoto, photos } from '../photo';
import { Checkout, Orders } from './Checkout';
import ProductDetailModal from './ProductDetailModal';
import banner from '../assets/banner.jpg';
import type { Order, Product, User } from '../types';

const box = 'rounded-2xl border border-[#eadcd8] bg-white p-4';
const soft = '!border !border-[#eadcd8] !bg-white !text-[#6e1f35] hover:!bg-[#f6e1e1]';
const off = (p: Product) =>
  p.original && p.original > p.price ? Math.round((1 - p.price / p.original) * 100) : 0;

type Page = 'buy' | 'sell' | 'cart' | 'wish' | 'me' | 'checkout';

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
  sold: boolean;
  images: string[];
}

const blankForm = (college: string): SellForm => ({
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
    <article className={box + ' flex h-full w-full flex-col justify-between gap-2 p-2.5 transition hover:shadow-md'}>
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
                onError={() => setImgFailed(true)}
                className="h-full w-full object-cover transition duration-300 hover:scale-105"
              />
            ) : (
              <span className="grid h-full w-full place-items-center text-4xl">🛍️</span>
            )}
          </button>

          {!p.mine && (
            <button
              type="button"
              onClick={() => act('/wish/' + p.id, p.wished ? 'DELETE' : 'POST')}
              aria-label={p.wished ? 'Remove from wishlist' : 'Add to wishlist'}
              className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full !border !border-[#eadcd8] !bg-white/95 !p-0 !text-[#6e1f35] shadow-sm hover:!bg-[#f6e1e1]"
            >
              <Heart className={`h-4 w-4 ${p.wished ? 'fill-[#6e1f35]' : ''}`} />
            </button>
          )}

          {discount > 0 && !p.sold && (
            <span className="pointer-events-none absolute left-2 top-2 rounded-lg bg-green-700 px-2 py-0.5 text-[11px] font-bold text-white">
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
          className="line-clamp-2 w-full !bg-transparent !p-0 text-left text-sm font-bold leading-snug !text-[#2b2628] hover:!text-[#6e1f35]"
        >
          {p.name}
        </button>

        <div className="flex flex-wrap items-baseline gap-1.5">
          <b className="text-base text-[#6e1f35]">₹{p.price}</b>
          {p.original && p.original > p.price && (
            <span className="text-xs text-gray-500 line-through">₹{p.original}</span>
          )}
        </div>

        <p className="truncate text-[11px] text-[#6b5c60]">
          {p.condition} · {p.seller}
        </p>
      </div>

      {p.mine ? (
        <div className="grid gap-1 pt-1">
          <button type="button" className={soft + ' !py-1.5 text-xs'} onClick={() => edit(p)}>
            Edit
          </button>
          <button
            type="button"
            className={soft + ' !py-1.5 text-xs'}
            onClick={() => act('/products/' + p.id, 'PUT', { sold: !p.sold })}
          >
            {p.sold ? 'Mark available' : 'Mark as sold'}
          </button>
          <button
            type="button"
            className="!py-1.5 text-xs"
            onClick={() => act('/products/' + p.id, 'DELETE')}
          >
            Delete
          </button>
        </div>
      ) : (
        <div className="grid gap-1.5 pt-1">
          <button
            type="button"
            className={`flex items-center justify-center gap-1 !py-1.5 text-xs ${
              p.wished
                ? '!border !border-[#6e1f35] !bg-[#f6e1e1] !text-[#6e1f35]'
                : soft
            }`}
            onClick={() => act('/wish/' + p.id, p.wished ? 'DELETE' : 'POST')}
          >
            <Heart className={`h-3.5 w-3.5 ${p.wished ? 'fill-[#6e1f35]' : ''}`} />
            {p.wished ? 'Wishlisted' : 'Wishlist'}
          </button>
          {!p.sold && (
            <>
              <button
                type="button"
                className={soft + ' flex items-center justify-center gap-1 !py-1.5 text-xs'}
                onClick={() => act('/cart/' + p.id, p.inCart ? 'DELETE' : 'POST')}
              >
                <ShoppingCart className="h-3.5 w-3.5" />
                {p.inCart ? 'Remove from cart' : 'Add to cart'}
              </button>
              <button
                type="button"
                className="flex items-center justify-center gap-1 !py-2 text-xs shadow-sm"
                onClick={() => onBuyNow(p)}
              >
                <Zap className="h-3.5 w-3.5 fill-current" />
                Buy now
              </button>
            </>
          )}
        </div>
      )}
    </article>
  );
}

interface ShopProps {
  user: User;
  logout: () => Promise<void>;
}

export default function Shop({ user, logout }: ShopProps) {
  const [page, setPage] = useState<Page>('buy');
  const [items, setItems] = useState<Product[]>([]);
  const [f, setF] = useState<Filters>(none);
  const [limit, setLimit] = useState(24);
  const [form, setForm] = useState<SellForm>(() => blankForm(user.college));
  const [msg, setMsg] = useState('');
  const [buyId, setBuyId] = useState<number | null>(null);
  const [buyQuantities, setBuyQuantities] = useState<Record<number, number>>({});
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);

  useEffect(() => {
    api<Product[]>('/products')
      .then(setItems)
      .catch(e => setMsg(e instanceof Error ? e.message : 'Failed to load products'));
  }, []);

  const act = async (path: string, method: string, body?: unknown) => {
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
    if (p !== 'sell') setForm(blankForm(user.college));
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

  const edit = (p: Product) => {
    setDetailProduct(null);
    setForm({
      id: p.id,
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
    const body = {
      ...form,
      price: Number(form.price),
      original: form.original ? Number(form.original) : 0,
      quantity: Math.max(1, Number(form.quantity) || 1),
      seller: user.fullName,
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

  const cartCount = items.filter(p => p.inCart).length;
  const wishCount = items.filter(p => p.wished).length;

  const grid = (list: Product[]) => (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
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
  const sections: Array<[string, Product[]]> = [
    ['Trending products', [...open].sort((a, b) => b.popular - a.popular)],
    ['Recently added', open],
    ['Best deals', [...open].sort((a, b) => off(b) - off(a))],
    ['Under ₹100', open.filter(p => p.price < 100)],
    ['Second-hand treasures', open.filter(p => p.condition !== 'New')],
    ['Recommended for you', open.filter(p => !liked.size || liked.has(p.category)).filter((_, i) => i % 7 === 0)],
  ];

  const pick = (
    value: string,
    onChange: (v: string) => void,
    options: Array<string | [string, string]>,
    label: string
  ) => (
    <label className="text-sm font-medium">
      {label}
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

  const navItems: Array<[Page, string]> = [
    ['buy', 'Buy'],
    ['sell', 'Sell'],
    ['cart', cartCount > 0 ? `Cart (${cartCount})` : 'Cart'],
    ['wish', wishCount > 0 ? `Wishlist (${wishCount})` : 'Wishlist'],
    ['me', 'My profile'],
  ];

  const checkoutItems = items.filter(p => !p.sold && (buyId ? p.id === buyId : p.inCart));

  return (
    <div className="min-h-screen bg-[#fdf9f6] text-[#2b2628]">
      <header className="sticky top-0 z-30 flex flex-wrap items-center gap-1.5 border-b border-[#eadcd8] bg-white px-3 py-2 shadow-xs">
        <button
          type="button"
          onClick={() => go('buy')}
          className="mr-auto !bg-transparent !p-0 font-serif text-2xl font-bold !text-[#6e1f35]"
        >
          CampusCart
        </button>
        {navItems.map(([v, t]) => (
          <button
            key={v}
            type="button"
            className={`!px-3 !py-1.5 text-sm ${page === v ? '' : soft}`}
            onClick={() => go(v)}
          >
            {t}
          </button>
        ))}
        <button type="button" className={soft + ' !px-3 !py-1.5 text-sm'} onClick={logout}>
          Log out
        </button>
      </header>

      <div className="mx-auto max-w-6xl p-3">
        {msg && (
          <p
            role="status"
            className="my-2 rounded-xl border border-[#eadcd8] bg-white px-4 py-2 text-sm font-medium text-[#6e1f35]"
          >
            {msg}
          </p>
        )}

        {page === 'buy' && (
          <>
            <section className="relative mb-4 overflow-hidden rounded-3xl border border-[#eadcd8]">
              <img src={banner} alt="University campus" className="absolute inset-0 h-full w-full object-cover" />
              <div className="relative bg-gradient-to-r from-[#fdf9f6] via-[#fdf9f6]/85 to-transparent p-7 md:p-10">
                <p className="max-w-sm font-serif text-3xl font-bold text-[#6e1f35] md:text-5xl">
                  Everything for college life
                </p>
                <p className="mt-2 font-medium text-[#463b3e]">
                  Buy and sell at any university · COD, UPI & Paytm accepted
                </p>
              </div>
            </section>

            <nav className="grid grid-cols-3 gap-2 md:grid-cols-6">
              {catalogue.map(([c]) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => filter('category', f.category === c ? '' : c)}
                  className={`!p-2 ${f.category === c ? '' : soft}`}
                >
                  <img
                    src={categoryPhoto(c)}
                    alt=""
                    className="mb-1 aspect-[4/3] w-full rounded-lg object-cover"
                  />
                  <span className="block truncate text-xs">{c}</span>
                </button>
              ))}
            </nav>

            {f.category && (
              <div className="mt-2 flex gap-2 overflow-x-auto pb-2">
                {['', ...subsOf(f.category)].map(s => (
                  <button
                    key={s || 'all'}
                    type="button"
                    className={'shrink-0 !px-3 !py-1.5 text-sm ' + (f.sub === s ? '' : soft)}
                    onClick={() => filter('sub', s)}
                  >
                    {s || 'All'}
                  </button>
                ))}
              </div>
            )}

            <div className={box + ' my-3 grid grid-cols-2 gap-2 md:grid-cols-6'}>
              <label className="text-sm font-medium">
                Search
                <input
                  value={f.q}
                  onChange={e => filter('q', e.target.value)}
                  placeholder="Product name"
                />
              </label>
              {pick(
                f.category,
                v => filter('category', v),
                [['', 'All'], ...catalogue.map(c => [c[0], c[0]] as [string, string])],
                'Category'
              )}
              <label className="text-sm font-medium">
                Max price (₹)
                <input
                  type="number"
                  min="0"
                  value={f.max}
                  onChange={e => filter('max', e.target.value)}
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

            {!filtering &&
              sections.map(([title, list]) => (
                <section key={title} className="mb-6">
                  <h2 className="mb-2 font-serif text-2xl font-bold">{title}</h2>
                  <div className="flex gap-3 overflow-x-auto pb-2">
                    {list.slice(0, 8).map(p => (
                      <div key={p.id} className="flex w-48 shrink-0">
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

            <h2 className="mb-2 font-serif text-2xl font-bold">
              {filtering ? `${results.length} products` : 'All products'}
            </h2>
            {results.length > 0 ? (
              grid(results.slice(0, limit))
            ) : (
              <p className={box + ' text-sm text-[#6b5c60]'}>No products match your filters.</p>
            )}
            {results.length > limit && (
              <button
                type="button"
                className="mx-auto mt-4 block"
                onClick={() => setLimit(prev => prev + 24)}
              >
                Show more
              </button>
            )}
          </>
        )}

        {page === 'sell' && (
          <form onSubmit={publish} className={box + ' mx-auto grid max-w-xl gap-3'}>
            <h2 className="font-serif text-2xl font-bold text-[#6e1f35]">
              {form.id ? 'Edit listing' : 'Sell your product'}
            </h2>
            <div className="grid grid-cols-2 gap-2 text-center">
              <label className="cursor-pointer rounded-xl bg-[#6e1f35] p-3 text-sm font-semibold text-white hover:bg-[#561729]">
                📷 Take photo
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={addPhotos}
                  className="sr-only"
                />
              </label>
              <label className="cursor-pointer rounded-xl border border-[#6e1f35] bg-white p-3 text-sm font-semibold text-[#6e1f35] hover:bg-[#f6e1e1]">
                🖼️ Upload photos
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
              <div className="flex flex-wrap gap-2">
                {form.images.map((s, i) => (
                  <div key={i} className="space-y-1">
                    <img src={s} alt={`Photo ${i + 1}`} className="h-24 w-24 rounded-lg object-cover" />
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
              Product name
              <input
                required
                value={form.name}
                onChange={e => setField('name', e.target.value)}
              />
            </label>
            <label className="text-sm font-medium">
              Description
              <textarea
                required
                rows={3}
                value={form.description}
                onChange={e => setField('description', e.target.value)}
              />
            </label>
            {pick(
              form.category,
              v => setField('category', v),
              catalogue.map(c => c[0]),
              'Main category'
            )}
            {pick(form.sub, v => setField('sub', v), subsOf(form.category), 'Subcategory')}
            <div className="grid grid-cols-2 gap-3">
              <label className="text-sm font-medium">
                Original price (optional)
                <input
                  type="number"
                  min={1}
                  value={form.original}
                  onChange={e => setField('original', e.target.value)}
                />
              </label>
              <label className="text-sm font-medium">
                Selling price (₹)
                <input
                  type="number"
                  min={1}
                  required
                  value={form.price}
                  onChange={e => setField('price', e.target.value)}
                />
              </label>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {pick(form.condition, v => setField('condition', v), [...conditions], 'Condition')}
              <label className="text-sm font-medium">
                Quantity
                <input
                  type="number"
                  min={1}
                  required
                  value={form.quantity}
                  onChange={e => setField('quantity', e.target.value)}
                />
              </label>
            </div>
            <label className="text-sm font-medium">
              College name
              <input
                required
                value={form.college}
                onChange={e => setField('college', e.target.value)}
              />
            </label>
            <label className="text-sm font-medium">
              Seller contact (optional, shown to buyers)
              <input
                value={form.contact}
                onChange={e => setField('contact', e.target.value)}
              />
            </label>
            {pick(
              form.sold ? 'sold' : 'open',
              v => setField('sold', v === 'sold'),
              [['open', 'Available'], ['sold', 'Sold']],
              'Availability'
            )}
            <p className="text-sm text-[#6b5c60]">Seller: <b>{user.fullName}</b></p>
            <button type="submit">{form.id ? 'Save changes' : 'Publish listing'}</button>
          </form>
        )}

        {page === 'checkout' && (
          <Checkout
            items={checkoutItems}
            productId={buyId}
            initialQuantities={buyQuantities}
            user={user}
            fail={setMsg}
            onBackToShop={() => go('buy')}
            onOrderPlaced={async (_order: Order) => {
              const refreshed = await api<Product[]>('/products');
              setItems(refreshed);
            }}
          />
        )}

        {(page === 'cart' || page === 'wish' || page === 'me') && (() => {
          const list = items.filter(p =>
            page === 'cart' ? p.inCart : page === 'wish' ? p.wished : p.mine
          );
          const cartTotal = list.reduce((s, p) => s + p.price, 0);
          return (
            <>
              <h2 className="mb-2 font-serif text-2xl font-bold text-[#6e1f35]">
                {page === 'cart' ? 'Your cart' : page === 'wish' ? 'Your wishlist' : user.fullName}
              </h2>
              {page === 'me' && (
                <p className="mb-4 text-sm text-[#6b5c60]">
                  {user.email} · {user.college}
                </p>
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
                <div className={box + ' mt-4 flex flex-wrap items-center justify-between gap-3'}>
                  <div>
                    <p className="text-sm text-[#6b5c60]">Cart Total ({list.length} item{list.length > 1 ? 's' : ''})</p>
                    <p className="text-2xl font-bold text-[#6e1f35]">₹{cartTotal}</p>
                  </div>
                  {list.some(p => !p.sold) && (
                    <button
                      type="button"
                      className="min-w-48 py-3"
                      onClick={() => go('checkout')}
                    >
                      Continue to Checkout
                    </button>
                  )}
                </div>
              )}
              {page === 'me' && <Orders />}
            </>
          );
        })()}
      </div>

      {detailProduct && (
        <ProductDetailModal
          product={detailProduct}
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
