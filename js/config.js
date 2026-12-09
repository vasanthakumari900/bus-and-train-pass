/**
 * Centralized Frontend API Configuration
 * Uses the deployed Vercel backend URL.
 */
const API_CONFIG = Object.freeze({
  BASE_URL:
    (typeof window !== 'undefined' && window.__CTP_API_BASE__) ||
    'https://backend-zswd.vercel.app',
  ENDPOINTS: Object.freeze({
    REGISTER: '/api/auth/register',
    LOGIN: '/api/auth/login',
    LOGOUT: '/api/auth/logout',
    ME: '/api/auth/me',
    APPLY_PASS: '/api/passes/apply',
    MY_PASSES: '/api/passes/my-passes',
    TRACK_PASS: '/api/passes/track',
    PAYMENT_CONFIG: '/api/payments/config',
    CREATE_ORDER: '/api/payments/create-order',
    VERIFY_PAYMENT: '/api/payments/verify'
  })
});
