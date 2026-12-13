import React, { useState } from 'react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { Plus, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { SEVRANE_BRAND_IMAGES, validateProductPricePositioning } from '../lib/commerce';
import { db, handleFirestoreError, OperationType, storage } from '../lib/firebase';
import type {
  Category,
  ConcentrationType,
  ContentBlock,
  Coupon,
  InventoryRecord,
  JournalEntry,
  MediaAsset,
  Product,
  ProductVariant,
} from '../types/commerce';

interface AdminCatalogProps {
  section: 'products' | 'categories' | 'inventory' | 'marketing' | 'cms' | 'journal' | 'media';
  products: Product[];
  categories: Category[];
  inventory: InventoryRecord[];
  coupons: Coupon[];
  newsletterSubs: Array<{ id: string; email: string; country?: string }>;
  contentBlocks: ContentBlock[];
  journalEntries: JournalEntry[];
  mediaAssets: MediaAsset[];
  onRefresh: () => Promise<void>;
  onAudit: (action: string, targetCollection: string, targetId: string, summary: string) => Promise<void>;
}

export function AdminCatalogAndCms({
  section,
  products,
  categories,
  inventory,
  coupons,
  newsletterSubs,
  contentBlocks,
  journalEntries,
  mediaAssets,
  onRefresh,
  onAudit,
}: AdminCatalogProps) {
  const { user } = useAuth();
  const [statusMsg, setStatusMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');
  const [busy, setBusy] = useState(false);

  // Product Form State
  const [pName, setPName] = useState('');
  const [pSubtitle, setPSubtitle] = useState('');
  const [pCategoryId, setPCategoryId] = useState('');
  const [pConcentration, setPConcentration] = useState<ConcentrationType>('Extrait de Parfum');
  const [pFamily, setPFamily] = useState('Woody Amber');
  const [pTop, setPTop] = useState('');
  const [pHeart, setPHeart] = useState('');
  const [pBase, setPBase] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pPriceInr, setPPriceInr] = useState(14500);
  const [pVariantLabel, setPVariantLabel] = useState('50 ml');
  const [pStock, setPStock] = useState(25);
  const [pBatch, setPBatch] = useState('SEV-2026-01');
  const [pImageUrl, setPImageUrl] = useState<string>(SEVRANE_BRAND_IMAGES.heroFlacon);
  const [pPublished, setPPublished] = useState(true);
  const [pLimited, setPLimited] = useState(false);

  // Category Form State
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catOrder, setCatOrder] = useState(1);

  // Coupon Form State
  const [cCode, setCCode] = useState('');
  const [cType, setCType] = useState<'percentage' | 'fixed_inr'>('percentage');
  const [cValue, setCValue] = useState(10);
  const [cMinInr, setCMinInr] = useState(8000);
  const [cMaxUses, setCMaxUses] = useState(100);

  // CMS Form State
  const [cmsKey, setCmsKey] = useState('hero');
  const [cmsTitle, setCmsTitle] = useState('');
  const [cmsSubtitle, setCmsSubtitle] = useState('');
  const [cmsBody, setCmsBody] = useState('');
  const [cmsCta, setCmsCta] = useState('Explore Collection');
  const [cmsImage, setCmsImage] = useState<string>(SEVRANE_BRAND_IMAGES.heroFlacon);

  // Journal Form State
  const [jTitle, setJTitle] = useState('');
  const [jCategory, setJCategory] = useState('Atelier Craft');
  const [jExcerpt, setJExcerpt] = useState('');
  const [jBody, setJBody] = useState('');
  const [jImage, setJImage] = useState<string>(SEVRANE_BRAND_IMAGES.atelierCraft);

  const resetMessages = () => {
    setStatusMsg('');
    setErrMsg('');
  };

  const handleCreateProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    if (!user) return;
    if (!validateProductPricePositioning(Number(pPriceInr))) {
      setErrMsg('SEVRANE pricing policy requires INR ₹6,000 – ₹25,000.');
      return;
    }
    const cat = categories.find((c) => c.id === pCategoryId) || categories[0];
    if (!cat) {
      setErrMsg('Create at least one active olfactory category first.');
      return;
    }

    setBusy(true);
    const id = `prod_${Date.now()}`;
    const slug = pName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    const skuId = `sku_${Date.now()}`;
    const variants: ProductVariant[] = [
      {
        skuId,
        label: pVariantLabel.trim() || '50 ml',
        volumeMl: parseInt(pVariantLabel, 10) || 50,
        priceInr: Number(pPriceInr),
        stock: Number(pStock),
      },
    ];

    try {
      await setDoc(doc(db, 'products', id), {
        id,
        slug: slug || id,
        name: pName.trim(),
        subtitle: pSubtitle.trim(),
        categoryId: cat.id,
        categoryName: cat.name,
        concentration: pConcentration,
        olfactoryFamily: pFamily.trim(),
        notesTop: pTop.trim(),
        notesHeart: pHeart.trim(),
        notesBase: pBase.trim(),
        description: pDesc.trim(),
        variants,
        basePriceInr: Number(pPriceInr),
        images: [pImageUrl.trim() || SEVRANE_BRAND_IMAGES.packagingCoffer],
        published: pPublished,
        featured: true,
        limitedEdition: pLimited,
        createdBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      await setDoc(doc(db, 'inventory', skuId), {
        skuId,
        productId: id,
        productName: pName.trim(),
        variantLabel: pVariantLabel.trim() || '50 ml',
        stock: Number(pStock),
        reserved: 0,
        lowStockThreshold: 5,
        batchCode: pBatch.trim() || 'SEV-2026-01',
        updatedAt: serverTimestamp(),
      });

      await onAudit('CREATE_PRODUCT', 'products', id, `Created fragrance "${pName.trim()}"`);
      setPName('');
      setPSubtitle('');
      setPDesc('');
      setStatusMsg('Fragrance and inventory SKU saved to Firestore.');
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `products/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleProductPublish = async (product: Product) => {
    resetMessages();
    try {
      await updateDoc(doc(db, 'products', product.id), {
        ...product,
        published: !product.published,
        updatedAt: serverTimestamp(),
      });
      await onAudit(
        product.published ? 'UNPUBLISH_PRODUCT' : 'PUBLISH_PRODUCT',
        'products',
        product.id,
        `${product.published ? 'Unpublished' : 'Published'} "${product.name}"`
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `products/${product.id}`);
    }
  };

  const handleDeleteProduct = async (product: Product) => {
    resetMessages();
    try {
      await deleteDoc(doc(db, 'products', product.id));
      await onAudit('DELETE_PRODUCT', 'products', product.id, `Deleted "${product.name}"`);
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${product.id}`);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    setBusy(true);
    const id = `cat_${Date.now()}`;
    const slug = catName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    try {
      await setDoc(doc(db, 'categories', id), {
        id,
        name: catName.trim(),
        slug: slug || id,
        description: catDesc.trim(),
        sortOrder: Number(catOrder),
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await onAudit('CREATE_CATEGORY', 'categories', id, `Created category "${catName.trim()}"`);
      setCatName('');
      setCatDesc('');
      setStatusMsg('Category saved.');
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `categories/${id}`);
    } finally {
      setBusy(false);
    }
  };

  const handleAdjustStock = async (inv: InventoryRecord, delta: number) => {
    const nextStock = Math.max(0, inv.stock + delta);
    try {
      await updateDoc(doc(db, 'inventory', inv.skuId), {
        ...inv,
        stock: nextStock,
        updatedAt: serverTimestamp(),
      });
      await onAudit(
        'ADJUST_INVENTORY',
        'inventory',
        inv.skuId,
        `Adjusted stock for ${inv.productName} (${inv.variantLabel}) to ${nextStock}`
      );
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `inventory/${inv.skuId}`);
    }
  };

  const handleCreateCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const cleanCode = cCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (cleanCode.length < 3) {
      setErrMsg('Coupon code must be at least 3 uppercase characters.');
      return;
    }
    try {
      await setDoc(doc(db, 'coupons', cleanCode), {
        id: cleanCode,
        code: cleanCode,
        discountType: cType,
        value: Number(cValue),
        minOrderInr: Number(cMinInr),
        maxUses: Number(cMaxUses),
        usedCount: 0,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await onAudit('CREATE_COUPON', 'coupons', cleanCode, `Created coupon ${cleanCode}`);
      setCCode('');
      setStatusMsg(`Coupon ${cleanCode} created.`);
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `coupons/${cleanCode}`);
    }
  };

  const handleSaveCms = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    try {
      await setDoc(doc(db, 'content', cmsKey), {
        id: cmsKey,
        sectionKey: cmsKey,
        title: cmsTitle.trim(),
        subtitle: cmsSubtitle.trim(),
        body: cmsBody.trim(),
        ctaLabel: cmsCta.trim(),
        imageUrl: cmsImage.trim(),
        published: true,
        updatedAt: serverTimestamp(),
      });
      await onAudit('UPDATE_CMS', 'content', cmsKey, `Updated storefront CMS block "${cmsKey}"`);
      setStatusMsg(`CMS section "${cmsKey}" published.`);
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `content/${cmsKey}`);
    }
  };

  const handleCreateJournal = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();
    const id = `jour_${Date.now()}`;
    const slug = jTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    try {
      await setDoc(doc(db, 'journal', id), {
        id,
        slug: slug || id,
        title: jTitle.trim(),
        excerpt: jExcerpt.trim(),
        body: jBody.trim(),
        category: jCategory.trim(),
        coverImage: jImage.trim(),
        published: true,
        publishedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await onAudit('PUBLISH_JOURNAL', 'journal', id, `Published journal "${jTitle.trim()}"`);
      setJTitle('');
      setJExcerpt('');
      setJBody('');
      setStatusMsg('Journal entry published.');
      await onRefresh();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `journal/${id}`);
    }
  };

  const handleStorageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user) return;
    resetMessages();
    if (file.size > 5 * 1024 * 1024) {
      setErrMsg('Image exceeds 5 MB Firebase Storage rule limit.');
      return;
    }
    setBusy(true);
    const assetId = `asset_${Date.now()}`;
    const storagePath = `media/${assetId}/${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
    try {
      const storageRef = ref(storage, storagePath);
      await uploadBytes(storageRef, file, { contentType: file.type });
      const url = await getDownloadURL(storageRef);

      await setDoc(doc(db, 'media', assetId), {
        id: assetId,
        name: file.name,
        url,
        storagePath,
        mimeType: file.type,
        sizeBytes: file.size,
        uploadedBy: user.uid,
        createdAt: serverTimestamp(),
      });
      await onAudit('UPLOAD_MEDIA', 'media', assetId, `Uploaded ${file.name} to Firebase Storage`);
      setStatusMsg(`Uploaded ${file.name} to Firebase Storage.`);
      await onRefresh();
    } catch (err) {
      setErrMsg(
        err instanceof Error
          ? err.message
          : 'Storage upload failed. Ensure Firebase Storage bucket rules are deployed.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {statusMsg && (
        <div className="p-3 bg-[#F0FDF4] border border-[#16A34A]/30 text-xs text-[#166534]">
          {statusMsg}
        </div>
      )}
      {errMsg && (
        <div className="p-3 bg-[#FEF2F2] border border-[#DC2626]/30 text-xs text-[#991B1B]">
          {errMsg}
        </div>
      )}

      {section === 'products' && (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateProduct}
            className="xl:col-span-5 bg-white border border-[#E8E2D9] p-6 space-y-4"
          >
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#141413]">
              Create &amp; Publish Fragrance (₹6,000–₹25,000)
            </h3>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Fragrance Name"
                value={pName}
                onChange={(e) => setPName(e.target.value)}
                className="border border-[#D7CFC3] px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Subtitle (e.g. Aged Assam Oud)"
                value={pSubtitle}
                onChange={(e) => setPSubtitle(e.target.value)}
                className="border border-[#D7CFC3] px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={pCategoryId || categories[0]?.id || ''}
                onChange={(e) => setPCategoryId(e.target.value)}
                className="border border-[#D7CFC3] px-3 py-2 text-xs"
              >
                {categories.length === 0 ? (
                  <option value="">No Categories (Create First)</option>
                ) : (
                  categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))
                )}
              </select>
              <select
                value={pConcentration}
                onChange={(e) => setPConcentration(e.target.value as ConcentrationType)}
                className="border border-[#D7CFC3] px-3 py-2 text-xs"
              >
                <option value="Extrait de Parfum">Extrait de Parfum</option>
                <option value="Eau de Parfum">Eau de Parfum</option>
                <option value="Attar Oil">Attar Oil</option>
                <option value="Discovery Coffret">Discovery Coffret</option>
              </select>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                required
                placeholder="Top Notes"
                value={pTop}
                onChange={(e) => setPTop(e.target.value)}
                className="border border-[#D7CFC3] px-2.5 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Heart Notes"
                value={pHeart}
                onChange={(e) => setPHeart(e.target.value)}
                className="border border-[#D7CFC3] px-2.5 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Base Notes"
                value={pBase}
                onChange={(e) => setPBase(e.target.value)}
                className="border border-[#D7CFC3] px-2.5 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <input
                type="text"
                required
                placeholder="Olfactory Family"
                value={pFamily}
                onChange={(e) => setPFamily(e.target.value)}
                className="border border-[#D7CFC3] px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                placeholder="Variant (e.g. 50 ml)"
                value={pVariantLabel}
                onChange={(e) => setPVariantLabel(e.target.value)}
                className="border border-[#D7CFC3] px-3 py-2 text-xs"
              />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div>
                <label className="block text-[10px] uppercase text-[#7A746B] mb-1">Price (INR)</label>
                <input
                  type="number"
                  min={6000}
                  max={25000}
                  required
                  value={pPriceInr}
                  onChange={(e) => setPPriceInr(Number(e.target.value))}
                  className="w-full border border-[#D7CFC3] px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-[#7A746B] mb-1">Initial Stock</label>
                <input
                  type="number"
                  min={0}
                  required
                  value={pStock}
                  onChange={(e) => setPStock(Number(e.target.value))}
                  className="w-full border border-[#D7CFC3] px-2.5 py-2 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-[10px] uppercase text-[#7A746B] mb-1">Batch Code</label>
                <input
                  type="text"
                  required
                  value={pBatch}
                  onChange={(e) => setPBatch(e.target.value)}
                  className="w-full border border-[#D7CFC3] px-2.5 py-2 text-xs font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-[10px] uppercase text-[#7A746B] mb-1">
                Product Image URL (or pick Maison asset)
              </label>
              <select
                value={pImageUrl}
                onChange={(e) => setPImageUrl(e.target.value)}
                className="w-full border border-[#D7CFC3] px-3 py-2 text-xs mb-2"
              >
                <option value={SEVRANE_BRAND_IMAGES.heroFlacon}>Maison Obsidian Flacon</option>
                <option value={SEVRANE_BRAND_IMAGES.packagingCoffer}>Extrait &amp; Rigid Coffer</option>
                <option value={SEVRANE_BRAND_IMAGES.discoverySet}>Discovery Coffret Tray</option>
                <option value={SEVRANE_BRAND_IMAGES.rawIngredients}>Raw Oud &amp; Saffron</option>
                {mediaAssets.map((m) => (
                  <option key={m.id} value={m.url}>
                    Storage: {m.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={pImageUrl}
                onChange={(e) => setPImageUrl(e.target.value)}
                className="w-full border border-[#D7CFC3] px-3 py-1.5 text-xs font-mono"
              />
            </div>
            <textarea
              required
              minLength={10}
              rows={3}
              placeholder="Composition Description (min 10 characters)"
              value={pDesc}
              onChange={(e) => setPDesc(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <div className="flex items-center gap-5 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pPublished}
                  onChange={(e) => setPPublished(e.target.checked)}
                />
                Publish immediately
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pLimited}
                  onChange={(e) => setPLimited(e.target.checked)}
                />
                Limited edition
              </label>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Save Fragrance
            </button>
          </form>

          <div className="xl:col-span-7 bg-white border border-[#E8E2D9] p-6">
            <h3 className="text-sm font-semibold uppercase tracking-wider mb-4">
              Firestore Products ({products.length})
            </h3>
            {products.length === 0 ? (
              <p className="text-xs text-[#5C574F]">
                No products in Firestore yet. Create a category and publish your first fragrance.
              </p>
            ) : (
              <div className="divide-y divide-[#E8E2D9]">
                {products.map((p) => (
                  <div key={p.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={p.images[0]}
                        alt={p.name}
                        referrerPolicy="no-referrer"
                        className="w-12 h-10 object-cover bg-[#F2EDE4] shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="font-medium text-[#141413] truncate">{p.name}</p>
                        <p className="text-[#7A746B]">
                          {p.categoryName} · ₹{p.basePriceInr.toLocaleString('en-IN')} ·{' '}
                          {p.published ? 'Published' : 'Draft'}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleProductPublish(p)}
                        className="px-3 py-1 border border-[#D7CFC3] hover:border-[#141413] cursor-pointer"
                      >
                        {p.published ? 'Unpublish' : 'Publish'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDeleteProduct(p)}
                        className="p-1.5 text-[#991B1B] hover:bg-[#FEF2F2] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {section === 'categories' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateCategory}
            className="lg:col-span-5 bg-white border border-[#E8E2D9] p-6 space-y-4"
          >
            <h3 className="text-sm font-semibold uppercase tracking-wider">Create Olfactory Category</h3>
            <input
              type="text"
              required
              placeholder="Category Name (e.g. Oud & Resins)"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <textarea
              rows={3}
              placeholder="Description"
              value={catDesc}
              onChange={(e) => setCatDesc(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <input
              type="number"
              min={0}
              value={catOrder}
              onChange={(e) => setCatOrder(Number(e.target.value))}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs font-mono"
            />
            <button
              type="submit"
              disabled={busy}
              className="w-full py-2.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider cursor-pointer"
            >
              Add Category
            </button>
          </form>

          <div className="lg:col-span-7 bg-white border border-[#E8E2D9] p-6">
            <h3 className="text-sm font-semibold uppercase tracking-wider mb-4">
              Categories ({categories.length})
            </h3>
            <div className="divide-y divide-[#E8E2D9]">
              {categories.map((c) => (
                <div key={c.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <p className="font-medium">{c.name}</p>
                    <p className="text-[#7A746B]">{c.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteDoc(doc(db, 'categories', c.id));
                      await onAudit('DELETE_CATEGORY', 'categories', c.id, `Deleted category ${c.name}`);
                      await onRefresh();
                    }}
                    className="p-1.5 text-[#991B1B] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'inventory' && (
        <div className="bg-white border border-[#E8E2D9] p-6">
          <h3 className="text-sm font-semibold uppercase tracking-wider mb-4">
            SKU Inventory &amp; Batch Control ({inventory.length})
          </h3>
          {inventory.length === 0 ? (
            <p className="text-xs text-[#5C574F]">Inventory SKUs are generated when products are created.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E8E2D9] text-left text-[#7A746B]">
                    <th className="py-2">SKU</th>
                    <th className="py-2">Product</th>
                    <th className="py-2">Variant</th>
                    <th className="py-2">Batch</th>
                    <th className="py-2 text-right">Stock</th>
                    <th className="py-2 text-right">Reserved</th>
                    <th className="py-2 text-right">Adjust</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E8E2D9]">
                  {inventory.map((inv) => (
                    <tr key={inv.skuId}>
                      <td className="py-2.5 font-mono">{inv.skuId}</td>
                      <td className="py-2.5 font-medium">{inv.productName}</td>
                      <td className="py-2.5">{inv.variantLabel}</td>
                      <td className="py-2.5 font-mono">{inv.batchCode}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums">
                        {inv.stock}
                        {inv.stock <= inv.lowStockThreshold && (
                          <span className="ml-2 text-[#D97706]">Low</span>
                        )}
                      </td>
                      <td className="py-2.5 text-right font-mono tabular-nums">{inv.reserved}</td>
                      <td className="py-2.5 text-right space-x-1">
                        <button
                          type="button"
                          onClick={() => void handleAdjustStock(inv, -1)}
                          className="px-2 py-0.5 border border-[#D7CFC3] cursor-pointer"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleAdjustStock(inv, 5)}
                          className="px-2 py-0.5 border border-[#D7CFC3] cursor-pointer"
                        >
                          +5
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {section === 'marketing' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateCoupon}
            className="lg:col-span-5 bg-white border border-[#E8E2D9] p-6 space-y-3"
          >
            <h3 className="text-sm font-semibold uppercase tracking-wider">Create Privilege Coupon</h3>
            <input
              type="text"
              required
              placeholder="Code (e.g. ATELIER10)"
              value={cCode}
              onChange={(e) => setCCode(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs font-mono uppercase"
            />
            <div className="grid grid-cols-2 gap-2">
              <select
                value={cType}
                onChange={(e) => setCType(e.target.value as 'percentage' | 'fixed_inr')}
                className="border border-[#D7CFC3] px-3 py-2 text-xs"
              >
                <option value="percentage">Percentage (%)</option>
                <option value="fixed_inr">Fixed (INR)</option>
              </select>
              <input
                type="number"
                min={1}
                value={cValue}
                onChange={(e) => setCValue(Number(e.target.value))}
                className="border border-[#D7CFC3] px-3 py-2 text-xs font-mono"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <input
                type="number"
                min={0}
                placeholder="Min Order INR"
                value={cMinInr}
                onChange={(e) => setCMinInr(Number(e.target.value))}
                className="border border-[#D7CFC3] px-3 py-2 text-xs font-mono"
              />
              <input
                type="number"
                min={1}
                placeholder="Max Uses"
                value={cMaxUses}
                onChange={(e) => setCMaxUses(Number(e.target.value))}
                className="border border-[#D7CFC3] px-3 py-2 text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider cursor-pointer"
            >
              Create Coupon
            </button>
          </form>

          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-[#E8E2D9] p-6">
              <h3 className="text-sm font-semibold uppercase tracking-wider mb-3">
                Active Coupons ({coupons.length})
              </h3>
              {coupons.map((cp) => (
                <div
                  key={cp.id}
                  className="py-2 border-b border-[#E8E2D9] flex items-center justify-between text-xs"
                >
                  <span className="font-mono font-medium">
                    {cp.code} · {cp.discountType === 'percentage' ? `${cp.value}%` : `₹${cp.value}`}
                  </span>
                  <button
                    type="button"
                    onClick={async () => {
                      await deleteDoc(doc(db, 'coupons', cp.id));
                      await onRefresh();
                    }}
                    className="text-[#991B1B] cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              ))}
            </div>
            <div className="bg-white border border-[#E8E2D9] p-6">
              <h3 className="text-sm font-semibold uppercase tracking-wider mb-3">
                Consented Newsletter Subscribers ({newsletterSubs.length})
              </h3>
              {newsletterSubs.map((sub) => (
                <div key={sub.id} className="py-1.5 text-xs flex justify-between border-b border-[#F2EDE4]">
                  <span>{sub.email}</span>
                  <span className="font-mono text-[#7A746B]">{sub.country || 'Global'}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {section === 'cms' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleSaveCms}
            className="lg:col-span-6 bg-white border border-[#E8E2D9] p-6 space-y-3"
          >
            <h3 className="text-sm font-semibold uppercase tracking-wider">Website CMS Section Editor</h3>
            <select
              value={cmsKey}
              onChange={(e) => setCmsKey(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            >
              <option value="hero">Storefront Hero Banner</option>
              <option value="maison">Maison Craftsmanship Section</option>
            </select>
            <input
              type="text"
              required
              placeholder="Headline Title"
              value={cmsTitle}
              onChange={(e) => setCmsTitle(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="Subtitle"
              value={cmsSubtitle}
              onChange={(e) => setCmsSubtitle(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <textarea
              rows={4}
              placeholder="Body Prose"
              value={cmsBody}
              onChange={(e) => setCmsBody(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="CTA Button Label"
              value={cmsCta}
              onChange={(e) => setCmsCta(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="Image URL"
              value={cmsImage}
              onChange={(e) => setCmsImage(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs font-mono"
            />
            <button
              type="submit"
              className="w-full py-2.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider cursor-pointer"
            >
              Publish CMS Update
            </button>
          </form>

          <div className="lg:col-span-6 bg-white border border-[#E8E2D9] p-6 space-y-3">
            <h3 className="text-sm font-semibold uppercase tracking-wider">Live CMS Blocks</h3>
            {contentBlocks.map((b) => (
              <div key={b.id} className="p-3 border border-[#E8E2D9] text-xs">
                <p className="font-mono text-[#8C6D46]">{b.sectionKey}</p>
                <p className="font-medium mt-1">{b.title}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'journal' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <form
            onSubmit={handleCreateJournal}
            className="lg:col-span-6 bg-white border border-[#E8E2D9] p-6 space-y-3"
          >
            <h3 className="text-sm font-semibold uppercase tracking-wider">Publish Journal Essay</h3>
            <input
              type="text"
              required
              placeholder="Essay Title"
              value={jTitle}
              onChange={(e) => setJTitle(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              placeholder="Category (e.g. Botanical Provenance)"
              value={jCategory}
              onChange={(e) => setJCategory(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <input
              type="text"
              required
              minLength={10}
              placeholder="Short Excerpt (min 10 chars)"
              value={jExcerpt}
              onChange={(e) => setJExcerpt(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <textarea
              required
              minLength={20}
              rows={5}
              placeholder="Full Editorial Essay (min 20 chars)"
              value={jBody}
              onChange={(e) => setJBody(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
            />
            <input
              type="text"
              placeholder="Cover Image URL"
              value={jImage}
              onChange={(e) => setJImage(e.target.value)}
              className="w-full border border-[#D7CFC3] px-3 py-2 text-xs font-mono"
            />
            <button
              type="submit"
              className="w-full py-2.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider cursor-pointer"
            >
              Publish Essay
            </button>
          </form>

          <div className="lg:col-span-6 bg-white border border-[#E8E2D9] p-6 space-y-3">
            <h3 className="text-sm font-semibold uppercase tracking-wider">
              Published Essays ({journalEntries.length})
            </h3>
            {journalEntries.map((j) => (
              <div key={j.id} className="p-3 border border-[#E8E2D9] flex justify-between text-xs">
                <div>
                  <p className="font-medium">{j.title}</p>
                  <p className="text-[#7A746B]">{j.category}</p>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    await deleteDoc(doc(db, 'journal', j.id));
                    await onRefresh();
                  }}
                  className="text-[#991B1B] cursor-pointer"
                >
                  Delete
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {section === 'media' && (
        <div className="bg-white border border-[#E8E2D9] p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E2D9] pb-4">
            <div>
              <h3 className="text-sm font-semibold uppercase tracking-wider">
                Firebase Cloud Storage Media Library
              </h3>
              <p className="text-xs text-[#5C574F] mt-1">
                Upload product photography (JPEG, PNG, WebP, AVIF up to 5 MB) directly to Firebase Storage.
              </p>
            </div>
            <label className="px-4 py-2 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer">
              <Upload className="w-4 h-4" />
              Upload Image
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/avif"
                onChange={(e) => void handleStorageUpload(e)}
                className="hidden"
              />
            </label>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {Object.entries(SEVRANE_BRAND_IMAGES).map(([key, url]) => (
              <div key={key} className="border border-[#E8E2D9] p-2">
                <img
                  src={url}
                  alt={key}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover mb-2"
                />
                <p className="text-[11px] font-mono truncate">Maison: {key}</p>
              </div>
            ))}
            {mediaAssets.map((m) => (
              <div key={m.id} className="border border-[#E8E2D9] p-2">
                <img
                  src={m.url}
                  alt={m.name}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-[4/3] object-cover mb-2"
                />
                <p className="text-[11px] font-mono truncate">{m.name}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
