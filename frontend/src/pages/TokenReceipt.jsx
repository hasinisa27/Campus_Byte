import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import {
  CheckCircle2,
  Printer,
  Download,
  ArrowLeft,
  BellRing,
  ChefHat,
  PackageCheck,
  AlertTriangle,
  Radio,
  Clock,
  Sparkles
} from 'lucide-react';

export const TokenReceipt = () => {
  const { orderId } = useParams();
  const [receipt, setReceipt] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [socketConnected, setSocketConnected] = useState(false);
  const [readyNotification, setReadyNotification] = useState(false);

  useEffect(() => {
    if (!orderId) return;

    fetchReceipt();

    // Live Socket.IO Tracking
    const socket = getSocket();

    const onConnect = () => {
      setSocketConnected(true);
      socket.emit('join_order', { orderId: Number(orderId) });
    };

    if (socket.connected) {
      onConnect();
    } else {
      socket.on('connect', onConnect);
    }

    const handleStatusUpdate = (data) => {
      if (Number(data.orderId) === Number(orderId)) {
        setReceipt((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            order_status: data.order_status,
            payment_status: data.payment_status || prev.payment_status,
            estimated_ready_time: data.estimated_ready_time || prev.estimated_ready_time
          };
        });

        if (data.order_status === 'Ready for Pickup') {
          setReadyNotification(true);
        }
      }
    };

    socket.on('order_status_updated', handleStatusUpdate);

    return () => {
      socket.off('connect', onConnect);
      socket.off('order_status_updated', handleStatusUpdate);
    };
  }, [orderId]);

  const fetchReceipt = async () => {
    try {
      setLoading(true);
      const res = await api.getOrderReceipt(orderId);
      if (res.success) {
        setReceipt(res.receipt);
        if (res.receipt.order_status === 'Ready for Pickup') {
          setReadyNotification(true);
        }
      }
    } catch (err) {
      setError(err.message || 'Failed to retrieve order receipt.');
    } finally {
      setLoading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = () => {
    if (!receipt) return;
    const content = `
========================================
    CAMPUSBITE - COLLEGE CANTEEN RECEIPT
========================================
TOKEN NUMBER: ${receipt.token_code}
ORDER ID:     #${receipt.order_id}
CANTEEN:      ${receipt.canteen_name}
DATE:         ${new Date(receipt.order_time).toLocaleString()}

STUDENT DETAILS:
Name:  ${receipt.student_name}
USN:   ${receipt.usn}
Phone: ${receipt.phone}

ORDERED ITEMS:
${receipt.items.map((i) => `- ${i.quantity}x ${i.food_name} @ Rs.${parseFloat(i.price).toFixed(2)} = Rs.${(i.quantity * i.price).toFixed(2)}`).join('\n')}

TOTAL AMOUNT:      Rs.${parseFloat(receipt.total_amount).toFixed(2)}
PAYMENT METHOD:    ${receipt.payment_method}
PAYMENT STATUS:    ${receipt.payment_status}
ORDER STATUS:      ${receipt.order_status}
TRANSACTION ID:    ${receipt.transaction_id || 'N/A'}

PREPARATION TIME:  ~${receipt.estimated_prep_minutes} minutes
EXPECTED PICKUP:   ${receipt.estimated_ready_time ? new Date(receipt.estimated_ready_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Ready soon'}
========================================
Please show this token at the collection counter.
========================================
`;
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `receipt_token_${receipt.token_code}_order_${receipt.order_id}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-xs font-semibold text-slate-500">Generating Token Receipt...</p>
        </div>
      </div>
    );
  }

  if (error || !receipt) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white p-8 rounded-3xl border border-slate-200 text-center space-y-4">
          <div className="w-12 h-12 bg-red-100 text-red-600 rounded-2xl flex items-center justify-center mx-auto text-xl font-bold">
            !
          </div>
          <h2 className="text-xl font-extrabold text-slate-900">Receipt Not Found</h2>
          <p className="text-xs text-slate-500">{error || 'Order record could not be loaded.'}</p>
          <Link
            to="/"
            className="inline-block px-5 py-2.5 rounded-xl bg-orange-600 text-white font-semibold text-xs"
          >
            Return to Home
          </Link>
        </div>
      </div>
    );
  }

  const formattedReadyTime = receipt.estimated_ready_time
    ? new Date(receipt.estimated_ready_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : 'Ready in ~15 mins';

  return (
    <div className="min-h-screen bg-slate-100 py-10 px-4 sm:px-6 lg:px-8">
      {/* Print-specific style */}
      <style>{`
        @media print {
          body { background: white !important; }
          header, footer, .no-print { display: none !important; }
          .print-container { box-shadow: none !important; border: none !important; max-width: 100% !important; margin: 0 !important; padding: 0 !important; }
        }
      `}</style>

      <div className="max-w-2xl mx-auto space-y-6">
        {/* Navigation & Action Bar (Hidden on print) */}
        <div className="no-print flex items-center justify-between">
          <Link
            to="/"
            className="inline-flex items-center space-x-1.5 text-xs font-bold text-slate-600 hover:text-orange-600 transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Canteen Dashboard</span>
          </Link>

          <div className="flex items-center space-x-2">
            <button
              onClick={handlePrint}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold shadow-xs transition"
            >
              <Printer className="w-4 h-4 text-orange-600" />
              <span>Print Receipt</span>
            </button>

            <button
              onClick={handleDownload}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-sm transition"
            >
              <Download className="w-4 h-4" />
              <span>Download</span>
            </button>
          </div>
        </div>

        {/* Printable Ticket / Receipt Card */}
        <div className="print-container bg-white rounded-3xl border border-slate-200 shadow-xl overflow-hidden">
          {/* Header Badge */}
          <div className="bg-gradient-to-r from-orange-600 to-amber-500 text-white p-6 sm:p-8 text-center relative overflow-hidden">
            <div className="relative z-10 space-y-2">
              <span className="text-[11px] font-bold tracking-widest uppercase bg-white/20 backdrop-blur-md px-3 py-1 rounded-full">
                Order Confirmed • Campus Food Token
              </span>

              {/* Big Prominent Token Number */}
              <div className="pt-2">
                <div className="text-5xl sm:text-6xl font-black tracking-tight font-mono drop-shadow-sm">
                  {receipt.token_code}
                </div>
                <p className="text-xs text-orange-100 font-semibold mt-1">
                  Daily Token #{receipt.token_number} • {new Date(receipt.token_date).toLocaleDateString()}
                </p>
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            {/* Live Socket Status Indicator */}
            <div className="no-print flex items-center justify-between bg-slate-50 border border-slate-200/80 rounded-2xl px-4 py-2 text-xs">
              <div className="flex items-center space-x-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-emerald-500"></span>
                </span>
                <span className="font-semibold text-slate-700">Live Order Tracking</span>
              </div>
              <span className="text-[10px] font-mono text-emerald-700 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                Socket Active
              </span>
            </div>

            {/* ORDER ACCEPTED ALERT */}
            {receipt.order_status === 'Order Accepted' && (
              <div className="bg-gradient-to-r from-blue-600 to-indigo-600 text-white p-4 sm:p-5 rounded-2xl shadow-md flex items-start space-x-3.5">
                <div className="p-2 bg-white/20 rounded-xl flex-shrink-0 mt-0.5">
                  <CheckCircle2 className="w-5 h-5 text-white" />
                </div>
                <div className="space-y-0.5">
                  <div className="font-extrabold text-xs uppercase tracking-wide text-amber-200">
                    Order Confirmed & Accepted
                  </div>
                  <p className="text-xs sm:text-sm font-bold leading-snug">
                    Your order has been accepted by the canteen counter and is queued for preparation.
                  </p>
                </div>
              </div>
            )}

            {/* READY FOR PICKUP ALERT - EXACT REQUIRED TEXT */}
            {receipt.order_status === 'Ready for Pickup' && (
              <div className="bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 text-white p-5 rounded-2xl shadow-lg flex items-start space-x-3.5 animate-pulse">
                <div className="p-2 bg-white/20 rounded-xl flex-shrink-0 mt-0.5">
                  <BellRing className="w-5 h-5 text-white" />
                </div>
                <div className="space-y-1">
                  <div className="font-extrabold text-xs uppercase tracking-wide flex items-center space-x-1.5 text-amber-200">
                    <Sparkles className="w-4 h-4" />
                    <span>Food Ready For Pickup!</span>
                  </div>
                  <p className="text-sm font-bold leading-snug">
                    Your food is ready! Please visit your selected canteen and show your token at the counter.
                  </p>
                </div>
              </div>
            )}

            {/* REJECTED ALERT */}
            {receipt.order_status === 'Rejected' && (
              <div className="bg-red-500 text-white p-4 rounded-2xl shadow flex items-center space-x-3">
                <AlertTriangle className="w-5 h-5 flex-shrink-0" />
                <p className="text-xs font-bold">
                  This order was rejected by the canteen. Any online payment will be refunded.
                </p>
              </div>
            )}

            {/* Live Progress Stepper */}
            {receipt.order_status !== 'Rejected' && (
              <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100">
                <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-3">
                  Live Status Tracking
                </div>
                {(() => {
                  const steps = ['Order Placed', 'Order Accepted', 'Preparing', 'Ready for Pickup', 'Collected'];
                  const currentIndex = steps.indexOf(receipt.order_status);
                  return (
                    <div className="grid grid-cols-5 gap-1 text-center">
                      {steps.map((st, idx) => {
                        const isDone = currentIndex >= idx;
                        const isCurrent = currentIndex === idx;
                        return (
                          <div key={st} className="flex flex-col items-center">
                            <div
                              className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-bold transition ${
                                isCurrent
                                  ? 'bg-orange-600 text-white ring-4 ring-orange-200'
                                  : isDone
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-slate-200 text-slate-400'
                              }`}
                            >
                              {isDone && !isCurrent ? '✓' : idx + 1}
                            </div>
                            <span
                              className={`mt-1.5 text-[9px] sm:text-[10px] leading-tight font-semibold ${
                                isCurrent
                                  ? 'text-orange-600 font-extrabold'
                                  : isDone
                                  ? 'text-emerald-700'
                                  : 'text-slate-400'
                              }`}
                            >
                              {st}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Canteen & Status Overview */}
            <div className="grid grid-cols-2 gap-4 pb-6 border-b border-slate-100 text-xs">
              <div>
                <span className="text-slate-400 font-medium block">CANTEEN</span>
                <span className="text-sm font-extrabold text-slate-900 block mt-0.5">
                  {receipt.canteen_name}
                </span>
                <span className="text-[11px] text-slate-500">
                  {receipt.canteen_location || `Canteen ID: #${receipt.canteen_id}`}
                </span>
              </div>

              <div className="text-right">
                <span className="text-slate-400 font-medium block">ORDER STATUS</span>
                <span className="inline-flex items-center space-x-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-xs mt-0.5">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                  <span>{receipt.order_status}</span>
                </span>
              </div>
            </div>

            {/* Student Details Section */}
            <div className="bg-slate-50 p-4 rounded-2xl border border-slate-100 space-y-2 text-xs">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                Student Identification
              </span>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <span className="text-slate-400 block">Student Name:</span>
                  <span className="font-bold text-slate-800">{receipt.student_name}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">USN:</span>
                  <span className="font-bold font-mono text-orange-600">{receipt.usn}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Phone:</span>
                  <span className="text-slate-700">{receipt.phone}</span>
                </div>
                <div>
                  <span className="text-slate-400 block">Email:</span>
                  <span className="text-slate-700 truncate block">{receipt.email}</span>
                </div>
              </div>
            </div>

            {/* Waiting Time & Expected Pickup Timings */}
            <div className="grid grid-cols-3 gap-3 text-xs bg-orange-50/70 p-4 rounded-2xl border border-orange-100 text-slate-800">
              <div>
                <span className="text-[10px] text-orange-800 font-bold block">ORDER TIME</span>
                <span className="font-semibold text-slate-900 mt-0.5 block">
                  {new Date(receipt.order_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </span>
              </div>

              <div>
                <span className="text-[10px] text-orange-800 font-bold block">PREP TIME</span>
                <span className="font-semibold text-slate-900 mt-0.5 block">
                  ~{receipt.estimated_prep_minutes} mins
                </span>
              </div>

              <div>
                <span className="text-[10px] text-orange-800 font-bold block">COLLECTION TIME</span>
                <span className="font-bold text-orange-600 mt-0.5 block">
                  {formattedReadyTime}
                </span>
              </div>
            </div>

            {/* Ordered Items Table */}
            <div className="space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block">
                Ordered Items
              </span>
              <div className="divide-y divide-slate-100">
                {receipt.items.map((item) => (
                  <div key={item.order_item_id} className="py-2.5 flex items-center justify-between text-xs">
                    <div className="flex items-center space-x-2">
                      <span className="font-mono font-bold text-slate-600 w-5">
                        {item.quantity}x
                      </span>
                      <span className="font-semibold text-slate-900">{item.food_name}</span>
                    </div>
                    <span className="font-mono font-bold text-slate-800">
                      ₹{(item.quantity * item.price).toFixed(2)}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Total and Payment Status */}
            <div className="pt-4 border-t border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between items-center text-sm font-extrabold text-slate-900">
                <span>Total Amount:</span>
                <span className="text-xl font-black text-orange-600 font-mono">
                  ₹{parseFloat(receipt.total_amount).toFixed(2)}
                </span>
              </div>

              <div className="flex justify-between text-slate-500 pt-1">
                <span>Payment Method:</span>
                <span className="font-bold text-slate-700">{receipt.payment_method}</span>
              </div>

              <div className="flex justify-between text-slate-500">
                <span>Payment Status:</span>
                <span
                  className={`font-bold px-2 py-0.5 rounded-full text-[11px] ${
                    receipt.payment_status === 'Paid'
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {receipt.payment_status}
                  {receipt.payment_status === 'Pending' && ' (Pay at Counter)'}
                </span>
              </div>

              {receipt.transaction_id && (
                <div className="flex justify-between text-[11px] text-slate-400 font-mono pt-1">
                  <span>Txn Ref:</span>
                  <span>{receipt.transaction_id}</span>
                </div>
              )}
            </div>

            {/* Instructions Footer */}
            <div className="text-center pt-4 border-t border-dashed border-slate-200 text-[11px] text-slate-400 leading-normal">
              <p className="font-semibold text-slate-600">Please present this token at the canteen pickup counter.</p>
              <p>CampusBite Smart Food Ordering System • Token valid for today only.</p>
            </div>
          </div>
        </div>

        {/* Back Link & Order History Action */}
        <div className="no-print flex items-center justify-center space-x-3 pt-2">
          <Link
            to="/orders"
            className="inline-block px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold transition shadow-sm"
          >
            View Order History
          </Link>
          <Link
            to="/"
            className="inline-block px-5 py-2.5 rounded-xl bg-white hover:bg-slate-50 border border-slate-200 text-slate-700 text-xs font-bold transition shadow-xs"
          >
            Place Another Order
          </Link>
        </div>
      </div>
    </div>
  );
};
