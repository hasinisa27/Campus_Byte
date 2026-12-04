import { createContext, useContext, useState, useEffect } from 'react';
import { useAuth } from './AuthContext';

const CartContext = createContext(null);
const EMPTY_CART = { items: [], canteenId: null, canteenName: '' };

const readCart = (storageKey) => {
  try {
    const saved = localStorage.getItem(storageKey);
    return saved ? JSON.parse(saved) : { ...EMPTY_CART };
  } catch {
    return { ...EMPTY_CART };
  }
};

export const CartProvider = ({ children }) => {
  const { user, role, loading: authLoading } = useAuth();
  const studentId = role === 'student' ? (user?.student_id ?? user?.id) : null;
  const storageKey = studentId ? `canteen_cart_student_${studentId}` : 'canteen_cart_guest';
  const [cart, setCart] = useState(() => ({ ...EMPTY_CART }));
  const [loadedStorageKey, setLoadedStorageKey] = useState(null);

  const [conflictModal, setConflictModal] = useState(null);

  useEffect(() => {
    if (authLoading) return undefined;

    // Discard the old shared cart key so it cannot be inherited by another student.
    localStorage.removeItem('canteen_cart');
    setCart(readCart(storageKey));
    setLoadedStorageKey(storageKey);

    const handleStorage = (event) => {
      if (event.key === storageKey) {
        setCart(event.newValue ? readCart(storageKey) : { ...EMPTY_CART });
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [storageKey, authLoading]);

  useEffect(() => {
    if (authLoading || loadedStorageKey !== storageKey) return;
    try {
      localStorage.setItem(storageKey, JSON.stringify(cart));
    } catch (e) {
      console.error('Failed to save cart to localStorage', e);
    }
  }, [cart, storageKey, loadedStorageKey, authLoading]);

  // Add to cart with single-canteen constraint
  const addToCart = (item, quantity = 1, canteen) => {
    const qty = Math.max(1, parseInt(quantity) || 1);

    // Single-canteen validation rule
    if (cart.canteenId && cart.items.length > 0 && cart.canteenId !== canteen.canteen_id) {
      return new Promise((resolve) => {
        setConflictModal({
          currentCanteenName: cart.canteenName,
          newCanteenName: canteen.canteen_name,
          onConfirm: () => {
            // Clear previous canteen items and add the new one
            setCart({
              canteenId: canteen.canteen_id,
              canteenName: canteen.canteen_name,
              items: [
                {
                  food_id: item.food_id,
                  canteen_id: canteen.canteen_id,
                  canteen_name: canteen.canteen_name,
                  food_name: item.food_name,
                  price: parseFloat(item.price),
                  image: item.image,
                  quantity: qty
                }
              ]
            });
            setConflictModal(null);
            resolve({ success: true, replaced: true });
          },
          onCancel: () => {
            setConflictModal(null);
            resolve({ success: false, cancelled: true });
          }
        });
      });
    }

    // Same canteen or empty cart
    setCart((prev) => {
      const existingIndex = prev.items.findIndex((i) => i.food_id === item.food_id);
      let updatedItems = [...prev.items];

      if (existingIndex > -1) {
        updatedItems[existingIndex] = {
          ...updatedItems[existingIndex],
          quantity: updatedItems[existingIndex].quantity + qty
        };
      } else {
        updatedItems.push({
          food_id: item.food_id,
          canteen_id: canteen.canteen_id,
          canteen_name: canteen.canteen_name,
          food_name: item.food_name,
          price: parseFloat(item.price),
          image: item.image,
          quantity: qty
        });
      }

      return {
        canteenId: canteen.canteen_id,
        canteenName: canteen.canteen_name,
        items: updatedItems
      };
    });

    return Promise.resolve({ success: true });
  };

  const updateQuantity = (foodId, newQty) => {
    if (newQty <= 0) {
      removeItem(foodId);
      return;
    }

    setCart((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.food_id === foodId ? { ...item, quantity: newQty } : item
      )
    }));
  };

  const removeItem = (foodId) => {
    setCart((prev) => {
      const remaining = prev.items.filter((item) => item.food_id !== foodId);
      return {
        canteenId: remaining.length === 0 ? null : prev.canteenId,
        canteenName: remaining.length === 0 ? '' : prev.canteenName,
        items: remaining
      };
    });
  };

  const clearCart = () => {
    setCart({ items: [], canteenId: null, canteenName: '' });
  };

  const totalCount = cart.items.reduce((sum, item) => sum + item.quantity, 0);
  const subtotal = cart.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const total = subtotal; // Subtotal and total match in Phase 2

  return (
    <CartContext.Provider
      value={{
        cart,
        items: cart.items,
        canteenId: cart.canteenId,
        canteenName: cart.canteenName,
        totalCount,
        subtotal,
        total,
        addToCart,
        updateQuantity,
        removeItem,
        clearCart,
        conflictModal
      }}
    >
      {children}

      {/* Cross-Canteen Conflict Modal */}
      {conflictModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4 animate-in fade-in">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-600 flex items-center justify-center font-bold text-xl mx-auto">
              !
            </div>
            <div className="text-center space-y-2">
              <h3 className="text-lg font-extrabold text-slate-900">
                Replace Current Cart?
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Your cart currently contains items from <strong className="text-slate-900">{conflictModal.currentCanteenName}</strong>. Orders can only be placed from one canteen at a time.
              </p>
              <p className="text-xs text-slate-500">
                Would you like to clear your current cart and add this item from <strong className="text-orange-600">{conflictModal.newCanteenName}</strong> instead?
              </p>
            </div>
            <div className="flex gap-3 pt-2">
              <button
                onClick={conflictModal.onCancel}
                className="flex-1 py-2.5 rounded-xl border border-slate-300 text-slate-700 font-semibold text-xs hover:bg-slate-50 transition"
              >
                Keep Current Cart
              </button>
              <button
                onClick={conflictModal.onConfirm}
                className="flex-1 py-2.5 rounded-xl bg-orange-600 text-white font-semibold text-xs hover:bg-orange-700 transition shadow-sm"
              >
                Clear & Switch
              </button>
            </div>
          </div>
        </div>
      )}
    </CartContext.Provider>
  );
};

export const useCart = () => {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error('useCart must be used within a CartProvider');
  }
  return context;
};
