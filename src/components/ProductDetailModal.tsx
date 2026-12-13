import React, { useState } from 'react';
import { Heart, X } from 'lucide-react';
import { formatInrInCurrency } from '../lib/commerce';
import type { CurrencyCode, InventoryRecord, Product, StoreSettings } from '../types/commerce';

interface ProductDetailModalProps {
  product: Product | null;
  inventory: InventoryRecord[];
  currency: CurrencyCode;
  currencies: StoreSettings['currencies'];
  wishlisted: boolean;
  onToggleWishlist: (productId: string) => void;
  onAddToBag: (product: Product, variantSkuId: string) => void;
  onClose: () => void;
}

export function ProductDetailModal({
  product,
  inventory,
  currency,
  currencies,
  wishlisted,
  onToggleWishlist,
  onAddToBag,
  onClose,
}: ProductDetailModalProps) {
  const [selectedSku, setSelectedSku] = useState<string>('');
  const [activeImgIdx, setActiveImgIdx] = useState(0);

  if (!product) return null;

  const activeVariant =
    product.variants.find((v) => v.skuId === selectedSku) || product.variants[0];
  const invRecord = inventory.find((r) => r.skuId === activeVariant?.skuId);
  const availableStock = invRecord ? Math.max(0, invRecord.stock - invRecord.reserved) : activeVariant?.stock ?? 0;

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-center justify-center p-4 md:p-8 overflow-y-auto">
      <div className="bg-[#FAF8F5] border border-[#E8E2D9] max-w-5xl w-full grid grid-cols-1 lg:grid-cols-2 relative overflow-hidden">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close product details"
          className="absolute top-4 right-4 z-10 w-10 h-10 bg-white/90 border border-[#E8E2D9] flex items-center justify-center text-[#141413] hover:bg-[#141413] hover:text-white transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Left Gallery */}
        <div className="bg-[#F2EDE4] flex flex-col justify-between">
          <div className="aspect-[4/3] w-full overflow-hidden bg-[#EBE5DA]">
            <img
              src={product.images[activeImgIdx] || product.images[0]}
              alt={product.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          {product.images.length > 1 && (
            <div className="flex gap-2 p-4 border-t border-[#E8E2D9]">
              {product.images.map((img, idx) => (
                <button
                  key={img + idx}
                  type="button"
                  onClick={() => setActiveImgIdx(idx)}
                  className={`w-16 h-12 overflow-hidden border cursor-pointer ${
                    idx === activeImgIdx ? 'border-[#141413]' : 'border-[#E8E2D9] opacity-70'
                  }`}
                >
                  <img
                    src={img}
                    alt={`${product.name} view ${idx + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Contiguous Purchase Module */}
        <div className="p-8 lg:p-10 flex flex-col justify-between gap-6">
          <div>
            <p className="text-xs text-[#7A746B] tracking-[0.16em] uppercase mb-2">
              {product.categoryName} · {product.concentration} · {product.olfactoryFamily}
            </p>
            <h2 className="font-display text-3xl lg:text-4xl font-medium text-[#141413] text-balance mb-1">
              {product.name}
            </h2>
            <p className="text-sm text-[#5C574F] mb-5">{product.subtitle}</p>

            <p className="font-mono text-2xl font-medium text-[#141413] tabular-nums mb-6">
              {formatInrInCurrency(activeVariant?.priceInr ?? product.basePriceInr, currency, currencies)}
            </p>

            <p className="text-sm text-[#3F3B36] leading-relaxed mb-6">{product.description}</p>

            {/* Olfactory Pyramid */}
            <div className="border-t border-b border-[#E8E2D9] py-4 space-y-2.5 text-xs mb-6">
              <div className="flex justify-between gap-4">
                <span className="text-[#7A746B] uppercase tracking-wider shrink-0">Top Notes</span>
                <span className="text-[#141413] text-right">{product.notesTop}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#7A746B] uppercase tracking-wider shrink-0">Heart Notes</span>
                <span className="text-[#141413] text-right">{product.notesHeart}</span>
              </div>
              <div className="flex justify-between gap-4">
                <span className="text-[#7A746B] uppercase tracking-wider shrink-0">Base Notes</span>
                <span className="text-[#141413] text-right">{product.notesBase}</span>
              </div>
            </div>

            {/* Variants */}
            <div className="mb-6">
              <div className="flex items-center justify-between text-xs mb-2">
                <span className="text-[#7A746B] uppercase tracking-wider">Flacon Volume</span>
                <span className="font-mono text-[#5C574F] tabular-nums">
                  {availableStock > 0
                    ? `${availableStock} in Atelier Vault${invRecord?.batchCode ? ` · Batch ${invRecord.batchCode}` : ''}`
                    : 'Out of Stock'}
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                {product.variants.map((variant) => {
                  const isActive = variant.skuId === activeVariant?.skuId;
                  return (
                    <button
                      key={variant.skuId}
                      type="button"
                      onClick={() => setSelectedSku(variant.skuId)}
                      className={`px-4 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                        isActive
                          ? 'bg-[#141413] text-[#FAF8F5] border-[#141413]'
                          : 'bg-white text-[#141413] border-[#D7CFC3] hover:border-[#141413]'
                      }`}
                    >
                      {variant.label} · {formatInrInCurrency(variant.priceInr, currency, currencies)}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={!activeVariant || availableStock <= 0}
              onClick={() => {
                if (activeVariant) {
                  onAddToBag(product, activeVariant.skuId);
                  onClose();
                }
              }}
              className="flex-1 py-3.5 px-6 bg-[#141413] text-[#FAF8F5] text-xs font-medium tracking-[0.16em] uppercase hover:bg-[#2C2B29] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {availableStock > 0 ? 'Add to Bag' : 'Currently Unavailable'}
            </button>
            <button
              type="button"
              aria-label={wishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
              onClick={() => onToggleWishlist(product.id)}
              className="p-3.5 border border-[#D7CFC3] bg-white hover:border-[#141413] transition-colors cursor-pointer"
            >
              <Heart
                className={`w-4 h-4 ${wishlisted ? 'fill-[#8C6D46] text-[#8C6D46]' : 'text-[#141413]'}`}
              />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
