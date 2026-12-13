import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ArrowRight, Heart, Search, ShieldCheck, X } from 'lucide-react';
import { motion } from 'motion/react';
import { useAuth } from '../contexts/AuthContext';
import { formatInrInCurrency, SEVRANE_BRAND_IMAGES } from '../lib/commerce';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  Category,
  ContentBlock,
  CurrencyCode,
  JournalEntry,
  Product,
  StoreSettings,
} from '../types/commerce';

interface StorefrontProps {
  products: Product[];
  categories: Category[];
  contentBlocks: ContentBlock[];
  journalEntries: JournalEntry[];
  loadingCatalog: boolean;
  currency: CurrencyCode;
  onChangeCurrency: (c: CurrencyCode) => void;
  countryCode: string;
  onChangeCountry: (code: string) => void;
  settings: StoreSettings;
  wishlistIds: string[];
  onToggleWishlist: (productId: string) => void;
  onSelectProduct: (product: Product) => void;
  onQuickAdd: (product: Product) => void;
  onOpenAdmin: () => void;
}

export function Storefront({
  products,
  categories,
  contentBlocks,
  journalEntries,
  loadingCatalog,
  currency,
  onChangeCurrency,
  countryCode,
  onChangeCountry,
  settings,
  wishlistIds,
  onToggleWishlist,
  onSelectProduct,
  onQuickAdd,
  onOpenAdmin,
}: StorefrontProps) {
  const { user, isAdmin, emailVerified } = useAuth();
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeArticle, setActiveArticle] = useState<JournalEntry | null>(null);

  // Consented Newsletter
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [newsletterConsent, setNewsletterConsent] = useState(false);
  const [newsletterMsg, setNewsletterMsg] = useState('');

  // Support Inquiry
  const [supportOpen, setSupportOpen] = useState(false);
  const [supportEmail, setSupportEmail] = useState(user?.email || '');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportBody, setSupportBody] = useState('');
  const [supportStatus, setSupportStatus] = useState('');

  const heroCms = contentBlocks.find((c) => c.sectionKey === 'hero');
  const maisonCms = contentBlocks.find((c) => c.sectionKey === 'maison');

  const activeCountry =
    settings.countries.find((c) => c.code === countryCode) || settings.countries[0];

  const filteredProducts = useMemo(() => {
    return products.filter((p) => {
      if (!p.published) return false;
      if (selectedCategory !== 'all' && p.categoryId !== selectedCategory) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          p.name.toLowerCase().includes(q) ||
          p.subtitle.toLowerCase().includes(q) ||
          p.olfactoryFamily.toLowerCase().includes(q) ||
          p.notesTop.toLowerCase().includes(q) ||
          p.notesHeart.toLowerCase().includes(q) ||
          p.notesBase.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [products, selectedCategory, searchQuery]);

  const handleNewsletterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setNewsletterMsg('');
    if (!newsletterConsent) {
      setNewsletterMsg('Please confirm explicit email consent before subscribing.');
      return;
    }
    if (!user || !emailVerified) {
      setNewsletterMsg(
        'Please sign in with your verified client account to record consented newsletter preferences in Firestore.'
      );
      return;
    }
    const subId = `sub_${user.uid}`;
    try {
      await setDoc(doc(db, 'newsletter', subId), {
        id: subId,
        email: user.email || newsletterEmail.trim(),
        consentGiven: true,
        country: countryCode,
        subscribedAt: serverTimestamp(),
      });
      setNewsletterMsg('Your Private Registry invitation has been recorded.');
      setNewsletterEmail('');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `newsletter/${subId}`);
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSupportStatus('');
    try {
      const res = await fetch('/api/email/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: 'concierge@sevrane.com',
          subject: `[SEVRANE Concierge] ${supportSubject}`,
          html: `<p><strong>From:</strong> ${supportEmail}</p><p>${supportBody}</p>`,
        }),
      });
      const data = await res.json();
      if (res.status === 503 && data.error === 'CONFIGURATION_REQUIRED') {
        setSupportStatus(
          'Email gateway configuration required (RESEND_API_KEY). Please configure transactional email in server secrets.'
        );
      } else if (!res.ok) {
        setSupportStatus(data.message || 'Unable to dispatch message.');
      } else {
        setSupportStatus('Your message has been sent to the SEVRANE Concierge.');
        setSupportSubject('');
        setSupportBody('');
      }
    } catch {
      setSupportStatus('Network error reaching concierge service.');
    }
  };

  return (
    <main>
      {/* 1. Hero Showcase (2-column stretched split) */}
      <section id="hero" className="border-b border-[#E8E2D9] bg-[#FAF8F5]">
        <div className="max-w-[1440px] mx-auto grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 px-6 lg:px-12 py-16 lg:py-24 flex flex-col justify-between gap-10">
            <div>
              <p className="text-xs uppercase tracking-[0.22em] text-[#8C6D46] mb-4">
                Haute Parfumerie · Mumbai &amp; Paris
              </p>
              <motion.h1
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45 }}
                className="font-display text-4xl sm:text-5xl lg:text-6xl font-medium text-[#141413] leading-[1.08] text-balance mb-6"
              >
                {heroCms?.title || 'Rare Extraits Forged in Quiet Obsidian & Aged Mysore Sandalwood.'}
              </motion.h1>
              <p className="text-base text-[#5C574F] leading-relaxed max-w-xl mb-8">
                {heroCms?.subtitle ||
                  'Small-batch botanical macerations bottled at high extrait concentration. Insured international dispatch across verified regions with authenticated online settlement.'}
              </p>
              <a
                href="#collection"
                className="inline-flex items-center gap-3 px-7 py-3.5 bg-[#141413] text-[#FAF8F5] text-xs font-medium uppercase tracking-[0.18em] hover:bg-[#2C2B29] transition-colors"
              >
                {heroCms?.ctaLabel || 'Explore Collection'}
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>

            <div className="grid grid-cols-3 gap-6 border-t border-[#E8E2D9] pt-6 text-xs">
              <div>
                <p className="text-[#7A746B] uppercase tracking-wider mb-1">Positioning</p>
                <p className="font-mono text-sm text-[#141413] tabular-nums">₹6,000 – ₹25,000</p>
              </div>
              <div>
                <p className="text-[#7A746B] uppercase tracking-wider mb-1">Settlement</p>
                <p className="text-sm text-[#141413]">Online Verified Only</p>
              </div>
              <div>
                <p className="text-[#7A746B] uppercase tracking-wider mb-1">Destination</p>
                <p className="text-sm text-[#141413]">
                  {activeCountry.name} · {currency}
                </p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 relative min-h-[360px] lg:min-h-[600px] bg-[#141413]">
            <img
              src={heroCms?.imageUrl || SEVRANE_BRAND_IMAGES.heroFlacon}
              alt="SEVRANE sculpted obsidian crystal flacon on Nero Marquina marble"
              referrerPolicy="no-referrer"
              className="w-full h-full lg:h-full object-cover"
            />
          </div>
        </div>
      </section>

      {/* 2. Collection Catalogue */}
      <section id="collection" className="max-w-[1440px] mx-auto px-6 lg:px-12 py-16 lg:py-24">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 border-b border-[#E8E2D9] pb-8 mb-10">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#8C6D46] mb-2">
              The Permanent Vault
            </p>
            <h2 className="font-display text-3xl lg:text-4xl font-medium text-[#141413]">
              Published Creations
            </h2>
          </div>

          {/* Commerce Controls: Search, Currency, Country */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-[#7A746B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search notes or fragrance..."
                className="bg-white border border-[#D7CFC3] pl-9 pr-3 py-2 text-xs w-56 focus:outline-none focus:border-[#141413]"
              />
            </div>

            <select
              aria-label="Currency"
              value={currency}
              onChange={(e) => onChangeCurrency(e.target.value as CurrencyCode)}
              className="bg-white border border-[#D7CFC3] px-3 py-2 text-xs font-mono cursor-pointer"
            >
              <option value="INR">INR (₹)</option>
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
            </select>

            <select
              aria-label="Shipping Country"
              value={countryCode}
              onChange={(e) => onChangeCountry(e.target.value)}
              className="bg-white border border-[#D7CFC3] px-3 py-2 text-xs cursor-pointer"
            >
              {settings.countries.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name} {c.verifiedForLaunch ? '' : '(Inactive)'}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Category Filter Tabs */}
        <div className="flex flex-wrap items-center gap-2 mb-10">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-4 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
              selectedCategory === 'all'
                ? 'bg-[#141413] text-[#FAF8F5] border-[#141413]'
                : 'bg-white text-[#5C574F] border-[#E8E2D9] hover:border-[#141413]'
            }`}
          >
            All Creations
          </button>
          {categories
            .filter((c) => c.active)
            .map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-4 py-2 text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedCategory === cat.id
                    ? 'bg-[#141413] text-[#FAF8F5] border-[#141413]'
                    : 'bg-white text-[#5C574F] border-[#E8E2D9] hover:border-[#141413]'
                }`}
              >
                {cat.name}
              </button>
            ))}
        </div>

        {/* Country Eligibility Banner */}
        <div className="mb-8 px-4 py-3 border border-[#E8E2D9] bg-white flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex items-center gap-2 text-[#3F3B36]">
            <ShieldCheck className="w-4 h-4 text-[#8C6D46] shrink-0" />
            <span>
              <strong>{activeCountry.name}:</strong> {activeCountry.shippingZone} · Est.{' '}
              {activeCountry.deliveryEstimate} · {activeCountry.taxLabel}
            </span>
          </div>
          <span className="text-[#7A746B]">
            {activeCountry.verifiedForLaunch
              ? `Online Gateways: ${activeCountry.allowedGateways.join(' / ').toUpperCase()} · ${activeCountry.returnPolicyDays}-day returns`
              : 'Region inactive pending payment & customs verification'}
          </span>
        </div>

        {/* Product Grid */}
        {loadingCatalog ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {[1, 2, 3].map((n) => (
              <div key={n} className="border border-[#E8E2D9] bg-white h-[440px] animate-pulse" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="border border-[#E8E2D9] bg-white p-12 text-center max-w-2xl mx-auto">
            <p className="text-xs uppercase tracking-[0.2em] text-[#8C6D46] mb-2">
              Atelier Release Status
            </p>
            <h3 className="font-display text-3xl font-medium text-[#141413] mb-3">
              No Published Fragrances Available Yet
            </h3>
            <p className="text-sm text-[#5C574F] leading-relaxed mb-6">
              SEVRANE maintains strict catalogue authenticity: creations appear here only once formulated, priced between ₹6,000 and ₹25,000, and manually published by the Super Admin.
            </p>
            {isAdmin && (
              <button
                type="button"
                onClick={onOpenAdmin}
                className="px-6 py-3 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-[0.16em] hover:bg-[#2C2B29] transition-colors cursor-pointer"
              >
                Publish First Fragrance in Admin Control Centre
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {filteredProducts.map((product) => {
              const isSaved = wishlistIds.includes(product.id);
              const firstVariant = product.variants[0];
              return (
                <article
                  key={product.id}
                  className="bg-white border border-[#E8E2D9] flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5"
                >
                  <div>
                    <div
                      onClick={() => onSelectProduct(product)}
                      className="aspect-[4/3] w-full overflow-hidden bg-[#F2EDE4] cursor-pointer relative"
                    >
                      <img
                        src={product.images[0] || SEVRANE_BRAND_IMAGES.packagingCoffer}
                        alt={product.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-500 hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-6">
                      <p className="text-[11px] uppercase tracking-[0.14em] text-[#7A746B] mb-2">
                        {product.categoryName} · {product.concentration}
                        {product.limitedEdition ? ' · Limited Run' : ''}
                      </p>
                      <h3
                        onClick={() => onSelectProduct(product)}
                        className="font-display text-2xl font-medium text-[#141413] cursor-pointer hover:text-[#8C6D46] transition-colors mb-1"
                      >
                        {product.name}
                      </h3>
                      <p className="text-xs text-[#5C574F] mb-4 line-clamp-2">{product.subtitle}</p>
                      <p className="text-[12px] text-[#7A746B] truncate">
                        {product.notesTop} · {product.notesBase}
                      </p>
                    </div>
                  </div>

                  <div className="px-6 pb-6 pt-3 border-t border-[#F0EAE0] flex items-center justify-between gap-3">
                    <span className="font-mono text-sm font-medium text-[#141413] tabular-nums">
                      {formatInrInCurrency(
                        firstVariant?.priceInr ?? product.basePriceInr,
                        currency,
                        settings.currencies
                      )}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        aria-label={isSaved ? 'Remove from wishlist' : 'Save to wishlist'}
                        onClick={() => onToggleWishlist(product.id)}
                        className="p-2 border border-[#E8E2D9] hover:border-[#141413] transition-colors cursor-pointer"
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            isSaved ? 'fill-[#8C6D46] text-[#8C6D46]' : 'text-[#5C574F]'
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectProduct(product)}
                        className="px-4 py-2 border border-[#141413] text-xs uppercase tracking-wider hover:bg-[#141413] hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Explore
                      </button>
                      <button
                        type="button"
                        onClick={() => onQuickAdd(product)}
                        className="px-4 py-2 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider hover:bg-[#2C2B29] transition-colors cursor-pointer whitespace-nowrap shrink-0"
                      >
                        Add
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* 3. Maison Craftsmanship & Raw Botanicals */}
      <section id="maison" className="border-t border-b border-[#E8E2D9] bg-[#F3EFE8]">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-12 py-16 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-5 space-y-6">
            <p className="text-xs uppercase tracking-[0.2em] text-[#8C6D46]">
              Maison Craftsmanship
            </p>
            <h2 className="font-display text-3xl lg:text-4xl font-medium text-[#141413] text-balance">
              {maisonCms?.title || 'Macerated in Small Batches, Bottled Without Compromise.'}
            </h2>
            <p className="text-sm text-[#4A463F] leading-relaxed">
              {maisonCms?.body ||
                'Every SEVRANE composition rests in temperature-controlled dark glass amphorae for twelve weeks before hand-filling. We pair heritage Assam agarwood, Kashmiri Pampore saffron, and aged Mysore sandalwood with Grasse absolutes—delivered exclusively in rigid presentation coffers.'}
            </p>
            <div className="grid grid-cols-2 gap-6 border-t border-[#DFD7CA] pt-6 text-xs">
              <div>
                <p className="font-mono text-lg font-medium text-[#141413]">28% – 38%</p>
                <p className="text-[#6B655D]">Extrait oil concentration</p>
              </div>
              <div>
                <p className="font-mono text-lg font-medium text-[#141413]">12 Weeks</p>
                <p className="text-[#6B655D]">Cold botanical maceration</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="bg-white border border-[#E8E2D9] overflow-hidden">
              <img
                src={SEVRANE_BRAND_IMAGES.atelierCraft}
                alt="SEVRANE perfumer atelier organ with amber tincture bottles"
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover"
              />
              <div className="p-4 text-xs text-[#5C574F]">
                01. The Atelier Organ — Precision compounding in Grasse &amp; Mumbai
              </div>
            </div>
            <div className="bg-white border border-[#E8E2D9] overflow-hidden">
              <img
                src={SEVRANE_BRAND_IMAGES.rawIngredients}
                alt="Aged agarwood oud resin, Kashmiri saffron, and iris root on travertine"
                referrerPolicy="no-referrer"
                className="w-full aspect-[4/3] object-cover"
              />
              <div className="p-4 text-xs text-[#5C574F]">
                02. Provenance — Aged oud resin, saffron stigmas, and iris pallida
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Maison Journal & Private Registry */}
      <section id="journal" className="max-w-[1440px] mx-auto px-6 lg:px-12 py-16 lg:py-24">
        <div className="flex items-end justify-between border-b border-[#E8E2D9] pb-6 mb-10">
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#8C6D46] mb-2">
              Editorial Dispatches
            </p>
            <h2 className="font-display text-3xl lg:text-4xl font-medium text-[#141413]">
              The SEVRANE Journal
            </h2>
          </div>
          <button
            type="button"
            onClick={() => setSupportOpen(true)}
            className="text-xs uppercase tracking-[0.15em] underline text-[#141413] hover:text-[#8C6D46] cursor-pointer"
          >
            Concierge Support
          </button>
        </div>

        {journalEntries.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 mb-16">
            <div className="bg-white border border-[#E8E2D9] p-6 flex gap-6 items-center">
              <img
                src={SEVRANE_BRAND_IMAGES.packagingCoffer}
                alt="SEVRANE architectural rigid presentation coffer"
                referrerPolicy="no-referrer"
                className="w-32 h-24 object-cover shrink-0"
              />
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#7A746B] mb-1">
                  Packaging · Atelier Standard
                </p>
                <h3 className="font-display text-xl font-medium mb-1">
                  Architectural Coffer &amp; Customs Compliance
                </h3>
                <p className="text-xs text-[#5C574F]">
                  Published journal monographs authored in the Super Admin CMS appear in this index.
                </p>
              </div>
            </div>
            <div className="bg-white border border-[#E8E2D9] p-6 flex gap-6 items-center">
              <img
                src={SEVRANE_BRAND_IMAGES.discoverySet}
                alt="Five smoked glass fragrance sample vials in basalt slate tray"
                referrerPolicy="no-referrer"
                className="w-24 h-24 object-cover shrink-0"
              />
              <div>
                <p className="text-[11px] uppercase tracking-wider text-[#7A746B] mb-1">
                  Discovery · Ritual
                </p>
                <h3 className="font-display text-xl font-medium mb-1">
                  Evaluating Extrait Dry-Down Across Climates
                </h3>
                <p className="text-xs text-[#5C574F]">
                  Explore authenticated return policies and region-verified shipping timelines at checkout.
                </p>
              </div>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8 mb-16">
            {journalEntries
              .filter((j) => j.published)
              .map((entry) => (
                <article
                  key={entry.id}
                  onClick={() => setActiveArticle(entry)}
                  className="bg-white border border-[#E8E2D9] cursor-pointer hover:-translate-y-0.5 transition-transform"
                >
                  {entry.coverImage && (
                    <img
                      src={entry.coverImage}
                      alt={entry.title}
                      referrerPolicy="no-referrer"
                      className="w-full aspect-[4/3] object-cover"
                    />
                  )}
                  <div className="p-6">
                    <p className="text-[11px] uppercase tracking-wider text-[#7A746B] mb-2">
                      {entry.category}
                    </p>
                    <h3 className="font-display text-2xl font-medium mb-2">{entry.title}</h3>
                    <p className="text-xs text-[#5C574F] line-clamp-3">{entry.excerpt}</p>
                  </div>
                </article>
              ))}
          </div>
        )}

        {/* Consented Newsletter */}
        <div className="bg-white border border-[#E8E2D9] p-8 lg:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6">
            <p className="text-xs uppercase tracking-[0.2em] text-[#8C6D46] mb-2">
              Private Registry
            </p>
            <h3 className="font-display text-2xl lg:text-3xl font-medium mb-2">
              Receive Limited Batch Allocation Notices
            </h3>
            <p className="text-xs text-[#5C574F]">
              Consented announcements for numbered oud harvests and seasonal extraits. Unsubscribe anytime.
            </p>
          </div>
          <form onSubmit={handleNewsletterSubmit} className="lg:col-span-6 space-y-3">
            <div className="flex gap-2">
              <input
                type="email"
                required
                value={newsletterEmail || user?.email || ''}
                onChange={(e) => setNewsletterEmail(e.target.value)}
                placeholder="client@domain.com"
                className="flex-1 bg-[#FAF8F5] border border-[#D7CFC3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#141413]"
              />
              <button
                type="submit"
                className="px-6 py-2.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-[0.15em] hover:bg-[#2C2B29] cursor-pointer whitespace-nowrap shrink-0"
              >
                Subscribe
              </button>
            </div>
            <label className="flex items-start gap-2 text-xs text-[#5C574F] cursor-pointer">
              <input
                type="checkbox"
                checked={newsletterConsent}
                onChange={(e) => setNewsletterConsent(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                I explicitly consent to receive SEVRANE fragrance release dispatches and privacy-compliant correspondence.
              </span>
            </label>
            {newsletterMsg && <p className="text-xs text-[#8C6D46]">{newsletterMsg}</p>}
          </form>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t border-[#E8E2D9] bg-[#FAF8F5] py-10 px-6 lg:px-12">
        <div className="max-w-[1440px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-xs text-[#6B655D]">
          <div>
            <p className="font-display text-lg tracking-[0.2em] text-[#141413]">SEVRANE</p>
            <p className="mt-1">
              Ultra-Luxury Haute Parfumerie · Online Payments Only (COD Permanently Disabled)
            </p>
          </div>
          <div className="flex flex-wrap gap-6">
            <span>Accepted Currencies: INR · USD · EUR · GBP</span>
            <button
              type="button"
              onClick={() => setSupportOpen(true)}
              className="underline text-[#141413] cursor-pointer"
            >
              Client Concierge
            </button>
          </div>
        </div>
      </footer>

      {/* Journal Reader Modal */}
      {activeArticle && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#FAF8F5] border border-[#E8E2D9] max-w-2xl w-full p-8 relative max-h-[85vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setActiveArticle(null)}
              className="absolute top-4 right-4 p-2 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <p className="text-xs uppercase tracking-[0.2em] text-[#8C6D46] mb-2">
              {activeArticle.category}
            </p>
            <h2 className="font-display text-3xl font-medium mb-4">{activeArticle.title}</h2>
            <p className="text-sm text-[#3F3B36] leading-relaxed whitespace-pre-line">
              {activeArticle.body}
            </p>
          </div>
        </div>
      )}

      {/* Support Modal */}
      {supportOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-[#FAF8F5] border border-[#E8E2D9] max-w-md w-full p-7 relative">
            <button
              type="button"
              onClick={() => setSupportOpen(false)}
              className="absolute top-4 right-4 p-2 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <p className="text-xs uppercase tracking-[0.2em] text-[#8C6D46] mb-1">
              Client Services
            </p>
            <h3 className="font-display text-2xl font-medium mb-4">Concierge Inquiry</h3>
            <form onSubmit={handleSupportSubmit} className="space-y-3">
              <input
                type="email"
                required
                placeholder="Your Email"
                value={supportEmail}
                onChange={(e) => setSupportEmail(e.target.value)}
                className="w-full bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
              />
              <input
                type="text"
                required
                placeholder="Subject (e.g. Customs Inquiry, Order Assistance)"
                value={supportSubject}
                onChange={(e) => setSupportSubject(e.target.value)}
                className="w-full bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
              />
              <textarea
                required
                rows={4}
                placeholder="How may our Atelier assist you?"
                value={supportBody}
                onChange={(e) => setSupportBody(e.target.value)}
                className="w-full bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider cursor-pointer"
              >
                Send to Concierge
              </button>
              {supportStatus && <p className="text-xs text-[#5C574F]">{supportStatus}</p>}
            </form>
          </div>
        </div>
      )}
    </main>
  );
}
