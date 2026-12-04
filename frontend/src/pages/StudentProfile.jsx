import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';
import {
  Hash,
  Mail,
  Phone,
  Calendar,
  LogOut,
  CheckCircle2,
  Clock,
  ArrowRight
} from 'lucide-react';

export const StudentProfile = () => {
  const { user, logout, setUser } = useAuth();
  const navigate = useNavigate();
  const [profile, setProfile] = useState(user || null);
  const [loading, setLoading] = useState(!user);

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const res = await api.getStudentProfile();
        if (res.success) {
          setProfile(res.user);
          setUser(res.user);
        }
      } catch (err) {
        console.error('Failed to load profile:', err);
      } finally {
        setLoading(false);
      }
    };

    fetchProfile();
  }, [setUser]);

  const handleLogout = () => {
    logout();
    navigate('/');
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-10 h-10 border-4 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl mx-auto space-y-8">
        {/* Profile Header */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-6">
          <div className="flex items-center space-x-5">
            <div className="w-20 h-20 rounded-2xl bg-gradient-to-tr from-orange-500 to-amber-400 flex items-center justify-center text-white text-3xl font-black shadow-md shadow-orange-500/20">
              {profile?.name ? profile.name.charAt(0).toUpperCase() : 'S'}
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <h1 className="text-2xl font-extrabold text-slate-900">{profile?.name}</h1>
                <span className="inline-flex items-center space-x-1 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>Verified Student</span>
                </span>
              </div>
              <p className="text-sm font-mono text-orange-600 font-bold mt-1">USN: {profile?.usn}</p>
              <p className="text-xs text-slate-400 mt-0.5">Role: Student • College Canteen System</p>
            </div>
          </div>

          <div>
            <button
              onClick={handleLogout}
              className="inline-flex items-center space-x-2 px-5 py-2.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-sm font-semibold transition"
            >
              <LogOut className="w-4 h-4" />
              <span>Sign Out</span>
            </button>
          </div>
        </div>

        {/* Profile Information Cards */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-6">
          <h2 className="text-lg font-bold text-slate-900 border-b border-slate-100 pb-4">
            Institutional Student Details
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start space-x-3">
              <Hash className="w-5 h-5 text-orange-600 mt-0.5" />
              <div>
                <span className="text-xs text-slate-400 font-bold uppercase tracking-wider block">
                  USN (University Seat Number)
                </span>
                <span className="text-sm font-bold text-slate-800 font-mono mt-0.5 block">
                  {profile?.usn}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start space-x-3">
              <Mail className="w-5 h-5 text-orange-600 mt-0.5" />
              <div>
                <span className="text-xs text-slate-400 font-bold uppercase tracking-wider block">
                  Registered Email
                </span>
                <span className="text-sm font-medium text-slate-800 mt-0.5 block">
                  {profile?.email}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start space-x-3">
              <Phone className="w-5 h-5 text-orange-600 mt-0.5" />
              <div>
                <span className="text-xs text-slate-400 font-bold uppercase tracking-wider block">
                  Contact Phone
                </span>
                <span className="text-sm font-medium text-slate-800 mt-0.5 block">
                  {profile?.phone}
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-100 flex items-start space-x-3">
              <Calendar className="w-5 h-5 text-orange-600 mt-0.5" />
              <div>
                <span className="text-xs text-slate-400 font-bold uppercase tracking-wider block">
                  Account Created
                </span>
                <span className="text-sm font-medium text-slate-800 mt-0.5 block">
                  {profile?.created_at ? new Date(profile.created_at).toLocaleDateString() : 'Active Member'}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Order History Card */}
        <div className="p-6 rounded-3xl bg-gradient-to-r from-orange-500 to-amber-500 text-white shadow-md flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start space-x-2">
              <Clock className="w-5 h-5 text-orange-200" />
              <h3 className="font-extrabold text-base">My Order History & Live Tokens</h3>
            </div>
            <p className="text-xs text-orange-100">
              Track your active orders, monitor preparation progress, and review past completed canteen orders.
            </p>
          </div>
          <Link
            to="/orders"
            className="px-5 py-2.5 rounded-xl bg-white text-orange-600 hover:bg-orange-50 font-bold text-xs shadow-sm transition whitespace-nowrap inline-flex items-center space-x-1.5"
          >
            <span>View Order History</span>
            <ArrowRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Phase Status Banner */}
        <div className="p-6 rounded-3xl bg-slate-100 border border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="space-y-1 text-center sm:text-left">
            <h3 className="font-bold text-slate-800 text-base">Browse Campus Canteens</h3>
            <p className="text-xs text-slate-500">
              Order freshly prepared food from all 3 campus canteens with online or counter payments.
            </p>
          </div>
          <button
            onClick={() => navigate('/')}
            className="px-5 py-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 text-white font-semibold text-xs shadow-sm transition whitespace-nowrap"
          >
            Browse Canteens
          </button>
        </div>
      </div>
    </div>
  );
};
