import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import { CartProvider } from './context/CartContext';
import { Navbar } from './components/Navbar';
import { ProtectedRoute } from './components/ProtectedRoute';
import { AiAssistant } from './components/AiAssistant';

import { Home } from './pages/Home';
import { Cart } from './pages/Cart';
import { Checkout } from './pages/Checkout';
import { TokenReceipt } from './pages/TokenReceipt';
import { StudentLogin } from './pages/StudentLogin';
import { StudentRegister } from './pages/StudentRegister';
import { StudentProfile } from './pages/StudentProfile';
import { OrderHistory } from './pages/OrderHistory';
import { AdminLogin } from './pages/AdminLogin';
import { AdminDashboard } from './pages/AdminDashboard';

// Layout wrapper for Student/Public pages (with student-facing Navbar & AI Canteen Assistant)
const StudentLayout = ({ children }) => (
  <>
    <Navbar />
    {children}
    <AiAssistant />
  </>
);

function App() {
  return (
    <AuthProvider>
      <CartProvider>
        <BrowserRouter>
          <Routes>
            {/* Public & Student Routes (includes Student Navigation Navbar) */}
            <Route
              path="/"
              element={
                <StudentLayout>
                  <Home />
                </StudentLayout>
              }
            />
            <Route
              path="/cart"
              element={
                <StudentLayout>
                  <Cart />
                </StudentLayout>
              }
            />
            <Route
              path="/login"
              element={
                <StudentLayout>
                  <StudentLogin />
                </StudentLayout>
              }
            />
            <Route
              path="/register"
              element={
                <StudentLayout>
                  <StudentRegister />
                </StudentLayout>
              }
            />

            {/* Protected Student Routes */}
            <Route
              path="/profile"
              element={
                <ProtectedRoute allowedRole="student">
                  <StudentLayout>
                    <StudentProfile />
                  </StudentLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/checkout"
              element={
                <ProtectedRoute allowedRole="student">
                  <StudentLayout>
                    <Checkout />
                  </StudentLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/receipt/:orderId"
              element={
                <ProtectedRoute allowedRole="student">
                  <StudentLayout>
                    <TokenReceipt />
                  </StudentLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/orders"
              element={
                <ProtectedRoute allowedRole="student">
                  <StudentLayout>
                    <OrderHistory />
                  </StudentLayout>
                </ProtectedRoute>
              }
            />
            <Route
              path="/order-history"
              element={
                <ProtectedRoute allowedRole="student">
                  <StudentLayout>
                    <OrderHistory />
                  </StudentLayout>
                </ProtectedRoute>
              }
            />

            {/* Separate Admin Routes (Dedicated layout, NOT in student navbar) */}
            <Route path="/admin/login" element={<AdminLogin />} />
            <Route
              path="/admin/dashboard"
              element={
                <ProtectedRoute allowedRole="admin">
                  <AdminDashboard />
                </ProtectedRoute>
              }
            />

            {/* Fallback */}
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </BrowserRouter>
      </CartProvider>
    </AuthProvider>
  );
}

export default App;
