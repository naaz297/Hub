import { useState } from 'react';
import { X, Heart, ShoppingCart, Zap, MapPin, Phone, User as UserIcon, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { Product } from '../types';
import { computeSplit } from '../marketplaceStore';
import { photos } from '../photo';

interface ProductDetailModalProps {
  product: Product;
  upiId?: string;
  commissionRate?: number;
  onClose: () => void;
  onToggleWish: (p: Product) => void;
  onToggleCart: (p: Product) => void;
  onBuyNow: (p: Product, quantity: number) => void;
  onEdit?: (p: Product) => void;
  onToggleSold?: (p: Product) => void;
  onDelete?: (p: Product) => void;
}

const off = (p: Product) =>
  p.original && p.original > p.price ? Math.round((1 - p.price / p.original) * 100) : 0;

export default function ProductDetailModal({
  product,
  upiId = '9134579844@ptyes',
  commissionRate = 2,
  onClose,
  onToggleWish,
  onToggleCart,
  onBuyNow,
  onEdit,
  onToggleSold,
  onDelete,
}: ProductDetailModalProps) {
  const imgs = photos(product);
  const [imgIdx, setImgIdx] = useState(0);
  const [imgFailed, setImgFailed] = useState(false);
  const [qty, setQty] = useState(1);
  const discount = off(product);
  const maxQty = Math.max(1, product.quantity);
  const split = computeSplit(product.price * qty, commissionRate);
  const sellerUpi = (product.sellerUpiId || '').trim();
  const isSplitUpi = Boolean(
    sellerUpi &&
      sellerUpi.toLowerCase() !== upiId.toLowerCase() &&
      split.commissionAmount > 0
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
    >
      <div
        className="pb-safe relative max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-t-3xl border border-[#eadcd8] bg-[#fdf9f6] shadow-2xl sm:rounded-3xl"
        onClick={e => e.stopPropagation()}
      >
        <div className="mx-auto mt-2.5 h-1.5 w-10 rounded-full bg-[#dac7c2] sm:hidden" />

        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute right-3 top-3 z-10 grid h-10 w-10 place-items-center rounded-full !border !border-[#eadcd8] !bg-white/95 !p-0 !text-[#2b2628] shadow-sm hover:!bg-[#f6e1e1]"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="grid gap-4 p-4 sm:gap-6 sm:p-6 md:grid-cols-2 md:items-start lg:gap-8 lg:p-7">
          {/* Gallery */}
          <div className="flex flex-col gap-3">
            <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-[#eadcd8] bg-[#f6e1e1]">
              {imgs[imgIdx] && !imgFailed ? (
                <img
                  src={imgs[imgIdx]}
                  alt={product.name}
                  referrerPolicy="no-referrer"
                  onError={() => setImgFailed(true)}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center text-6xl">🛍️</div>
              )}
              {discount > 0 && !product.sold && (
                <span className="absolute left-3 top-3 rounded-lg bg-green-700 px-2.5 py-1 text-xs font-bold text-white tabular-nums">
                  {discount}% OFF
                </span>
              )}
              {product.sold && (
                <span className="absolute inset-x-0 bottom-0 bg-black/65 py-2 text-center text-sm font-bold text-white">
                  SOLD OUT
                </span>
              )}
            </div>
            {imgs.length > 1 && (
              <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                {imgs.map((src, i) => (
                  <button
                    key={src + i}
                    type="button"
                    onClick={() => {
                      setImgIdx(i);
                      setImgFailed(false);
                    }}
                    className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl !border-2 !bg-white !p-0 ${
                      i === imgIdx ? '!border-[#6e1f35]' : '!border-[#eadcd8]'
                    }`}
                  >
                    <img src={src} alt="" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Info */}
          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="pr-8 md:pr-6">
                <p className="text-xs font-medium text-[#6e1f35]">
                  {product.category}
                  {product.sub ? ` · ${product.sub}` : ''}
                </p>
                <h2 className="mt-1 text-balance font-serif text-2xl font-bold leading-snug text-[#2b2628] md:text-3xl">
                  {product.name}
                </h2>
              </div>

              <div className="flex flex-wrap items-baseline gap-2.5 tabular-nums">
                <span className="text-3xl font-bold text-[#6e1f35]">₹{product.price}</span>
                {product.original && product.original > product.price && (
                  <>
                    <span className="text-base text-gray-500 line-through">₹{product.original}</span>
                    <span className="text-sm font-bold text-green-700">{discount}% off</span>
                  </>
                )}
              </div>

              <p className="text-sm font-medium text-green-700">Free delivery · Pay via COD, UPI or Paytm</p>

              <p className="rounded-2xl border border-[#eadcd8] bg-white p-3.5 text-sm leading-relaxed text-[#463b3e]">
                {product.description}
              </p>

              <div className="grid gap-2 rounded-2xl border border-[#eadcd8] bg-white p-3.5 text-sm text-[#463b3e]">
                <p className="flex items-start gap-2">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#6e1f35]" />
                  <span>
                    Condition: <b>{product.condition}</b> · Stock:{' '}
                    <b className="tabular-nums">{product.sold ? 'Sold' : `${product.quantity} available`}</b>
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <UserIcon className="mt-0.5 h-4 w-4 shrink-0 text-[#6e1f35]" />
                  <span className="min-w-0 break-words">Seller: <b>{product.seller}</b></span>
                </p>
                <p className="flex items-start gap-2">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-[#6e1f35]" />
                  <span className="min-w-0 break-words">College: <b>{product.college}</b></span>
                </p>
                {product.contact && (
                  <p className="flex items-start gap-2">
                    <Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#6e1f35]" />
                    <span className="min-w-0 break-words">Contact: <b>{product.contact}</b></span>
                  </p>
                )}
              </div>

              <div className="space-y-2 rounded-2xl border border-[#eadcd8] bg-[#fdf5f2] p-3.5 text-xs text-[#463b3e]">
                <p className="flex items-center gap-1.5 font-bold text-[#6e1f35]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  Payment Options: COD · UPI · Paytm
                </p>
                {isSplitUpi ? (
                  <div className="space-y-1 tabular-nums">
                    <p>
                      Seller UPI ({100 - split.commissionRate}% — <b>₹{split.sellerAmount}</b>):{' '}
                      <b className="break-all font-mono text-[#2b2628]">{sellerUpi}</b>
                    </p>
                    <p>
                      CampusCart Commission ({split.commissionRate}% — <b>₹{split.commissionAmount}</b>):{' '}
                      <b className="break-all font-mono text-[#6e1f35]">{upiId}</b>{' '}
                      <span className="font-semibold text-amber-800">(Required to place order)</span>
                    </p>
                  </div>
                ) : (
                  <p className="tabular-nums">
                    UPI / Paytm ID:{' '}
                    <b className="break-all font-mono text-[#2b2628]">{sellerUpi || upiId}</b>
                  </p>
                )}
              </div>

              {!product.sold && maxQty > 1 && (
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold">Quantity:</span>
                  <div className="flex items-center overflow-hidden rounded-xl border border-[#eadcd8] bg-white">
                    <button
                      type="button"
                      aria-label="Decrease quantity"
                      className="min-h-[40px] min-w-[40px] !rounded-none !bg-white !px-3 !py-1.5 !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                      onClick={() => setQty(q => Math.max(1, q - 1))}
                    >
                      −
                    </button>
                    <span className="min-w-9 text-center text-sm font-bold tabular-nums">{qty}</span>
                    <button
                      type="button"
                      aria-label="Increase quantity"
                      className="min-h-[40px] min-w-[40px] !rounded-none !bg-white !px-3 !py-1.5 !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                      onClick={() => setQty(q => Math.min(maxQty, q + 1))}
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid gap-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  className={`flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap !border !px-3 text-sm ${
                    product.wished
                      ? '!border-[#6e1f35] !bg-[#f6e1e1] !text-[#6e1f35]'
                      : '!border-[#6e1f35] !bg-white !text-[#6e1f35] hover:!bg-[#f6e1e1]'
                  }`}
                  onClick={() => onToggleWish(product)}
                >
                  <Heart className={`h-4 w-4 shrink-0 ${product.wished ? 'fill-[#6e1f35]' : ''}`} />
                  {product.wished ? 'Wishlisted' : 'Wishlist'}
                </button>
                {!product.sold && (
                  <button
                    type="button"
                    className="flex min-h-[44px] items-center justify-center gap-1.5 whitespace-nowrap !border !border-[#6e1f35] !bg-white !px-3 text-sm !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                    onClick={() => onToggleCart(product)}
                  >
                    <ShoppingCart className="h-4 w-4 shrink-0" />
                    {product.inCart ? 'In Cart' : 'Add to Cart'}
                  </button>
                )}
              </div>
              {!product.sold && (
                <button
                  type="button"
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 py-3 text-base shadow-md tabular-nums"
                  onClick={() => onBuyNow(product, qty)}
                >
                  <Zap className="h-4 w-4 fill-current" />
                  Buy Now · ₹{product.price * qty}
                </button>
              )}
              {product.mine && (
                <div className="grid grid-cols-3 gap-2 border-t border-[#eadcd8] pt-2">
                  <button
                    type="button"
                    className="min-h-[38px] !border !border-[#eadcd8] !bg-white text-xs !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                    onClick={() => onEdit?.(product)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="min-h-[38px] !border !border-[#eadcd8] !bg-white text-xs !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                    onClick={() => onToggleSold?.(product)}
                  >
                    {product.sold ? 'Mark open' : 'Mark sold'}
                  </button>
                  <button
                    type="button"
                    className="min-h-[38px] !border !border-red-200 !bg-red-50 text-xs !text-red-800 hover:!bg-red-100"
                    onClick={() => onDelete?.(product)}
                  >
                    Delete
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
