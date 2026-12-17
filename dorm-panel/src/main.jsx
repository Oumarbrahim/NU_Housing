// Secure Session Policy: Use sessionStorage in place of localStorage globally.
// This ensures that when the user closes their browser or tab, their session token is wiped,
// and they are forced to log in again upon returning, preventing unauthorized session persistence.
// The real localStorage is kept aside ONLY for the permanent device identity (see utils/device.js).
window.__persistentStorage = window.localStorage;
Object.defineProperty(window, 'localStorage', {
  value: window.sessionStorage,
  configurable: true,
  enumerable: true,
  writable: false
});

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import axios from 'axios'
import './index.css'
import App from './App.jsx'

// Global 401 Interceptor: If session token expires or is invalid, redirect to login cleanly
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      if (window.location.pathname !== '/login') {
        localStorage.removeItem('token');
        localStorage.removeItem('role');
        localStorage.removeItem('name');
        alert(error.response.data?.code === 'DEVICE_NOT_APPROVED'
          ? (error.response.data.message || 'تم إلغاء توثيق هذا الجهاز')
          : 'انتهت صلاحية جلسة العمل، يرجى تسجيل الدخول مجدداً.');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

// Register PWA Service Worker
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((reg) => {
        console.log('[PWA] Service Worker registered successfully:', reg.scope);
      })
      .catch((err) => {
        console.warn('[PWA] Service Worker registration failed:', err);
      });
  });
}
