import React, { useState } from 'react';
import { collection, getDocs, limit, query, where } from 'firebase/firestore';
import { PackageCheck, Search, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { formatMoney, generateInvoiceHtml } from '../lib/commerce';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Order, ShipmentRecord } from '../types/commerce';

interface TrackOrderModalProps {
  open: boolean;
  onClose: () => void;
}

export function TrackOrderModal({ open, onClose }: TrackOrderModalProps) {
  const { user } = useAuth();
  const [orderInput, setOrderInput] = useState('');
  const [guestTokenInput, setGuestTokenInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [foundOrder, setFoundOrder] = useState<Order | null>(null);
  const [shipment, setShipment] = useState<ShipmentRecord | null>(null);
  const [guestVerifiedInfo, setGuestVerifiedInfo] = useState<Record<string, unknown> | null>(null);

  if (!open) return null;

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setFoundOrder(null);
    setShipment(null);
    setGuestVerifiedInfo(null);
    setLoading(true);

    try {
      if (guestTokenInput.trim()) {
        const res = await fetch('/api/guest/verify-token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ guestToken: guestTokenInput.trim() }),
        });
        const data = await res.json();
        if (!res.ok) {
          setError(data.message || 'Invalid tracking token.');
        } else {
          setGuestVerifiedInfo(data.session);
        }
        return;
      }

      if (!user) {
        setError('Please sign in to look up account orders by Order Number, or enter your signed Guest Tracking Token.');
        return;
      }

      const trimmed = orderInput.trim().toUpperCase();
      if (!trimmed) {
        setError('Enter your SEVRANE Order Number.');
        return;
      }

      const ordersRef = collection(db, 'orders');
      const q = query(
        ordersRef,
        where('userId', '==', user.uid),
        where('orderNumber', '==', trimmed),
        limit(1)
      );
      const snap = await getDocs(q);
      if (snap.empty) {
        setError(`No order matching ${trimmed} was found under your account.`);
        return;
      }

      const orderDoc = snap.docs[0].data() as Order;
      setFoundOrder(orderDoc);

      const shipQ = query(
        collection(db, 'shipments'),
        where('userId', '==', user.uid),
        where('orderId', '==', orderDoc.id),
        limit(1)
      );
      const shipSnap = await getDocs(shipQ);
      if (!shipSnap.empty) {
        setShipment(shipSnap.docs[0].data() as ShipmentRecord);
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('permission')) {
        handleFirestoreError(err, OperationType.LIST, 'orders');
      }
      setError(err instanceof Error ? err.message : 'Unable to look up order.');
    } finally {
      setLoading(false);
    }
  };

  const handleDownloadInvoice = () => {
    if (!foundOrder) return;
    const html = generateInvoiceHtml(foundOrder);
    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${foundOrder.invoiceNumber || foundOrder.orderNumber}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-[#FAF8F5] border border-[#E8E2D9] max-w-xl w-full p-8 relative">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close order tracker"
          className="absolute top-4 right-4 p-2 text-[#5C574F] hover:text-[#141413] cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        <p className="text-xs uppercase tracking-[0.2em] text-[#8C6D46] mb-1">Concierge Dispatch</p>
        <h2 className="font-display text-3xl font-medium text-[#141413] mb-4">
          Track Delivery &amp; Order Status
        </h2>

        <form onSubmit={handleLookup} className="space-y-4 mb-6">
          <div>
            <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1.5">
              Registered Customer Order Number
            </label>
            <input
              type="text"
              value={orderInput}
              onChange={(e) => setOrderInput(e.target.value)}
              placeholder="e.g. SEV-179691..."
              className="w-full bg-white border border-[#D7CFC3] px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:border-[#141413]"
            />
          </div>

          <div>
            <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1.5">
              Or Guest Checkout Signed Tracking Token
            </label>
            <input
              type="text"
              value={guestTokenInput}
              onChange={(e) => setGuestTokenInput(e.target.value)}
              placeholder="Paste signed guest token issued at checkout"
              className="w-full bg-white border border-[#D7CFC3] px-3.5 py-2.5 text-xs font-mono focus:outline-none focus:border-[#141413]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-[0.16em] hover:bg-[#2C2B29] transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Search className="w-4 h-4" />
            {loading ? 'Verifying...' : 'Locate Order'}
          </button>
        </form>

        {error && (
          <div className="p-3.5 border border-[#B91C1C]/30 bg-[#FEF2F2] text-xs text-[#991B1B] mb-4">
            {error}
          </div>
        )}

        {foundOrder && (
          <div className="border border-[#E8E2D9] bg-white p-5 space-y-3 text-sm">
            <div className="flex items-center justify-between border-b border-[#E8E2D9] pb-3">
              <div>
                <p className="font-mono font-medium text-[#141413]">{foundOrder.orderNumber}</p>
                <p className="text-xs text-[#7A746B]">
                  Payment: {foundOrder.paymentStatus.replace(/_/g, ' ')} · Fulfilment:{' '}
                  {foundOrder.fulfilmentStatus.replace(/_/g, ' ')}
                </p>
              </div>
              <span className="font-mono font-medium tabular-nums">
                {formatMoney(foundOrder.totalAmount, foundOrder.currency)}
              </span>
            </div>

            {shipment ? (
              <div className="bg-[#FAF8F5] p-3 border border-[#E8E2D9] text-xs space-y-1">
                <p className="font-medium text-[#141413] flex items-center gap-1.5">
                  <PackageCheck className="w-4 h-4 text-[#8C6D46]" />
                  Carrier: {shipment.carrier} · Status: {shipment.status.replace(/_/g, ' ')}
                </p>
                <p className="font-mono text-[#5C574F]">Tracking: {shipment.trackingNumber}</p>
                {shipment.estimatedDelivery && (
                  <p className="text-[#5C574F]">Estimated Arrival: {shipment.estimatedDelivery}</p>
                )}
              </div>
            ) : (
              <p className="text-xs text-[#5C574F]">
                Shipment tracking will appear here once dispatched from the Atelier Vault.
              </p>
            )}

            <button
              type="button"
              onClick={handleDownloadInvoice}
              className="px-4 py-2 border border-[#141413] text-xs uppercase tracking-wider hover:bg-[#141413] hover:text-white transition-colors cursor-pointer"
            >
              Download Tax Invoice
            </button>
          </div>
        )}

        {guestVerifiedInfo && (
          <div className="border border-[#E8E2D9] bg-white p-5 space-y-2 text-xs">
            <p className="font-medium text-[#141413]">Verified Guest Order Reference</p>
            <p className="font-mono">Order: {String(guestVerifiedInfo.orderNumber || '')}</p>
            <p>Email: {String(guestVerifiedInfo.email || '')}</p>
            <p className="font-mono">
              Total: {String(guestVerifiedInfo.currency || '')}{' '}
              {String(guestVerifiedInfo.totalAmount || '')}
            </p>
            <p className="text-[#5C574F]">
              Contact concierge@sevrane.com with your Order Number for real-time courier assistance.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
