import React from 'react';
import { Menu, X } from 'lucide-react';

interface NavbarProps {
  activeView: 'storefront' | 'admin';
  onNavigateView: (view: 'storefront' | 'admin') => void;
  onScrollToSection: (sectionId: string) => void;
  onOpenAccount: () => void;
  onOpenTracking: () => void;
  onOpenBag: () => void;
  bagCount: number;
  isAdmin: boolean;
  userSignedIn: boolean;
}

export function Navbar({
  activeView,
  onNavigateView,
  onScrollToSection,
  onOpenAccount,
  onOpenTracking,
  onOpenBag,
  bagCount,
  isAdmin,
  userSignedIn,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const handleSection = (id: string) => {
    if (activeView !== 'storefront') {
      onNavigateView('storefront');
      setTimeout(() => onScrollToSection(id), 80);
    } else {
      onScrollToSection(id);
    }
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 bg-[#FAF8F5]/95 backdrop-blur-sm border-b border-[#E8E2D9]">
      <div className="max-w-[1440px] mx-auto px-6 lg:px-12 h-16 flex items-center justify-between gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => handleSection('hero')}
          className="font-display text-2xl font-semibold tracking-[0.22em] text-[#141413] whitespace-nowrap shrink-0 cursor-pointer"
        >
          SEVRANE
        </button>

        {/* Zone 2: Concise single-line nav links */}
        <nav className="hidden md:flex items-center gap-7 text-[13px] font-medium text-[#5C574F]">
          <button
            type="button"
            onClick={() => handleSection('collection')}
            className="hover:text-[#141413] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Collection
          </button>
          <button
            type="button"
            onClick={() => handleSection('maison')}
            className="hover:text-[#141413] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Maison
          </button>
          <button
            type="button"
            onClick={() => handleSection('journal')}
            className="hover:text-[#141413] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Journal
          </button>
          <button
            type="button"
            onClick={onOpenTracking}
            className="hover:text-[#141413] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Track Order
          </button>
          <button
            type="button"
            onClick={onOpenAccount}
            className="hover:text-[#141413] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {userSignedIn ? 'Account' : 'Sign In'}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => onNavigateView(activeView === 'admin' ? 'storefront' : 'admin')}
              className="text-[#8C6D46] hover:text-[#141413] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {activeView === 'admin' ? 'Storefront' : 'Admin'}
            </button>
          )}
        </nav>

        {/* Zone 3: 1 Primary Action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onOpenBag}
            className="px-5 py-2 bg-[#141413] text-[#FAF8F5] text-xs font-medium tracking-[0.12em] uppercase hover:bg-[#2C2B29] transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums"
          >
            Bag ({bagCount})
          </button>
          <button
            type="button"
            aria-label="Toggle Menu"
            onClick={() => setMobileMenuOpen((v) => !v)}
            className="md:hidden p-2 text-[#141413] cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <div className="md:hidden border-t border-[#E8E2D9] bg-[#FAF8F5] px-6 py-4 flex flex-col gap-3 text-sm text-[#141413]">
          <button type="button" onClick={() => handleSection('collection')} className="text-left py-1.5">
            Collection
          </button>
          <button type="button" onClick={() => handleSection('maison')} className="text-left py-1.5">
            Maison
          </button>
          <button type="button" onClick={() => handleSection('journal')} className="text-left py-1.5">
            Journal
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenTracking();
              setMobileMenuOpen(false);
            }}
            className="text-left py-1.5"
          >
            Track Order
          </button>
          <button
            type="button"
            onClick={() => {
              onOpenAccount();
              setMobileMenuOpen(false);
            }}
            className="text-left py-1.5"
          >
            {userSignedIn ? 'Account' : 'Sign In'}
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                onNavigateView(activeView === 'admin' ? 'storefront' : 'admin');
                setMobileMenuOpen(false);
              }}
              className="text-left py-1.5 text-[#8C6D46] font-medium"
            >
              {activeView === 'admin' ? 'Storefront' : 'Super Admin Control Centre'}
            </button>
          )}
        </div>
      )}
    </header>
  );
}
