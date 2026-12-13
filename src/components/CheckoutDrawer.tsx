import React, { useMemo, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { AlertCircle, Lock, Minus, Plus, ShieldCheck, Trash2, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  assertOnlinePaymentOnly,
  calculateOrderTotals,
  convertFromInr,
  formatInrInCurrency,
  formatMoney,
} from '../lib/commerce';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  CartItem,
  CountryZoneConfig,
  Coupon,
  CurrencyCode,
  PaymentMethod,
  StoreSettings,
} from '../types/commerce';

interface CheckoutDrawerProps {
  open: boolean;
  onClose: () => void;
  items: CartItem[];
  onUpdateQty: (skuId: string, delta: number) => void;
  onRemoveItem: (skuId: string) => void;
  onClearBag: () => void;
  currency: CurrencyCode;
  countryCode: string;
  onChangeCountry: (code: string) => void;
  settings: StoreSettings;
}

export function CheckoutDrawer({
  open,
  onClose,
  items,
  onUpdateQty,
  onRemoveItem,
  onClearBag,
  currency,
  countryCode,
  onChangeCountry,
  settings,
}: CheckoutDrawerProps) {
  const { user, profile, emailVerified } = useAuth();
  const [step, setStep] = useState<'bag' | 'checkout' | 'result'>('bag');
  const [checkoutMode, setCheckoutMode] = useState<'registered' | 'guest'>(
    user ? 'registered' : 'guest'
  );
  const [customerEmail, setCustomerEmail] = useState(user?.email || '');
  const [fullName, setFullName] = useState(profile?.displayName || '');
  const [phone, setPhone] = useState(profile?.phone || '');
  const [line1, setAddrLine1] = useState(profile?.defaultAddress?.line1 || '');
  const [city, setCity] = useState(profile?.defaultAddress?.city || '');
  const [stateOrRegion, setStateOrRegion] = useState(profile?.defaultAddress?.stateOrRegion || '');
  const [postalCode, setPostalCode] = useState(profile?.defaultAddress?.postalCode || '');

  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);
  const [couponMessage, setCouponMessage] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>(
    countryCode === 'IN' && currency === 'INR' ? 'razorpay' : 'stripe'
  );
  const [submitting, setSubmitting] = useState(false);
  const [gatewayNotice, setGatewayNotice] = useState<{
    status: 'configuration_required' | 'error' | 'awaiting_payment';
    title: string;
    message: string;
    orderNumber?: string;
    guestToken?: string;
    missingEnv?: string[];
  } | null>(null);

  const selectedCountry: CountryZoneConfig =
    settings.countries.find((c) => c.code === countryCode) || settings.countries[0];

  const subtotalInr = useMemo(
    () => items.reduce((sum, item) => sum + item.unitPriceInr * item.quantity, 0),
    [items]
  );

  const discountInr = useMemo(() => {
    if (!appliedCoupon) return 0;
    if (subtotalInr < appliedCoupon.minOrderInr) return 0;
    if (appliedCoupon.discountType === 'percentage') {
      return Math.round((subtotalInr * appliedCoupon.value) / 100);
    }
    return Math.min(subtotalInr, appliedCoupon.value);
  }, [appliedCoupon, subtotalInr]);

  const totals = calculateOrderTotals({
    subtotalInr,
    discountInr,
    country: selectedCountry,
    currency,
    currencies: settings.currencies,
  });

  if (!open) return null;

  const handleApplyCoupon = async () => {
    setCouponMessage('');
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    try {
      const snap = await getDoc(doc(db, 'coupons', code));
      if (!snap.exists()) {
        setCouponMessage('Coupon code not found.');
        return;
      }
      const coupon = snap.data() as Coupon;
      if (!coupon.active || coupon.usedCount >= coupon.maxUses) {
        setCouponMessage('This coupon is no longer active.');
        return;
      }
      if (subtotalInr < coupon.minOrderInr) {
        setCouponMessage(
          `Minimum order of ${formatInrInCurrency(coupon.minOrderInr, currency, settings.currencies)} required.`
        );
        return;
      }
      setAppliedCoupon(coupon);
      setCouponMessage(`Applied ${coupon.code}.`);
    } catch {
      setCouponMessage('Unable to validate coupon.');
    }
  };

  const handleProceedPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setGatewayNotice(null);

    if (!selectedCountry.verifiedForLaunch) {
      setGatewayNotice({
        status: 'error',
        title: 'Country Compliance Pending',
        message: `Shipping and payment compliance for ${selectedCountry.name} is not yet verified.`,
      });
      return;
    }

    if (!selectedCountry.allowedGateways.includes(paymentMethod)) {
      setGatewayNotice({
        status: 'error',
        title: 'Gateway Unavailable for Country',
        message: `${paymentMethod.toUpperCase()} is not enabled for ${selectedCountry.name}.`,
      });
      return;
    }

    try {
      assertOnlinePaymentOnly(paymentMethod);
    } catch (err) {
      setGatewayNotice({
        status: 'error',
        title: 'Online Payments Only',
        message: (err as Error).message,
      });
      return;
    }

    if (checkoutMode === 'registered' && (!user || !emailVerified)) {
      setGatewayNotice({
        status: 'error',
        title: 'Verified Account Required',
        message: 'Verify your email address or switch to Guest Checkout.',
      });
      return;
    }

    setSubmitting(true);
    const idempotencyKey = `sev_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const orderNumber = `SEV-${Date.now().toString(36).toUpperCase()}`;

    try {
      let guestToken: string | undefined;

      if (checkoutMode === 'registered' && user) {
        const orderPayload = {
          id: orderId,
          orderNumber,
          userId: user.uid,
          customerEmail: (user.email || customerEmail).trim(),
          customerName: fullName.trim() || user.displayName || 'SEVRANE Client',
          isGuest: false,
          items: items.map((i) => ({
            productId: i.productId,
            skuId: i.skuId,
            name: i.name,
            variantLabel: i.variantLabel,
            quantity: i.quantity,
            unitPriceInr: i.unitPriceInr,
            unitPriceDisplay: convertFromInr(i.unitPriceInr, currency, settings.currencies),
            image: i.image,
          })),
          currency,
          subtotal: totals.subtotal,
          taxAmount: totals.taxAmount,
          shippingAmount: totals.shippingAmount,
          discountAmount: totals.discountAmount,
          totalAmount: totals.totalAmount,
          ...(appliedCoupon ? { couponCode: appliedCoupon.code } : {}),
          shippingAddress: {
            fullName: fullName.trim(),
            phone: phone.trim(),
            line1: line1.trim(),
            city: city.trim(),
            stateOrRegion: stateOrRegion.trim(),
            postalCode: postalCode.trim(),
            countryCode: selectedCountry.code,
          },
          paymentMethod,
          paymentStatus: 'pending_verification',
          fulfilmentStatus: 'new',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        try {
          await setDoc(doc(db, 'orders', orderId), orderPayload);
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
        }
      } else {
        const guestRes = await fetch('/api/guest/checkout-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: customerEmail.trim(),
            fullName: fullName.trim(),
            countryCode: selectedCountry.code,
            paymentMethod,
            totalAmount: totals.totalAmount,
            currency,
            items,
          }),
        });
        const guestData = await guestRes.json();
        if (!guestRes.ok) {
          setGatewayNotice({
            status: 'error',
            title: 'Guest Checkout Validation Failed',
            message: guestData.message || 'Unable to start guest checkout.',
          });
          setStep('result');
          return;
        }
        guestToken = guestData.guestToken;
      }

      if (paymentMethod === 'razorpay') {
        const res = await fetch('/api/payments/razorpay/create-order', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId,
            amountInr: totals.totalInr,
            currency: 'INR',
            paymentMethod: 'razorpay',
            idempotencyKey,
            receipt: orderNumber,
          }),
        });
        const data = await res.json();
        if (res.status === 503 && data.error === 'CONFIGURATION_REQUIRED') {
          setGatewayNotice({
            status: 'configuration_required',
            title: 'Razorpay Gateway Configuration Required',
            message: data.message,
            missingEnv: data.missingEnv,
            orderNumber,
            guestToken,
          });
          setStep('result');
          return;
        }
        if (!res.ok) {
          setGatewayNotice({
            status: 'error',
            title: 'Razorpay Initialization Error',
            message: data.message || 'Unable to initialize Razorpay payment.',
          });
          setStep('result');
          return;
        }
        setGatewayNotice({
          status: 'awaiting_payment',
          title: 'Razorpay Payment Session Created',
          message: `Razorpay Order ${data.razorpayOrderId} initialized. Complete verification via Razorpay webhook/signature before dispatch.`,
          orderNumber,
          guestToken,
        });
        onClearBag();
        setStep('result');
      } else {
        const multiplier = currency === 'INR' ? 100 : 100;
        const res = await fetch('/api/payments/stripe/create-checkout', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderId,
            currency,
            customerEmail: customerEmail.trim() || user?.email,
            paymentMethod: 'stripe',
            idempotencyKey,
            items: [
              {
                name: `SEVRANE Order ${orderNumber}`,
                quantity: 1,
                unitAmountMinor: Math.round(totals.totalAmount * multiplier),
              },
            ],
          }),
        });
        const data = await res.json();
        if (res.status === 503 && data.error === 'CONFIGURATION_REQUIRED') {
          setGatewayNotice({
            status: 'configuration_required',
            title: 'Stripe Gateway Configuration Required',
            message: data.message,
            missingEnv: data.missingEnv,
            orderNumber,
            guestToken,
          });
          setStep('result');
          return;
        }
        if (!res.ok) {
          setGatewayNotice({
            status: 'error',
            title: 'Stripe Initialization Error',
            message: data.message || 'Unable to initialize Stripe checkout.',
          });
          setStep('result');
          return;
        }
        if (data.url) {
          onClearBag();
          setGatewayNotice({
            status: 'awaiting_payment',
            title: 'Stripe Checkout Session Ready',
            message: `Session ${data.sessionId} created. Orders are confirmed strictly upon server webhook/session verification.`,
            orderNumber,
            guestToken,
          });
          setStep('result');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex justify-end">
      <div className="bg-[#FAF8F5] border-l border-[#E8E2D9] w-full max-w-lg h-full flex flex-col justify-between overflow-y-auto">
        <div className="p-6 border-b border-[#E8E2D9] flex items-center justify-between sticky top-0 bg-[#FAF8F5] z-10">
          <div>
            <p className="text-[11px] uppercase tracking-[0.2em] text-[#8C6D46]">SEVRANE</p>
            <h2 className="font-display text-2xl font-medium">
              {step === 'bag' ? 'Shopping Bag' : step === 'checkout' ? 'Secure Checkout' : 'Payment Status'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shopping bag"
            className="p-2 text-[#5C574F] hover:text-[#141413] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-6 flex-1 space-y-6">
          {step === 'bag' && (
            <>
              {items.length === 0 ? (
                <div className="py-16 text-center text-sm text-[#5C574F]">
                  Your SEVRANE bag is empty. Select a published extrait from the collection to begin.
                </div>
              ) : (
                <div className="space-y-4">
                  {items.map((item) => (
                    <div
                      key={item.skuId}
                      className="bg-white border border-[#E8E2D9] p-4 flex gap-4 items-center"
                    >
                      <img
                        src={item.image}
                        alt={item.name}
                        referrerPolicy="no-referrer"
                        className="w-16 h-16 object-cover bg-[#F2EDE4]"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="font-display text-lg font-medium truncate">{item.name}</p>
                        <p className="text-xs text-[#7A746B]">{item.variantLabel}</p>
                        <p className="font-mono text-xs mt-1 tabular-nums">
                          {formatInrInCurrency(
                            item.unitPriceInr * item.quantity,
                            currency,
                            settings.currencies
                          )}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.skuId, -1)}
                          className="w-7 h-7 border border-[#D7CFC3] flex items-center justify-center cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="font-mono text-xs w-6 text-center tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQty(item.skuId, 1)}
                          className="w-7 h-7 border border-[#D7CFC3] flex items-center justify-center cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label="Remove item"
                          onClick={() => onRemoveItem(item.skuId)}
                          className="ml-1 p-1.5 text-[#7A746B] hover:text-[#991B1B] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Coupon */}
                  <div className="flex gap-2 pt-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value)}
                      placeholder="Privilege / Coupon Code"
                      className="flex-1 bg-white border border-[#D7CFC3] px-3 py-2 text-xs font-mono uppercase"
                    />
                    <button
                      type="button"
                      onClick={() => void handleApplyCoupon()}
                      className="px-4 py-2 border border-[#141413] text-xs uppercase tracking-wider hover:bg-[#141413] hover:text-white cursor-pointer"
                    >
                      Apply
                    </button>
                  </div>
                  {couponMessage && <p className="text-xs text-[#5C574F]">{couponMessage}</p>}
                </div>
              )}
            </>
          )}

          {step === 'checkout' && (
            <form id="sevrane-checkout-form" onSubmit={handleProceedPayment} className="space-y-5">
              {/* Checkout Mode */}
              <div className="flex gap-2 p-1 bg-[#EDE7DD]">
                <button
                  type="button"
                  onClick={() => setCheckoutMode('registered')}
                  className={`flex-1 py-2 text-xs font-medium cursor-pointer ${
                    checkoutMode === 'registered'
                      ? 'bg-white text-[#141413]'
                      : 'text-[#5C574F]'
                  }`}
                >
                  Registered Account
                </button>
                <button
                  type="button"
                  onClick={() => setCheckoutMode('guest')}
                  className={`flex-1 py-2 text-xs font-medium cursor-pointer ${
                    checkoutMode === 'guest' ? 'bg-white text-[#141413]' : 'text-[#5C574F]'
                  }`}
                >
                  Guest Checkout
                </button>
              </div>

              <div>
                <label className="block text-xs uppercase tracking-wider text-[#5C574F] mb-1">
                  Destination Country
                </label>
                <select
                  value={countryCode}
                  onChange={(e) => onChangeCountry(e.target.value)}
                  className="w-full bg-white border border-[#D7CFC3] px-3 py-2.5 text-sm"
                >
                  {settings.countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name} {c.verifiedForLaunch ? '' : '(Compliance Pending — Unavailable)'}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-[#5C574F] mt-1">
                  {selectedCountry.shippingZone} · Est. {selectedCountry.deliveryEstimate}
                </p>
                <p className="text-[11px] text-[#7A746B] mt-0.5">{selectedCountry.dutiesNotice}</p>
              </div>

              <div className="grid grid-cols-1 gap-3">
                <input
                  type="email"
                  required
                  placeholder="Email for Order & Courier Updates"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  className="bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Recipient Full Name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                  />
                  <input
                    type="tel"
                    required
                    placeholder="Phone"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                  />
                </div>
                <input
                  type="text"
                  required
                  placeholder="Street Address & Suite"
                  value={line1}
                  onChange={(e) => setAddrLine1(e.target.value)}
                  className="bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                />
                <div className="grid grid-cols-3 gap-2">
                  <input
                    type="text"
                    required
                    placeholder="City"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder="State / Region"
                    value={stateOrRegion}
                    onChange={(e) => setStateOrRegion(e.target.value)}
                    className="bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                  />
                  <input
                    type="text"
                    required
                    placeholder={selectedCountry.postalFormatHint}
                    value={postalCode}
                    onChange={(e) => setPostalCode(e.target.value)}
                    className="bg-white border border-[#D7CFC3] px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Online Payment Method Selector (COD Permanently Disabled) */}
              <div className="border-t border-[#E8E2D9] pt-4 space-y-2">
                <p className="text-xs uppercase tracking-wider text-[#5C574F] flex items-center gap-1.5">
                  <Lock className="w-3.5 h-3.5 text-[#8C6D46]" />
                  Online Payment Gateway (COD Permanently Disabled)
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={!selectedCountry.allowedGateways.includes('razorpay') || currency !== 'INR'}
                    onClick={() => setPaymentMethod('razorpay')}
                    className={`p-3 border text-left text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      paymentMethod === 'razorpay'
                        ? 'border-[#141413] bg-white'
                        : 'border-[#D7CFC3] bg-[#FAF8F5]'
                    }`}
                  >
                    <div className="font-medium text-[#141413]">Razorpay (INR)</div>
                    <div className="text-[11px] text-[#7A746B]">UPI, Cards, NetBanking</div>
                  </button>
                  <button
                    type="button"
                    disabled={!selectedCountry.allowedGateways.includes('stripe')}
                    onClick={() => setPaymentMethod('stripe')}
                    className={`p-3 border text-left text-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                      paymentMethod === 'stripe'
                        ? 'border-[#141413] bg-white'
                        : 'border-[#D7CFC3] bg-[#FAF8F5]'
                    }`}
                  >
                    <div className="font-medium text-[#141413]">Stripe Global</div>
                    <div className="text-[11px] text-[#7A746B]">International Cards ({currency})</div>
                  </button>
                </div>
              </div>
            </form>
          )}

          {step === 'result' && gatewayNotice && (
            <div className="space-y-4">
              <div
                className={`p-5 border ${
                  gatewayNotice.status === 'awaiting_payment'
                    ? 'bg-white border-[#8C6D46]'
                    : gatewayNotice.status === 'configuration_required'
                      ? 'bg-[#FFFBEB] border-[#D97706]/50'
                      : 'bg-[#FEF2F2] border-[#DC2626]/40'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {gatewayNotice.status === 'awaiting_payment' ? (
                    <ShieldCheck className="w-5 h-5 text-[#8C6D46] shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-5 h-5 text-[#92400E] shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-2 text-xs leading-relaxed">
                    <p className="text-sm font-medium text-[#141413]">{gatewayNotice.title}</p>
                    <p className="text-[#3F3B36]">{gatewayNotice.message}</p>
                    {gatewayNotice.missingEnv && (
                      <p className="font-mono text-[11px] text-[#92400E]">
                        Required Secrets: {gatewayNotice.missingEnv.join(', ')}
                      </p>
                    )}
                    {gatewayNotice.orderNumber && (
                      <p className="font-mono text-[11px] text-[#141413]">
                        Order Reference: {gatewayNotice.orderNumber}
                      </p>
                    )}
                    {gatewayNotice.guestToken && (
                      <div className="pt-2">
                        <p className="font-medium text-[#141413] mb-1">
                          Guest Tracking Token (Save for Delivery Tracking):
                        </p>
                        <textarea
                          readOnly
                          rows={3}
                          value={gatewayNotice.guestToken}
                          className="w-full bg-white border border-[#D7CFC3] p-2 font-mono text-[10px]"
                        />
                      </div>
                    )}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStep('bag')}
                className="w-full py-3 border border-[#141413] text-xs uppercase tracking-wider cursor-pointer"
              >
                Return to Bag
              </button>
            </div>
          )}
        </div>

        {/* Summary & Action Footer */}
        {items.length > 0 && step !== 'result' && (
          <div className="p-6 border-t border-[#E8E2D9] bg-white space-y-4 sticky bottom-0">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-[#5C574F]">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">{formatMoney(totals.subtotal, currency)}</span>
              </div>
              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-[#8C6D46]">
                  <span>Coupon Discount</span>
                  <span className="font-mono tabular-nums">
                    -{formatMoney(totals.discountAmount, currency)}
                  </span>
                </div>
              )}
              <div className="flex justify-between text-[#5C574F]">
                <span>Insured Courier ({selectedCountry.code})</span>
                <span className="font-mono tabular-nums">
                  {totals.shippingAmount === 0
                    ? 'Complimentary'
                    : formatMoney(totals.shippingAmount, currency)}
                </span>
              </div>
              <div className="flex justify-between text-[#5C574F]">
                <span>{selectedCountry.taxLabel}</span>
                <span className="font-mono tabular-nums">{formatMoney(totals.taxAmount, currency)}</span>
              </div>
              <div className="flex justify-between text-sm font-medium text-[#141413] border-t border-[#E8E2D9] pt-2">
                <span>Total Payable Online</span>
                <span className="font-mono tabular-nums">{formatMoney(totals.totalAmount, currency)}</span>
              </div>
            </div>

            {step === 'bag' ? (
              <button
                type="button"
                onClick={() => setStep('checkout')}
                className="w-full py-3.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-[0.16em] hover:bg-[#2C2B29] transition-colors cursor-pointer"
              >
                Proceed to Online Checkout
              </button>
            ) : (
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('bag')}
                  className="px-4 py-3.5 border border-[#D7CFC3] text-xs uppercase tracking-wider cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  form="sevrane-checkout-form"
                  disabled={submitting || !selectedCountry.verifiedForLaunch}
                  className="flex-1 py-3.5 bg-[#141413] text-[#FAF8F5] text-xs uppercase tracking-[0.16em] hover:bg-[#2C2B29] disabled:opacity-40 cursor-pointer"
                >
                  {submitting ? 'Initializing Gateway...' : `Pay ${formatMoney(totals.totalAmount, currency)}`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
