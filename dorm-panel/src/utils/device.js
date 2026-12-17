// Persistent per-browser device identity.
// NOTE: main.jsx aliases window.localStorage to sessionStorage (session-only policy),
// so the device id must be kept in the REAL localStorage captured before the override.
const store = () => window.__persistentStorage || window.localStorage;

const KEY = 'dorm_device_uuid';

const generateUuid = () => {
  if (window.crypto && typeof window.crypto.randomUUID === 'function') {
    return window.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  (window.crypto || window.msCrypto).getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
};

export const getDeviceId = () => {
  let id = null;
  try { id = store().getItem(KEY); } catch { /* storage blocked */ }
  if (!id || id.length < 16) {
    id = generateUuid();
    try { store().setItem(KEY, id); } catch { /* storage blocked */ }
  }
  return id;
};

export const getDeviceInfo = () => ({
  platform: navigator.userAgentData?.platform || navigator.platform || '',
  screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
  language: navigator.language || '',
  timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
});
