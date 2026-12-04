import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import { useAuth } from '../context/AuthContext';
import {
  Clock,
  ShoppingBag,
  Store,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  ExternalLink,
  RefreshCw,
  Bell,
  Sparkles,
  Utensils,
  Receipt,
  X,
  CreditCard,
  Banknote,
  QrCode
} from 'lucide-react';

export const OrderHistory = () => {
  const { user } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all'); // 'all' | 'active' | 'completed'
  const [liveNotice, setLiveNotice] = useState(null);

  useEffect(() => {
    fetchOrders();

    // Connect to Socket.IO for live student order updates
    const socket = getSocket();

    const handleOrderUpdate = (data) => {
      setOrders((prevOrders) =>
        prevOrders.map((order) => {
          if (Number(order.order_id) === Number(data.orderId)) {
            return {
              ...order,
              order_status: data.order_status,
              payment_status: data.payment_status || order.payment_status,
              estimated_ready_time: data.estimated_ready_time || order.estimated_ready_time
            };
          }
          return order;
        })
      );

      // Show prominent alert when an order is accepted or ready
      if (data.order_status === 'Order Accepted') {
        setLiveNotice({
          type: 'accepted',
          title: 'Order Confirmed & Accepted!',
          message: data.message || `Your order #${data.orderId} has been accepted by the canteen counter and is queued for preparation.`
        });
      } else if (data.order_status === 'Ready for Pickup') {
        setLiveNotice({
          type: 'ready',
          title: 'Food Ready for Pickup!',
          message: 'Your food is ready! Please visit your selected canteen and show your token at the counter.'
        });
      }
    };

    socket.on('order_status_updated', handleOrderUpdate);

    return () => {
      socket.off('order_status_updated', handleOrderUpdate);
    };
  }, []);

  const fetchOrders = async () => {
    try {
      setLoading(true);
      setError('');
      const res = await api.getMyOrders();
      if (res.success) {
        setOrders(res.orders || []);

        // Join individual order rooms on the socket as a fallback
        const socket = getSocket();
        res.orders.forEach((o) => {
          socket.emit('join_order', { orderId: Number(o.order_id) });
        });
      }
    } catch (err) {
      setError(err.message || 'Failed to retrieve order history.');
    } finally {
      setLoading(false);
    }
  };

  const filteredOrders = orders.filter((order) => {
    if (filter === 'active') {
      return ['Order Placed', 'Order Accepted', 'Preparing', 'Ready for Pickup'].includes(order.order_status);
    }
    if (filter === 'completed') {
      return order.order_status === 'Collected';
    }
    return true; // 'all'
  });

  const activeOrdersCount = orders.filter((o) =>
    ['Order Placed', 'Order Accepted', 'Preparing', 'Ready for Pickup'].includes(o.order_status)
  ).length;

  return (
    <div className="min-h-screen bg-slate-50 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        {/* Real-time Toast Banner */}
        {liveNotice && (
          <div
            className={`p-4 rounded-2xl shadow-lg border flex items-start justify-between animate-in slide-in-from-top duration-300 ${
              liveNotice.type === 'ready'
                ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white border-emerald-500'
                : 'bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-blue-500'
            }`}
          >
            <div className="flex items-start space-x-3">
              <div className="p-2 bg-white/20 rounded-xl mt-0.5">
                <Bell className="w-5 h-5 text-white" />
              </div>
              <div className="space-y-0.5">
                <h4 className="font-extrabold text-sm tracking-wide flex items-center space-x-1.5">
                  <Sparkles className="w-4 h-4 text-amber-200" />
                  <span>{liveNotice.title}</span>
                </h4>
                <p className="text-xs font-semibold leading-relaxed">{liveNotice.message}</p>
              </div>
            </div>
            <button
              onClick={() => setLiveNotice(null)}
              className="p-1 rounded-lg text-white/80 hover:text-white hover:bg-white/10 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-orange-600 mb-1">
              <Clock className="w-4 h-4" />
              <span>Student Account • USN: {user?.usn}</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
              My Order History
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Track live food tokens, review past receipts, and monitor queue progress in real-time.
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <span className="hidden sm:inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
              <span>Live Updates Active</span>
            </span>
            <button
              onClick={fetchOrders}
              className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-200 text-xs font-semibold text-slate-700 shadow-xs transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-orange-600" />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Filter Navigation Tabs */}
        <div className="flex items-center space-x-2 border-b border-slate-200 pb-2">
          <button
            onClick={() => setFilter('all')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              filter === 'all'
                ? 'bg-orange-600 text-white shadow-sm shadow-orange-600/30'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            All Orders ({orders.length})
          </button>
          <button
            onClick={() => setFilter('active')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center space-x-1.5 ${
              filter === 'active'
                ? 'bg-orange-600 text-white shadow-sm shadow-orange-600/30'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            <span>Active Queue</span>
            {activeOrdersCount > 0 && (
              <span
                className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                  filter === 'active' ? 'bg-white text-orange-600' : 'bg-orange-100 text-orange-700'
                }`}
              >
                {activeOrdersCount}
              </span>
            )}
          </button>
          <button
            onClick={() => setFilter('completed')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
              filter === 'completed'
                ? 'bg-orange-600 text-white shadow-sm shadow-orange-600/30'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
            }`}
          >
            Completed & Collected
          </button>
        </div>

        {error && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center space-x-3">
            <AlertCircle className="w-4 h-4 flex-shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Content: Orders List or Loading/Empty States */}
        {loading ? (
          <div className="text-center py-16 space-y-3">
            <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
            <p className="text-xs font-semibold text-slate-500">Retrieving your order history from MySQL...</p>
          </div>
        ) : filteredOrders.length === 0 ? (
          <div className="bg-white rounded-3xl p-12 text-center border border-slate-200 shadow-sm space-y-4">
            <div className="w-16 h-16 bg-orange-50 text-orange-600 rounded-3xl flex items-center justify-center mx-auto">
              <ShoppingBag className="w-8 h-8" />
            </div>
            <h3 className="text-lg font-bold text-slate-900">
              {filter === 'active'
                ? 'No Active Orders'
                : filter === 'completed'
                ? 'No Completed Orders Yet'
                : 'No Orders Placed Yet'}
            </h3>
            <p className="text-xs text-slate-500 max-w-sm mx-auto">
              {filter === 'all'
                ? 'You have not placed any orders yet. Visit our campus canteens to explore fresh meals!'
                : 'No orders match this status filter.'}
            </p>
            <Link
              to="/"
              className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white text-xs font-bold shadow-md shadow-orange-600/30 transition"
            >
              <span>Browse Campus Canteens</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="space-y-4">
            {filteredOrders.map((order) => {
              const isReady = order.order_status === 'Ready for Pickup';
              const isAccepted = order.order_status === 'Order Accepted';
              const isPreparing = order.order_status === 'Preparing';
              const isCollected = order.order_status === 'Collected';
              const isRejected = order.order_status === 'Rejected';

              return (
                <div
                  key={order.order_id}
                  className={`bg-white rounded-3xl border shadow-sm transition hover:shadow-md overflow-hidden ${
                    isReady
                      ? 'border-emerald-300 ring-2 ring-emerald-100'
                      : isAccepted
                      ? 'border-blue-300 ring-2 ring-blue-50'
                      : 'border-slate-200'
                  }`}
                >
                  {/* Order Top Banner */}
                  <div className="p-5 sm:p-6 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-slate-50/50">
                    <div className="flex items-center space-x-3">
                      <div className="w-12 h-12 rounded-2xl bg-orange-100 text-orange-600 flex items-center justify-center font-bold flex-shrink-0">
                        <Store className="w-6 h-6" />
                      </div>
                      <div>
                        <div className="flex items-center space-x-2">
                          <h3 className="font-extrabold text-slate-900 text-base">
                            {order.canteen_name}
                          </h3>
                          <span className="text-xs font-mono text-slate-400">#Order {order.order_id}</span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {order.canteen_location ? `${order.canteen_location} • ` : ''}
                          Placed on {new Date(order.order_time).toLocaleDateString()} at{' '}
                          {new Date(order.order_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </p>
                      </div>
                    </div>

                    {/* Token Number & Status Badge */}
                    <div className="flex items-center space-x-3 sm:justify-end">
                      <div className="text-right">
                        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                          Daily Token
                        </span>
                        <span className="text-xl sm:text-2xl font-black font-mono text-orange-600 block">
                          {order.token_code}
                        </span>
                      </div>

                      <span
                        className={`px-3 py-1 rounded-full text-xs font-bold inline-flex items-center space-x-1 ${
                          isReady
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-200 animate-pulse'
                            : isAccepted
                            ? 'bg-blue-100 text-blue-800 border border-blue-200'
                            : isPreparing
                            ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                            : isCollected
                            ? 'bg-slate-100 text-slate-700 border border-slate-200'
                            : isRejected
                            ? 'bg-red-100 text-red-800 border border-red-200'
                            : 'bg-amber-100 text-amber-800 border border-amber-200'
                        }`}
                      >
                        <span className="w-2 h-2 rounded-full bg-current"></span>
                        <span>{order.order_status}</span>
                      </span>
                    </div>
                  </div>

                  {/* SPECIAL NOTICE BANNERS */}
                  {/* 1. ORDER ACCEPTED NOTICE */}
                  {isAccepted && (
                    <div className="px-5 sm:px-6 py-3 bg-blue-50 border-b border-blue-100 text-blue-800 text-xs flex items-center space-x-2.5">
                      <CheckCircle2 className="w-4 h-4 text-blue-600 flex-shrink-0" />
                      <span className="font-semibold">
                        ✓ <strong>Order Accepted:</strong> The canteen counter has accepted your order and queued it for preparation!
                      </span>
                    </div>
                  )}

                  {/* 2. READY FOR PICKUP NOTICE - EXACT PROMPT REQUIREMENT */}
                  {isReady && (
                    <div className="px-5 sm:px-6 py-3 bg-emerald-50 border-b border-emerald-100 text-emerald-900 text-xs flex items-center space-x-2.5">
                      <Sparkles className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                      <span className="font-bold">
                        Your food is ready! Please visit your selected canteen and show your token at the counter.
                      </span>
                    </div>
                  )}

                  {/* 3. PREPARING NOTICE */}
                  {isPreparing && (
                    <div className="px-5 sm:px-6 py-2.5 bg-indigo-50 border-b border-indigo-100 text-indigo-800 text-xs flex items-center space-x-2.5">
                      <Utensils className="w-4 h-4 text-indigo-600 flex-shrink-0" />
                      <span className="font-medium">
                        Your food is currently being prepared in the kitchen.
                      </span>
                    </div>
                  )}

                  {/* 4. REJECTED NOTICE */}
                  {isRejected && (
                    <div className="px-5 sm:px-6 py-2.5 bg-red-50 border-b border-red-100 text-red-800 text-xs flex items-center space-x-2.5">
                      <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                      <span className="font-medium">
                        This order was rejected by the canteen. Any online payment will be refunded.
                      </span>
                    </div>
                  )}

                  {/* Order Details Body */}
                  <div className="p-5 sm:p-6 space-y-4">
                    {/* Items List */}
                    <div className="space-y-2">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 block">
                        Ordered Items
                      </span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {order.items?.map((item) => (
                          <div
                            key={item.order_item_id}
                            className="p-2.5 rounded-2xl bg-slate-50 border border-slate-100 flex items-center justify-between text-xs"
                          >
                            <span className="text-slate-800 font-semibold">
                              <strong className="text-orange-600 font-mono">{item.quantity}x</strong> {item.food_name}
                            </span>
                            <span className="font-mono text-slate-600 font-bold">
                              ₹{(item.quantity * item.price).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Bottom Summary Bar */}
                    <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                      {/* Payment Information */}
                      <div className="flex items-center space-x-4 text-slate-600">
                        <div className="flex items-center space-x-1.5">
                          {order.payment_method === 'CASH' ? (
                            <Banknote className="w-4 h-4 text-slate-500" />
                          ) : (
                            <CreditCard className="w-4 h-4 text-slate-500" />
                          )}
                          <span className="font-medium">Method: {order.payment_method}</span>
                        </div>
                        <div>
                          <span>Payment: </span>
                          <span
                            className={`font-bold px-2 py-0.5 rounded-full text-[10px] ${
                              order.payment_status === 'Paid'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {order.payment_status}
                          </span>
                        </div>
                        <div className="font-bold text-slate-900 text-sm">
                          Total: <span className="font-mono text-orange-600 font-extrabold">₹{parseFloat(order.total_amount).toFixed(2)}</span>
                        </div>
                      </div>

                      {/* Action: View Receipt / Token */}
                      <Link
                        to={`/receipt/${order.order_id}`}
                        className="inline-flex items-center space-x-1.5 px-4 py-2 rounded-xl bg-slate-100 hover:bg-orange-50 text-slate-700 hover:text-orange-600 font-bold transition text-xs shadow-2xs self-start sm:self-auto"
                      >
                        <Receipt className="w-4 h-4" />
                        <span>View Token Receipt</span>
                        <ExternalLink className="w-3.5 h-3.5 ml-1" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
