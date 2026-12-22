import { useState } from 'react';
import { X, Heart, ShoppingCart, Zap, MapPin, Phone, User as UserIcon, CheckCircle2 } from 'lucide-react';
import type { Product } from '../types';
import { photos } from '../photo';

interface ProductDetailModalProps {
  product: Product;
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
  const [qty, setQty] = useState(1);
  const discount = off(product);
  const maxQty = Math.max(1, product.quantity);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={product.name}
    >
      <div
        className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-3xl border border-[#eadcd8] bg-[#fdf9f6] shadow-2xl"
        onClick={e => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute right-3 top-3 z-10 grid h-9 w-9 place-items-center rounded-full !border !border-[#eadcd8] !bg-white !p-0 !text-[#2b2628] shadow-sm hover:!bg-[#f6e1e1]"
        >
          <X className="h-5 w-5" />
        </button>

        <div className="grid gap-5 p-4 md:grid-cols-2 md:p-6">
          {/* Gallery */}
          <div className="flex flex-col gap-3">
            <div className="relative aspect-square w-full overflow-hidden rounded-2xl border border-[#eadcd8] bg-[#f6e1e1]">
              {imgs[imgIdx] ? (
                <img
                  src={imgs[imgIdx]}
                  alt={product.name}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="grid h-full w-full place-items-center text-6xl">🛍️</div>
              )}
              {discount > 0 && !product.sold && (
                <span className="absolute left-3 top-3 rounded-lg bg-green-700 px-2.5 py-1 text-xs font-bold text-white">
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
              <div className="flex gap-2 overflow-x-auto pb-1">
                {imgs.map((src, i) => (
                  <button
                    key={src + i}
                    type="button"
                    onClick={() => setImgIdx(i)}
                    className={`h-16 w-16 shrink-0 overflow-hidden rounded-xl !border-2 !bg-white !p-0 ${
                      i === imgIdx ? '!border-[#6e1f35]' : '!border-[#eadcd8]'
                    }`}
                  >
                    <img src={src} alt="" className="h-full w-full object-cover" />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Info */}
          <div className="flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-[#6e1f35]">
                  {product.category}
                  {product.sub ? ` · ${product.sub}` : ''}
                </p>
                <h2 className="mt-1 font-serif text-2xl font-bold text-[#2b2628] md:text-3xl">
                  {product.name}
                </h2>
              </div>

              <div className="flex flex-wrap items-baseline gap-2.5">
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

              <div className="grid gap-1.5 rounded-2xl border border-[#eadcd8] bg-white p-3.5 text-sm text-[#463b3e]">
                <p className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-[#6e1f35]" />
                  <span>
                    Condition: <b>{product.condition}</b> · Stock:{' '}
                    <b>{product.sold ? 'Sold' : `${product.quantity} available`}</b>
                  </span>
                </p>
                <p className="flex items-center gap-2">
                  <UserIcon className="h-4 w-4 text-[#6e1f35]" />
                  <span>Seller: <b>{product.seller}</b></span>
                </p>
                <p className="flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-[#6e1f35]" />
                  <span>College: <b>{product.college}</b></span>
                </p>
                {product.contact && (
                  <p className="flex items-center gap-2">
                    <Phone className="h-4 w-4 text-[#6e1f35]" />
                    <span>Contact: <b>{product.contact}</b></span>
                  </p>
                )}
              </div>

              {!product.mine && !product.sold && maxQty > 1 && (
                <div className="flex items-center gap-3">
                  <span className="text-sm font-semibold">Quantity:</span>
                  <div className="flex items-center overflow-hidden rounded-xl border border-[#eadcd8] bg-white">
                    <button
                      type="button"
                      className="!rounded-none !bg-white !px-3.5 !py-1.5 !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                      onClick={() => setQty(q => Math.max(1, q - 1))}
                    >
                      −
                    </button>
                    <span className="min-w-8 text-center text-sm font-bold">{qty}</span>
                    <button
                      type="button"
                      className="!rounded-none !bg-white !px-3.5 !py-1.5 !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                      onClick={() => setQty(q => Math.min(maxQty, q + 1))}
                    >
                      +
                    </button>
                  </div>
                </div>
              )}
            </div>

            {product.mine ? (
              <div className="grid gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  className="!border !border-[#6e1f35] !bg-white !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                  onClick={() => onEdit?.(product)}
                >
                  Edit
                </button>
                <button
                  type="button"
                  className="!border !border-[#6e1f35] !bg-white !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                  onClick={() => onToggleSold?.(product)}
                >
                  {product.sold ? 'Mark available' : 'Mark sold'}
                </button>
                <button type="button" onClick={() => onDelete?.(product)}>
                  Delete
                </button>
              </div>
            ) : (
              <div className="grid gap-2">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    className={`flex items-center justify-center gap-1.5 !border ${
                      product.wished
                        ? '!border-[#6e1f35] !bg-[#f6e1e1] !text-[#6e1f35]'
                        : '!border-[#6e1f35] !bg-white !text-[#6e1f35] hover:!bg-[#f6e1e1]'
                    }`}
                    onClick={() => onToggleWish(product)}
                  >
                    <Heart className={`h-4 w-4 ${product.wished ? 'fill-[#6e1f35]' : ''}`} />
                    {product.wished ? 'Wishlisted' : 'Wishlist'}
                  </button>
                  {!product.sold && (
                    <button
                      type="button"
                      className="flex items-center justify-center gap-1.5 !border !border-[#6e1f35] !bg-white !text-[#6e1f35] hover:!bg-[#f6e1e1]"
                      onClick={() => onToggleCart(product)}
                    >
                      <ShoppingCart className="h-4 w-4" />
                      {product.inCart ? 'In Cart' : 'Add to Cart'}
                    </button>
                  )}
                </div>
                {!product.sold && (
                  <button
                    type="button"
                    className="flex w-full items-center justify-center gap-2 py-3 text-base shadow-md"
                    onClick={() => onBuyNow(product, qty)}
                  >
                    <Zap className="h-4 w-4 fill-current" />
                    Buy Now · ₹{product.price * qty}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
