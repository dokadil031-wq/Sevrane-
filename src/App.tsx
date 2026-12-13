import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { AccountModal } from './components/AccountModal';
import { AdminDashboard } from './components/AdminDashboard';
import { CheckoutDrawer } from './components/CheckoutDrawer';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Navbar } from './components/Navbar';
import { ProductDetailModal } from './components/ProductDetailModal';
import { Storefront } from './components/Storefront';
import { TrackOrderModal } from './components/TrackOrderModal';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { DEFAULT_STORE_SETTINGS } from './lib/commerce';
import { db, handleFirestoreError, OperationType } from './lib/firebase';
import type {
  CartItem,
  Category,
  ContentBlock,
  CurrencyCode,
  InventoryRecord,
  JournalEntry,
  Product,
  StoreSettings,
} from './types/commerce';

const GUEST_BAG_KEY = 'sevrane_guest_bag_v1';

function SevraneApp() {
  const { authReady, user, profile, isAdmin } = useAuth();
  const [activeView, setActiveView] = useState<'storefront' | 'admin'>('storefront');

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [contentBlocks, setContentBlocks] = useState<ContentBlock[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [settings, setSettings] = useState<StoreSettings>({
    ...DEFAULT_STORE_SETTINGS,
    updatedAt: null,
  });
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [currency, setCurrency] = useState<CurrencyCode>('INR');
  const [countryCode, setCountryCode] = useState<string>('IN');

  const [bagItems, setBagItems] = useState<CartItem[]>([]);
  const [wishlistIds, setWishlistIds] = useState<string[]>([]);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [bagOpen, setBagOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [trackingOpen, setTrackingOpen] = useState(false);

  const loadPublicCatalog = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [prodSnap, catSnap, invSnap, cmsSnap, jourSnap, setSnap] = await Promise.all([
        getDocs(query(collection(db, 'products'), where('published', '==', true), limit(24))),
        getDocs(query(collection(db, 'categories'), where('active', '==', true), limit(20))),
        getDocs(query(collection(db, 'inventory'), limit(100))),
        getDocs(query(collection(db, 'content'), where('published', '==', true), limit(10))),
        getDocs(query(collection(db, 'journal'), where('published', '==', true), limit(12))),
        getDoc(doc(db, 'settings', 'commerce')),
      ]);

      setProducts(prodSnap.docs.map((d) => d.data() as Product));
      setCategories(
        catSnap.docs
          .map((d) => d.data() as Category)
          .sort((a, b) => a.sortOrder - b.sortOrder)
      );
      setInventory(invSnap.docs.map((d) => d.data() as InventoryRecord));
      setContentBlocks(cmsSnap.docs.map((d) => d.data() as ContentBlock));
      setJournalEntries(jourSnap.docs.map((d) => d.data() as JournalEntry));
      if (setSnap.exists()) {
        setSettings(setSnap.data() as StoreSettings);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'products');
    } finally {
      setLoadingCatalog(false);
    }
  }, []);

  useEffect(() => {
    void loadPublicCatalog();
  }, [loadPublicCatalog]);

  // Sync user preferences, cart, and wishlist once Auth is ready
  useEffect(() => {
    if (!authReady) return;
    if (profile) {
      setCurrency(profile.preferredCurrency || 'INR');
      setCountryCode(profile.preferredCountry || 'IN');
    }

    if (!user) {
      try {
        const raw = localStorage.getItem(GUEST_BAG_KEY);
        if (raw) setBagItems(JSON.parse(raw) as CartItem[]);
      } catch {
        // ignore storage errors
      }
      setWishlistIds([]);
      return;
    }

    const syncUserCollections = async () => {
      try {
        const [cartSnap, wishSnap] = await Promise.all([
          getDoc(doc(db, 'carts', user.uid)),
          getDoc(doc(db, 'wishlists', user.uid)),
        ]);
        if (cartSnap.exists()) {
          const data = cartSnap.data() as { items?: CartItem[] };
          setBagItems(data.items || []);
        }
        if (wishSnap.exists()) {
          const data = wishSnap.data() as { productIds?: string[] };
          setWishlistIds(data.productIds || []);
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `carts/${user.uid}`);
      }
    };
    void syncUserCollections();
  }, [authReady, user, profile]);

  const persistBag = useCallback(
    async (nextItems: CartItem[]) => {
      setBagItems(nextItems);
      if (!user) {
        try {
          localStorage.setItem(GUEST_BAG_KEY, JSON.stringify(nextItems));
        } catch {
          // ignore
        }
        return;
      }
      try {
        await setDoc(doc(db, 'carts', user.uid), {
          userId: user.uid,
          items: nextItems,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `carts/${user.uid}`);
      }
    },
    [user]
  );

  const handleAddToBag = async (product: Product, variantSkuId?: string) => {
    const variant =
      product.variants.find((v) => v.skuId === variantSkuId) || product.variants[0];
    if (!variant) return;

    const existing = bagItems.find((i) => i.skuId === variant.skuId);
    const next = existing
      ? bagItems.map((i) =>
          i.skuId === variant.skuId ? { ...i, quantity: i.quantity + 1 } : i
        )
      : [
          ...bagItems,
          {
            productId: product.id,
            skuId: variant.skuId,
            name: product.name,
            variantLabel: variant.label,
            unitPriceInr: variant.priceInr,
            quantity: 1,
            image: product.images[0] || '',
          },
        ];
    await persistBag(next);
    setBagOpen(true);
  };

  const handleUpdateQty = async (skuId: string, delta: number) => {
    const next = bagItems
      .map((i) => (i.skuId === skuId ? { ...i, quantity: i.quantity + delta } : i))
      .filter((i) => i.quantity > 0);
    await persistBag(next);
  };

  const handleRemoveItem = async (skuId: string) => {
    await persistBag(bagItems.filter((i) => i.skuId !== skuId));
  };

  const handleToggleWishlist = async (productId: string) => {
    if (!user) {
      setAccountOpen(true);
      return;
    }
    const next = wishlistIds.includes(productId)
      ? wishlistIds.filter((id) => id !== productId)
      : [...wishlistIds, productId];
    setWishlistIds(next);
    try {
      await setDoc(doc(db, 'wishlists', user.uid), {
        userId: user.uid,
        productIds: next,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `wishlists/${user.uid}`);
    }
  };

  const handleChangeCountry = (code: string) => {
    setCountryCode(code);
    const found = settings.countries.find((c) => c.code === code);
    if (found) {
      setCurrency(found.currency);
    }
  };

  const scrollToSection = (sectionId: string) => {
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const bagCount = bagItems.reduce((sum, i) => sum + i.quantity, 0);

  return (
    <div className="min-h-screen bg-[#FAF8F5] text-[#141413]">
      <Navbar
        activeView={activeView}
        onNavigateView={(view) => setActiveView(view)}
        onScrollToSection={scrollToSection}
        onOpenAccount={() => setAccountOpen(true)}
        onOpenTracking={() => setTrackingOpen(true)}
        onOpenBag={() => setBagOpen(true)}
        bagCount={bagCount}
        isAdmin={isAdmin}
        userSignedIn={Boolean(user)}
      />

      {activeView === 'admin' && isAdmin ? (
        <AdminDashboard settings={settings} onReloadStorefront={loadPublicCatalog} />
      ) : (
        <Storefront
          products={products}
          categories={categories}
          contentBlocks={contentBlocks}
          journalEntries={journalEntries}
          loadingCatalog={loadingCatalog}
          currency={currency}
          onChangeCurrency={setCurrency}
          countryCode={countryCode}
          onChangeCountry={handleChangeCountry}
          settings={settings}
          wishlistIds={wishlistIds}
          onToggleWishlist={(id) => void handleToggleWishlist(id)}
          onSelectProduct={(p) => setSelectedProduct(p)}
          onQuickAdd={(p) => void handleAddToBag(p)}
          onOpenAdmin={() => setActiveView('admin')}
        />
      )}

      <ProductDetailModal
        product={selectedProduct}
        inventory={inventory}
        currency={currency}
        currencies={settings.currencies}
        wishlisted={selectedProduct ? wishlistIds.includes(selectedProduct.id) : false}
        onToggleWishlist={(id) => void handleToggleWishlist(id)}
        onAddToBag={(p, sku) => void handleAddToBag(p, sku)}
        onClose={() => setSelectedProduct(null)}
      />

      <CheckoutDrawer
        open={bagOpen}
        onClose={() => setBagOpen(false)}
        items={bagItems}
        onUpdateQty={(sku, delta) => void handleUpdateQty(sku, delta)}
        onRemoveItem={(sku) => void handleRemoveItem(sku)}
        onClearBag={() => void persistBag([])}
        currency={currency}
        countryCode={countryCode}
        onChangeCountry={handleChangeCountry}
        settings={settings}
      />

      <AccountModal
        open={accountOpen}
        onClose={() => setAccountOpen(false)}
        wishlistIds={wishlistIds}
        products={products}
        onOpenProduct={(p) => setSelectedProduct(p)}
      />

      <TrackOrderModal open={trackingOpen} onClose={() => setTrackingOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SevraneApp />
      </AuthProvider>
    </ErrorBoundary>
  );
}
