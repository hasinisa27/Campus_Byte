const rawApiUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const API_BASE_URL = rawApiUrl
  ? rawApiUrl.endsWith('/api')
    ? rawApiUrl
    : `${rawApiUrl}/api`
  : 'http://localhost:5000/api';

// Helper for fetch with automatic JSON handling and Bearer token
async function apiRequest(endpoint, method = 'GET', body = null) {
  const token = localStorage.getItem('canteen_token');
  const headers = {
    'Content-Type': 'application/json',
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const options = {
    method,
    headers,
  };

  if (body) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, options);
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};

  if (!response.ok) {
    const err = new Error(data.message || 'An error occurred while processing the request.');
    err.status = response.status;
    err.data = data;
    throw err;
  }

  return data;
}

export const api = {
  // Auth endpoints
  registerStudent: (userData) => apiRequest('/auth/student/register', 'POST', userData),
  loginStudent: (credentials) => apiRequest('/auth/student/login', 'POST', credentials),
  getStudentProfile: () => apiRequest('/auth/student/profile', 'GET'),
  loginAdmin: (credentials) => apiRequest('/auth/admin/login', 'POST', credentials),
  getAdminProfile: () => apiRequest('/auth/admin/profile', 'GET'),

  // Canteen endpoints
  getCanteens: () => apiRequest('/canteens', 'GET'),
  getCanteenById: (id) => apiRequest(`/canteens/${id}`, 'GET'),
  getAdminCanteenDetails: (id) => apiRequest(`/canteens/${id}/admin`, 'GET'),
  updateCanteenStatus: (id, status) => apiRequest(`/canteens/${id}/status`, 'PATCH', { status }),
  updateLocationImage: (id, location_image) => apiRequest(`/canteens/${id}/location-image`, 'PATCH', { location_image }),
  
  // Order & Payment endpoints (Phase 3)
  getWaitingEstimation: (canteenId) => apiRequest(`/orders/canteen/${canteenId}/waiting-time`, 'GET'),
  placeOrder: (orderData) => apiRequest('/orders/place', 'POST', orderData),
  createRazorpayOrder: (orderData) => apiRequest('/orders/create-razorpay-order', 'POST', orderData),
  verifyRazorpayPayment: (paymentData) => apiRequest('/orders/verify-razorpay-payment', 'POST', paymentData),
  updateRazorpayAttemptStatus: (payload) => apiRequest('/orders/razorpay-attempt/status', 'POST', payload),
  checkRazorpayOrderStatus: (razorpayOrderId) => apiRequest(`/orders/razorpay-order/${encodeURIComponent(razorpayOrderId)}/verify-status`, 'POST'),
  getOrderReceipt: (orderId) => apiRequest(`/orders/${orderId}`, 'GET'),
  getMyOrders: () => apiRequest('/orders/my-orders', 'GET'),

  // Phase 4: Admin Order Management (Derived strictly from req.user.canteen_id)
  getAdminDashboardStats: () => apiRequest('/orders/admin/stats', 'GET'),
  getAdminOrders: (status = '', date = '') => {
    let url = '/orders/admin/orders';
    const params = [];
    if (status) params.push(`status=${encodeURIComponent(status)}`);
    if (date) params.push(`date=${encodeURIComponent(date)}`);
    if (params.length > 0) url += `?${params.join('&')}`;
    return apiRequest(url, 'GET');
  },
  updateOrderStatus: (orderId, status, payment_status = null) => 
    apiRequest(`/orders/admin/${orderId}/status`, 'PATCH', { status, payment_status }),

  // Phase 4: Menu Management (Ownership enforced)
  getAdminMenu: () => apiRequest('/canteens/admin/menu', 'GET'),
  addFoodItem: (itemData) => apiRequest('/canteens/admin/menu', 'POST', itemData),
  updateFoodItem: (foodId, itemData) => apiRequest(`/canteens/admin/menu/${foodId}`, 'PUT', itemData),
  toggleFoodAvailability: (foodId) => apiRequest(`/canteens/admin/menu/${foodId}/availability`, 'PATCH'),
  deleteFoodItem: (foodId) => apiRequest(`/canteens/admin/menu/${foodId}`, 'DELETE'),

  // Phase 4: Reports (Scoped to admin's assigned canteen)
  getAdminReports: () => apiRequest('/canteens/admin/reports', 'GET'),

  // AI Canteen Assistant
  getAiStatus: () => apiRequest('/ai/status', 'GET'),
  askAiAssistant: (message, history = []) => apiRequest('/ai/chat', 'POST', { message, history }),

  // Health
  checkHealth: () => apiRequest('/health', 'GET'),
};
