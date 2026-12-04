import { createContext, useContext, useState, useEffect } from 'react';
import { api } from '../services/api';

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(localStorage.getItem('canteen_token') || null);
  const [role, setRole] = useState(localStorage.getItem('canteen_role') || null);
  const [loading, setLoading] = useState(true);

  // Initialize auth state
  useEffect(() => {
    const initializeAuth = async () => {
      const storedToken = localStorage.getItem('canteen_token');
      const storedRole = localStorage.getItem('canteen_role');

      if (!storedToken || !storedRole) {
        setLoading(false);
        return;
      }

      try {
        if (storedRole === 'student') {
          const res = await api.getStudentProfile();
          setUser(res.user);
        } else if (storedRole === 'admin') {
          const res = await api.getAdminProfile();
          setUser(res.user);
        }
      } catch (err) {
        console.warn('Session expired or invalid:', err.message);
        logout();
      } finally {
        setLoading(false);
      }
    };

    initializeAuth();
  }, []);

  // Student Login
  const loginStudent = async (identifier, password) => {
    const res = await api.loginStudent({ identifier, password });
    if (res.success && res.token) {
      localStorage.setItem('canteen_token', res.token);
      localStorage.setItem('canteen_role', 'student');
      setToken(res.token);
      setRole('student');
      setUser(res.user);
      return res.user;
    }
  };

  // Student Registration
  const registerStudent = async (userData) => {
    const res = await api.registerStudent(userData);
    if (res.success && res.token) {
      localStorage.setItem('canteen_token', res.token);
      localStorage.setItem('canteen_role', 'student');
      setToken(res.token);
      setRole('student');
      setUser(res.user);
      return res.user;
    }
  };

  // Admin Login
  const loginAdmin = async (email, password) => {
    const res = await api.loginAdmin({ email, password });
    if (res.success && res.token) {
      localStorage.setItem('canteen_token', res.token);
      localStorage.setItem('canteen_role', 'admin');
      setToken(res.token);
      setRole('admin');
      setUser(res.user);
      return res.user;
    }
  };

  // Logout
  const logout = () => {
    localStorage.removeItem('canteen_token');
    localStorage.removeItem('canteen_role');
    setToken(null);
    setRole(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        role,
        loading,
        isAuthenticated: !!token && !!user,
        isStudent: role === 'student',
        isAdmin: role === 'admin',
        loginStudent,
        registerStudent,
        loginAdmin,
        logout,
        setUser
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
