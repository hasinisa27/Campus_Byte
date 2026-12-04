import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { Shield, Lock, Mail, ArrowRight, AlertCircle } from 'lucide-react';

export const AdminLogin = () => {
  const { loginAdmin, isAuthenticated, isAdmin } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // If already logged in as admin, redirect to admin dashboard
  React.useEffect(() => {
    if (isAuthenticated && isAdmin) {
      navigate('/admin/dashboard', { replace: true });
    }
  }, [isAuthenticated, isAdmin, navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!email.trim() || !password) {
      setError('Please provide your admin email and password.');
      return;
    }

    setLoading(true);
    try {
      await loginAdmin(email.trim(), password);
      navigate('/admin/dashboard', { replace: true });
    } catch (err) {
      setError(err.message || 'Admin authentication failed.');
    } finally {
      setLoading(false);
    }
  };

  const fillQuickCredentials = (adminEmail) => {
    setEmail(adminEmail);
    setPassword('Admin@123');
  };

  return (
    <div className="min-h-screen bg-slate-900 flex flex-col justify-center py-12 sm:px-6 lg:px-8 text-white">
      <div className="sm:mx-auto sm:w-full sm:max-w-md text-center">
        <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-500 to-orange-600 flex items-center justify-center text-white shadow-xl shadow-orange-500/20 mx-auto mb-4">
          <Shield className="w-7 h-7" />
        </div>
        <h2 className="text-3xl font-extrabold tracking-tight text-white">
          Canteen Admin Portal
        </h2>
        <p className="mt-2 text-sm text-slate-400">
          Dedicated administrative authentication for Canteen Managers
        </p>
      </div>

      <div className="mt-8 sm:mx-auto sm:w-full sm:max-w-md px-4 sm:px-0">
        <div className="bg-slate-800/90 backdrop-blur-md py-8 px-6 sm:px-10 rounded-3xl shadow-2xl border border-slate-700">
          {error && (
            <div className="mb-6 p-4 rounded-2xl bg-red-950/60 border border-red-800 flex items-start space-x-3 text-red-200 text-sm animate-in fade-in">
              <AlertCircle className="w-5 h-5 flex-shrink-0 mt-0.5 text-red-400" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                Canteen Admin Email
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                  <Mail className="w-5 h-5" />
                </div>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="admin1@canteen.edu"
                  className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-900/80 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-300 mb-2">
                Admin Password
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
                  <Lock className="w-5 h-5" />
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter admin password"
                  className="w-full pl-11 pr-4 py-3 rounded-xl bg-slate-900/80 border border-slate-700 text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-amber-500 focus:border-transparent transition text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-semibold text-sm shadow-lg shadow-orange-500/20 transition hover:shadow flex items-center justify-center space-x-2 disabled:opacity-50"
            >
              {loading ? (
                <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
              ) : (
                <>
                  <span>Sign In as Canteen Admin</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </button>
          </form>

          {/* Quick Select Admin Credentials for Evaluation */}
          <div className="mt-8 pt-6 border-t border-slate-700/60">
            <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-3">
              Independent Canteen Admin Accounts (Password: Admin@123)
            </span>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => fillQuickCredentials('admin1@canteen.edu')}
                className="p-2 text-center rounded-xl bg-slate-700/60 hover:bg-slate-700 border border-slate-600/60 text-xs transition"
              >
                <div className="font-bold text-amber-400">Admin 1</div>
                <div className="text-[10px] text-slate-400">Coffee Kuteera</div>
              </button>

              <button
                type="button"
                onClick={() => fillQuickCredentials('admin2@canteen.edu')}
                className="p-2 text-center rounded-xl bg-slate-700/60 hover:bg-slate-700 border border-slate-600/60 text-xs transition"
              >
                <div className="font-bold text-amber-400">Admin 2</div>
                <div className="text-[10px] text-slate-400">Sip and Snack Cafe</div>
              </button>

              <button
                type="button"
                onClick={() => fillQuickCredentials('admin3@canteen.edu')}
                className="p-2 text-center rounded-xl bg-slate-700/60 hover:bg-slate-700 border border-slate-600/60 text-xs transition"
              >
                <div className="font-bold text-amber-400">Admin 3</div>
                <div className="text-[10px] text-slate-400">Vidyarthi Khana</div>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
