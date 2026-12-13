import React, { useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { Bell, CheckCircle2, LogOut, Mail, ShieldAlert, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_COUNTRIES, formatMoney, generateInvoiceHtml } from '../lib/commerce';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  CurrencyCode,
  CustomerNotification,
  Order,
  Product,
  ShipmentRecord,
} from '../types/commerce';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  wishlistIds: string[];
  products: Product[];
  onOpenProduct: (product: Product) => void;
}

export function AccountModal({
  open,
  onClose,
  wishlistIds,
  products,
  onOpenProduct,
}: AccountModalProps) {
  const {
    user,
    profile,
    emailVerified,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    resendVerificationEmail,
    requestPasswordReset,
    confirmPasswordResetCode,
    logout,
    updateCustomerProfile,
    requestAccountDeletion,
    refreshProfile,
  } = useAuth();

  const [authTab, setAuthTab] = useState<'login' | 'register' | 'forgot' | 'reset'>('login');
  const [accountTab, setAccountTab] = useState<'orders' | 'profile' | 'wishlist' | 'notifications'>('orders');

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [oobCode, setOobCode] = useState('');
  const [authStatus, setAuthStatus] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Profile fields
  const [editName, setEditName] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editCurrency, setEditCurrency] = useState<CurrencyCode>('INR');
  const [editCountry, setEditCountry] = useState('IN');
  const [addrLine1, setAddrLine1] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrPostal, setAddrPostal] = useState('');

  // Account data
  const [orders, setOrders] = useState<Order[]>([]);
  const [shipments, setShipments] = useState<Record<string, ShipmentRecord>>({});
  const [notifications, setNotifications] = useState<CustomerNotification[]>([]);
  const [loadingAccountData, setLoadingAccountData] = useState(false);

  useEffect(() => {
    if (profile) {
      setEditName(profile.displayName || '');
      setEditPhone(profile.phone || '');
      setEditCurrency(profile.preferredCurrency || 'INR');
      setEditCountry(profile.preferredCountry || 'IN');
      setAddrLine1(profile.defaultAddress?.line1 || '');
      setAddrCity(profile.defaultAddress?.city || '');
      setAddrState(profile.defaultAddress?.stateOrRegion || '');
      setAddrPostal(profile.defaultAddress?.postalCode || '');
    }
  }, [profile]);

  useEffect(() => {
    if (!open || !user) return;
    let active = true;
    const loadData = async () => {
      setLoadingAccountData(true);
      try {
        const orderQ = query(
          collection(db, 'orders'),
          where('userId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(25)
        );
        const orderSnap = await getDocs(orderQ);
        if (!active) return;
        const orderList = orderSnap.docs.map((d) => d.data() as Order);
        setOrders(orderList);

        const shipQ = query(
          collection(db, 'shipments'),
          where('userId', '==', user.uid),
          limit(25)
        );
        const shipSnap = await getDocs(shipQ);
        if (!active) return;
        const shipMap: Record<string, ShipmentRecord> = {};
        shipSnap.docs.forEach((d) => {
          const s = d.data() as ShipmentRecord;
          shipMap[s.orderId] = s;
        });
        setShipments(shipMap);

        const notifQ = query(
          collection(db, 'notifications'),
          where('userId', '==', user.uid),
          orderBy('createdAt', 'desc'),
          limit(25)
        );
        const notifSnap = await getDocs(notifQ);
        if (!active) return;
        setNotifications(notifSnap.docs.map((d) => d.data() as CustomerNotification));
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, 'orders');
      } finally {
        if (active) setLoadingAccountData(false);
      }
    };
    void loadData();
    return () => {
      active = false;
    };
  }, [open, user]);

  if (!open) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthStatus(null);
    setBusy(true);
    try {
      if (authTab === 'login') {
        await signInWithEmail(email, password);
        setAuthStatus({ type: 'ok', msg: 'Signed in successfully.' });
      } else if (authTab === 'register') {
        await registerWithEmail({
          email,
          password,
          displayName: displayName || 'SEVRANE Client',
          preferredCurrency: 'INR',
          preferredCountry: 'IN',
        });
        setAuthStatus({
          type: 'ok',
          msg: 'Account created. Please check your inbox and click the verification link before checkout.',
        });
      } else if (authTab === 'forgot') {
        await requestPasswordReset(email);
        setAuthStatus({
          type: 'ok',
          msg: 'Password recovery email dispatched. Check your inbox for the reset link or code.',
        });
      } else if (authTab === 'reset') {
        await confirmPasswordResetCode(oobCode, password);
        setAuthStatus({ type: 'ok', msg: 'Password updated. You may now sign in.' });
        setAuthTab('login');
      }
    } catch (err) {
      setAuthStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Authentication request failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setAuthStatus(null);
    try {
      await updateCustomerProfile({
        displayName: editName.trim(),
        phone: editPhone.trim(),
        preferredCurrency: editCurrency,
        preferredCountry: editCountry,
        defaultAddress: {
          fullName: editName.trim(),
          phone: editPhone.trim(),
          line1: addrLine1.trim(),
          city: addrCity.trim(),
          stateOrRegion: addrState.trim(),
          postalCode: addrPostal.trim(),
          countryCode: editCountry,
        },
      });
      setAuthStatus({ type: 'ok', msg: 'Profile and default delivery address saved.' });
    } catch (err) {
      setAuthStatus({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Failed to update profile.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOrder = async (order: Order) => {
    if (!user) return;
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        ...order,
        fulfilmentStatus: 'cancelled',
        notes: 'Cancelled by customer prior to dispatch',
        updatedAt: serverTimestamp(),
      });
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, fulfilmentStatus: 'cancelled' } : o))
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleMarkNotificationRead = async (notif: CustomerNotification) => {
    try {
      await updateDoc(doc(db, 'notifications', notif.id), {
        ...notif,
        read: true,
      });
      setNotifications((prev) => prev.map((n) => (n.id === notif.id ? { ...n, read: true } : n)));
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notif.id}`);
    }
  };

  const savedWishlistProducts = products.filter((p) => wishlistIds.includes(p.id));

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-[#FAF8F5] border border-[#E8E2D9] max-w-3xl w-full p-6 md:p-8 relative max-h-[90vh] overflow-y-auto">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close account"
          className="absolute top-4 right-4 p-2 text-[#5C574F] hover:text-[#141413] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {!user ? (
          <div>
            <p className="text-xs uppercase tracking-[0.2em] text-[#8C6D46] mb-1">
              SEVRANE Private Clientèle
            </p>
            <h2 className="font-display text-3xl font-medium text-[#141413] mb-5">
              Client Account Access
            </h2>

            <div className="flex flex-wrap gap-2 border-b border-[#E8E2D9] pb-3 mb-6">
              {(
                [
                  ['login', 'Sign In'],
                  ['register', 'Register'],
                  ['forgot', 'Forgot Password'],
                  ['reset', 'Reset Code'],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => {
                    setAuthTab(tab);
                    setAuthStatus(null);
                  }}
                  className={`px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                    authTab === tab
                      ? 'bg-[#141413] text-[#FAF8F5]'
                      : 'text-[#5C574F] hover:text-[#141413]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {authStatus && (
              <div
                className={`p-3.5 text-xs mb-5 border ${
                  authStatus.type === 'ok'
                    ? 'bg-[#F0FDF4] border-[#16A34A]/30 text-[#166534]'
                    : 'bg-[#FEF2F2] border-[#DC2626]/30 text-[#991B1B]'
                }`}
              >
                {authStatus.msg}
              </div>
            )}

            <form onSubmit={handleAuthSubmit} className="space-y-4">
              {authTab === 'register' && (
                <div>
                  <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full bg-white border border-[#D7CFC3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#141413]"
                  />
                </div>
              )}

              {authTab !== 'reset' && (
                <div>
                  <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-white border border-[#D7CFC3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#141413]"
                  />
                </div>
              )}

              {authTab === 'reset' && (
                <div>
                  <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1">
                    Password Reset Code (oobCode from email link)
                  </label>
                  <input
                    type="text"
                    required
                    value={oobCode}
                    onChange={(e) => setOobCode(e.target.value)}
                    className="w-full bg-white border border-[#D7CFC3] px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#141413]"
                  />
                </div>
              )}

              {(authTab === 'login' || authTab === 'register' || authTab === 'reset') && (
                <div>
                  <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full bg-white border border-[#D7CFC3] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#141413]"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={busy}
                className="w-full py-3 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-[0.16em] hover:bg-[#2C2B29] transition-colors cursor-pointer"
              >
                {busy
                  ? 'Processing...'
                  : authTab === 'login'
                    ? 'Sign In'
                    : authTab === 'register'
                      ? 'Create Client Account'
                      : authTab === 'forgot'
                        ? 'Send Recovery Email'
                        : 'Confirm New Password'}
              </button>
            </form>

            <div className="my-6 flex items-center gap-4 text-xs text-[#7A746B]">
              <div className="h-px bg-[#E8E2D9] flex-1" />
              <span>OR</span>
              <div className="h-px bg-[#E8E2D9] flex-1" />
            </div>

            <button
              type="button"
              onClick={async () => {
                setAuthStatus(null);
                try {
                  await signInWithGoogle();
                } catch (err) {
                  setAuthStatus({
                    type: 'err',
                    msg: err instanceof Error ? err.message : 'Google Sign-In failed.',
                  });
                }
              }}
              className="w-full py-3 border border-[#141413] bg-white text-[#141413] text-xs uppercase tracking-[0.16em] hover:bg-[#141413] hover:text-white transition-colors cursor-pointer"
            >
              Continue with Google
            </button>
          </div>
        ) : (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E8E2D9] pb-4 mb-5">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-[#8C6D46]">
                  Client Profile
                </p>
                <h2 className="font-display text-3xl font-medium text-[#141413]">
                  {profile?.displayName || user.displayName || user.email}
                </h2>
                <p className="text-xs text-[#5C574F] flex items-center gap-2 mt-1">
                  <span>{user.email}</span>
                  <span aria-hidden="true">·</span>
                  <span>{emailVerified ? 'Verified Account' : 'Email Verification Pending'}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => void logout()}
                className="px-4 py-2 border border-[#D7CFC3] bg-white text-xs uppercase tracking-wider hover:border-[#141413] flex items-center gap-2 cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>

            {!emailVerified && (
              <div className="p-4 bg-[#FFFBEB] border border-[#D97706]/40 text-xs text-[#92400E] mb-5 flex flex-wrap items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <Mail className="w-4 h-4 shrink-0" />
                  Verify your email address to place registered orders and manage saved preferences.
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void resendVerificationEmail()}
                    className="px-3 py-1.5 bg-[#92400E] text-white uppercase tracking-wider cursor-pointer"
                  >
                    Resend Email
                  </button>
                  <button
                    type="button"
                    onClick={() => void refreshProfile()}
                    className="px-3 py-1.5 border border-[#92400E] text-[#92400E] uppercase tracking-wider cursor-pointer"
                  >
                    Refresh Status
                  </button>
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2 border-b border-[#E8E2D9] pb-3 mb-6">
              {(
                [
                  ['orders', `Orders (${orders.length})`],
                  ['profile', 'Profile & Address'],
                  ['wishlist', `Wishlist (${savedWishlistProducts.length})`],
                  ['notifications', `Notifications (${notifications.filter((n) => !n.read).length})`],
                ] as const
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setAccountTab(tab)}
                  className={`px-3.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0 ${
                    accountTab === tab
                      ? 'bg-[#141413] text-[#FAF8F5]'
                      : 'text-[#5C574F] hover:text-[#141413]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {authStatus && (
              <div
                className={`p-3 text-xs mb-4 border ${
                  authStatus.type === 'ok'
                    ? 'bg-[#F0FDF4] border-[#16A34A]/30 text-[#166534]'
                    : 'bg-[#FEF2F2] border-[#DC2626]/30 text-[#991B1B]'
                }`}
              >
                {authStatus.msg}
              </div>
            )}

            {accountTab === 'orders' && (
              <div className="space-y-4">
                {loadingAccountData ? (
                  <p className="text-sm text-[#5C574F]">Loading order ledger...</p>
                ) : orders.length === 0 ? (
                  <div className="p-8 bg-white border border-[#E8E2D9] text-center text-sm text-[#5C574F]">
                    No orders have been placed under your account yet.
                  </div>
                ) : (
                  orders.map((order) => {
                    const ship = shipments[order.id];
                    return (
                      <div key={order.id} className="bg-white border border-[#E8E2D9] p-5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E8E2D9] pb-3">
                          <div>
                            <p className="font-mono text-sm font-medium">{order.orderNumber}</p>
                            <p className="text-xs text-[#7A746B]">
                              Gateway: {order.paymentMethod.toUpperCase()} · Payment:{' '}
                              {order.paymentStatus.replace(/_/g, ' ')} · Fulfilment:{' '}
                              {order.fulfilmentStatus.replace(/_/g, ' ')}
                            </p>
                          </div>
                          <span className="font-mono text-sm font-medium tabular-nums">
                            {formatMoney(order.totalAmount, order.currency)}
                          </span>
                        </div>
                        <div className="space-y-1 text-xs text-[#3F3B36]">
                          {order.items.map((item) => (
                            <div key={item.skuId} className="flex justify-between">
                              <span>
                                {item.name} ({item.variantLabel}) × {item.quantity}
                              </span>
                              <span className="font-mono tabular-nums">
                                {formatMoney(item.unitPriceDisplay * item.quantity, order.currency)}
                              </span>
                            </div>
                          ))}
                        </div>
                        {ship && (
                          <div className="text-xs bg-[#FAF8F5] p-3 border border-[#E8E2D9]">
                            <strong>Courier:</strong> {ship.carrier} · Tracking{' '}
                            <span className="font-mono">{ship.trackingNumber}</span> ({ship.status})
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              const html = generateInvoiceHtml(order);
                              const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
                              const url = URL.createObjectURL(blob);
                              const a = document.createElement('a');
                              a.href = url;
                              a.download = `${order.invoiceNumber || order.orderNumber}.html`;
                              a.click();
                              URL.revokeObjectURL(url);
                            }}
                            className="px-3 py-1.5 border border-[#141413] text-xs uppercase tracking-wider hover:bg-[#141413] hover:text-white cursor-pointer"
                          >
                            Invoice
                          </button>
                          {(order.fulfilmentStatus === 'new' ||
                            order.fulfilmentStatus === 'pending') && (
                            <button
                              type="button"
                              onClick={() => void handleCancelOrder(order)}
                              className="px-3 py-1.5 border border-[#B91C1C]/50 text-[#991B1B] text-xs uppercase tracking-wider hover:bg-[#FEF2F2] cursor-pointer"
                            >
                              Cancel Order
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {accountTab === 'profile' && (
              <div className="space-y-6">
                <form onSubmit={handleSaveProfile} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1">
                        Phone Number
                      </label>
                      <input
                        type="tel"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        className="w-full bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1">
                        Preferred Currency
                      </label>
                      <select
                        value={editCurrency}
                        onChange={(e) => setEditCurrency(e.target.value as CurrencyCode)}
                        className="w-full bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                      >
                        <option value="INR">INR (₹)</option>
                        <option value="USD">USD ($)</option>
                        <option value="EUR">EUR (€)</option>
                        <option value="GBP">GBP (£)</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1">
                        Country
                      </label>
                      <select
                        value={editCountry}
                        onChange={(e) => setEditCountry(e.target.value)}
                        className="w-full bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                      >
                        {DEFAULT_COUNTRIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1">
                      Default Street Address
                    </label>
                    <input
                      type="text"
                      value={addrLine1}
                      onChange={(e) => setAddrLine1(e.target.value)}
                      className="w-full bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                    />
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <input
                      type="text"
                      placeholder="City"
                      value={addrCity}
                      onChange={(e) => setAddrCity(e.target.value)}
                      className="bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="State / Region"
                      value={addrState}
                      onChange={(e) => setAddrState(e.target.value)}
                      className="bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                    />
                    <input
                      type="text"
                      placeholder="Postal / PIN Code"
                      value={addrPostal}
                      onChange={(e) => setAddrPostal(e.target.value)}
                      className="bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-6 py-2.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-[0.15em] hover:bg-[#2C2B29] cursor-pointer"
                  >
                    Save Profile
                  </button>
                </form>

                <div className="border-t border-[#E8E2D9] pt-5">
                  {profile?.deletionRequested ? (
                    <p className="text-xs text-[#92400E] flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4" />
                      Account deletion request logged. Our privacy compliance team will finalize erasure after statutory order retention checks.
                    </p>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void requestAccountDeletion()}
                      className="text-xs text-[#991B1B] hover:underline flex items-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Request Account Deletion
                    </button>
                  )}
                </div>
              </div>
            )}

            {accountTab === 'wishlist' && (
              <div className="space-y-3">
                {savedWishlistProducts.length === 0 ? (
                  <p className="text-sm text-[#5C574F]">Your saved fragrance list is currently empty.</p>
                ) : (
                  savedWishlistProducts.map((item) => (
                    <div
                      key={item.id}
                      className="bg-white border border-[#E8E2D9] p-4 flex items-center justify-between gap-4"
                    >
                      <div className="flex items-center gap-4">
                        <img
                          src={item.images[0]}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          className="w-16 h-12 object-cover"
                        />
                        <div>
                          <p className="font-display text-lg font-medium">{item.name}</p>
                          <p className="text-xs text-[#7A746B]">{item.concentration}</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onOpenProduct(item);
                        }}
                        className="px-4 py-2 border border-[#141413] text-xs uppercase tracking-wider hover:bg-[#141413] hover:text-white cursor-pointer"
                      >
                        View
                      </button>
                    </div>
                  ))
                )}
              </div>
            )}

            {accountTab === 'notifications' && (
              <div className="space-y-3">
                {notifications.length === 0 ? (
                  <p className="text-sm text-[#5C574F]">No notifications yet.</p>
                ) : (
                  notifications.map((n) => (
                    <div
                      key={n.id}
                      className={`p-4 border flex items-start justify-between gap-4 ${
                        n.read ? 'bg-white border-[#E8E2D9]' : 'bg-[#F6F1E9] border-[#8C6D46]/40'
                      }`}
                    >
                      <div>
                        <p className="text-xs uppercase tracking-wider text-[#8C6D46] flex items-center gap-1.5">
                          <Bell className="w-3.5 h-3.5" />
                          {n.type}
                        </p>
                        <p className="text-sm font-medium text-[#141413] mt-0.5">{n.title}</p>
                        <p className="text-xs text-[#5C574F] mt-1">{n.message}</p>
                      </div>
                      {!n.read && (
                        <button
                          type="button"
                          onClick={() => void handleMarkNotificationRead(n)}
                          className="text-xs underline text-[#141413] shrink-0 cursor-pointer"
                        >
                          Mark read
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
