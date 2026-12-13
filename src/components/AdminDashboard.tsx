import React, { useCallback, useEffect, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { Download, RefreshCw, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  DEFAULT_STORE_SETTINGS,
  formatMoney,
  generateInvoiceHtml,
} from '../lib/commerce';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  AuditLog,
  Category,
  ContentBlock,
  Coupon,
  FulfilmentStatus,
  IntegrationHealth,
  InventoryRecord,
  JournalEntry,
  MediaAsset,
  Order,
  PaymentRecord,
  PaymentStatus,
  Product,
  RefundRecord,
  ShipmentRecord,
  StoreSettings,
  UserProfile,
} from '../types/commerce';
import { AdminCatalogAndCms } from './AdminCatalogAndCms';

type AdminTab =
  | 'overview'
  | 'products'
  | 'categories'
  | 'inventory'
  | 'orders'
  | 'payments'
  | 'refunds'
  | 'customers'
  | 'shipping'
  | 'marketing'
  | 'cms'
  | 'journal'
  | 'media'
  | 'finance'
  | 'settings'
  | 'security';

const ORDER_TABS: Array<{ key: string; label: string }> = [
  { key: 'all', label: 'All' },
  { key: 'new', label: 'New Orders' },
  { key: 'pending', label: 'Pending' },
  { key: 'processing', label: 'Processing' },
  { key: 'ready_to_ship', label: 'Ready to Ship' },
  { key: 'shipped', label: 'Shipped' },
  { key: 'out_for_delivery', label: 'Out for Delivery' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'returned', label: 'Returned' },
  { key: 'failed_payments', label: 'Failed Payments' },
];

export function AdminDashboard({
  settings,
  onReloadStorefront,
}: {
  settings: StoreSettings;
  onReloadStorefront: () => Promise<void>;
}) {
  const { user, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [inventory, setInventory] = useState<InventoryRecord[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [refunds, setRefunds] = useState<RefundRecord[]>([]);
  const [shipments, setShipments] = useState<ShipmentRecord[]>([]);
  const [customers, setCustomers] = useState<UserProfile[]>([]);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [newsletterSubs, setNewsletterSubs] = useState<
    Array<{ id: string; email: string; country?: string }>
  >([]);
  const [contentBlocks, setContentBlocks] = useState<ContentBlock[]>([]);
  const [journalEntries, setJournalEntries] = useState<JournalEntry[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [integrations, setIntegrations] = useState<IntegrationHealth | null>(null);

  // Order filters & shipment form
  const [orderFilter, setOrderFilter] = useState('all');
  const [orderSearch, setOrderSearch] = useState('');
  const [shipOrderId, setShipOrderId] = useState('');
  const [shipCarrier, setShipCarrier] = useState('DHL Express Hazardous Fragrance');
  const [shipTracking, setShipTracking] = useState('');
  const [shipEstimate, setShipEstimate] = useState('4–6 business days');

  // Security 2FA state
  const [totpSetup, setTotpSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [totpCodeInput, setTotpCodeInput] = useState('');
  const [securityMsg, setSecurityMsg] = useState('');

  // Settings edit
  const [editableSettings, setEditableSettings] = useState<StoreSettings>(settings);

  useEffect(() => {
    setEditableSettings(settings);
  }, [settings]);

  const writeAudit = useCallback(
    async (action: string, targetCollection: string, targetId: string, summary: string) => {
      if (!user) return;
      const logId = `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      try {
        await setDoc(doc(db, 'auditLogs', logId), {
          id: logId,
          actorUid: user.uid,
          actorEmail: user.email || '',
          action,
          targetCollection,
          targetId,
          summary,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.CREATE, `auditLogs/${logId}`);
      }
    },
    [user]
  );

  const loadAllAdminData = useCallback(async () => {
    if (!isAdmin) return;
    setLoading(true);
    try {
      const [
        prodSnap,
        catSnap,
        invSnap,
        ordSnap,
        paySnap,
        refSnap,
        shipSnap,
        userSnap,
        coupSnap,
        newsSnap,
        cmsSnap,
        jourSnap,
        medSnap,
        logSnap,
        intRes,
      ] = await Promise.all([
        getDocs(query(collection(db, 'products'), limit(100))),
        getDocs(query(collection(db, 'categories'), limit(50))),
        getDocs(query(collection(db, 'inventory'), limit(100))),
        getDocs(query(collection(db, 'orders'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'payments'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'refunds'), orderBy('createdAt', 'desc'), limit(50))),
        getDocs(query(collection(db, 'shipments'), orderBy('createdAt', 'desc'), limit(100))),
        getDocs(query(collection(db, 'users'), limit(100))),
        getDocs(query(collection(db, 'coupons'), limit(50))),
        getDocs(query(collection(db, 'newsletter'), limit(100))),
        getDocs(query(collection(db, 'content'), limit(20))),
        getDocs(query(collection(db, 'journal'), limit(50))),
        getDocs(query(collection(db, 'media'), limit(50))),
        getDocs(query(collection(db, 'auditLogs'), orderBy('createdAt', 'desc'), limit(100))),
        fetch('/api/integrations/status'),
      ]);

      setProducts(prodSnap.docs.map((d) => d.data() as Product));
      setCategories(catSnap.docs.map((d) => d.data() as Category));
      setInventory(invSnap.docs.map((d) => d.data() as InventoryRecord));
      setOrders(ordSnap.docs.map((d) => d.data() as Order));
      setPayments(paySnap.docs.map((d) => d.data() as PaymentRecord));
      setRefunds(refSnap.docs.map((d) => d.data() as RefundRecord));
      setShipments(shipSnap.docs.map((d) => d.data() as ShipmentRecord));
      setCustomers(userSnap.docs.map((d) => d.data() as UserProfile));
      setCoupons(coupSnap.docs.map((d) => d.data() as Coupon));
      setNewsletterSubs(
        newsSnap.docs.map((d) => d.data() as { id: string; email: string; country?: string })
      );
      setContentBlocks(cmsSnap.docs.map((d) => d.data() as ContentBlock));
      setJournalEntries(jourSnap.docs.map((d) => d.data() as JournalEntry));
      setMediaAssets(medSnap.docs.map((d) => d.data() as MediaAsset));
      setAuditLogs(logSnap.docs.map((d) => d.data() as AuditLog));
      if (intRes.ok) {
        setIntegrations((await intRes.json()) as IntegrationHealth);
      }
      await onReloadStorefront();
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, 'admin_dashboard');
    } finally {
      setLoading(false);
    }
  }, [isAdmin, onReloadStorefront]);

  useEffect(() => {
    void loadAllAdminData();
  }, [loadAllAdminData]);

  if (!isAdmin) {
    return (
      <div className="max-w-xl mx-auto my-24 p-8 bg-white border border-[#E8E2D9] text-center">
        <p className="text-xs uppercase tracking-[0.2em] text-[#991B1B] mb-2">Access Restricted</p>
        <h1 className="font-display text-3xl font-medium mb-3">Super Admin Authorization Required</h1>
        <p className="text-sm text-[#5C574F]">
          Only the verified Super Admin account may access the SEVRANE Control Centre.
        </p>
      </div>
    );
  }

  const updateOrderStates = async (
    order: Order,
    updates: { fulfilmentStatus?: FulfilmentStatus; paymentStatus?: PaymentStatus }
  ) => {
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        ...order,
        ...updates,
        updatedAt: serverTimestamp(),
      });
      await writeAudit(
        'UPDATE_ORDER_STATE',
        'orders',
        order.id,
        `Updated order ${order.orderNumber}: ${JSON.stringify(updates)}`
      );
      await loadAllAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${order.id}`);
    }
  };

  const handleDispatchShipment = async (e: React.FormEvent) => {
    e.preventDefault();
    const order = orders.find((o) => o.id === shipOrderId);
    if (!order) return;
    const shipmentId = `ship_${Date.now()}`;
    try {
      await setDoc(doc(db, 'shipments', shipmentId), {
        id: shipmentId,
        orderId: order.id,
        userId: order.userId,
        carrier: shipCarrier.trim(),
        trackingNumber: shipTracking.trim(),
        status: 'in_transit',
        estimatedDelivery: shipEstimate.trim(),
        customsValue: order.totalAmount,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateOrderStates(order, { fulfilmentStatus: 'shipped' });
      const notifId = `notif_${Date.now()}`;
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        userId: order.userId,
        type: 'shipping',
        title: `Order ${order.orderNumber} Dispatched`,
        message: `Carrier: ${shipCarrier.trim()} · Tracking: ${shipTracking.trim()}`,
        read: false,
        orderId: order.id,
        createdAt: serverTimestamp(),
      });
      setShipTracking('');
      await loadAllAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `shipments/${shipmentId}`);
    }
  };

  const handleSaveGlobalSettings = async () => {
    try {
      await setDoc(doc(db, 'settings', 'commerce'), {
        ...DEFAULT_STORE_SETTINGS,
        ...editableSettings,
        id: 'commerce',
        codEnabled: false, // Permanently disabled
        updatedAt: serverTimestamp(),
      });
      await writeAudit(
        'UPDATE_GLOBAL_SETTINGS',
        'settings',
        'commerce',
        'Updated global countries, currencies, SEO, and backup configuration'
      );
      await loadAllAdminData();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/commerce');
    }
  };

  const handleExportBackup = () => {
    const backup = {
      exportedAt: new Date().toISOString(),
      brand: 'SEVRANE',
      collections: {
        products,
        categories,
        inventory,
        orders,
        payments,
        refunds,
        shipments,
        customers,
        coupons,
        contentBlocks,
        journalEntries,
        settings: editableSettings,
        auditLogs,
      },
    };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sevrane-firestore-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    void writeAudit('EXPORT_BACKUP', 'settings', 'commerce', 'Exported full JSON database backup');
  };

  const handleInitTotp = async () => {
    if (!user) return;
    const token = await user.getIdToken();
    const res = await fetch('/api/admin/totp/setup', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = await res.json();
    if (res.ok) {
      setTotpSetup({ secret: data.secret, otpauthUrl: data.otpauthUrl });
    }
  };

  const handleVerifyTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    const token = await user.getIdToken();
    const res = await fetch('/api/admin/totp/verify', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ code: totpCodeInput }),
    });
    const data = await res.json();
    if (res.ok && data.verified) {
      await setDoc(doc(db, 'admins', user.uid), {
        uid: user.uid,
        email: user.email || '',
        totpEnabled: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setSecurityMsg('Two-Factor Authentication (TOTP) verified and active.');
      setTotpCodeInput('');
      await loadAllAdminData();
    } else {
      setSecurityMsg(data.message || 'Verification failed.');
    }
  };

  const filteredOrders = orders.filter((o) => {
    if (orderFilter === 'failed_payments' && o.paymentStatus !== 'failed') return false;
    if (orderFilter !== 'all' && orderFilter !== 'failed_payments' && o.fulfilmentStatus !== orderFilter) {
      return false;
    }
    if (orderSearch.trim()) {
      const q = orderSearch.toLowerCase();
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.customerEmail.toLowerCase().includes(q) ||
        o.customerName.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const paidOrders = orders.filter((o) => o.paymentStatus === 'paid');
  const revenueByCurrency = paidOrders.reduce<Record<string, number>>((acc, o) => {
    acc[o.currency] = (acc[o.currency] || 0) + o.totalAmount;
    return acc;
  }, {});

  const sidebarItems: Array<{ key: AdminTab; label: string }> = [
    { key: 'overview', label: 'Overview' },
    { key: 'products', label: 'Products' },
    { key: 'categories', label: 'Categories' },
    { key: 'inventory', label: 'Inventory' },
    { key: 'orders', label: 'Orders Centre' },
    { key: 'payments', label: 'Payments' },
    { key: 'refunds', label: 'Refunds' },
    { key: 'customers', label: 'Customers' },
    { key: 'shipping', label: 'Shipping' },
    { key: 'marketing', label: 'Marketing & Coupons' },
    { key: 'cms', label: 'Website CMS' },
    { key: 'journal', label: 'Journal' },
    { key: 'media', label: 'Media Library' },
    { key: 'finance', label: 'Finance & Analytics' },
    { key: 'settings', label: 'Global Settings & SEO' },
    { key: 'security', label: 'Security, Audit & Backups' },
  ];

  return (
    <div className="max-w-[1440px] mx-auto px-6 lg:px-12 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* Sidebar */}
      <aside className="lg:col-span-3 xl:col-span-2 border-r border-[#E8E2D9] pr-4">
        <div className="mb-6">
          <p className="text-[11px] uppercase tracking-[0.2em] text-[#8C6D46]">Super Admin</p>
          <h1 className="font-display text-2xl font-medium">Control Centre</h1>
        </div>
        <nav className="space-y-1">
          {sidebarItems.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              className={`w-full text-left px-3 py-2 text-xs font-medium transition-colors cursor-pointer ${
                activeTab === item.key
                  ? 'bg-[#141413] text-[#FAF8F5]'
                  : 'text-[#5C574F] hover:text-[#141413] hover:bg-[#EFE9E0]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </aside>

      {/* Main Viewport */}
      <section className="lg:col-span-9 xl:col-span-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E8E2D9] pb-4">
          <div className="text-xs text-[#7A746B]">
            SEVRANE Admin <span aria-hidden="true">/</span>{' '}
            <span className="text-[#141413] font-medium capitalize">{activeTab}</span>
          </div>
          <button
            type="button"
            onClick={() => void loadAllAdminData()}
            disabled={loading}
            className="px-4 py-2 border border-[#D7CFC3] bg-white text-xs uppercase tracking-wider flex items-center gap-2 hover:border-[#141413] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sync Live Data
          </button>
        </div>

        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white border border-[#E8E2D9] p-5">
                <p className="text-xs text-[#7A746B] uppercase tracking-wider">Published SKUs</p>
                <p className="font-mono text-2xl font-medium mt-2 tabular-nums">
                  {products.filter((p) => p.published).length} / {products.length}
                </p>
              </div>
              <div className="bg-white border border-[#E8E2D9] p-5">
                <p className="text-xs text-[#7A746B] uppercase tracking-wider">Total Orders</p>
                <p className="font-mono text-2xl font-medium mt-2 tabular-nums">{orders.length}</p>
              </div>
              <div className="bg-white border border-[#E8E2D9] p-5">
                <p className="text-xs text-[#7A746B] uppercase tracking-wider">Registered Clients</p>
                <p className="font-mono text-2xl font-medium mt-2 tabular-nums">{customers.length}</p>
              </div>
              <div className="bg-white border border-[#E8E2D9] p-5">
                <p className="text-xs text-[#7A746B] uppercase tracking-wider">COD Status</p>
                <p className="text-sm font-medium mt-3 text-[#991B1B]">Permanently Disabled</p>
              </div>
            </div>

            {integrations && (
              <div className="bg-white border border-[#E8E2D9] p-6">
                <h2 className="text-sm font-semibold uppercase tracking-wider mb-4">
                  Live Infrastructure &amp; Gateway Readiness
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                  <div className="p-3 border border-[#E8E2D9]">
                    <p className="text-[#7A746B]">Firebase Auth</p>
                    <p className="font-medium mt-1">{integrations.firebaseAuth.mode}</p>
                  </div>
                  <div className="p-3 border border-[#E8E2D9]">
                    <p className="text-[#7A746B]">Cloud Firestore</p>
                    <p className="font-mono mt-1 truncate">{integrations.firestore.databaseId}</p>
                  </div>
                  <div className="p-3 border border-[#E8E2D9]">
                    <p className="text-[#7A746B]">Razorpay (INR)</p>
                    <p
                      className={`font-medium mt-1 ${
                        integrations.razorpay.configured ? 'text-[#166534]' : 'text-[#92400E]'
                      }`}
                    >
                      {integrations.razorpay.configured
                        ? `Active (${integrations.razorpay.mode})`
                        : 'Configuration Required'}
                    </p>
                  </div>
                  <div className="p-3 border border-[#E8E2D9]">
                    <p className="text-[#7A746B]">Stripe (Global)</p>
                    <p
                      className={`font-medium mt-1 ${
                        integrations.stripe.configured ? 'text-[#166534]' : 'text-[#92400E]'
                      }`}
                    >
                      {integrations.stripe.configured
                        ? `Active (${integrations.stripe.mode})`
                        : 'Configuration Required'}
                    </p>
                  </div>
                  <div className="p-3 border border-[#E8E2D9]">
                    <p className="text-[#7A746B]">Firebase Storage</p>
                    <p className="font-mono mt-1 truncate">{integrations.firebaseStorage.bucket}</p>
                  </div>
                  <div className="p-3 border border-[#E8E2D9]">
                    <p className="text-[#7A746B]">Firebase App Check</p>
                    <p className="mt-1">{integrations.appCheck.status}</p>
                  </div>
                  <div className="p-3 border border-[#E8E2D9]">
                    <p className="text-[#7A746B]">Transactional Email</p>
                    <p className="mt-1">{integrations.transactionalEmail.provider}</p>
                  </div>
                  <div className="p-3 border border-[#E8E2D9]">
                    <p className="text-[#7A746B]">Super Admin 2FA</p>
                    <p className="mt-1">{integrations.adminTwoFactor.mode}</p>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {(activeTab === 'products' ||
          activeTab === 'categories' ||
          activeTab === 'inventory' ||
          activeTab === 'marketing' ||
          activeTab === 'cms' ||
          activeTab === 'journal' ||
          activeTab === 'media') && (
          <AdminCatalogAndCms
            section={activeTab}
            products={products}
            categories={categories}
            inventory={inventory}
            coupons={coupons}
            newsletterSubs={newsletterSubs}
            contentBlocks={contentBlocks}
            journalEntries={journalEntries}
            mediaAssets={mediaAssets}
            onRefresh={loadAllAdminData}
            onAudit={writeAudit}
          />
        )}

        {activeTab === 'orders' && (
          <div className="bg-white border border-[#E8E2D9] p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold uppercase tracking-wider">Order Management Centre</h2>
              <input
                type="text"
                value={orderSearch}
                onChange={(e) => setOrderSearch(e.target.value)}
                placeholder="Search order # or customer email..."
                className="border border-[#D7CFC3] px-3 py-1.5 text-xs w-64"
              />
            </div>
            <div className="flex flex-wrap gap-1.5 border-b border-[#E8E2D9] pb-3">
              {ORDER_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setOrderFilter(t.key)}
                  className={`px-3 py-1.5 text-xs cursor-pointer ${
                    orderFilter === t.key
                      ? 'bg-[#141413] text-[#FAF8F5]'
                      : 'bg-[#FAF8F5] text-[#5C574F]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {filteredOrders.length === 0 ? (
              <p className="text-xs text-[#5C574F] py-6">No orders match the active filter.</p>
            ) : (
              <div className="space-y-3">
                {filteredOrders.map((o) => (
                  <div key={o.id} className="border border-[#E8E2D9] p-4 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono font-medium text-sm">{o.orderNumber}</span>
                        <span className="ml-3 text-[#7A746B]">
                          {o.customerName} ({o.customerEmail})
                        </span>
                      </div>
                      <span className="font-mono font-medium tabular-nums">
                        {formatMoney(o.totalAmount, o.currency)}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <label className="flex items-center gap-1.5">
                        <span className="text-[#7A746B]">Payment:</span>
                        <select
                          value={o.paymentStatus}
                          onChange={(e) =>
                            void updateOrderStates(o, {
                              paymentStatus: e.target.value as PaymentStatus,
                            })
                          }
                          className="border border-[#D7CFC3] px-2 py-1 text-xs"
                        >
                          <option value="pending_verification">pending_verification</option>
                          <option value="authorized">authorized</option>
                          <option value="paid">paid</option>
                          <option value="failed">failed</option>
                          <option value="refunded">refunded</option>
                        </select>
                      </label>
                      <label className="flex items-center gap-1.5">
                        <span className="text-[#7A746B]">Fulfilment:</span>
                        <select
                          value={o.fulfilmentStatus}
                          onChange={(e) =>
                            void updateOrderStates(o, {
                              fulfilmentStatus: e.target.value as FulfilmentStatus,
                            })
                          }
                          className="border border-[#D7CFC3] px-2 py-1 text-xs"
                        >
                          <option value="new">new</option>
                          <option value="pending">pending</option>
                          <option value="processing">processing</option>
                          <option value="ready_to_ship">ready_to_ship</option>
                          <option value="shipped">shipped</option>
                          <option value="out_for_delivery">out_for_delivery</option>
                          <option value="completed">completed</option>
                          <option value="cancelled">cancelled</option>
                          <option value="returned">returned</option>
                        </select>
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          const html = generateInvoiceHtml(o);
                          const blob = new Blob([html], { type: 'text/html' });
                          const url = URL.createObjectURL(blob);
                          const a = document.createElement('a');
                          a.href = url;
                          a.download = `${o.orderNumber}-invoice.html`;
                          a.click();
                          URL.revokeObjectURL(url);
                        }}
                        className="px-3 py-1 border border-[#141413] uppercase tracking-wider cursor-pointer"
                      >
                        Invoice
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'payments' && (
          <div className="bg-white border border-[#E8E2D9] p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider mb-4">
              Payment Gateway Ledger ({payments.length})
            </h2>
            {payments.length === 0 ? (
              <p className="text-xs text-[#5C574F]">
                Verified Razorpay and Stripe transaction logs appear here.
              </p>
            ) : (
              <div className="divide-y divide-[#E8E2D9] text-xs">
                {payments.map((p) => (
                  <div key={p.id} className="py-2.5 flex justify-between">
                    <span className="font-mono">
                      {p.id} · {p.gateway.toUpperCase()} · {p.status}
                    </span>
                    <span className="font-mono tabular-nums">
                      {formatMoney(p.amount, p.currency)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'refunds' && (
          <div className="bg-white border border-[#E8E2D9] p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider mb-4">
              Refund &amp; Return Reconciliation ({refunds.length})
            </h2>
            {refunds.length === 0 ? (
              <p className="text-xs text-[#5C574F]">No refund requests recorded.</p>
            ) : (
              refunds.map((r) => (
                <div key={r.id} className="py-2.5 border-b border-[#E8E2D9] text-xs flex justify-between">
                  <span>
                    {r.orderId} · {r.reason} ({r.status})
                  </span>
                  <span className="font-mono tabular-nums">{formatMoney(r.amount, r.currency)}</span>
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'customers' && (
          <div className="bg-white border border-[#E8E2D9] p-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider mb-4">
              Registered Customers ({customers.length})
            </h2>
            <div className="divide-y divide-[#E8E2D9] text-xs">
              {customers.map((c) => (
                <div key={c.uid} className="py-3 flex items-center justify-between">
                  <div>
                    <p className="font-medium">{c.displayName}</p>
                    <p className="text-[#7A746B]">
                      {c.email} · {c.preferredCountry} ({c.preferredCurrency})
                    </p>
                  </div>
                  {c.deletionRequested && (
                    <span className="text-[#991B1B] font-medium">Deletion Requested</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'shipping' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleDispatchShipment}
              className="lg:col-span-5 bg-white border border-[#E8E2D9] p-6 space-y-3"
            >
              <h2 className="text-sm font-semibold uppercase tracking-wider">Create Shipment Dispatch</h2>
              <select
                required
                value={shipOrderId}
                onChange={(e) => setShipOrderId(e.target.value)}
                className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
              >
                <option value="">Select Order to Ship...</option>
                {orders.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.orderNumber} ({o.customerName})
                  </option>
                ))}
              </select>
              <input
                type="text"
                required
                value={shipCarrier}
                onChange={(e) => setShipCarrier(e.target.value)}
                placeholder="Carrier"
                className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={shipTracking}
                onChange={(e) => setShipTracking(e.target.value)}
                placeholder="AWB / Tracking Number"
                className="w-full border border-[#D7CFC3] px-3 py-2 text-xs font-mono"
              />
              <input
                type="text"
                value={shipEstimate}
                onChange={(e) => setShipEstimate(e.target.value)}
                placeholder="Estimated Delivery"
                className="w-full border border-[#D7CFC3] px-3 py-2 text-xs"
              />
              <button
                type="submit"
                className="w-full py-2.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider cursor-pointer"
              >
                Dispatch &amp; Notify Customer
              </button>
            </form>

            <div className="lg:col-span-7 bg-white border border-[#E8E2D9] p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wider mb-4">
                Active Shipments ({shipments.length})
              </h2>
              {shipments.map((s) => (
                <div key={s.id} className="py-2.5 border-b border-[#E8E2D9] text-xs flex justify-between">
                  <span>
                    {s.carrier} · <span className="font-mono">{s.trackingNumber}</span>
                  </span>
                  <span className="uppercase">{s.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'finance' && (
          <div className="bg-white border border-[#E8E2D9] p-6 space-y-4">
            <h2 className="text-sm font-semibold uppercase tracking-wider">
              Finance &amp; Real Settled Revenue
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {(['INR', 'USD', 'EUR', 'GBP'] as const).map((curr) => (
                <div key={curr} className="p-4 border border-[#E8E2D9]">
                  <p className="text-xs text-[#7A746B]">{curr} Settled</p>
                  <p className="font-mono text-xl font-medium mt-1 tabular-nums">
                    {formatMoney(revenueByCurrency[curr] || 0, curr)}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="bg-white border border-[#E8E2D9] p-6 space-y-6">
            <div className="flex items-center justify-between border-b border-[#E8E2D9] pb-4">
              <div>
                <h2 className="text-sm font-semibold uppercase tracking-wider">
                  Global Commerce, Countries, Taxes &amp; SEO
                </h2>
                <p className="text-xs text-[#5C574F] mt-1">
                  Cash on Delivery is permanently locked off. Activate countries only after payment, shipping, and legal verification.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleSaveGlobalSettings()}
                className="px-5 py-2 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider cursor-pointer"
              >
                Save Global Settings
              </button>
            </div>

            <div className="space-y-2">
              {editableSettings.countries.map((c, idx) => (
                <div
                  key={c.code}
                  className="p-3 border border-[#E8E2D9] flex flex-wrap items-center justify-between gap-4 text-xs"
                >
                  <div>
                    <p className="font-medium">
                      {c.name} ({c.code}) · {c.currency} · {c.taxLabel}
                    </p>
                    <p className="text-[#7A746B]">{c.dutiesNotice}</p>
                  </div>
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={c.verifiedForLaunch}
                      onChange={(e) => {
                        const updated = [...editableSettings.countries];
                        updated[idx] = { ...c, verifiedForLaunch: e.target.checked };
                        setEditableSettings({ ...editableSettings, countries: updated });
                      }}
                    />
                    Verified for Launch
                  </label>
                </div>
              ))}
            </div>
          </div>
        )}

        {activeTab === 'security' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white border border-[#E8E2D9] p-6 space-y-4">
                <h2 className="text-sm font-semibold uppercase tracking-wider flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#8C6D46]" />
                  Super Admin Two-Factor Authentication (TOTP)
                </h2>
                <button
                  type="button"
                  onClick={() => void handleInitTotp()}
                  className="px-4 py-2 border border-[#141413] text-xs uppercase tracking-wider cursor-pointer"
                >
                  Generate TOTP Authenticator Secret
                </button>
                {totpSetup && (
                  <div className="p-3 bg-[#FAF8F5] border border-[#E8E2D9] text-xs space-y-2">
                    <p className="font-mono break-all">Secret: {totpSetup.secret}</p>
                    <form onSubmit={handleVerifyTotp} className="flex gap-2">
                      <input
                        type="text"
                        required
                        maxLength={6}
                        placeholder="6-digit code"
                        value={totpCodeInput}
                        onChange={(e) => setTotpCodeInput(e.target.value)}
                        className="border border-[#D7CFC3] px-3 py-1.5 font-mono text-xs w-36"
                      />
                      <button
                        type="submit"
                        className="px-4 py-1.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase cursor-pointer"
                      >
                        Verify 2FA
                      </button>
                    </form>
                  </div>
                )}
                {securityMsg && <p className="text-xs text-[#166534]">{securityMsg}</p>}
              </div>

              <div className="bg-white border border-[#E8E2D9] p-6 space-y-4">
                <h2 className="text-sm font-semibold uppercase tracking-wider">
                  Backup &amp; Disaster Recovery Export
                </h2>
                <p className="text-xs text-[#5C574F]">
                  Download an authenticated JSON snapshot of catalog, orders, payments, settings, and audit logs.
                </p>
                <button
                  type="button"
                  onClick={handleExportBackup}
                  className="px-4 py-2.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Export Complete Firestore Backup
                </button>
              </div>
            </div>

            <div className="bg-white border border-[#E8E2D9] p-6">
              <h2 className="text-sm font-semibold uppercase tracking-wider mb-4">
                Immutable Super Admin Audit Trail ({auditLogs.length})
              </h2>
              <div className="divide-y divide-[#E8E2D9] text-xs max-h-96 overflow-y-auto">
                {auditLogs.map((log) => (
                  <div key={log.id} className="py-2.5 flex flex-wrap justify-between gap-2">
                    <div>
                      <span className="font-mono font-medium">{log.action}</span>{' '}
                      <span className="text-[#5C574F]">— {log.summary}</span>
                    </div>
                    <span className="font-mono text-[#7A746B]">{log.actorEmail}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
