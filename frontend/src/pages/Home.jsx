import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { getSocket } from '../services/socket';
import { useCart } from '../context/CartContext';
import {
  Clock,
  Sparkles,
  ArrowRight,
  Hourglass,
  Plus,
  Minus,
  ShoppingBag,
  MapPin,
  Check,
  Store,
  Search
} from 'lucide-react';

export const Home = () => {
  const { addToCart, items: cartItems } = useCart();

  const [canteens, setCanteens] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeCanteenId, setActiveCanteenId] = useState(1);
  const [menuItems, setMenuItems] = useState([]);
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [quantities, setQuantities] = useState({});
  const [addedToast, setAddedToast] = useState(null);
  const [failedImages, setFailedImages] = useState({});
  const [menuSearch, setMenuSearch] = useState('');

  useEffect(() => {
    fetchCanteens();

    const socket = getSocket();
    [1, 2, 3].forEach((cid) => {
      socket.emit('join_canteen', { canteenId: cid });
    });

    const handleQueueUpdate = (data) => {
      if (data?.canteenId && data?.estimatedWaitMinutes !== undefined) {
        setCanteens((prev) =>
          prev.map((c) =>
            Number(c.canteen_id) === Number(data.canteenId)
              ? { ...c, waiting_time: data.estimatedWaitMinutes }
              : c
          )
        );
      }
    };

    socket.on('queue_updated', handleQueueUpdate);

    return () => {
      socket.off('queue_updated', handleQueueUpdate);
    };
  }, []);

  useEffect(() => {
    if (activeCanteenId) {
      setMenuSearch('');
      fetchMenuForCanteen(activeCanteenId);
    }
  }, [activeCanteenId]);

  const fetchCanteens = async () => {
    try {
      const data = await api.getCanteens();
      if (data.success && data.canteens.length > 0) {
        setCanteens(data.canteens);
        setActiveCanteenId(data.canteens[0].canteen_id);
      }
    } catch (err) {
      console.error('Failed to load canteens from database:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchMenuForCanteen = async (canteenId) => {
    setLoadingMenu(true);
    try {
      const data = await api.getCanteenById(canteenId);
      if (data.success) {
        setMenuItems(data.items);
        // Initialize quantity state to 1 for all items
        const initialQty = {};
        data.items.forEach((item) => {
          initialQty[item.food_id] = 1;
        });
        setQuantities(initialQty);
      }
    } catch (err) {
      console.error('Failed to load menu records from MySQL:', err);
    } finally {
      setLoadingMenu(false);
    }
  };

  const handleQtyChange = (foodId, delta) => {
    setQuantities((prev) => {
      const current = prev[foodId] || 1;
      const updated = Math.max(1, current + delta);
      return { ...prev, [foodId]: updated };
    });
  };

  const handleAddToCart = async (item, canteen) => {
    const qty = quantities[item.food_id] || 1;
    const res = await addToCart(item, qty, canteen);
    if (res?.success) {
      setAddedToast({
        name: item.food_name,
        qty: qty
      });
      setTimeout(() => setAddedToast(null), 2500);
    }
  };

  const activeCanteen = canteens.find((c) => c.canteen_id === activeCanteenId);
  const filteredMenuItems = menuSearch.trim()
    ? menuItems.filter((item) =>
        item.food_name.toLowerCase().includes(menuSearch.trim().toLowerCase())
      )
    : menuItems;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Toast Notification */}
      {addedToast && (
        <div className="fixed bottom-6 right-6 z-50 bg-slate-900 text-white px-5 py-3.5 rounded-2xl shadow-xl flex items-center space-x-3 border border-slate-700 animate-in slide-in-from-bottom duration-200">
          <div className="w-7 h-7 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center font-bold">
            <Check className="w-4 h-4" />
          </div>
          <div className="text-xs">
            <span className="font-bold">{addedToast.qty}x {addedToast.name}</span> added to your cart!
          </div>
          <Link
            to="/cart"
            className="ml-3 px-3 py-1 rounded-lg bg-orange-600 hover:bg-orange-700 text-white font-bold text-xs"
          >
            View Cart
          </Link>
        </div>
      )}

      {/* Hero Banner Section */}
      <section className="relative overflow-hidden bg-gradient-to-b from-orange-50 via-white to-slate-50 pt-10 pb-16 border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">
          <div className="text-center max-w-3xl mx-auto space-y-4">
            <div className="inline-flex items-center space-x-2 px-3 py-1.5 rounded-full bg-orange-100 text-orange-700 text-xs font-semibold uppercase tracking-wider">
              <Sparkles className="w-4 h-4" />
              <span>Campus Smart Canteen System • Phase 2 Live</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-extrabold text-slate-900 tracking-tight leading-tight">
              Order Fresh From Any Campus Canteen
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed">
              Real-time operating hours, live waiting times, and direct database-backed menus. Add items to your cart from your preferred canteen with custom quantities.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
              <a
                href="#canteens"
                className="inline-flex items-center space-x-2 px-6 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-semibold text-sm shadow-md shadow-orange-600/30 transition hover:-translate-y-0.5"
              >
                <span>Browse Live Menus</span>
                <ArrowRight className="w-4 h-4" />
              </a>
              <Link
                to="/cart"
                className="inline-flex items-center space-x-2 px-6 py-3 rounded-xl bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm border border-slate-300 shadow-xs transition"
              >
                <ShoppingBag className="w-4 h-4 text-orange-600" />
                <span>View Cart ({cartItems.length})</span>
              </Link>
              <button
                type="button"
                onClick={() => window.dispatchEvent(new CustomEvent('open-canteen-ai'))}
                className="inline-flex items-center space-x-2 px-6 py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm shadow-xs transition cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-amber-400" />
                <span>Ask AI Assistant</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Responsive Student Dashboard: Three Canteen Cards */}
      <section id="canteens" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 w-full">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between mb-8">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
              Student Dashboard
            </span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight mt-0.5">
              Select A Campus Canteen
            </h2>
            <p className="text-slate-500 text-xs sm:text-sm mt-1">
              Live operating hours, waiting times, and real-time open/closed status from MySQL.
            </p>
          </div>
        </div>

        {loading ? (
          <div className="flex justify-center py-16">
            <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {canteens.map((canteen) => {
              const isSelected = canteen.canteen_id === activeCanteenId;
              const isOpen = canteen.status === 'Open';

              return (
                <div
                  key={canteen.canteen_id}
                  onClick={() => setActiveCanteenId(canteen.canteen_id)}
                  className={`bg-white rounded-3xl border cursor-pointer overflow-hidden transition-all duration-200 flex flex-col justify-between ${
                    isSelected
                      ? 'border-orange-500 ring-2 ring-orange-500/20 shadow-lg -translate-y-1'
                      : 'border-slate-200 hover:border-slate-300 shadow-sm hover:shadow'
                  }`}
                >
                  <div>
                    {/* Canteen Image */}
                    <div className="relative h-44 w-full bg-slate-100 overflow-hidden">
                      {canteen.image && !failedImages[`card-${canteen.canteen_id}`] ? (
                        <img
                          src={canteen.image}
                          alt={canteen.canteen_name}
                          onError={() =>
                            setFailedImages((prev) => ({
                              ...prev,
                              [`card-${canteen.canteen_id}`]: true
                            }))
                          }
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-400 px-4 text-center">
                          <Store className="w-8 h-8 mb-1.5 text-slate-300" />
                          <span className="text-xs font-semibold text-slate-500">
                            {canteen.canteen_name}
                          </span>
                          <span className="text-[11px] text-slate-400">
                            Canteen photo pending
                          </span>
                        </div>
                      )}
                      {/* Open/Closed Badge Overlay */}
                      <div className="absolute top-3 right-3">
                        <span
                          className={`inline-flex items-center space-x-1.5 px-3 py-1 rounded-full text-xs font-bold backdrop-blur-md shadow-sm ${
                            isOpen
                              ? 'bg-emerald-500/90 text-white border border-emerald-400'
                              : 'bg-rose-500/90 text-white border border-rose-400'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full ${
                              isOpen ? 'bg-white animate-pulse' : 'bg-white/80'
                            }`}
                          ></span>
                          <span>{canteen.status}</span>
                        </span>
                      </div>

                      <div className="absolute bottom-3 left-3">
                        <span className="px-2.5 py-1 rounded-xl bg-slate-900/80 backdrop-blur-md text-white text-[11px] font-bold">
                          Canteen #{canteen.canteen_id}
                        </span>
                      </div>
                    </div>

                    {/* Card Content */}
                    <div className="p-5 space-y-3">
                      <div className="space-y-1">
                        <h3 className="text-lg font-extrabold text-slate-900 leading-snug">
                          {canteen.canteen_name}
                        </h3>
                        {canteen.location && (
                          <p className="text-xs text-slate-500 flex items-start space-x-1.5">
                            <MapPin className="w-3.5 h-3.5 text-orange-500 flex-shrink-0 mt-0.5" />
                            <span>{canteen.location}</span>
                          </p>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs pt-1 border-t border-slate-100">
                        {/* Operating Hours */}
                        <div className="flex items-center space-x-2 text-slate-600">
                          <Clock className="w-4 h-4 text-orange-500 flex-shrink-0" />
                          <div>
                            <span className="text-[10px] text-slate-400 font-bold block">HOURS</span>
                            <span className="font-medium">
                              {canteen.opening_time.slice(0, 5)} - {canteen.closing_time.slice(0, 5)}
                            </span>
                          </div>
                        </div>

                        {/* Waiting Time */}
                        <div className="flex items-center space-x-2 text-slate-600">
                          <Hourglass className="w-4 h-4 text-amber-500 flex-shrink-0" />
                          <div>
                            <span className="text-[10px] text-slate-400 font-bold block">EST. WAIT</span>
                            <span className="font-semibold text-slate-800">
                              ~{canteen.waiting_time || 15} mins
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Select button */}
                  <div className="p-5 pt-0">
                    <button
                      className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 ${
                        isSelected
                          ? 'bg-orange-600 text-white shadow-sm'
                          : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                      }`}
                    >
                      <span>{isSelected ? '✓ Viewing This Menu' : 'Select Canteen'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Database-Connected Menu Grid */}
        <div className="mt-14 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-slate-200 pb-4 gap-2">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-orange-600">
                MySQL Connected Menu
              </span>
              <h3 className="text-2xl font-extrabold text-slate-900 mt-0.5">
                {activeCanteen?.canteen_name} Menu
              </h3>
              {activeCanteen?.location && (
                <p className="text-xs text-slate-500 flex items-center space-x-1 mt-0.5">
                  <MapPin className="w-3.5 h-3.5 text-orange-500" />
                  <span>{activeCanteen.location}</span>
                </p>
              )}
            </div>
            <div className="flex flex-col sm:flex-row sm:items-center gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={menuSearch}
                  onChange={(e) => setMenuSearch(e.target.value)}
                  placeholder="Search menu items..."
                  className="pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500 w-full sm:w-56"
                />
              </div>
              <span className="text-xs text-slate-500 bg-white px-3 py-1.5 rounded-xl border border-slate-200 font-medium w-fit">
                {menuSearch.trim()
                  ? `${filteredMenuItems.length} of ${menuItems.length} Items`
                  : `${menuItems.length} Database Items`}
              </span>
            </div>
          </div>

          {loadingMenu ? (
            <div className="flex justify-center py-16">
              <div className="w-8 h-8 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredMenuItems.map((item) => {
                const currentQty = quantities[item.food_id] || 1;
                const isCanteenOpen = activeCanteen?.status === 'Open';
                const canAddToCart = item.availability && isCanteenOpen;
                const numericPrice = parseFloat(item.price);
                const formattedPrice = Number.isInteger(numericPrice) ? numericPrice.toFixed(0) : numericPrice.toFixed(2);

                return (
                  <div
                    key={item.food_id}
                    className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-xs hover:shadow-md transition flex flex-col justify-between"
                  >
                    <div>
                      {/* Food Item Image (only rendered when explicitly provided) */}
                      {item.image && (
                        <div className="relative h-40 w-full bg-slate-100 overflow-hidden">
                          <img
                            src={item.image}
                            alt={item.food_name}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute top-3 right-3">
                            <span
                              className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold shadow-xs backdrop-blur-md ${
                                item.availability
                                  ? 'bg-emerald-500/90 text-white'
                                  : 'bg-slate-700/90 text-white'
                              }`}
                            >
                              {item.availability ? 'Available' : 'Sold Out'}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Content */}
                      <div className="p-5 space-y-2">
                        <div className="flex items-start justify-between gap-2">
                          <div className="space-y-1">
                            <h4 className="font-extrabold text-slate-900 text-base leading-snug">
                              {item.food_name}
                            </h4>
                            {!item.image && (
                              <span
                                className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  item.availability
                                    ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    : 'bg-slate-100 text-slate-600 border border-slate-200'
                                }`}
                              >
                                {item.availability ? 'Available' : 'Sold Out'}
                              </span>
                            )}
                          </div>
                          <span className="text-base font-black text-orange-600 font-mono flex-shrink-0">
                            ₹{formattedPrice}
                          </span>
                        </div>

                        {item.description && (
                          <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                            {item.description}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Quantity Control & Add to Cart Action */}
                    <div className="p-5 pt-0 border-t border-slate-100 mt-2 space-y-3">
                      <div className="flex items-center justify-between pt-3">
                        <span className="text-xs font-bold text-slate-500">Quantity</span>
                        <div className="flex items-center space-x-2 bg-slate-100 rounded-xl p-1">
                          <button
                            type="button"
                            disabled={!canAddToCart}
                            onClick={() => handleQtyChange(item.food_id, -1)}
                            className="w-6 h-6 rounded-lg bg-white hover:bg-slate-200 text-slate-700 flex items-center justify-center text-xs font-bold disabled:opacity-40 transition"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <span className="w-6 text-center font-bold text-xs text-slate-800 font-mono">
                            {currentQty}
                          </span>
                          <button
                            type="button"
                            disabled={!canAddToCart}
                            onClick={() => handleQtyChange(item.food_id, 1)}
                            className="w-6 h-6 rounded-lg bg-orange-600 hover:bg-orange-700 text-white flex items-center justify-center text-xs font-bold disabled:opacity-40 transition"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={!canAddToCart}
                        onClick={() => handleAddToCart(item, activeCanteen)}
                        className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center space-x-2 shadow-xs ${
                          canAddToCart
                            ? 'bg-orange-600 hover:bg-orange-700 text-white shadow-orange-600/20 hover:shadow'
                            : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                        }`}
                      >
                        <ShoppingBag className="w-3.5 h-3.5" />
                        <span>
                          {!isCanteenOpen
                            ? 'Canteen Closed'
                            : !item.availability
                            ? 'Out of Stock'
                            : `Add to Cart • ₹${(item.price * currentQty).toFixed(0)}`}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Section: Find Our Canteens */}
      {/* Requirement: "Add a section titled 'Find Our Canteens' with exactly three separate location images, one per canteen. Do not add maps, directions, routes, or map controls. Let each canteen admin upload or replace only their own location image." */}
      <section id="find-canteens" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 w-full border-t border-slate-200">
        <div className="mb-10 text-center max-w-2xl mx-auto space-y-2">
          <div className="inline-flex items-center space-x-1.5 px-3 py-1 rounded-full bg-slate-200 text-slate-700 text-xs font-bold uppercase tracking-wider">
            <MapPin className="w-3.5 h-3.5 text-orange-600" />
            <span>Campus Premises</span>
          </div>
          <h2 className="text-3xl font-extrabold text-slate-900 tracking-tight">
            Find Our Canteens
          </h2>
          <p className="text-slate-500 text-xs sm:text-sm">
            Visual premises and building entrance locations for each of our three campus dining facilities.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {canteens.map((canteen) => {
            const locImg = canteen.location_image || canteen.image;
            return (
              <div
                key={`loc-${canteen.canteen_id}`}
                className="bg-white rounded-3xl border border-slate-200 overflow-hidden shadow-sm flex flex-col justify-between"
              >
                <div>
                  {/* Exactly one separate location image per canteen */}
                  <div className="h-56 w-full bg-slate-100 overflow-hidden relative">
                    {locImg && !failedImages[`loc-${canteen.canteen_id}`] ? (
                      <img
                        src={locImg}
                        alt={`Location of ${canteen.canteen_name}`}
                        onError={() =>
                          setFailedImages((prev) => ({
                            ...prev,
                            [`loc-${canteen.canteen_id}`]: true
                          }))
                        }
                        className="w-full h-full object-cover hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-slate-100 text-slate-400 px-4 text-center">
                        <Store className="w-9 h-9 mb-2 text-slate-300" />
                        <span className="text-xs font-semibold text-slate-500">
                          {canteen.canteen_name}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          Canteen photo pending
                        </span>
                      </div>
                    )}
                    <div className="absolute top-3 left-3">
                      <span className="px-3 py-1 rounded-xl bg-slate-900/80 backdrop-blur-md text-white text-xs font-bold">
                        {canteen.canteen_name}
                      </span>
                    </div>
                  </div>

                  <div className="p-6 space-y-2">
                    <h3 className="text-lg font-bold text-slate-900">
                      {canteen.canteen_name}
                    </h3>
                    <div className="flex items-center text-xs text-slate-500 space-x-1">
                      <Clock className="w-3.5 h-3.5 text-orange-500" />
                      <span>
                        Open Daily: {canteen.opening_time.slice(0, 5)} - {canteen.closing_time.slice(0, 5)}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-6 pb-6">
                  <span className="inline-flex items-center space-x-1.5 text-xs font-semibold text-slate-700 bg-slate-100 px-3 py-1.5 rounded-xl border border-slate-200">
                    <MapPin className="w-3.5 h-3.5 text-orange-600 flex-shrink-0" />
                    <span>{canteen.location || `Canteen #${canteen.canteen_id}`}</span>
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-white border-t border-slate-200 py-8 mt-auto">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 text-center text-xs text-slate-400 space-y-1">
          <p>© 2026 CampusBite – College Canteen Smart Food Ordering System. Phase 2 Release.</p>
          <p>Connected to MySQL Database • Role-Based Authentication • Independent Canteen Isolation</p>
        </div>
      </footer>
    </div>
  );
};
