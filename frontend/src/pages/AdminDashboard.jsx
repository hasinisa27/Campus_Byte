import { useEffect, useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import {
  ShieldCheck,
  Clock,
  Power,
  Utensils,
  LogOut,
  CheckCircle,
  AlertCircle,
  Lock,
  Upload,
  Image as ImageIcon,
  Check,
  Hourglass,
  ShoppingBag,
  Plus,
  Edit2,
  Trash2,
  TrendingUp,
  Calendar,
  IndianRupee,
  Bell,
  RefreshCw,
  X,
  Phone,
  User,
  CheckCircle2,
  BarChart3,
  AlertTriangle,
  Sparkles,
  Layers
} from 'lucide-react';

export const AdminDashboard = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  // Active Tab: 'orders' | 'menu' | 'reports' | 'settings'
  const [activeTab, setActiveTab] = useState('orders');

  // Canteen Data & Stats
  const [canteenData, setCanteenData] = useState(null);
  const [stats, setStats] = useState({
    totalToday: 0,
    pending: 0,
    preparing: 0,
    ready: 0,
    completed: 0,
    rejected: 0,
    totalSales: 0,
    currentQueue: 0,
    estimatedWaitMinutes: 15
  });

  // Orders State
  const [orders, setOrders] = useState([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState('Active Queue');
  const [actionProcessing, setActionProcessing] = useState(null);
  const [newOrderNotice, setNewOrderNotice] = useState(null);

  // Menu State
  const [menuItems, setMenuItems] = useState([]);
  const [menuLoading, setMenuLoading] = useState(false);
  const [menuModalOpen, setMenuModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [menuFormData, setMenuFormData] = useState({
    food_name: '',
    description: '',
    price: '',
    preparation_time: '10',
    availability: true,
    image: ''
  });
  const [menuSaving, setMenuSaving] = useState(false);
  const [deleteConfirmItem, setDeleteConfirmItem] = useState(null);
  const [deleteProcessing, setDeleteProcessing] = useState(false);

  // Reports State
  const [reports, setReports] = useState(null);
  const [reportsLoading, setReportsLoading] = useState(false);

  // Settings State (Preserved Phase 1 & 2)
  const [statusToggling, setStatusToggling] = useState(false);
  const [locationImageUrl, setLocationImageUrl] = useState('');
  const [imageUpdating, setImageUpdating] = useState(false);
  const [imageSuccessMsg, setImageSuccessMsg] = useState('');
  const [crossCanteenTestResult, setCrossCanteenTestResult] = useState(null);
  const [testingUnauthorized, setTestingUnauthorized] = useState(false);
  const fileInputRef = useRef(null);
  const menuFileInputRef = useRef(null);

  // General Loading & Error
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Derived strictly from authenticated admin
  const assignedCanteenId = user?.canteen_id;

  // Load initial data and connect Socket.IO
  useEffect(() => {
    if (assignedCanteenId) {
      loadInitialData();

      // Connect Socket.IO
      const socket = getSocket();

      const onConnect = () => {
        socket.emit('join_canteen', { canteenId: assignedCanteenId });
      };

      if (socket.connected) {
        onConnect();
      } else {
        socket.on('connect', onConnect);
      }

      // Handle real-time incoming order
      const handleNewOrder = (data) => {
        if (Number(data.canteenId) === Number(assignedCanteenId)) {
          setOrders((prev) => [data.order, ...prev]);
          setStats((prev) => ({
            ...prev,
            totalToday: prev.totalToday + 1,
            pending: prev.pending + 1,
            currentQueue: prev.currentQueue + 1
          }));
          setNewOrderNotice(`🔔 New incoming order #${data.order.orderId} (${data.order.tokenCode}) from ${data.order.student_name}!`);
          setTimeout(() => setNewOrderNotice(null), 6000);
        }
      };

      // Handle real-time order status update
      const handleOrderUpdate = (data) => {
        if (Number(data.canteenId) === Number(assignedCanteenId)) {
          setOrders((prev) =>
            prev.map((o) =>
              Number(o.order_id) === Number(data.orderId)
                ? { ...o, order_status: data.order_status, payment_status: data.payment_status || o.payment_status }
                : o
            )
          );
          loadDashboardStats();
        }
      };

      // Handle queue update
      const handleQueueUpdate = (data) => {
        if (Number(data.canteenId) === Number(assignedCanteenId)) {
          setStats((prev) => ({
            ...prev,
            currentQueue: data.ordersAhead !== undefined ? data.ordersAhead : prev.currentQueue,
            estimatedWaitMinutes: data.estimatedWaitMinutes !== undefined ? data.estimatedWaitMinutes : prev.estimatedWaitMinutes
          }));
        }
      };

      socket.on('new_order', handleNewOrder);
      socket.on('canteen_order_updated', handleOrderUpdate);
      socket.on('queue_updated', handleQueueUpdate);

      return () => {
        socket.off('connect', onConnect);
        socket.off('new_order', handleNewOrder);
        socket.off('canteen_order_updated', handleOrderUpdate);
        socket.off('queue_updated', handleQueueUpdate);
      };
    }
  }, [assignedCanteenId]);

  // Load active tab data
  useEffect(() => {
    if (assignedCanteenId) {
      if (activeTab === 'orders') {
        loadOrders();
        loadDashboardStats();
      } else if (activeTab === 'menu') {
        loadMenu();
      } else if (activeTab === 'reports') {
        loadReports();
      }
    }
  }, [activeTab, statusFilter, assignedCanteenId]);

  const loadInitialData = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await api.getAdminCanteenDetails(assignedCanteenId);
      if (data.success) {
        setCanteenData(data.canteen);
        setLocationImageUrl(data.canteen.location_image || '');
      }
      await loadDashboardStats();
      await loadOrders();
    } catch (err) {
      setError(err.message || 'Failed to initialize canteen data.');
    } finally {
      setLoading(false);
    }
  };

  const loadDashboardStats = async () => {
    try {
      const res = await api.getAdminDashboardStats();
      if (res.success && res.stats) {
        setStats(res.stats);
      }
    } catch (err) {
      console.warn('Could not refresh stats:', err.message);
    }
  };

  const loadOrders = async () => {
    setOrdersLoading(true);
    try {
      const filter = statusFilter === 'All' ? '' : statusFilter;
      const res = await api.getAdminOrders(filter);
      if (res.success) {
        setOrders(res.orders);
      }
    } catch (err) {
      console.warn('Could not load orders:', err.message);
    } finally {
      setOrdersLoading(false);
    }
  };

  const loadMenu = async () => {
    setMenuLoading(true);
    try {
      const res = await api.getAdminMenu();
      if (res.success) {
        setMenuItems(res.items);
      }
    } catch (err) {
      console.warn('Could not load menu:', err.message);
    } finally {
      setMenuLoading(false);
    }
  };

  const loadReports = async () => {
    setReportsLoading(true);
    try {
      const res = await api.getAdminReports();
      if (res.success) {
        setReports(res.reports);
      }
    } catch (err) {
      console.warn('Could not load reports:', err.message);
    } finally {
      setReportsLoading(false);
    }
  };

  // Status transitions
  const handleStatusChange = async (orderId, targetStatus, paymentStatus = null) => {
    setActionProcessing(orderId);
    setError('');
    try {
      const res = await api.updateOrderStatus(orderId, targetStatus, paymentStatus);
      if (res.success) {
        setOrders((prev) =>
          prev.map((o) =>
            o.order_id === orderId
              ? {
                  ...o,
                  order_status: res.order.order_status,
                  payment_status: res.order.payment_status
                }
              : o
          )
        );
        await loadDashboardStats();
      }
    } catch (err) {
      alert(`Error updating order status: ${err.message}`);
    } finally {
      setActionProcessing(null);
    }
  };

  // Menu Management Handlers
  const openAddModal = () => {
    setEditingItem(null);
    setMenuFormData({
      food_name: '',
      description: '',
      price: '',
      preparation_time: '10',
      availability: true,
      image: ''
    });
    setMenuModalOpen(true);
  };

  const openEditModal = (item) => {
    setEditingItem(item);
    setMenuFormData({
      food_name: item.food_name,
      description: item.description || '',
      price: item.price,
      preparation_time: String(item.preparation_time || 10),
      availability: Boolean(item.availability),
      image: item.image || ''
    });
    setMenuModalOpen(true);
  };

  const handleMenuSubmit = async (e) => {
    e.preventDefault();
    if (!menuFormData.food_name.trim() || !menuFormData.price) {
      alert('Please enter a valid item name and price.');
      return;
    }

    setMenuSaving(true);
    try {
      if (editingItem) {
        const res = await api.updateFoodItem(editingItem.food_id, menuFormData);
        if (res.success) {
          setMenuItems((prev) =>
            prev.map((i) => (i.food_id === editingItem.food_id ? res.item : i))
          );
          setMenuModalOpen(false);
        }
      } else {
        const res = await api.addFoodItem(menuFormData);
        if (res.success) {
          setMenuItems((prev) => [...prev, res.item]);
          setMenuModalOpen(false);
        }
      }
    } catch (err) {
      alert(`Error saving food item: ${err.message}`);
    } finally {
      setMenuSaving(false);
    }
  };

  const handleMenuImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      alert('Please choose a PNG, JPG, or WebP image.');
      e.target.value = '';
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      alert('Please choose an image that is 2 MB or smaller.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => setMenuFormData((current) => ({ ...current, image: String(reader.result) }));
    reader.onerror = () => alert('The selected image could not be read.');
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleToggleAvailability = async (foodId) => {
    try {
      const res = await api.toggleFoodAvailability(foodId);
      if (res.success) {
        setMenuItems((prev) =>
          prev.map((i) => (i.food_id === foodId ? { ...i, availability: res.availability } : i))
        );
      }
    } catch (err) {
      alert(`Error toggling availability: ${err.message}`);
    }
  };

  const confirmDeleteItem = async () => {
    if (!deleteConfirmItem) return;
    setDeleteProcessing(true);
    try {
      const res = await api.deleteFoodItem(deleteConfirmItem.food_id);
      if (res.success) {
        setMenuItems((prev) => prev.filter((i) => i.food_id !== deleteConfirmItem.food_id));
        setDeleteConfirmItem(null);
      }
    } catch (err) {
      alert(`Error removing item: ${err.message}`);
    } finally {
      setDeleteProcessing(false);
    }
  };

  // Settings Handlers (Preserved Phase 1 & 2)
  const handleToggleStatus = async () => {
    if (!canteenData) return;
    const newStatus = canteenData.status === 'Open' ? 'Closed' : 'Open';
    setStatusToggling(true);
    try {
      const res = await api.updateCanteenStatus(assignedCanteenId, newStatus);
      if (res.success) {
        setCanteenData({ ...canteenData, status: newStatus });
      }
    } catch (err) {
      alert(`Error updating status: ${err.message}`);
    } finally {
      setStatusToggling(false);
    }
  };

  const handleFileUpload = (e) => {
    const file = e.target.files[0];
    if (!file) return;

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      alert('Please upload a PNG, JPG, or WebP image.');
      e.target.value = '';
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      alert('Please choose an image that is 2 MB or smaller.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      await submitLocationImageUpdate(reader.result);
      e.target.value = '';
    };
    reader.onerror = () => {
      setError('The selected image could not be read.');
      e.target.value = '';
    };
    reader.readAsDataURL(file);
  };

  const handleUrlSubmit = async (e) => {
    e.preventDefault();
    if (!locationImageUrl.trim()) return;
    await submitLocationImageUpdate(locationImageUrl.trim());
  };

  const submitLocationImageUpdate = async (imageString) => {
    setImageUpdating(true);
    setImageSuccessMsg('');
    setError('');
    try {
      const res = await api.updateLocationImage(assignedCanteenId, imageString);
      if (res.success) {
        setCanteenData((prev) => ({ ...prev, location_image: imageString }));
        setLocationImageUrl(imageString);
        setImageSuccessMsg('Location image updated successfully in MySQL!');
        setTimeout(() => setImageSuccessMsg(''), 4000);
      }
    } catch (err) {
      setError(`Failed to update location image: ${err.message}`);
    } finally {
      setImageUpdating(false);
    }
  };

  const testUnauthorizedAccess = async (otherCanteenId) => {
    setTestingUnauthorized(true);
    setCrossCanteenTestResult(null);
    try {
      await api.getAdminCanteenDetails(otherCanteenId);
      setCrossCanteenTestResult({
        success: false,
        message: `Unexpected: Access to Canteen #${otherCanteenId} was allowed!`
      });
    } catch (err) {
      setCrossCanteenTestResult({
        success: true,
        message: `🛡️ Backend Authorization Verified: ${err.message}`,
        blockedCanteen: otherCanteenId
      });
    } finally {
      setTestingUnauthorized(false);
    }
  };

  const handleLogout = () => {
    logout();
    navigate('/admin/login');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-900 flex items-center justify-center text-white">
        <div className="flex flex-col items-center space-y-4">
          <div className="w-10 h-10 border-4 border-amber-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-slate-400 font-medium text-sm">Loading admin dashboard...</p>
        </div>
      </div>
    );
  }

  const otherCanteenId = assignedCanteenId === 1 ? 2 : 1;

  return (
    <div className="min-h-screen bg-slate-900 text-white pb-20">
      {/* Top Admin Navbar */}
      <header className="bg-slate-800/90 border-b border-slate-700/80 sticky top-0 z-40 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500 flex items-center justify-center text-slate-950 font-bold shadow-md shadow-amber-500/20">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <span className="font-extrabold text-white text-base">Canteen Admin Console</span>
                <span className="text-xs text-amber-400 font-mono ml-2">
                  [{canteenData?.canteen_name || `Canteen #${assignedCanteenId}`}]
                </span>
              </div>
            </div>

            <div className="flex items-center space-x-4">
              <div className="text-right hidden sm:block">
                <div className="text-xs font-semibold text-slate-200">{user?.name}</div>
                <div className="text-[11px] text-slate-400 font-mono">{user?.email}</div>
              </div>
              <button
                onClick={handleLogout}
                className="flex items-center space-x-1.5 px-3.5 py-1.5 rounded-xl bg-slate-700/70 hover:bg-red-900/40 text-slate-300 hover:text-red-300 border border-slate-600/60 text-xs font-medium transition cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
                <span>Logout</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Real-time incoming order toast notification */}
        {newOrderNotice && (
          <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500 to-orange-600 text-slate-950 font-bold text-sm shadow-xl flex items-center justify-between animate-bounce">
            <div className="flex items-center space-x-2">
              <Bell className="w-5 h-5" />
              <span>{newOrderNotice}</span>
            </div>
            <button
              onClick={() => setNewOrderNotice(null)}
              className="text-slate-900 hover:text-white p-1 rounded-lg"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {error && (
          <div className="p-4 rounded-2xl bg-red-950/80 border border-red-800 text-red-200 text-sm flex items-start space-x-3">
            <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {/* Assigned Canteen Overview Header */}
        <div className="bg-slate-800 rounded-3xl p-6 border border-slate-700 shadow-xl flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center space-x-3">
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-500/10 text-amber-400 border border-amber-500/20">
                Server-Verified Assignment
              </span>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold ${
                  canteenData?.status === 'Open'
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-red-500/20 text-red-300 border border-red-500/30'
                }`}
              >
                ● {canteenData?.status || 'Unknown'}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white">
              {canteenData?.canteen_name || `Canteen #${assignedCanteenId}`}
            </h1>
            {canteenData?.location && (
              <p className="text-xs text-amber-300/90 font-medium">
                Location: {canteenData.location}
              </p>
            )}
            <p className="text-xs text-slate-400 flex items-center space-x-4">
              <span>Operating Hours: {canteenData?.opening_time} – {canteenData?.closing_time}</span>
              <span>•</span>
              <span>Queue: {stats.currentQueue} orders</span>
              <span>•</span>
              <span>Est. Wait: ~{stats.estimatedWaitMinutes} mins</span>
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={handleToggleStatus}
              disabled={statusToggling}
              className={`flex items-center space-x-2 px-5 py-2.5 rounded-xl text-xs font-bold shadow-md transition cursor-pointer ${
                canteenData?.status === 'Open'
                  ? 'bg-red-600/90 hover:bg-red-700 text-white'
                  : 'bg-emerald-600/90 hover:bg-emerald-700 text-white'
              }`}
            >
              <Power className="w-4 h-4" />
              <span>{statusToggling ? 'Updating...' : canteenData?.status === 'Open' ? 'Close Canteen' : 'Open Canteen'}</span>
            </button>
          </div>
        </div>

        {/* Phase 4 Navigation Tabs */}
        <div className="flex space-x-2 border-b border-slate-700/80 pb-2 overflow-x-auto">
          <button
            onClick={() => setActiveTab('orders')}
            className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
              activeTab === 'orders'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <ShoppingBag className="w-4 h-4" />
            <span>Incoming Orders ({stats.currentQueue})</span>
          </button>

          <button
            onClick={() => setActiveTab('menu')}
            className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
              activeTab === 'menu'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <Utensils className="w-4 h-4" />
            <span>Menu Management</span>
          </button>

          <button
            onClick={() => setActiveTab('reports')}
            className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
              activeTab === 'reports'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Reports & Analytics</span>
          </button>

          <button
            onClick={() => setActiveTab('settings')}
            className={`flex items-center space-x-2 px-4 py-2.5 rounded-xl text-xs font-bold transition whitespace-nowrap cursor-pointer ${
              activeTab === 'settings'
                ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-500/20'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            <ImageIcon className="w-4 h-4" />
            <span>Canteen Settings</span>
          </button>
        </div>

        {/* ======================================================== */}
        {/* TAB 1: INCOMING ORDERS & LIVE QUEUE                     */}
        {/* ======================================================== */}
        {activeTab === 'orders' && (
          <div className="space-y-6">
            {/* Top Metrics Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              <div className="bg-slate-800 p-4 rounded-2xl border border-slate-700/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Today's Orders</span>
                <span className="text-xl font-black text-white mt-1 block">{stats.totalToday}</span>
              </div>
              <div className="bg-slate-800 p-4 rounded-2xl border border-slate-700/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-amber-400 block">Pending</span>
                <span className="text-xl font-black text-amber-400 mt-1 block">{stats.pending}</span>
              </div>
              <div className="bg-slate-800 p-4 rounded-2xl border border-slate-700/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-blue-400 block">Preparing</span>
                <span className="text-xl font-black text-blue-400 mt-1 block">{stats.preparing}</span>
              </div>
              <div className="bg-slate-800 p-4 rounded-2xl border border-slate-700/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">Ready</span>
                <span className="text-xl font-black text-emerald-400 mt-1 block">{stats.ready}</span>
              </div>
              <div className="bg-slate-800 p-4 rounded-2xl border border-slate-700/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Completed</span>
                <span className="text-xl font-black text-slate-200 mt-1 block">{stats.completed}</span>
              </div>
              <div className="bg-slate-800 p-4 rounded-2xl border border-slate-700/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 block">Today's Sales</span>
                <span className="text-xl font-black text-emerald-400 mt-1 block font-mono">₹{stats.totalSales.toFixed(2)}</span>
              </div>
              <div className="bg-slate-800 p-4 rounded-2xl border border-slate-700/80">
                <span className="text-[10px] font-bold uppercase tracking-wider text-orange-400 block">Current Queue</span>
                <span className="text-xl font-black text-orange-400 mt-1 block">{stats.currentQueue}</span>
              </div>
            </div>

            {/* Orders Filter & Controls */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-slate-800/60 p-4 rounded-2xl border border-slate-700/60">
              <div className="flex items-center space-x-2 overflow-x-auto pb-1 sm:pb-0">
                {['Active Queue', 'All', 'Order Placed', 'Order Accepted', 'Preparing', 'Ready for Pickup', 'Collected', 'Rejected'].map((status) => (
                  <button
                    key={status}
                    onClick={() => setStatusFilter(status)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap transition cursor-pointer ${
                      statusFilter === status
                        ? 'bg-amber-500 text-slate-950 font-bold'
                        : 'bg-slate-700/60 text-slate-300 hover:bg-slate-700'
                    }`}
                  >
                    {status === 'Order Placed' ? 'Pending' : status}
                  </button>
                ))}
              </div>

              <button
                onClick={() => {
                  loadOrders();
                  loadDashboardStats();
                }}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs font-semibold text-slate-300 transition cursor-pointer self-start sm:self-auto"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Queue</span>
              </button>
            </div>

            {/* Orders List */}
            {ordersLoading ? (
              <div className="text-center py-12">
                <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                <p className="text-xs text-slate-400 mt-2">Loading orders...</p>
              </div>
            ) : orders.length === 0 ? (
              <div className="bg-slate-800/60 rounded-3xl p-12 text-center border border-slate-700/60 space-y-3">
                <ShoppingBag className="w-10 h-10 text-slate-600 mx-auto" />
                <h3 className="text-base font-bold text-slate-300">No Orders in this Status</h3>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Incoming orders for Canteen #{assignedCanteenId} will appear here in real-time.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {orders.map((order) => (
                  <div
                    key={order.order_id}
                    className="bg-slate-800 rounded-3xl p-5 border border-slate-700/80 shadow-md space-y-4 hover:border-slate-600 transition"
                  >
                    {/* Header: Token & Status */}
                    <div className="flex items-start justify-between">
                      <div className="space-y-1">
                        <div className="flex items-center space-x-2">
                          <span className="text-2xl font-black font-mono text-amber-400">
                            {order.token_code}
                          </span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                              order.order_status === 'Ready for Pickup'
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                : order.order_status === 'Preparing'
                                ? 'bg-blue-500/20 text-blue-300 border border-blue-500/40'
                                : order.order_status === 'Collected'
                                ? 'bg-slate-700 text-slate-300'
                                : order.order_status === 'Rejected'
                                ? 'bg-red-500/20 text-red-300 border border-red-500/40'
                                : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                            }`}
                          >
                            ● {order.order_status}
                          </span>
                        </div>
                        <span className="text-[11px] text-slate-400 block font-mono">
                          Order #{order.order_id} • {new Date(order.order_time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      {/* Payment Badge */}
                      <div className="text-right space-y-0.5">
                        <span className="text-base font-extrabold text-white font-mono block">
                          ₹{parseFloat(order.total_amount).toFixed(2)}
                        </span>
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full inline-block ${
                            order.payment_status === 'Paid'
                              ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                              : 'bg-amber-950 text-amber-300 border border-amber-800'
                          }`}
                        >
                          {order.payment_method} ({order.payment_status})
                        </span>
                      </div>
                    </div>

                    {/* Student Identification */}
                    <div className="bg-slate-900/60 p-3 rounded-2xl border border-slate-700/40 grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase">Student</span>
                        <span className="font-bold text-slate-200 truncate block">{order.student_name}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase">USN</span>
                        <span className="font-bold font-mono text-amber-400 block">{order.usn}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase">Phone</span>
                        <span className="text-slate-300 font-mono block">{order.phone}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block uppercase">Token Date</span>
                        <span className="text-slate-300 block">{new Date(order.token_date).toLocaleDateString()}</span>
                      </div>
                    </div>

                    {/* Ordered Items */}
                    <div className="space-y-1.5 text-xs">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">
                        Ordered Items
                      </span>
                      <div className="divide-y divide-slate-700/50">
                        {order.items?.map((item) => (
                          <div key={item.order_item_id} className="py-1.5 flex justify-between items-center text-xs">
                            <span className="text-slate-200">
                              <strong className="text-amber-400 font-mono">{item.quantity}x</strong> {item.food_name}
                            </span>
                            <span className="text-slate-400 font-mono">
                              ₹{(item.quantity * item.price).toFixed(2)}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Action Buttons for Allowed Transitions */}
                    <div className="pt-2 border-t border-slate-700/80 flex flex-wrap gap-2">
                      {order.order_status === 'Order Placed' && (
                        <>
                          <button
                            onClick={() => handleStatusChange(order.order_id, 'Order Accepted')}
                            disabled={actionProcessing === order.order_id}
                            className="px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-sm transition cursor-pointer"
                          >
                            Accept Order
                          </button>
                          <button
                            onClick={() => handleStatusChange(order.order_id, 'Preparing')}
                            disabled={actionProcessing === order.order_id}
                            className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition cursor-pointer"
                          >
                            Start Preparing
                          </button>
                          <button
                            onClick={() => {
                              if (window.confirm(`Reject order #${order.order_id} (${order.token_code})?`)) {
                                handleStatusChange(order.order_id, 'Rejected');
                              }
                            }}
                            disabled={actionProcessing === order.order_id}
                            className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-red-900/50 text-red-300 font-semibold text-xs transition cursor-pointer ml-auto"
                          >
                            Reject
                          </button>
                        </>
                      )}

                      {order.order_status === 'Order Accepted' && (
                        <>
                          <button
                            onClick={() => handleStatusChange(order.order_id, 'Preparing')}
                            disabled={actionProcessing === order.order_id}
                            className="px-4 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs transition cursor-pointer"
                          >
                            Start Preparing
                          </button>
                          <button
                            onClick={() => {
                              if (window.confirm(`Reject order #${order.order_id}?`)) {
                                handleStatusChange(order.order_id, 'Rejected');
                              }
                            }}
                            disabled={actionProcessing === order.order_id}
                            className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-red-900/50 text-red-300 font-semibold text-xs transition cursor-pointer ml-auto"
                          >
                            Reject
                          </button>
                        </>
                      )}

                      {order.order_status === 'Preparing' && (
                        <>
                          <button
                            onClick={() => handleStatusChange(order.order_id, 'Ready for Pickup')}
                            disabled={actionProcessing === order.order_id}
                            className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition cursor-pointer"
                          >
                            Mark Ready for Pickup
                          </button>
                          <button
                            onClick={() => {
                              if (window.confirm(`Reject order #${order.order_id}?`)) {
                                handleStatusChange(order.order_id, 'Rejected');
                              }
                            }}
                            disabled={actionProcessing === order.order_id}
                            className="px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-red-900/50 text-red-300 font-semibold text-xs transition cursor-pointer ml-auto"
                          >
                            Reject
                          </button>
                        </>
                      )}

                      {order.order_status === 'Ready for Pickup' && (
                        <button
                          onClick={() => handleStatusChange(order.order_id, 'Collected', order.payment_method === 'CASH' ? 'Paid' : null)}
                          disabled={actionProcessing === order.order_id}
                          className="w-full px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition flex items-center justify-center space-x-1.5 cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>Mark Collected {order.payment_method === 'CASH' && order.payment_status !== 'Paid' ? '& Confirm Cash Paid' : ''}</span>
                        </button>
                      )}

                      {order.order_status === 'Collected' && (
                        <span className="text-xs text-emerald-400 font-bold flex items-center space-x-1">
                          <Check className="w-3.5 h-3.5" />
                          <span>Order Completed & Collected</span>
                        </span>
                      )}

                      {order.order_status === 'Rejected' && (
                        <span className="text-xs text-red-400 font-bold flex items-center space-x-1">
                          <X className="w-3.5 h-3.5" />
                          <span>Order Rejected</span>
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 2: MENU MANAGEMENT                                  */}
        {/* ======================================================== */}
        {activeTab === 'menu' && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-xl font-bold text-white">Menu Management</h2>
                <p className="text-xs text-slate-400">
                  Manage food items, pricing, and availability for Canteen #{assignedCanteenId}.
                </p>
              </div>

              <button
                onClick={openAddModal}
                className="inline-flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-md transition cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Food Item</span>
              </button>
            </div>

            {menuLoading ? (
              <div className="text-center py-12">
                <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                <p className="text-xs text-slate-400 mt-2">Loading menu items...</p>
              </div>
            ) : menuItems.length === 0 ? (
              <div className="bg-slate-800/60 rounded-3xl p-12 text-center border border-slate-700/60 space-y-3">
                <Utensils className="w-10 h-10 text-slate-600 mx-auto" />
                <h3 className="text-base font-bold text-slate-300">No Food Items Found</h3>
                <p className="text-xs text-slate-500">Click &quot;Add Food Item&quot; to create your first menu item.</p>
              </div>
            ) : (
              <div className="bg-slate-800 rounded-3xl border border-slate-700/80 overflow-hidden shadow-xl">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-900/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-700/60">
                      <tr>
                        <th className="px-5 py-3.5">Item</th>
                        <th className="px-4 py-3.5">Price</th>
                        <th className="px-4 py-3.5">Prep Time</th>
                        <th className="px-4 py-3.5">Status</th>
                        <th className="px-4 py-3.5 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-700/60 text-slate-300">
                      {menuItems.map((item) => (
                        <tr key={item.food_id} className="hover:bg-slate-750 transition">
                          <td className="px-5 py-4">
                            <div className="flex items-center space-x-3">
                              {item.image && (
                                <img
                                  src={item.image}
                                  alt={item.food_name}
                                  className="w-12 h-12 rounded-xl object-cover bg-slate-700 border border-slate-600"
                                />
                              )}
                              <div>
                                <span className="font-bold text-white block text-sm">{item.food_name}</span>
                                {item.description && (
                                  <span className="text-[11px] text-slate-400 block max-w-xs truncate">
                                    {item.description}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-4 font-mono font-bold text-amber-400 text-sm">
                            ₹{parseFloat(item.price).toFixed(2)}
                          </td>
                          <td className="px-4 py-4 font-mono text-slate-300">
                            ~{item.preparation_time || 10} mins
                          </td>
                          <td className="px-4 py-4">
                            <button
                              onClick={() => handleToggleAvailability(item.food_id)}
                              className={`px-3 py-1 rounded-full text-[10px] font-bold transition cursor-pointer ${
                                item.availability
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/30'
                                  : 'bg-red-500/20 text-red-300 border border-red-500/40 hover:bg-red-500/30'
                              }`}
                            >
                              {item.availability ? 'In Stock' : 'Out of Stock'}
                            </button>
                          </td>
                          <td className="px-4 py-4 text-right">
                            <div className="flex items-center justify-end space-x-2">
                              <button
                                onClick={() => openEditModal(item)}
                                className="p-2 rounded-xl bg-slate-700 hover:bg-amber-500 hover:text-slate-950 text-slate-300 transition cursor-pointer"
                                title="Edit Item"
                              >
                                <Edit2 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => setDeleteConfirmItem(item)}
                                className="p-2 rounded-xl bg-slate-700 hover:bg-red-600 text-slate-300 hover:text-white transition cursor-pointer"
                                title="Delete Item"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 3: REPORTS & ANALYTICS                               */}
        {/* ======================================================== */}
        {activeTab === 'reports' && (
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-white">Canteen Analytics & Reports</h2>
                <p className="text-xs text-slate-400">
                  Performance metrics strictly scoped to Canteen #{assignedCanteenId}.
                </p>
              </div>

              <button
                onClick={loadReports}
                className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-xs font-semibold text-slate-300 transition cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh Reports</span>
              </button>
            </div>

            {reportsLoading || !reports ? (
              <div className="text-center py-12">
                <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                <p className="text-xs text-slate-400 mt-2">Computing canteen reports...</p>
              </div>
            ) : (
              <div className="space-y-6">
                {/* 4 Summary Cards */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-slate-800 p-5 rounded-3xl border border-slate-700 shadow-md space-y-1">
                    <span className="text-xs text-slate-400 font-medium">Daily Orders (Today)</span>
                    <div className="text-2xl font-black text-amber-400">{reports.dailyOrders}</div>
                    <span className="text-[11px] text-slate-500 font-mono">Sales: ₹{reports.dailySales.toFixed(2)}</span>
                  </div>

                  <div className="bg-slate-800 p-5 rounded-3xl border border-slate-700 shadow-md space-y-1">
                    <span className="text-xs text-slate-400 font-medium">Weekly Orders (Past 7 Days)</span>
                    <div className="text-2xl font-black text-blue-400">{reports.weeklyOrders}</div>
                    <span className="text-[11px] text-slate-500 font-mono">Sales: ₹{reports.weeklySales.toFixed(2)}</span>
                  </div>

                  <div className="bg-slate-800 p-5 rounded-3xl border border-slate-700 shadow-md space-y-1">
                    <span className="text-xs text-slate-400 font-medium">Monthly Sales (This Month)</span>
                    <div className="text-2xl font-black text-emerald-400 font-mono">₹{reports.monthlySales.toFixed(2)}</div>
                    <span className="text-[11px] text-slate-500">{reports.monthlyOrders} completed/paid orders</span>
                  </div>

                  <div className="bg-slate-800 p-5 rounded-3xl border border-slate-700 shadow-md space-y-1">
                    <span className="text-xs text-slate-400 font-medium">Total Completed Orders</span>
                    <div className="text-2xl font-black text-purple-400">{reports.totalCompletedOrders}</div>
                    <span className="text-[11px] text-slate-500">Collected at counter</span>
                  </div>
                </div>

                {/* Most Ordered Items Table */}
                <div className="bg-slate-800 rounded-3xl border border-slate-700/80 p-6 shadow-xl space-y-4">
                  <h3 className="text-base font-bold text-white flex items-center space-x-2">
                    <TrendingUp className="w-5 h-5 text-amber-400" />
                    <span>Most Ordered Items (Top 5)</span>
                  </h3>

                  {reports.mostOrderedItems?.length === 0 ? (
                    <p className="text-xs text-slate-500">No completed orders recorded yet for item rankings.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-900/60 text-slate-400 uppercase text-[10px] tracking-wider border-b border-slate-700/60">
                          <tr>
                            <th className="px-4 py-3">Rank</th>
                            <th className="px-4 py-3">Food Item</th>
                            <th className="px-4 py-3">Price</th>
                            <th className="px-4 py-3">Units Sold</th>
                            <th className="px-4 py-3 text-right">Total Revenue</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-700/60 text-slate-300">
                          {reports.mostOrderedItems.map((item, idx) => (
                            <tr key={item.food_id} className="hover:bg-slate-750">
                              <td className="px-4 py-3.5 font-bold text-amber-400 font-mono">#{idx + 1}</td>
                              <td className="px-4 py-3.5 font-semibold text-white">{item.food_name}</td>
                              <td className="px-4 py-3.5 font-mono text-slate-400">₹{item.price.toFixed(2)}</td>
                              <td className="px-4 py-3.5 font-mono font-bold text-slate-200">{item.total_ordered_quantity}</td>
                              <td className="px-4 py-3.5 text-right font-mono font-bold text-emerald-400">
                                ₹{item.total_item_revenue.toFixed(2)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* ======================================================== */}
        {/* TAB 4: CANTEEN SETTINGS & LOCATION IMAGE (PRESERVED)     */}
        {/* ======================================================== */}
        {activeTab === 'settings' && (
          <div className="space-y-6">
            {/* Location Image Upload Card (Preserved Phase 2) */}
            <div className="bg-slate-800 rounded-3xl p-6 sm:p-8 border border-slate-700 shadow-xl space-y-6">
              <div>
                <h3 className="text-lg font-bold text-white flex items-center space-x-2">
                  <ImageIcon className="w-5 h-5 text-amber-400" />
                  <span>Update Canteen Location Image</span>
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  Upload or replace the location image for <strong>Canteen #{assignedCanteenId}</strong>.
                </p>
              </div>

              {imageSuccessMsg && (
                <div className="p-3.5 rounded-2xl bg-emerald-950/80 border border-emerald-800 text-emerald-300 text-xs flex items-center space-x-2">
                  <Check className="w-4 h-4 flex-shrink-0" />
                  <span>{imageSuccessMsg}</span>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                {/* Image Preview */}
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-slate-400 block">Current Location Image:</span>
                  <div className="w-full h-56 rounded-2xl overflow-hidden border border-slate-700 bg-slate-900 flex items-center justify-center relative">
                    {locationImageUrl ? (
                      <img
                        src={locationImageUrl}
                        alt={`Location Canteen ${assignedCanteenId}`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs text-slate-500">No location image set</span>
                    )}
                  </div>
                </div>

                {/* Upload Form */}
                <div className="space-y-4">
                  <div>
                    <label className="text-xs font-semibold text-slate-300 block mb-1.5">
                      Upload from Computer:
                    </label>
                    <input
                      type="file"
                      ref={fileInputRef}
                      onChange={handleFileUpload}
                      accept="image/png, image/jpeg, image/webp"
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={imageUpdating}
                      className="w-full py-3 px-4 rounded-xl border border-dashed border-slate-600 hover:border-amber-400 text-xs font-semibold text-slate-300 hover:text-white transition flex items-center justify-center space-x-2 cursor-pointer"
                    >
                      <Upload className="w-4 h-4 text-amber-400" />
                      <span>{imageUpdating ? 'Uploading...' : 'Choose PNG/JPG/WebP File'}</span>
                    </button>
                  </div>

                  <form onSubmit={handleUrlSubmit} className="space-y-2">
                    <label className="text-xs font-semibold text-slate-300 block">
                      Or paste Image URL:
                    </label>
                    <div className="flex space-x-2">
                      <input
                        type="url"
                        value={locationImageUrl}
                        onChange={(e) => setLocationImageUrl(e.target.value)}
                        placeholder="https://..."
                        className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-xs text-white focus:outline-none focus:border-amber-400 font-mono"
                      />
                      <button
                        type="submit"
                        disabled={imageUpdating}
                        className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs rounded-xl transition cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </form>
                </div>
              </div>
            </div>

            {/* Live Backend Authorization Verification Card (Preserved Phase 1) */}
            <div className="bg-slate-800/80 rounded-3xl p-6 border border-slate-700 space-y-4">
              <div className="flex items-center space-x-2">
                <Lock className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-bold text-white">Backend Authorization Guard</h3>
              </div>
              <p className="text-xs text-slate-400">
                Verify that you are blocked with HTTP 403 Forbidden when attempting to access another canteen.
              </p>

              <button
                onClick={() => testUnauthorizedAccess(otherCanteenId)}
                disabled={testingUnauthorized}
                className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold transition cursor-pointer"
              >
                {testingUnauthorized ? 'Testing...' : `Test Access to Canteen #${otherCanteenId}`}
              </button>

              {crossCanteenTestResult && (
                <div
                  className={`p-3.5 rounded-2xl text-xs font-medium border ${
                    crossCanteenTestResult.success
                      ? 'bg-emerald-950/80 border-emerald-800 text-emerald-300'
                      : 'bg-red-950/80 border-red-800 text-red-300'
                  }`}
                >
                  {crossCanteenTestResult.message}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      {/* ======================================================== */}
      {/* MODAL: ADD / EDIT FOOD ITEM                              */}
      {/* ======================================================== */}
      {menuModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-800 max-w-md w-full rounded-3xl border border-slate-700 p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-700 pb-3">
              <h3 className="text-base font-bold text-white">
                {editingItem ? 'Edit Food Item' : 'Add New Food Item'}
              </h3>
              <button
                onClick={() => setMenuModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleMenuSubmit} className="space-y-4 text-xs">
              <div>
                <label className="text-slate-300 font-semibold block mb-1">Item Name *</label>
                <input
                  type="text"
                  required
                  value={menuFormData.food_name}
                  onChange={(e) => setMenuFormData({ ...menuFormData, food_name: e.target.value })}
                  placeholder="e.g. Masala Dosa"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div>
                <label className="text-slate-300 font-semibold block mb-1">Description</label>
                <textarea
                  rows="2"
                  value={menuFormData.description}
                  onChange={(e) => setMenuFormData({ ...menuFormData, description: e.target.value })}
                  placeholder="Crispy crepe with spiced potato filling..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-amber-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-slate-300 font-semibold block mb-1">Price (₹) *</label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    required
                    value={menuFormData.price}
                    onChange={(e) => setMenuFormData({ ...menuFormData, price: e.target.value })}
                    placeholder="50"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-400 font-mono"
                  />
                </div>

                <div>
                  <label className="text-slate-300 font-semibold block mb-1">Prep Time (mins)</label>
                  <input
                    type="number"
                    min="1"
                    value={menuFormData.preparation_time}
                    onChange={(e) => setMenuFormData({ ...menuFormData, preparation_time: e.target.value })}
                    placeholder="10"
                    className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-white focus:outline-none focus:border-amber-400 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="text-slate-300 font-semibold block mb-1">Food Image</label>
                <input
                  type="file"
                  ref={menuFileInputRef}
                  onChange={handleMenuImageUpload}
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => menuFileInputRef.current?.click()}
                  className="mb-2 rounded-lg border border-dashed border-slate-600 px-3 py-2 text-slate-300 hover:border-amber-400"
                >
                  <Upload className="mr-2 inline h-4 w-4" />Choose image (PNG/JPG/WebP, max 2 MB)
                </button>
                <label className="text-slate-400 block mb-1">Or use an image URL</label>
                <input
                  type="url"
                  value={menuFormData.image}
                  onChange={(e) => setMenuFormData({ ...menuFormData, image: e.target.value })}
                  placeholder="https://images.unsplash.com/..."
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2 text-white focus:outline-none focus:border-amber-400 font-mono"
                />
              </div>

              <div className="flex items-center space-x-2 pt-1">
                <input
                  type="checkbox"
                  id="availCheck"
                  checked={menuFormData.availability}
                  onChange={(e) => setMenuFormData({ ...menuFormData, availability: e.target.checked })}
                  className="w-4 h-4 rounded text-amber-500 bg-slate-900 border-slate-700 focus:ring-0"
                />
                <label htmlFor="availCheck" className="text-slate-300 font-semibold cursor-pointer">
                  Available for ordering (In Stock)
                </label>
              </div>

              <div className="flex justify-end space-x-2 pt-4 border-t border-slate-700">
                <button
                  type="button"
                  onClick={() => setMenuModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-300 font-semibold text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={menuSaving}
                  className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs shadow-md"
                >
                  {menuSaving ? 'Saving...' : editingItem ? 'Save Changes' : 'Create Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL: DELETE CONFIRMATION (PRESERVES HISTORICAL ORDERS) */}
      {/* ======================================================== */}
      {deleteConfirmItem && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-800 max-w-sm w-full rounded-3xl border border-slate-700 p-6 space-y-4 shadow-2xl text-center">
            <div className="w-12 h-12 rounded-2xl bg-red-950 text-red-400 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>

            <h3 className="text-base font-bold text-white">
              Remove &quot;{deleteConfirmItem.food_name}&quot;?
            </h3>

            <p className="text-xs text-slate-400 leading-relaxed">
              This item will be removed from your active student menu. All past receipts, order records, and sales history will remain safely preserved.
            </p>

            <div className="flex space-x-3 pt-2">
              <button
                onClick={() => setDeleteConfirmItem(null)}
                className="flex-1 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-300 font-semibold text-xs"
              >
                Cancel
              </button>
              <button
                onClick={confirmDeleteItem}
                disabled={deleteProcessing}
                className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-md"
              >
                {deleteProcessing ? 'Removing...' : 'Confirm Remove'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
