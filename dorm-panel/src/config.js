/**
 * config.js
 * ─────────────────────────────────────────────────
 * Centralized API configurations for the dashboard frontend.
 * Detects host and switches between local and production.
 * ─────────────────────────────────────────────────
 */

export const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'
    ? 'http://localhost:5000'
    : '');
