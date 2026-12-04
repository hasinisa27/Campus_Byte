import { useState, useEffect, useRef } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useCart } from '../context/CartContext';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import {
  User,
  Store,
  AlertCircle,
  CreditCard,
  Banknote,
  QrCode,
  Lock,
  Clock,
  RefreshCw,
  XCircle
} from 'lucide-react';

export const Checkout = () => {
  const { user, isAuthenticated, isStudent } = useAuth();
  const { items, canteenId, canteenName, total, clearCart } = useCart();
  const navigate = useNavigate();

  const [paymentMethod, setPaymentMethod] = useState('UPI'); // 'UPI', 'CASH', 'ONLINE'
  const [waitingInfo, setWaitingInfo] = useState(null);
  const [loadingWait, setLoadingWait] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [checkingPending, setCheckingPending] = useState(false);
  const [error, setError] = useState('');
  const [paymentNotice, setPaymentNotice] = useState(null); // { status: 'cancelled' | 'failed' | 'pending', message, razorpayOrderId }
  const inFlightRef = useRef(false);

  // Redirect if cart is empty
  useEffect(() => {
    if (!items || items.length === 0) {
      navigate('/cart', { replace: true });
    }
  }, [items, navigate]);

  // Fetch live waiting time from MySQL and listen for real-time queue updates
  useEffect(() => {
    if (canteenId) {
      fetchWaitEstimation();

      const socket = getSocket();
      socket.emit('join_canteen', { canteenId: Number(canteenId) });

      const handleQueueUpdate = (data) => {
        if (Number(data?.canteenId) === Number(canteenId)) {
          setWaitingInfo((prev) => ({
            ...prev,
            ordersAhead: data.ordersAhead !== undefined ? data.ordersAhead : prev?.ordersAhead,
            estimatedWaitMinutes: data.estimatedWaitMinutes !== undefined ? data.estimatedWaitMinutes : prev?.estimatedWaitMinutes
          }));
        }
      };

      socket.on('queue_updated', handleQueueUpdate);

      return () => {
        socket.off('queue_updated', handleQueueUpdate);
      };
    }
  }, [canteenId]);

  const fetchWaitEstimation = async () => {
    try {
      setLoadingWait(true);
      const res = await api.getWaitingEstimation(canteenId);
      if (res.success) {
        setWaitingInfo(res);
      }
    } catch (err) {
      console.warn('Could not load live wait time:', err);
    } finally {
      setLoadingWait(false);
    }
  };

  // Dynamically load Razorpay checkout script (deduplicated, cleans up failed tag on retry)
  const loadRazorpayScript = () => {
    return new Promise((resolve) => {
      if (window.Razorpay) {
        resolve(true);
        return;
      }
      const existingScript = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
      if (existingScript) {
        existingScript.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
        existingScript.addEventListener('error', () => {
          existingScript.remove();
          resolve(false);
        }, { once: true });
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.onload = () => resolve(Boolean(window.Razorpay));
      script.onerror = () => {
        script.remove();
        resolve(false);
      };
      document.body.appendChild(script);
    });
  };

  const handleSelectPaymentMethod = (method) => {
    setPaymentMethod(method);
    setError('');
    setPaymentNotice(null);
  };

  // Check pending Razorpay order status without creating a new charge
  const handleVerifyPendingStatus = async (razorpayOrderId) => {
    if (!razorpayOrderId || checkingPending) return;
    setCheckingPending(true);
    setError('');
    try {
      const res = await api.checkRazorpayOrderStatus(razorpayOrderId);
      if (res.success && res.order?.orderId) {
        clearCart();
        navigate(`/receipt/${res.order.orderId}`, { replace: true });
        return;
      }
      if (res.payment_status === 'Pending') {
        setPaymentNotice({
          status: 'pending',
          razorpayOrderId,
          message: res.message || 'Payment is still awaiting confirmation from Razorpay.'
        });
      } else if (res.payment_status === 'Failed') {
        setPaymentNotice({
          status: 'failed',
          razorpayOrderId,
          message: res.message || 'Payment failed at Razorpay. No order was placed.'
        });
      } else {
        setPaymentNotice({
          status: 'cancelled',
          razorpayOrderId,
          message: res.message || 'No captured payment found. You can safely retry payment.'
        });
      }
    } catch (checkErr) {
      setError(checkErr.message || 'Could not verify pending payment status.');
    } finally {
      setCheckingPending(false);
    }
  };

  // Handle Order Placement
  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (inFlightRef.current || submitting) return;
    setError('');
    setPaymentNotice(null);

    if (!isAuthenticated || !isStudent) {
      navigate('/login', { state: { from: { pathname: '/checkout' } } });
      return;
    }

    inFlightRef.current = true;
    setSubmitting(true);

    try {
      if (paymentMethod === 'CASH') {
        const res = await api.placeOrder({
          canteen_id: canteenId,
          items: items.map((item) => ({ food_id: item.food_id, quantity: item.quantity })),
          payment_method: 'CASH'
        });
        if (res.success && res.order) {
          clearCart();
          navigate(`/receipt/${res.order.orderId}`, { replace: true });
        }
      } else {
        const orderInit = await api.createRazorpayOrder({
          canteen_id: canteenId,
          payment_method: paymentMethod,
          items: items.map((item) => ({ food_id: item.food_id, quantity: item.quantity }))
        });

        // Recover already-captured payment for this cart without creating a duplicate charge
        if (orderInit.already_paid && orderInit.order?.orderId) {
          clearCart();
          navigate(`/receipt/${orderInit.order.orderId}`, { replace: true });
          return;
        }

        if (!orderInit.success || !orderInit.razorpay_order_id) {
          throw new Error('Razorpay could not create a payment order. No token was generated.');
        }

        const scriptLoaded = await loadRazorpayScript();
        if (!scriptLoaded || !window.Razorpay) {
          throw new Error('Razorpay Checkout could not load. No payment was confirmed and no token was generated. Please try again.');
        }

        const activeOrderId = orderInit.razorpay_order_id;
        let paymentOutcomeHandled = false;

        const options = {
          key: orderInit.key_id,
          amount: orderInit.amount_in_paise,
          currency: 'INR',
          name: 'CampusBite College Canteen',
          description: `Order payment for ${canteenName}`,
          order_id: activeOrderId,
          prefill: { name: user.name, email: user.email, contact: user.phone },
          theme: { color: '#ea580c' },
          ...(paymentMethod === 'UPI' ? {
            config: {
              display: {
                blocks: { upi: { name: 'Pay using UPI', instruments: [{ method: 'upi' }] } },
                sequence: ['block.upi'],
                preferences: { show_default_blocks: false }
              }
            }
          } : {}),
          handler: async (response) => {
            paymentOutcomeHandled = true;
            try {
              const verifyRes = await api.verifyRazorpayPayment({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature
              });
              if (!verifyRes.success || !verifyRes.order) {
                throw new Error('Payment is not yet confirmed by Razorpay.');
              }
              clearCart();
              navigate(`/receipt/${verifyRes.order.orderId}`, { replace: true });
            } catch (verifyError) {
              const pStatus = verifyError.data?.payment_status;
              if (pStatus === 'Pending') {
                setPaymentNotice({
                  status: 'pending',
                  razorpayOrderId: activeOrderId,
                  message: verifyError.message
                });
              } else {
                setPaymentNotice({
                  status: 'failed',
                  razorpayOrderId: activeOrderId,
                  message: verifyError.message || 'Payment verification failed. No token has been generated.'
                });
              }
              inFlightRef.current = false;
              setSubmitting(false);
            }
          },
          modal: {
            ondismiss: async () => {
              if (paymentOutcomeHandled) return;
              paymentOutcomeHandled = true;
              try {
                const cancelRes = await api.updateRazorpayAttemptStatus({
                  razorpay_order_id: activeOrderId,
                  status: 'Cancelled',
                  reason: 'Checkout modal dismissed by user'
                });
                if (cancelRes.already_paid && cancelRes.order?.orderId) {
                  clearCart();
                  navigate(`/receipt/${cancelRes.order.orderId}`, { replace: true });
                  return;
                }
                setPaymentNotice({
                  status: 'cancelled',
                  razorpayOrderId: activeOrderId,
                  message: cancelRes.message || 'Payment was cancelled. No charge was completed and no token was generated.'
                });
              } catch {
                setPaymentNotice({
                  status: 'cancelled',
                  razorpayOrderId: activeOrderId,
                  message: 'Payment window was closed before completion. No token was generated.'
                });
              } finally {
                inFlightRef.current = false;
                setSubmitting(false);
              }
            }
          }
        };
        const checkout = new window.Razorpay(options);
        checkout.on('payment.failed', async (event) => {
          if (paymentOutcomeHandled) return;
          paymentOutcomeHandled = true;
          const failDesc = event.error?.description || 'Razorpay did not confirm this payment. No token has been generated.';
          try {
            await api.updateRazorpayAttemptStatus({
              razorpay_order_id: activeOrderId,
              status: 'Failed',
              reason: failDesc
            });
          } catch {
            // Keep showing failure notice even if status logging fails
          }
          setPaymentNotice({
            status: 'failed',
            razorpayOrderId: activeOrderId,
            message: failDesc
          });
          inFlightRef.current = false;
          setSubmitting(false);
        });
        checkout.open();
      }
    } catch (err) {
      console.error('Order placement failed:', err);
      if (err.data?.payment_status === 'Pending' && err.data?.razorpay_order_id) {
        setPaymentNotice({
          status: 'pending',
          razorpayOrderId: err.data.razorpay_order_id,
          message: err.message
        });
      } else {
        setError(err.message || 'Failed to place order. Please try again.');
      }
      inFlightRef.current = false;
      setSubmitting(false);
    }
  };

  const formattedCollectionTime = waitingInfo?.expectedCollectionTime
    ? new Date(waitingInfo.expectedCollectionTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'In ~15 mins';

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Page Title */}
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
            Phase 3 • Complete Checkout
          </span>
          <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight mt-0.5">
            Order Review & Payment
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Review your student details, ordered items, and select payment method to generate your unique token.
          </p>
        </div>

        {error && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-start space-x-3">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-600" />
            <span>{error}</span>
          </div>
        )}

        {paymentNotice && (
          <div
            className={`p-4 rounded-2xl border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              paymentNotice.status === 'pending'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : paymentNotice.status === 'cancelled'
                ? 'bg-slate-100 border-slate-300 text-slate-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-start space-x-3">
              {paymentNotice.status === 'pending' ? (
                <Clock className="w-5 h-5 flex-shrink-0 mt-0.5 text-amber-600" />
              ) : paymentNotice.status === 'cancelled' ? (
                <XCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-slate-600" />
              ) : (
                <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-600" />
              )}
              <div>
                <div className="font-bold">
                  {paymentNotice.status === 'pending'
                    ? 'Payment Pending Gateway Confirmation'
                    : paymentNotice.status === 'cancelled'
                    ? 'Payment Cancelled'
                    : 'Payment Failed'}
                </div>
                <p className="mt-0.5">{paymentNotice.message}</p>
              </div>
            </div>

            {paymentNotice.razorpayOrderId && paymentNotice.status === 'pending' && (
              <button
                type="button"
                onClick={() => handleVerifyPendingStatus(paymentNotice.razorpayOrderId)}
                disabled={checkingPending}
                className="inline-flex items-center space-x-1.5 px-3.5 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs whitespace-nowrap disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingPending ? 'animate-spin' : ''}`} />
                <span>{checkingPending ? 'Checking...' : 'Verify Pending Payment'}</span>
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Left Column: Student Details, Items & Live Queue Wait */}
          <div className="lg:col-span-2 space-y-6">
            {/* 1. Student Details Card */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900 flex items-center space-x-2">
                  <User className="w-4 h-4 text-orange-600" />
                  <span>Student Information</span>
                </h2>
                <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                  Verified Student
                </span>
              </div>

              {isAuthenticated && user ? (
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="text-slate-400 block font-medium">NAME</span>
                    <span className="font-bold text-slate-900 text-sm">{user.name}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">USN</span>
                    <span className="font-bold font-mono text-orange-600 text-sm">{user.usn}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">EMAIL</span>
                    <span className="text-slate-700">{user.email}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block font-medium">PHONE</span>
                    <span className="text-slate-700">{user.phone}</span>
                  </div>
                </div>
              ) : (
                <div className="text-center py-4 text-xs text-slate-500">
                  <span>Please </span>
                  <Link to="/login" className="font-bold text-orange-600 underline">
                    sign in
                  </Link>
                  <span> to complete checkout with your institutional USN.</span>
                </div>
              )}
            </div>

            {/* 2. Canteen & Live Waiting Time Card */}
            <div className="bg-gradient-to-br from-orange-500 to-amber-600 text-white p-6 rounded-3xl shadow-md space-y-4">
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-orange-100">
                  <Store className="w-4 h-4" />
                  <span>Selected Canteen #{canteenId}</span>
                </div>
                <span className="bg-white/20 backdrop-blur-md px-3 py-1 rounded-full text-xs font-bold">
                  Live Queue Sync
                </span>
              </div>

              <h2 className="text-2xl font-black">{canteenName}</h2>

              <div className="grid grid-cols-3 gap-3 pt-2 border-t border-white/20 text-xs">
                <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl">
                  <span className="text-[10px] text-orange-100 uppercase tracking-wider block font-bold">
                    Orders Ahead
                  </span>
                  <span className="text-lg font-black mt-0.5 block">
                    {loadingWait ? '...' : `${waitingInfo?.ordersAhead || 0} in queue`}
                  </span>
                </div>

                <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl">
                  <span className="text-[10px] text-orange-100 uppercase tracking-wider block font-bold">
                    Est. Wait Time
                  </span>
                  <span className="text-lg font-black mt-0.5 block">
                    {loadingWait ? '...' : `~${waitingInfo?.estimatedWaitMinutes || 15} mins`}
                  </span>
                </div>

                <div className="bg-white/10 backdrop-blur-md p-3 rounded-2xl">
                  <span className="text-[10px] text-orange-100 uppercase tracking-wider block font-bold">
                    Collection By
                  </span>
                  <span className="text-lg font-black mt-0.5 block">
                    {loadingWait ? '...' : formattedCollectionTime}
                  </span>
                </div>
              </div>
            </div>

            {/* 3. Ordered Food Items Card */}
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-4">
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <h2 className="text-sm font-bold uppercase tracking-wider text-slate-900">
                  Food Items Breakdown ({items.length})
                </h2>
                <Link to="/cart" className="text-xs font-semibold text-orange-600 hover:underline">
                  Edit Items
                </Link>
              </div>

              <div className="divide-y divide-slate-100 space-y-1">
                {items.map((item) => (
                  <div key={item.food_id} className="pt-3 flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-3">
                      <span className="w-6 h-6 rounded-lg bg-orange-100 text-orange-700 flex items-center justify-center font-bold text-xs">
                        {item.quantity}x
                      </span>
                      <div>
                        <span className="font-bold text-slate-900 text-sm block">
                          {item.food_name}
                        </span>
                        <span className="text-slate-400">₹{item.price.toFixed(2)} each</span>
                      </div>
                    </div>
                    <span className="font-mono font-bold text-slate-900 text-sm">
                      ₹{(item.price * item.quantity).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Payment Options & Place Order */}
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-xs space-y-6">
              <h2 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3">
                Payment Options
              </h2>

              <div className="space-y-3">
                {/* 1. UPI Payment Option */}
                <label
                  onClick={() => handleSelectPaymentMethod('UPI')}
                  className={`p-4 rounded-2xl border cursor-pointer flex items-start space-x-3 transition ${
                    paymentMethod === 'UPI'
                      ? 'border-orange-500 bg-orange-50/50 ring-2 ring-orange-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === 'UPI'}
                    onChange={() => handleSelectPaymentMethod('UPI')}
                    className="mt-1 text-orange-600 focus:ring-orange-500"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <QrCode className="w-4 h-4 text-orange-600" />
                      <span className="text-xs font-bold text-slate-900">UPI via Razorpay (verified)</span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-normal">
                      Pay using UPI in the secure Razorpay Checkout window.
                    </p>
                  </div>
                </label>

                {paymentMethod === 'UPI' && (
                  <p className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200 text-xs text-slate-600">
                    Complete UPI payment in Razorpay Checkout. A typed reference number cannot confirm payment or generate a token.
                  </p>
                )}

                {/* 2. Cash at Counter Option */}
                <label
                  onClick={() => handleSelectPaymentMethod('CASH')}
                  className={`p-4 rounded-2xl border cursor-pointer flex items-start space-x-3 transition ${
                    paymentMethod === 'CASH'
                      ? 'border-orange-500 bg-orange-50/50 ring-2 ring-orange-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === 'CASH'}
                    onChange={() => handleSelectPaymentMethod('CASH')}
                    className="mt-1 text-orange-600 focus:ring-orange-500"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <Banknote className="w-4 h-4 text-emerald-600" />
                      <span className="text-xs font-bold text-slate-900">Cash at Counter</span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-normal">
                      Reserve token now; pay in cash when collecting food
                    </p>
                  </div>
                </label>

                {/* 3. Razorpay Test Mode Option */}
                <label
                  onClick={() => handleSelectPaymentMethod('ONLINE')}
                  className={`p-4 rounded-2xl border cursor-pointer flex items-start space-x-3 transition ${
                    paymentMethod === 'ONLINE'
                      ? 'border-orange-500 bg-orange-50/50 ring-2 ring-orange-500/20'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="payment"
                    checked={paymentMethod === 'ONLINE'}
                    onChange={() => handleSelectPaymentMethod('ONLINE')}
                    className="mt-1 text-orange-600 focus:ring-orange-500"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center space-x-2">
                      <CreditCard className="w-4 h-4 text-blue-600" />
                      <span className="text-xs font-bold text-slate-900">Razorpay Test Mode</span>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-normal">
                      Verified cards, netbanking, and online gateway simulator
                    </p>
                  </div>
                </label>
              </div>

              {/* Price Calculation */}
              <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span className="font-mono font-bold text-slate-900">₹{total.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>Platform Token Fee</span>
                  <span className="font-mono text-emerald-600 font-bold">₹0.00</span>
                </div>
                <div className="pt-2 border-t border-slate-200 flex justify-between text-base font-extrabold text-slate-900">
                  <span>Payable Amount</span>
                  <span className="text-orange-600 font-mono">₹{total.toFixed(2)}</span>
                </div>
              </div>

              {/* Action Button */}
              <button
                type="button"
                disabled={submitting}
                onClick={handlePlaceOrder}
                className="w-full py-4 px-4 rounded-2xl bg-orange-600 hover:bg-orange-700 text-white font-extrabold text-sm shadow-lg shadow-orange-600/30 transition hover:shadow flex items-center justify-center space-x-2 disabled:opacity-50"
              >
                {submitting ? (
                  <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>
                      {paymentMethod === 'ONLINE'
                        ? `Pay with Razorpay • ₹${total.toFixed(2)}`
                        : paymentMethod === 'CASH'
                        ? 'Confirm Cash Order & Generate Token'
                        : `Pay by UPI • ₹${total.toFixed(2)}`}
                    </span>
                  </>
                )}
              </button>

              <div className="text-[10px] text-slate-400 text-center leading-tight">
                Unique daily token will be locked and assigned via MySQL transaction.
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
