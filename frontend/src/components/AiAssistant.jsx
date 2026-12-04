import { useState, useEffect, useRef } from 'react';
import { useCart } from '../context/CartContext';
import { api } from '../services/api';
import {
  Sparkles,
  Send,
  X,
  Plus,
  Check,
  AlertCircle,
  Clock,
  MapPin,
  RotateCcw,
  Store
} from 'lucide-react';

const QUICK_PROMPTS = [
  'What can I get under ₹50?',
  'Which canteen is open now?',
  'Snacks under ₹30',
  'Cold drinks or shakes'
];

export const AiAssistant = () => {
  const { addToCart } = useCart();

  const [isOpen, setIsOpen] = useState(false);
  const [aiStatus, setAiStatus] = useState({ checked: false, configured: true, message: '' });
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [addedFeedback, setAddedFeedback] = useState({});
  const scrollRef = useRef(null);

  // Allow any button in student pages (e.g., Home hero) to open the assistant
  useEffect(() => {
    const handleOpenEvent = () => setIsOpen(true);
    window.addEventListener('open-canteen-ai', handleOpenEvent);
    return () => window.removeEventListener('open-canteen-ai', handleOpenEvent);
  }, []);

  // Check AI configuration status when opened
  useEffect(() => {
    if (!isOpen || aiStatus.checked) return;
    let active = true;
    api
      .getAiStatus()
      .then((res) => {
        if (!active) return;
        setAiStatus({
          checked: true,
          configured: Boolean(res.configured),
          message: res.message || ''
        });
      })
      .catch(() => {
        if (!active) return;
        setAiStatus({
          checked: true,
          configured: false,
          message: 'Could not reach the backend AI status endpoint. Make sure the backend server is running.'
        });
      });
    return () => {
      active = false;
    };
  }, [isOpen, aiStatus.checked]);

  // Auto-scroll to newest message
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, isOpen]);

  const sendQuestion = async (questionText) => {
    const trimmed = questionText.trim();
    if (!trimmed || loading) return;

    const userMsg = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: trimmed
    };

    const historyPayload = messages
      .filter((m) => !m.isError)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const res = await api.askAiAssistant(trimmed, historyPayload);
      setAiStatus((prev) => ({ ...prev, checked: true, configured: true }));
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.reply,
          recommendedItems: res.recommendedItems || [],
          recommendedCanteens: res.recommendedCanteens || [],
          contextTime: res.contextTime || ''
        }
      ]);
    } catch (err) {
      const notConfigured = err?.data?.configured === false;
      if (notConfigured) {
        setAiStatus({
          checked: true,
          configured: false,
          message: err.message
        });
      }
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: 'assistant',
          isError: true,
          text:
            err.message ||
            'Something went wrong while asking the AI Canteen Assistant. Please try again.'
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    sendQuestion(input);
  };

  const handleAddRecommendedItem = async (item) => {
    const canteenObj = {
      canteen_id: item.canteen_id,
      canteen_name: item.canteen_name
    };
    const res = await addToCart(item, 1, canteenObj);
    if (res?.success) {
      setAddedFeedback((prev) => ({ ...prev, [item.food_id]: true }));
      setTimeout(() => {
        setAddedFeedback((prev) => ({ ...prev, [item.food_id]: false }));
      }, 1800);
    }
  };

  const formatPrice = (price) => {
    const num = Number(price);
    return Number.isInteger(num) ? num.toFixed(0) : num.toFixed(2);
  };

  return (
    <>
      {/* Floating Launcher Button */}
      {!isOpen && (
        <button
          type="button"
          onClick={() => setIsOpen(true)}
          aria-label="Open AI Canteen Assistant"
          className="fixed bottom-5 right-5 z-40 inline-flex items-center space-x-2 px-4 py-3 rounded-full bg-gradient-to-r from-orange-600 to-amber-500 hover:from-orange-700 hover:to-amber-600 text-white font-bold text-xs sm:text-sm shadow-xl shadow-orange-600/30 transition hover:-translate-y-0.5 cursor-pointer"
        >
          <Sparkles className="w-4 h-4 flex-shrink-0" />
          <span>Ask Canteen AI</span>
        </button>
      )}

      {/* Responsive Chat Drawer / Panel */}
      {isOpen && (
        <div className="fixed inset-x-3 bottom-3 top-16 sm:inset-auto sm:bottom-5 sm:right-5 sm:w-[410px] sm:max-w-[calc(100vw-2.5rem)] sm:h-[580px] sm:max-h-[84vh] z-50 bg-white rounded-3xl border border-slate-200 shadow-2xl flex flex-col overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-orange-600 to-amber-500 text-white px-5 py-4 flex items-center justify-between flex-shrink-0">
            <div className="flex items-center space-x-2.5">
              <div className="w-9 h-9 rounded-2xl bg-white/20 backdrop-blur-sm flex items-center justify-center">
                <Sparkles className="w-5 h-5 text-white" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold leading-tight">AI Canteen Assistant</h2>
                <p className="text-[11px] text-orange-100 font-medium">
                  Grounded in live menus, prices &amp; hours
                </p>
              </div>
            </div>

            <div className="flex items-center space-x-1">
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  title="Clear chat"
                  className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 transition cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                title="Close assistant"
                className="p-2 rounded-xl text-white/80 hover:text-white hover:bg-white/15 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Unconfigured Provider Banner */}
          {aiStatus.checked && !aiStatus.configured && (
            <div className="mx-4 mt-3 p-3 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-start space-x-2.5 flex-shrink-0">
              <AlertCircle className="w-4 h-4 text-amber-600 flex-shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">AI Provider Not Configured</div>
                <p className="text-[11px] leading-relaxed text-amber-800">
                  {aiStatus.message ||
                    'Set GEMINI_API_KEY in backend/.env and restart the backend server to enable live AI responses.'}
                </p>
              </div>
            </div>
          )}

          {/* Messages Scroll Area */}
          <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4 bg-slate-50/70">
            {messages.length === 0 ? (
              <div className="space-y-4 py-2">
                <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-2xs text-xs text-slate-600 space-y-1.5">
                  <p className="font-bold text-slate-900">
                    Hi! Ask me anything about CampusBite canteens and menus.
                  </p>
                  <p className="leading-relaxed">
                    I check real-time MySQL menu prices, item availability, and canteen opening hours—so I won&apos;t guess or invent items.
                  </p>
                </div>

                <div className="space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 block">
                    Try Asking
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {QUICK_PROMPTS.map((prompt) => (
                      <button
                        key={prompt}
                        type="button"
                        onClick={() => sendQuestion(prompt)}
                        disabled={loading}
                        className="px-3 py-1.5 rounded-xl bg-white hover:bg-orange-50 text-slate-700 hover:text-orange-700 border border-slate-200 hover:border-orange-300 text-xs font-medium transition shadow-2xs cursor-pointer text-left"
                      >
                        {prompt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'} space-y-2`}
                >
                  <div
                    className={`max-w-[88%] px-3.5 py-2.5 rounded-2xl text-xs leading-relaxed whitespace-pre-line ${
                      msg.role === 'user'
                        ? 'bg-orange-600 text-white rounded-br-md shadow-xs font-medium'
                        : msg.isError
                        ? 'bg-red-50 text-red-800 border border-red-200 rounded-bl-md'
                        : 'bg-white text-slate-800 border border-slate-200 rounded-bl-md shadow-2xs'
                    }`}
                  >
                    {msg.text}
                  </div>

                  {/* Grounded Canteen Cards */}
                  {msg.recommendedCanteens?.length > 0 && (
                    <div className="w-full space-y-1.5">
                      {msg.recommendedCanteens.map((c) => (
                        <div
                          key={c.canteen_id}
                          className="bg-white p-2.5 rounded-2xl border border-slate-200 text-[11px] flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 flex items-center space-x-1.5 truncate">
                              <Store className="w-3.5 h-3.5 text-orange-500 flex-shrink-0" />
                              <span className="truncate">{c.canteen_name}</span>
                            </div>
                            <div className="text-slate-500 flex items-center space-x-2 mt-0.5">
                              <span className="inline-flex items-center space-x-1">
                                <Clock className="w-3 h-3" />
                                <span>
                                  {c.opening_time}-{c.closing_time}
                                </span>
                              </span>
                              {c.location && (
                                <span className="inline-flex items-center space-x-1 truncate">
                                  <MapPin className="w-3 h-3 flex-shrink-0" />
                                  <span className="truncate">{c.location}</span>
                                </span>
                              )}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold flex-shrink-0 ${
                              c.effectively_open
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border border-rose-200'
                            }`}
                          >
                            {c.status === 'Closed'
                              ? 'Closed'
                              : c.effectively_open
                              ? 'Open Now'
                              : 'Outside Hours'}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Grounded Menu Item Cards */}
                  {msg.recommendedItems?.length > 0 && (
                    <div className="w-full space-y-1.5">
                      {msg.recommendedItems.map((item) => {
                        const canAdd = item.availability && item.canteen_status === 'Open';
                        const isAdded = addedFeedback[item.food_id];

                        return (
                          <div
                            key={item.food_id}
                            className="bg-white p-3 rounded-2xl border border-slate-200 flex items-center justify-between gap-2 shadow-2xs"
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 text-xs truncate">
                                {item.food_name}
                              </div>
                              <div className="text-[11px] text-slate-500 flex items-center flex-wrap gap-1.5 mt-0.5">
                                <span className="font-mono font-extrabold text-orange-600">
                                  ₹{formatPrice(item.price)}
                                </span>
                                <span>•</span>
                                <span className="truncate">{item.canteen_name}</span>
                                <span
                                  className={`px-1.5 py-0.2 rounded-full text-[9px] font-bold ${
                                    !item.availability
                                      ? 'bg-slate-100 text-slate-500'
                                      : item.canteen_status !== 'Open'
                                      ? 'bg-rose-50 text-rose-600'
                                      : 'bg-emerald-50 text-emerald-700'
                                  }`}
                                >
                                  {!item.availability
                                    ? 'Sold Out'
                                    : item.canteen_status !== 'Open'
                                    ? 'Canteen Closed'
                                    : 'Available'}
                                </span>
                              </div>
                            </div>

                            <button
                              type="button"
                              disabled={!canAdd}
                              onClick={() => handleAddRecommendedItem(item)}
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center space-x-1 flex-shrink-0 transition ${
                                !canAdd
                                  ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                                  : isAdded
                                  ? 'bg-emerald-600 text-white'
                                  : 'bg-orange-600 hover:bg-orange-700 text-white cursor-pointer'
                              }`}
                            >
                              {isAdded ? (
                                <>
                                  <Check className="w-3 h-3" />
                                  <span>Added</span>
                                </>
                              ) : (
                                <>
                                  <Plus className="w-3 h-3" />
                                  <span>Add</span>
                                </>
                              )}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            )}

            {loading && (
              <div className="flex items-start">
                <div className="bg-white border border-slate-200 px-4 py-2.5 rounded-2xl rounded-bl-md text-xs text-slate-500 flex items-center space-x-2 shadow-2xs">
                  <div className="w-3.5 h-3.5 border-2 border-orange-500 border-t-transparent rounded-full animate-spin"></div>
                  <span>Checking live canteen menus...</span>
                </div>
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form onSubmit={handleSubmit} className="p-3 bg-white border-t border-slate-200 flex items-center space-x-2 flex-shrink-0">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={500}
              placeholder="Ask about prices, open canteens, snacks..."
              className="flex-1 px-3.5 py-2.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-orange-500/30 focus:border-orange-500"
            />
            <button
              type="submit"
              disabled={loading || !input.trim()}
              aria-label="Send message"
              className="p-2.5 rounded-xl bg-orange-600 hover:bg-orange-700 disabled:bg-slate-200 text-white disabled:text-slate-400 transition cursor-pointer disabled:cursor-not-allowed"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
