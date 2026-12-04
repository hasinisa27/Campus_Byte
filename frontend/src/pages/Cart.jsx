import { Link, useNavigate } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { ShoppingBag, Plus, Minus, Trash2, ArrowLeft, ArrowRight, Store, AlertCircle } from 'lucide-react';

export const Cart = () => {
  const navigate = useNavigate();
  const { items, canteenName, subtotal, total, totalCount, updateQuantity, removeItem, clearCart } = useCart();

  if (items.length === 0) {
    return (
      <div className="min-h-screen bg-slate-50 py-16 px-4 sm:px-6 lg:px-8 flex flex-col justify-center items-center text-center">
        <div className="w-20 h-20 bg-orange-100 text-orange-600 rounded-3xl flex items-center justify-center mb-6 shadow-inner">
          <ShoppingBag className="w-10 h-10" />
        </div>
        <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
          Your Cart is Empty
        </h2>
        <p className="mt-2 text-sm text-slate-500 max-w-sm">
          Looks like you haven&apos;t added any delicious food items from our campus canteens yet.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex items-center space-x-2 px-6 py-3 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-semibold text-sm shadow-md shadow-orange-600/30 transition hover:-translate-y-0.5"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Browse Campus Canteens</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-4xl mx-auto space-y-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center space-x-2 text-xs font-bold uppercase tracking-wider text-orange-600 mb-1">
              <Store className="w-4 h-4" />
              <span>Ordering from {canteenName}</span>
            </div>
            <h1 className="text-3xl font-extrabold text-slate-900 tracking-tight">
              Review Your Cart
            </h1>
            <p className="text-xs text-slate-500 mt-0.5">
              Items from one canteen only • {totalCount} {totalCount === 1 ? 'item' : 'items'} selected
            </p>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={clearCart}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-xl transition border border-slate-200"
            >
              Clear Cart
            </button>
            <Link
              to="/"
              className="px-4 py-2 text-xs font-semibold text-orange-600 hover:bg-orange-50 rounded-xl transition border border-orange-200"
            >
              + Add More Items
            </Link>
          </div>
        </div>

        {/* Cart Layout: List & Summary */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-start">
          {/* Items List */}
          <div className="lg:col-span-2 space-y-4">
            {items.map((item) => (
              <div
                key={item.food_id}
                className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-sm flex items-center justify-between gap-4 transition hover:border-slate-300"
              >
                <div className="flex items-center space-x-4">
                  {item.image && (
                    <img
                      src={item.image}
                      alt={item.food_name}
                      className="w-16 h-16 rounded-2xl object-cover bg-slate-100 flex-shrink-0 border border-slate-100"
                    />
                  )}
                  <div>
                    <h3 className="font-bold text-slate-900 text-sm sm:text-base">
                      {item.food_name}
                    </h3>
                    <p className="text-xs font-medium text-slate-500">
                      ₹{parseFloat(item.price).toFixed(2)} each
                    </p>
                    <span className="text-xs font-extrabold text-orange-600 sm:hidden block mt-1">
                      Total: ₹{(item.price * item.quantity).toFixed(2)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center space-x-4">
                  {/* Quantity Control */}
                  <div className="flex items-center space-x-2 bg-slate-50 border border-slate-200 rounded-2xl p-1">
                    <button
                      onClick={() => updateQuantity(item.food_id, item.quantity - 1)}
                      className="w-7 h-7 rounded-xl bg-white hover:bg-slate-200 text-slate-700 flex items-center justify-center transition shadow-xs text-xs font-bold"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-7 text-center font-bold text-xs text-slate-800 font-mono">
                      {item.quantity}
                    </span>
                    <button
                      onClick={() => updateQuantity(item.food_id, item.quantity + 1)}
                      className="w-7 h-7 rounded-xl bg-orange-600 hover:bg-orange-700 text-white flex items-center justify-center transition shadow-xs text-xs font-bold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <span className="text-sm font-extrabold text-slate-900 hidden sm:block w-20 text-right">
                    ₹{(item.price * item.quantity).toFixed(2)}
                  </span>

                  <button
                    onClick={() => removeItem(item.food_id)}
                    title="Remove item"
                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-xl transition"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}

            {/* Note banner */}
            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80 flex items-start space-x-3 text-amber-800 text-xs">
              <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5 text-amber-600" />
              <span>
                Orders are freshly prepared directly at <strong>{canteenName}</strong>. You cannot combine items from other canteens in the same token.
              </span>
            </div>
          </div>

          {/* Order Summary Card */}
          <div className="bg-white p-6 rounded-3xl border border-slate-200 shadow-sm space-y-6">
            <h2 className="text-lg font-bold text-slate-900 border-b border-slate-100 pb-3">
              Order Summary
            </h2>

            <div className="space-y-3 text-sm">
              <div className="flex justify-between text-slate-600 text-xs">
                <span>Subtotal ({totalCount} items)</span>
                <span className="font-semibold text-slate-900 font-mono">₹{subtotal.toFixed(2)}</span>
              </div>
              <div className="flex justify-between text-slate-600 text-xs">
                <span>Platform / Token Fee</span>
                <span className="text-emerald-600 font-semibold font-mono">FREE (Phase 2)</span>
              </div>
              <div className="pt-3 border-t border-slate-100 flex justify-between text-base font-extrabold text-slate-900">
                <span>Total Amount</span>
                <span className="text-orange-600 font-mono">₹{total.toFixed(2)}</span>
              </div>
            </div>

            <div className="pt-2">
              <button
                onClick={() => navigate('/checkout')}
                className="w-full py-3.5 px-4 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-bold text-sm shadow-md shadow-orange-600/30 transition hover:shadow flex items-center justify-center space-x-2 cursor-pointer"
              >
                <span>Proceed to Checkout</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <p className="text-[11px] text-center text-slate-400 mt-2">
                Secure checkout with UPI, Cash, or Razorpay
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
