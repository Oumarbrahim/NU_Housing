import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import axios from 'axios';
import { Scanner, useDevices } from '@yudiel/react-qr-scanner';
import QRCode from 'qrcode';
import { generateBarcodeDataUrl } from '../utils/barcode128';
import { 
  LogOut, CheckCircle, XCircle, User, MapPin, IdCard, 
  Search, History, QrCode, RefreshCw, AlertTriangle, 
  Download, Wifi, WifiOff, ShieldCheck, ShieldAlert, ArrowRight, Phone,
  Calendar, GraduationCap, Barcode, Check, Camera, Sparkles, Clock, AlertOctagon,
  Maximize2, X, Pause, Play
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import { soundHelper } from '../utils/pwaSoundHelper';

// Helper to resolve student photo URLs correctly
const getPhotoUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('data:image/') || url.startsWith('http://') || url.startsWith('https://')) return url;
  return `${API_BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
};

const GuardScanner = () => {
  // Navigation & Active Tab: 'scanner' | 'search' | 'history'
  const [activeTab, setActiveTab] = useState('scanner');
  
  // Scan State
  const [scanResult, setScanResult] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [scanMode, setScanMode] = useState('toggle'); // toggle, verify, checkout, checkin
  const [barcodeInput, setBarcodeInput] = useState('');
  const [showCheckAnim, setShowCheckAnim] = useState(false); // أنيميشن ✓ عند النجاح
  const checkAnimTimerRef = useRef(null);
  
  const barcodeInputRef = useRef(null);
  const clearTimerRef = useRef(null);

  // Auto-dismiss countdown & modal states
  const [countdown, setCountdown] = useState(7);
  const [isTimerPaused, setIsTimerPaused] = useState(false);
  const [imageError, setImageError] = useState(false);
  const [zoomedPhoto, setZoomedPhoto] = useState(null);
  const [dynamicQrUrl, setDynamicQrUrl] = useState('');

  // Dynamically generate or set QR Data URL for the badge card
  useEffect(() => {
    if (!scanResult) {
      setDynamicQrUrl('');
      return;
    }
    const s = scanResult.student;
    if (s) {
      if (s.qrPreview || s.qr_preview) {
        setDynamicQrUrl(s.qrPreview || s.qr_preview);
      } else {
        const token = s.qrToken || s.qr_token || s.universityId || s.university_id || s.id;
        if (token) {
          QRCode.toDataURL(String(token), { width: 320, margin: 1, errorCorrectionLevel: 'M' })
            .then(url => setDynamicQrUrl(url))
            .catch(() => {});
        }
      }
    }
  }, [scanResult]);

  // Dynamically generate Barcode 128 Data URL for the badge card
  const barcodeDataUrl = useMemo(() => {
    const s = scanResult?.student;
    const univId = s?.universityId || s?.university_id || s?.id;
    if (!univId || String(univId) === '—') return '';
    try {
      return generateBarcodeDataUrl(String(univId), { height: 42, moduleWidth: 1.8, quietZone: 8, showText: true });
    } catch (e) {
      return '';
    }
  }, [scanResult]);

  // Camera & Mobile Devices State
  const devices = useDevices();
  const [selectedDeviceIndex, setSelectedDeviceIndex] = useState(0);
  const [cameraError, setCameraError] = useState(null);
  const [cameraKey, setCameraKey] = useState(0);

  // Auto-detect rear camera when devices list is loaded
  useEffect(() => {
    if (devices && devices.length > 0) {
      const rearIdx = devices.findIndex(d => 
        (d.label || '').toLowerCase().includes('back') || 
        (d.label || '').toLowerCase().includes('rear') || 
        (d.label || '').toLowerCase().includes('environment') ||
        (d.label || '').includes('خلف')
      );
      if (rearIdx !== -1) {
        setSelectedDeviceIndex(rearIdx);
      }
    }
  }, [devices]);

  // Determine active camera constraint
  const cameraConstraints = useMemo(() => {
    if (devices && devices.length > 0) {
      const dev = devices[selectedDeviceIndex % devices.length];
      if (dev && dev.deviceId) {
        return { deviceId: dev.deviceId };
      }
    }
    return {
      facingMode: 'environment', // Always force rear camera on mobile
      width: { ideal: 1280 },
      height: { ideal: 720 },
    };
  }, [devices, selectedDeviceIndex]);

  const handleSwitchCamera = () => {
    if (devices && devices.length > 1) {
      setSelectedDeviceIndex(prev => (prev + 1) % devices.length);
      setCameraError(null);
      setCameraKey(prev => prev + 1);
    }
  };

  const handleRetryCamera = () => {
    setCameraError(null);
    setCameraKey(prev => prev + 1);
  };

  // Manual Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  // History State
  const [scansHistory, setScansHistory] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyFilter, setHistoryFilter] = useState('all'); // all, GRANTED, DENIED

  // PWA Install State
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showInstallBanner, setShowInstallBanner] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);

  const guardName = localStorage.getItem('name') || 'حارس البوابة';

  // Dismiss scan result manually or prepare for next student
  const dismissResult = useCallback(() => {
    if (clearTimerRef.current) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }
    if (checkAnimTimerRef.current) {
      clearTimeout(checkAnimTimerRef.current);
      checkAnimTimerRef.current = null;
    }
    setScanResult(null);
    setShowCheckAnim(false);
    setImageError(false);
    setIsTimerPaused(false);
    setZoomedPhoto(null);
  }, []);

  // Live countdown timer for the full-screen modal
  useEffect(() => {
    if (!scanResult) {
      setCountdown(7);
      setIsTimerPaused(false);
      setImageError(false);
      return;
    }

    setCountdown(7);
    setImageError(false);

    const interval = setInterval(() => {
      setIsTimerPaused(paused => {
        if (paused) return paused;
        setCountdown(prev => {
          if (prev <= 1) {
            clearInterval(interval);
            dismissResult();
            return 0;
          }
          return prev - 1;
        });
        return false;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [scanResult, dismissResult]);

  // ============================================================
  // PWA INSTALL PROMPT & ONLINE/OFFLINE EVENT LISTENERS
  // ============================================================
  useEffect(() => {
    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowInstallBanner(true);
    };

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const handleInstallPWA = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    console.log(`PWA install outcome: ${outcome}`);
    setDeferredPrompt(null);
    setShowInstallBanner(false);
  };

  // ============================================================
  // SCAN ACTION (QR CAMERA & BARCODE HARDWARE SCAN)
  // ============================================================
  const handleScan = async (text) => {
    // Strip control characters, asterisks, whitespace (handles barcode prefixes/suffixes)
    const cleanToken = String(text || '').trim().replace(/^[\x00-\x1F\*\$\s]+/, '').replace(/[\x00-\x1F\*\$\r\n\s]+$/, '');
    if (!cleanToken || processing) return;

    if (clearTimerRef.current) {
      clearTimeout(clearTimerRef.current);
      clearTimerRef.current = null;
    }

    setProcessing(true);

    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(`${API_BASE_URL}/api/gate/scan`, 
        { qr_token: cleanToken, mode: scanMode },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        const isGranted = res.data.result === 'GRANTED';
        const resultData = {
          status: res.data.result, // GRANTED or DENIED
          message: res.data.message,
          student: res.data.student,
          reason: res.data.reason,
          action: res.data.action,
          scannedCode: cleanToken,
          scannedAt: new Date()
        };

        if (isGranted) {
          soundHelper.playSuccess();
          // عرض أنيميشن ✓ أولاً لمدة 1.8 ثانية ثم الانتقال لشاشة البيانات
          setShowCheckAnim(true);
          setScanResult(resultData);
          checkAnimTimerRef.current = setTimeout(() => {
            setShowCheckAnim(false);
          }, 1800);
        } else {
          soundHelper.playDenied();
          setScanResult(resultData);
        }
      } else {
        soundHelper.playDenied();
        setScanResult({
          status: 'DENIED',
          message: res.data.message || 'الطالب غير موجود في السكن أو غير مصرح له',
          student: res.data.student || null,
          reason: res.data.reason || 'DENIED',
          scannedCode: cleanToken,
          scannedAt: new Date()
        });
      }
    } catch (err) {
      soundHelper.playDenied();
      setScanResult({
        status: 'DENIED',
        message: err.response?.data?.message || 'الطالب غير موجود في السكن (الرمز غير مسجل)',
        student: err.response?.data?.student || null,
        reason: err.response?.data?.reason || 'UNKNOWN_ERROR',
        scannedCode: cleanToken,
        scannedAt: new Date()
      });
    } finally {
      setProcessing(false);
      // Auto-refocus scanner input
      setTimeout(() => barcodeInputRef.current?.focus(), 100);
    }
  };

  // ============================================================
  // GLOBAL KEYBOARD LISTENER (USB / BLUETOOTH BARCODE GUNS & SHORTCUTS)
  // ============================================================
  useEffect(() => {
    let buffer = '';
    let lastKeyTime = Date.now();

    const handleKeyDown = (e) => {
      // If result modal is open: Escape, Space, or Enter dismisses it
      if (scanResult) {
        if (e.key === 'Escape' || e.key === ' ' || (e.key === 'Enter' && e.target !== barcodeInputRef.current)) {
          e.preventDefault();
          dismissResult();
          return;
        }
      }

      // If user is typing in our barcode input, let input onKeyDown handle it
      if (e.target === barcodeInputRef.current) {
        return;
      }

      // Don't intercept if user is typing in a form input or textarea
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) {
        return;
      }

      const currentTime = Date.now();
      // Hardware barcode scanners send characters in rapid succession (< 120ms)
      if (currentTime - lastKeyTime > 200) {
        buffer = '';
      }
      lastKeyTime = currentTime;

      if (e.key === 'Enter') {
        const scannedCode = buffer.trim();
        if (scannedCode.length >= 2) {
          buffer = '';
          handleScan(scannedCode);
        }
      } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
        buffer += e.key;
        barcodeInputRef.current?.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [scanResult, processing, scanMode, dismissResult]);

  // ============================================================
  // MANUAL SEARCH ACTION (UNIVERSITY ID SEARCH)
  // ============================================================
  const handleManualSearch = async (e) => {
    if (e) e.preventDefault();
    const query = searchQuery.trim();
    if (!query) return;

    setSearching(true);
    setSearchError('');
    try {
      await handleScan(query);
    } catch (err) {
      setSearchError('تعذر التحقق من البيانات');
    } finally {
      setSearching(false);
    }
  };

  // ============================================================
  // FETCH SCANS HISTORY LOG
  // ============================================================
  const fetchScansHistory = useCallback(async () => {
    try {
      setHistoryLoading(true);
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/gate/scans`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.data.success) {
        setScansHistory(res.data.data || []);
      }
    } catch (err) {
      console.error("Error fetching scans history:", err);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'history') {
      fetchScansHistory();
    }
  }, [activeTab, fetchScansHistory]);

  const handleLogout = () => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.replace('/login');
  };

  // Filter history items
  const filteredScans = scansHistory.filter(scan => {
    if (historyFilter === 'all') return true;
    return scan.result === historyFilter;
  });

  const getFormattedDates = () => {
    const today = new Date();
    const hijriFormatter = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    const gregFormatter = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    const dayNameFormatter = new Intl.DateTimeFormat('ar-SA', { weekday: 'long' });

    return {
      dayName: dayNameFormatter.format(today),
      hijri: hijriFormatter.format(today),
      greg: gregFormatter.format(today)
    };
  };

  const dates = getFormattedDates();

  const formatBadgeDate = (dateVal) => {
    if (!dateVal) return '—';
    try {
      const d = new Date(dateVal);
      if (isNaN(d.getTime())) return String(dateVal);
      return `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()}`;
    } catch (e) {
      return String(dateVal);
    }
  };

  const formatBadgeLocation = (b, r, apt) => {
    const bClean = b ? String(b).replace(/مبنى|المبنى/g, '').trim() : '';
    const rClean = r ? String(r).replace(/غرفة|الغرفة/g, '').trim() : '';
    if (bClean && rClean) {
      return `المبنى ${bClean} / الغرفة ${rClean}${apt ? ` (شقة ${apt})` : ''}`;
    }
    if (bClean) return `المبنى ${bClean}`;
    if (rClean) return `الغرفة ${rClean}`;
    return '—';
  };

  const formatBadgeMajor = (major, level) => {
    if (major && level) return `${major} - ${level}`;
    if (major) return major;
    if (level) return `المستوى ${level}`;
    return '—';
  };

  // ============================================================
  // STANDALONE FULLSCREEN SCAN RESULT PAGE (CLEAN STUDENT INFO)
  // بدون بطاقة - عرض بيانات الطالب وصورته مباشرة بتصميم أنيق
  // ============================================================
  // ============================================================
  // شاشة أنيميشن ✓ (تظهر 1.8 ثانية عند نجاح المسح)
  // ============================================================
  if (showCheckAnim && scanResult && scanResult.status === 'GRANTED') {
    return (
      <div
        className="check-anim-screen"
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999999,
          background: 'radial-gradient(circle at 50% 45%, #065f46 0%, #022c22 55%, #011a14 100%)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '1.5rem',
          direction: 'rtl',
          fontFamily: "'Tajawal', sans-serif",
        }}
      >
        {/* Ripple Rings */}
        <div style={{ position: 'absolute', display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none' }}>
          <div className="check-ripple-1" style={{
            width: '160px', height: '160px', borderRadius: '50%',
            border: '3px solid rgba(52, 211, 153, 0.6)',
            position: 'absolute',
          }} />
          <div className="check-ripple-2" style={{
            width: '160px', height: '160px', borderRadius: '50%',
            border: '2px solid rgba(52, 211, 153, 0.35)',
            position: 'absolute',
          }} />
        </div>

        {/* SVG Circle + Checkmark */}
        <div className="check-icon-bounce" style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <svg width="160" height="160" viewBox="0 0 160 160" fill="none" xmlns="http://www.w3.org/2000/svg">
            {/* Glow circle bg */}
            <circle cx="80" cy="80" r="72" fill="rgba(16,185,129,0.18)" />
            {/* Animated border circle */}
            <circle
              className="check-circle-svg"
              cx="80" cy="80" r="70"
              stroke="#10b981"
              strokeWidth="5"
              fill="none"
              strokeLinecap="round"
              transform="rotate(-90 80 80)"
              style={{ strokeDashoffset: 283 }}
            />
            {/* Animated checkmark */}
            <polyline
              className="checkmark-svg"
              points="44,82 68,106 116,58"
              stroke="#34d399"
              strokeWidth="9"
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>

        {/* Text */}
        <div style={{ textAlign: 'center', animation: 'checkScreenFadeIn 0.5s 0.7s both' }}>
          <p style={{ margin: 0, fontSize: '1.9rem', fontWeight: '900', color: '#ffffff', letterSpacing: '-0.01em' }}>
            مصرح بالدخول
          </p>
          <p style={{ margin: '0.4rem 0 0', fontSize: '1rem', color: '#6ee7b7', fontWeight: '600' }}>
            {scanResult.student?.fullName || scanResult.student?.full_name || 'طالب مسجل'}
          </p>
        </div>
      </div>
    );
  }

  if (scanResult) {
    const isGranted = scanResult.status === 'GRANTED';
    const student = scanResult.student;
    const photo = student ? getPhotoUrl(student.photoUrl || student.studentImageUrl || student.photo_url) : '';

    return (
      <div 
        className={isGranted ? 'info-screen-enter' : 'guard-modal-content'}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: '100vw',
          minHeight: '100vh',
          zIndex: 999999,
          overflowY: 'auto',
          overflowX: 'hidden',
          WebkitOverflowScrolling: 'touch',
          background: isGranted ? '#065f46' : '#7f1d1d',
          color: '#f8fafc',
          direction: 'rtl',
          fontFamily: "'Tajawal', sans-serif",
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '0',
          boxSizing: 'border-box'
        }}
      >


        {/* Top Navigation Bar */}
        <div style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '1rem 1.2rem',
          position: 'relative',
          zIndex: 2,
          background: 'rgba(0,0,0,0.25)',
          backdropFilter: 'blur(10px)',
          borderBottom: `1px solid ${isGranted ? 'rgba(16,185,129,0.2)' : 'rgba(239,68,68,0.2)'}`,
        }}>
          <button
            type="button"
            onClick={dismissResult}
            style={{
              background: 'rgba(255, 255, 255, 0.12)',
              border: '1px solid rgba(255, 255, 255, 0.2)',
              borderRadius: '12px',
              padding: '0.5rem 1rem',
              color: '#ffffff',
              fontSize: '0.88rem',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
            }}
          >
            <ArrowRight size={16} /> العودة (Esc)
          </button>

          <div style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.45rem 1rem',
            borderRadius: '20px',
            background: isGranted ? 'rgba(16, 185, 129, 0.25)' : 'rgba(239, 68, 68, 0.28)',
            border: `1.5px solid ${isGranted ? '#10b981' : '#ef4444'}`,
          }}>
            {isGranted ? <Sparkles size={16} color="#34d399" /> : <AlertTriangle size={16} color="#fca5a5" />}
            <span style={{ color: isGranted ? '#34d399' : '#fca5a5', fontWeight: '900', fontSize: '0.9rem' }}>
              {isGranted ? 'مصرح بالدخول' : 'غير مصرح'}
            </span>
          </div>
        </div>

        {/* Main Content */}
        <div style={{
          width: '100%',
          maxWidth: '480px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          padding: '1.5rem 1.2rem 2rem',
          gap: '1.2rem',
          position: 'relative',
          zIndex: 2,
          boxSizing: 'border-box',
        }}>

          {student ? (
            <>
              {/* Big Status Icon + Photo */}
              <div style={{ position: 'relative', display: 'inline-block' }}>
                {/* Photo */}
                <div style={{
                  width: 'min(200px, 58vw)',
                  height: 'min(200px, 58vw)',
                  borderRadius: '50%',
                  overflow: 'hidden',
                  border: isGranted ? '5px solid #10b981' : '5px solid #ef4444',
                  boxShadow: isGranted
                    ? '0 0 0 6px rgba(16,185,129,0.2), 0 20px 50px rgba(0,0,0,0.6)'
                    : '0 0 0 6px rgba(239,68,68,0.2), 0 20px 50px rgba(0,0,0,0.6)',
                  background: '#1e293b',
                  flexShrink: 0,
                }}>
                  {photo && !imageError ? (
                    <img
                      src={photo}
                      alt={student.fullName || 'صورة الطالب'}
                      onError={() => setImageError(true)}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}>
                      <User size={72} color={isGranted ? '#34d399' : '#fca5a5'} />
                    </div>
                  )}
                </div>

                {/* Status Badge on photo */}
                <div style={{
                  position: 'absolute',
                  bottom: '4px',
                  left: '50%',
                  transform: 'translateX(-50%)',
                  background: isGranted ? '#10b981' : '#ef4444',
                  borderRadius: '20px',
                  padding: '0.3rem 0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
                  border: '2px solid rgba(255,255,255,0.3)',
                  whiteSpace: 'nowrap',
                }}>
                  {isGranted
                    ? <CheckCircle size={14} color="#fff" strokeWidth={3} />
                    : <XCircle size={14} color="#fff" strokeWidth={3} />}
                  <span style={{ color: '#fff', fontSize: '0.78rem', fontWeight: '900' }}>
                    {isGranted ? 'مقيم - مصرح' : 'غير مصرح'}
                  </span>
                </div>

                {/* Zoom button */}
                {photo && !imageError && (
                  <button
                    type="button"
                    onClick={() => setZoomedPhoto(photo)}
                    style={{
                      position: 'absolute',
                      top: '4px',
                      right: '4px',
                      background: 'rgba(0,0,0,0.7)',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '0.35rem',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                    }}
                  >
                    <Maximize2 size={15} />
                  </button>
                )}
              </div>

              {/* Student Name */}
              <div style={{ textAlign: 'center' }}>
                <h2 style={{
                  margin: '0 0 0.3rem 0',
                  fontSize: 'clamp(1.4rem, 5vw, 1.9rem)',
                  fontWeight: '900',
                  color: '#ffffff',
                  lineHeight: '1.2',
                  textShadow: '0 2px 10px rgba(0,0,0,0.5)',
                }}>
                  {student.fullName || student.full_name || 'طالب مسجل'}
                </h2>
                <p style={{
                  margin: 0,
                  fontSize: '0.95rem',
                  color: isGranted ? '#a7f3d0' : '#fca5a5',
                  fontWeight: '600',
                }}>
                  {formatBadgeMajor(student.major, student.level)}
                </p>
              </div>

              {/* Info Cards Row */}
              <div style={{
                width: '100%',
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: '0.75rem',
              }}>
                {/* University ID */}
                <div style={{
                  background: 'rgba(0,0,0,0.35)',
                  borderRadius: '16px',
                  padding: '0.9rem 1rem',
                  border: '1px solid rgba(255,255,255,0.1)',
                  backdropFilter: 'blur(6px)',
                  gridColumn: '1 / -1',
                }}>
                  <div style={{ fontSize: '0.75rem', color: isGranted ? '#6ee7b7' : '#fca5a5', fontWeight: '700', marginBottom: '0.3rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <IdCard size={14} /> الرقم الجامعي
                  </div>
                  <div style={{ fontSize: '1.5rem', fontWeight: '900', color: '#fff', fontFamily: 'monospace', letterSpacing: '0.05em' }}>
                    {student.universityId || student.university_id || student.id || '—'}
                  </div>
                </div>

                {/* Building */}
                <div style={{
                  background: 'rgba(0,0,0,0.35)',
                  borderRadius: '16px',
                  padding: '0.9rem 1rem',
                  border: '1px solid rgba(255,255,255,0.1)',
                  backdropFilter: 'blur(6px)',
                }}>
                  <div style={{ fontSize: '0.72rem', color: isGranted ? '#6ee7b7' : '#fca5a5', fontWeight: '700', marginBottom: '0.3rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <MapPin size={13} /> المبنى / الغرفة
                  </div>
                  <div style={{ fontSize: '1rem', fontWeight: '800', color: '#fff' }}>
                    {formatBadgeLocation(
                      student.building || student.building_name,
                      student.room || student.room_number,
                      student.apartment || student.apartment_number
                    )}
                  </div>
                </div>

                {/* Check-in Date */}
                <div style={{
                  background: 'rgba(0,0,0,0.35)',
                  borderRadius: '16px',
                  padding: '0.9rem 1rem',
                  border: '1px solid rgba(255,255,255,0.1)',
                  backdropFilter: 'blur(6px)',
                }}>
                  <div style={{ fontSize: '0.72rem', color: isGranted ? '#6ee7b7' : '#fca5a5', fontWeight: '700', marginBottom: '0.3rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Calendar size={13} /> تاريخ السكن
                  </div>
                  <div style={{ fontSize: '0.95rem', fontWeight: '700', color: '#fff' }}>
                    {formatBadgeDate(student.checkInDate || student.check_in_date)}
                  </div>
                </div>
              </div>

              {/* Status Banner */}
              <div style={{
                width: '100%',
                padding: '1rem 1.2rem',
                borderRadius: '18px',
                background: isGranted
                  ? 'linear-gradient(135deg, rgba(16,185,129,0.3) 0%, rgba(5,150,105,0.3) 100%)'
                  : 'linear-gradient(135deg, rgba(239,68,68,0.3) 0%, rgba(185,28,28,0.3) 100%)',
                border: `2px solid ${isGranted ? '#10b981' : '#ef4444'}`,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.7rem',
                boxShadow: isGranted
                  ? '0 0 30px rgba(16,185,129,0.3)'
                  : '0 0 30px rgba(239,68,68,0.3)',
              }}>
                {isGranted
                  ? <CheckCircle size={28} color="#34d399" strokeWidth={2.5} />
                  : <XCircle size={28} color="#f87171" strokeWidth={2.5} />}
                <span style={{
                  fontSize: '1.05rem',
                  fontWeight: '900',
                  color: isGranted ? '#34d399' : '#fca5a5',
                }}>
                  {isGranted ? 'طالب مقيم — مصرح بالدخول' : (scanResult.message || 'غير مقيم — يمنع الدخول')}
                </span>
              </div>
            </>
          ) : (
            /* Unknown Student */
            <div style={{
              width: '100%',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              textAlign: 'center',
              gap: '1rem',
              padding: '2rem 0',
            }}>
              <div style={{
                width: '100px', height: '100px', borderRadius: '50%',
                background: 'rgba(239,68,68,0.2)',
                border: '3px solid #ef4444',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>
                <AlertOctagon size={52} color="#ef4444" />
              </div>
              
              <h3 style={{ margin: 0, fontSize: '1.4rem', color: '#f8fafc', fontWeight: '900' }}>
                لا يوجد سجل إقامة
              </h3>

              <div style={{
                background: 'rgba(0,0,0,0.4)',
                borderRadius: '14px',
                padding: '1rem 1.4rem',
                width: '100%',
                boxSizing: 'border-box',
              }}>
                <div style={{ fontSize: '0.82rem', color: '#94a3b8', marginBottom: '0.4rem' }}>الرمز الممسوح:</div>
                <div style={{ fontSize: '1.3rem', fontWeight: '900', color: '#f87171', fontFamily: 'monospace' }}>
                  {scanResult.scannedCode || barcodeInput || 'غير معروف'}
                </div>
              </div>

              <p style={{ margin: 0, fontSize: '0.92rem', color: '#cbd5e1', lineHeight: '1.7' }}>
                {scanResult.message || 'هذا الرقم غير مدرج في قائمة الطلاب المقيمين بالسكن الجامعي.'}
              </p>
            </div>
          )}

        </div>{/* end Main Content */}

        {/* Denied Warning Callout for Guard */}
        {!isGranted && (
          <div style={{
            width: '100%',
            maxWidth: '460px',
            display: 'flex',
            alignItems: 'center',
            gap: '0.7rem',
            background: 'rgba(239, 68, 68, 0.18)',
            border: '1.5px dashed rgba(239, 68, 68, 0.55)',
            borderRadius: '14px',
            padding: '0.85rem 1.1rem',
            fontSize: '0.92rem',
            color: '#fca5a5',
            margin: '0.4rem 0'
          }}>
            <AlertTriangle size={22} color="#ef4444" style={{ flexShrink: 0 }} />
            <span><strong>إجراء الحارس المطلوب:</strong> يمنع دخول الشخص منعاً باتاً، ويوجّه لمراجعة إدارة الإسكان والقبول.</span>
          </div>
        )}

        {/* Bottom Action Button & Countdown Controls */}
        <div style={{ width: '100%', maxWidth: '460px', display: 'flex', flexDirection: 'column', gap: '0.55rem', margin: '0.35rem 0' }}>
          <button
            type="button"
            onClick={dismissResult}
            style={{
              width: '100%',
              padding: '1rem',
              borderRadius: '18px',
              background: isGranted
                ? 'linear-gradient(135deg, #10b981 0%, #059669 100%)'
                : 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)',
              border: 'none',
              color: '#ffffff',
              fontSize: '1.15rem',
              fontWeight: '900',
              cursor: 'pointer',
              boxShadow: isGranted
                ? '0 10px 25px rgba(16, 185, 129, 0.45)'
                : '0 10px 25px rgba(239, 68, 68, 0.45)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '0.6rem',
              transition: 'transform 0.15s ease'
            }}
          >
            {isGranted ? (
              <>
                <Check size={24} strokeWidth={3} />
                <span>مسح بطاقة طالب أخرى (أو اضغط Space / Enter)</span>
              </>
            ) : (
              <>
                <XCircle size={24} />
                <span>إغلاق والعودة للمسح (أو اضغط Space / Enter)</span>
              </>
            )}
          </button>

          {/* Countdown timer progress */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '0 0.5rem',
            fontSize: '0.8rem',
            color: isGranted ? '#a7f3d0' : '#fca5a5'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span>⏱ إغلاق تلقائي خلال: <strong>{countdown} ثوانٍ</strong></span>
              <button
                type="button"
                onClick={() => setIsTimerPaused(prev => !prev)}
                style={{
                  background: 'rgba(255, 255, 255, 0.15)',
                  border: 'none',
                  borderRadius: '6px',
                  padding: '0.15rem 0.45rem',
                  color: '#ffffff',
                  fontSize: '0.72rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.25rem'
                }}
              >
                {isTimerPaused ? <><Play size={11} /> استئناف</> : <><Pause size={11} /> إيقاف المؤقت</>}
              </button>
            </div>
            <span style={{ opacity: 0.85 }}>اضغط Escape للإغلاق الفوري</span>
          </div>

          <div style={{ width: '100%', height: '5px', background: 'rgba(255,255,255,0.15)', borderRadius: '3px', overflow: 'hidden' }}>
            <div style={{
              width: `${(countdown / 7) * 100}%`,
              height: '100%',
              background: isGranted ? '#34d399' : '#ef4444',
              transition: 'width 1s linear'
            }}></div>
          </div>
        </div>

        {/* Photo Zoom Lightbox Modal */}
        {zoomedPhoto && (
          <div 
            onClick={() => setZoomedPhoto(null)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 10000,
              background: 'rgba(0, 0, 0, 0.94)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1.5rem',
              cursor: 'zoom-out'
            }}
          >
            <div style={{ position: 'relative', maxWidth: '90vw', maxHeight: '90vh' }} onClick={e => e.stopPropagation()}>
              <img
                src={zoomedPhoto}
                alt="تكبير صورة الطالب"
                style={{
                  maxWidth: '100%',
                  maxHeight: '85vh',
                  objectFit: 'contain',
                  borderRadius: '16px',
                  border: '3px solid #fcd34d',
                  boxShadow: '0 10px 40px rgba(0,0,0,0.8)'
                }}
              />
              <button
                type="button"
                onClick={() => setZoomedPhoto(null)}
                style={{
                  position: 'absolute',
                  top: '-15px',
                  right: '-15px',
                  background: '#ef4444',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: '50%',
                  width: '34px',
                  height: '34px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.5)'
                }}
              >
                <X size={18} />
              </button>
            </div>
          </div>
        )}

      </div>
    );
  }

  return (
    <div style={{ 
      minHeight: '100vh', 
      background: '#0f172a', 
      color: '#f8fafc',
      display: 'flex', 
      flexDirection: 'column',
      direction: 'rtl',
      fontFamily: "'Tajawal', sans-serif",
      position: 'relative',
      paddingBottom: '70px' // for mobile bottom navigation
    }}>

      {/* Top Bar Header */}
      <div style={{ 
        padding: '1.2rem 1.5rem', 
        background: 'rgba(30, 41, 59, 0.95)', 
        borderBottom: '1px solid rgba(255, 255, 255, 0.1)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.3)',
        position: 'sticky',
        top: 0,
        zIndex: 100,
        backdropFilter: 'blur(10px)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
          <div style={{
            width: '42px', height: '42px', borderRadius: '12px',
            background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            boxShadow: '0 4px 10px rgba(59, 130, 246, 0.3)'
          }}>
            <ShieldCheck size={24} color="#ffffff" />
          </div>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800', color: '#f8fafc' }}>
              تطبيق البوابة والحراسات (Guard PWA)
            </h2>
            <p style={{ margin: 0, fontSize: '0.8rem', color: '#94a3b8' }}>
              مرحباً بك، {guardName}
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          {/* Online/Offline Badge */}
          <span style={{ 
            fontSize: '0.75rem', 
            padding: '0.3rem 0.6rem', 
            borderRadius: '10px', 
            background: isOnline ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
            color: isOnline ? '#34d399' : '#f87171',
            border: `1px solid ${isOnline ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
            display: 'flex', alignItems: 'center', gap: '0.3rem'
          }}>
            {isOnline ? <Wifi size={12} /> : <WifiOff size={12} />}
            {isOnline ? 'متصل' : 'انقطع الاتصال'}
          </span>

          <button 
            onClick={handleLogout} 
            className="btn" 
            title="تسجيل الخروج"
            style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171', padding: '0.5rem', borderRadius: '10px', border: '1px solid rgba(239, 68, 68, 0.2)' }}
          >
            <LogOut size={18} />
          </button>
        </div>
      </div>

      {/* PWA Install Banner */}
      {showInstallBanner && (
        <div className="fade-in" style={{
          background: 'linear-gradient(90deg, #1e3a8a 0%, #3b82f6 100%)',
          color: '#ffffff',
          padding: '0.8rem 1.2rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          boxShadow: '0 4px 10px rgba(0,0,0,0.3)',
          direction: 'rtl'
        }}>
          <div style={{ fontSize: '0.85rem', fontWeight: '600' }}>
            📱 تثبيت تطبيق البوابة على الشاشة الرئيسية للجوال
          </div>
          <button 
            onClick={handleInstallPWA}
            style={{
              background: '#ffffff',
              color: '#1d4ed8',
              border: 'none',
              padding: '0.4rem 0.8rem',
              borderRadius: '8px',
              fontWeight: 'bold',
              cursor: 'pointer',
              fontSize: '0.8rem',
              boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
            }}
          >
            تثبيت الآن
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div style={{ flex: 1, padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '1.2rem', maxWidth: '600px', margin: '0 auto', width: '100%' }}>

        {/* Prominent Mobile Date & Academic Term Hero Banner */}
        <div className="slide-up" style={{
          background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.95) 0%, rgba(15, 23, 42, 0.98) 100%)',
          border: '1px solid rgba(56, 189, 248, 0.35)',
          borderRight: '5px solid #38bdf8',
          borderRadius: '18px',
          padding: '1.2rem 1.4rem',
          boxShadow: '0 10px 25px rgba(0, 0, 0, 0.4)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.9rem',
          backdropFilter: 'blur(10px)'
        }}>
          {/* Academic Term */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '0.7rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <GraduationCap size={24} color="#38bdf8" />
              <span style={{ fontSize: '0.9rem', color: '#94a3b8', fontWeight: '600' }}>الفصل الدراسي:</span>
            </div>
            <span style={{ fontSize: '1.25rem', fontWeight: '900', color: '#38bdf8', letterSpacing: '-0.01em' }}>
              الفصل الأول 1448هـ / 2026م
            </span>
          </div>

          {/* Dates Display */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.6rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <Calendar size={22} color="#34d399" />
              <span style={{ fontSize: '1.15rem', fontWeight: '800', color: '#f8fafc' }}>
                {dates.dayName}، {dates.hijri}
              </span>
            </div>

            <div style={{ 
              fontSize: '1rem', 
              fontWeight: '700', 
              color: '#60a5fa', 
              background: 'rgba(59, 130, 246, 0.15)', 
              padding: '0.35rem 0.9rem', 
              borderRadius: '10px',
              border: '1px solid rgba(59, 130, 246, 0.3)'
            }}>
              {dates.greg}
            </div>
          </div>
        </div>

        {/* TAB 1: QR CAMERA SCANNER */}
        {activeTab === 'scanner' && (
          <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
            
            {/* Mode Selectors */}
            <div style={{ 
              display: 'flex', 
              gap: '0.4rem', 
              background: 'rgba(30, 41, 59, 0.7)', 
              padding: '0.4rem', 
              borderRadius: '14px', 
              border: '1px solid rgba(255, 255, 255, 0.1)' 
            }}>
              {[
                { id: 'toggle', label: 'تلقائي (تبديل)' },
                { id: 'verify', label: 'تحقق فقط' },
                { id: 'checkout', label: 'تسجيل خروج' },
                { id: 'checkin', label: 'تسجيل عودة' }
              ].map(m => (
                <button 
                  key={m.id}
                  onClick={() => setScanMode(m.id)}
                  style={{
                    flex: 1,
                    padding: '0.5rem 0.2rem',
                    borderRadius: '10px',
                    border: 'none',
                    background: scanMode === m.id ? 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)' : 'transparent',
                    color: scanMode === m.id ? 'white' : '#94a3b8',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    fontSize: '0.8rem',
                    transition: 'all 0.2s'
                  }}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {/* Mobile Camera Viewfinder Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.2rem 0.4rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#38bdf8', fontSize: '0.9rem', fontWeight: 'bold' }}>
                <Camera size={18} />
                <span>كاميرا الجوال الخلفية</span>
                <span style={{ 
                  fontSize: '0.7rem', 
                  color: '#34d399', 
                  background: 'rgba(16, 185, 129, 0.15)', 
                  padding: '0.15rem 0.5rem', 
                  borderRadius: '6px', 
                  border: '1px solid rgba(16, 185, 129, 0.3)' 
                }}>
                  نشطة ومستعدة
                </span>
              </div>
            </div>

            {/* Camera Permission / Error Warning */}
            {cameraError && (
              <div className="fade-in" style={{
                background: 'rgba(239, 68, 68, 0.15)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                borderRadius: '12px',
                padding: '1rem',
                textAlign: 'center',
                color: '#f87171'
              }}>
                <AlertTriangle size={24} style={{ margin: '0 auto 0.4rem' }} />
                <div style={{ fontWeight: 'bold', fontSize: '0.9rem', marginBottom: '0.4rem' }}>
                  تعذر فتح كاميرا الجوال
                </div>
                <div style={{ fontSize: '0.8rem', color: '#cbd5e1', marginBottom: '0.8rem' }}>
                  يرجى التأكد من السماح للمتصفح باستخدام الكاميرا أو استخدام اتصال آمن (HTTPS).
                </div>
                <button
                  type="button"
                  onClick={handleRetryCamera}
                  className="btn btn-primary"
                  style={{ padding: '0.4rem 1rem', fontSize: '0.85rem' }}
                >
                  🔄 إعادة تشغيل الكاميرا
                </button>
              </div>
            )}

            {/* Scanner Video Container */}
            <div style={{ 
              borderRadius: '20px', 
              overflow: 'hidden', 
              border: '2px solid rgba(59, 130, 246, 0.5)',
              boxShadow: '0 0 30px rgba(59, 130, 246, 0.3)',
              background: '#000000',
              position: 'relative',
              minHeight: '340px',
              display: 'flex',
              flexDirection: 'column'
            }}>
              <Scanner 
                key={cameraKey}
                onScan={(detectedCodes) => {
                  if (detectedCodes && detectedCodes.length > 0) {
                    const code = detectedCodes[0]?.rawValue;
                    if (code && !processing) {
                      handleScan(code);
                    }
                  }
                }}
                onError={(error) => {
                  console.error('Scanner error:', error);
                  setCameraError(error?.message || 'تعذر تشغيل كاميرا الجوال');
                }}
                constraints={cameraConstraints}
                formats={['qr_code', 'code_128', 'code_39']}
                scanDelay={400}
                allowMultiple={true}
                components={{
                  finder: true,
                  torch: true,
                }}
                styles={{
                  container: { width: '100%', height: '100%', minHeight: '340px' },
                  video: { width: '100%', height: '100%', objectFit: 'cover' }
                }}
              />

              {processing && (
                <div style={{ 
                  position: 'absolute',
                  inset: 0,
                  background: 'rgba(15, 23, 42, 0.85)',
                  display: 'flex', 
                  flexDirection: 'column', 
                  alignItems: 'center', 
                  justifyContent: 'center', 
                  gap: '1rem',
                  zIndex: 10,
                  backdropFilter: 'blur(4px)'
                }}>
                  <RefreshCw size={40} className="spin-animation" color="#38bdf8" />
                  <span style={{ fontSize: '1rem', color: '#f8fafc', fontWeight: 'bold' }}>
                    جاري التحقق من بيانات بطاقة الطالب...
                  </span>
                </div>
              )}
            </div>

            <div style={{ textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
              <span>📸 وجّه كاميرا الجوال نحو بطاقة الطالب (رمز الـ QR) داخل المربع للمسح التلقائي</span>
              <span style={{ fontSize: '0.75rem', color: '#64748b' }}>💡 نصيحة: إذا كانت البطاقة على شاشة جوال آخر، قلل سطوع الشاشة قليلاً لتفادي الانعكاس</span>
            </div>

          </div>
        )}

        {/* TAB 2: MANUAL SEARCH */}
        {activeTab === 'search' && (
          <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
            <div style={{ 
              background: 'rgba(30, 41, 59, 0.8)', 
              border: '1px solid rgba(255, 255, 255, 0.1)', 
              borderRadius: '16px', 
              padding: '1.5rem' 
            }}>
              <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Search size={20} color="#38bdf8" /> البحث والتحقق برقم الطالب الجامعي
              </h3>

              <form onSubmit={handleManualSearch} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '0.4rem' }}>
                    الرقم الجامعي / رقم الهوية الوطنية
                  </label>
                  <input 
                    type="text" 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="مثال: 441098234 أو 1092837465..."
                    className="input-field"
                    style={{ width: '100%', padding: '0.8rem 1rem', borderRadius: '10px', fontSize: '1rem', background: '#0f172a', border: '1px solid rgba(255,255,255,0.1)', color: '#ffffff' }}
                    required
                  />
                </div>

                <button 
                  type="submit" 
                  className="btn btn-primary"
                  disabled={searching}
                  style={{ width: '100%', padding: '0.8rem', borderRadius: '10px', fontSize: '0.95rem', fontWeight: 'bold', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)' }}
                >
                  {searching ? <RefreshCw size={18} className="spin-animation" /> : <Search size={18} />}
                  {searching ? 'جاري البحث والتحقق...' : 'التحقق وتسجيل الحركة'}
                </button>
              </form>

              {searchError && (
                <div style={{ marginTop: '1rem', padding: '0.8rem', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.3)', borderRadius: '10px', color: '#f87171', fontSize: '0.85rem', textAlign: 'center' }}>
                  <AlertTriangle size={16} style={{ display: 'inline', marginLeft: '4px' }} />
                  {searchError}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: SCANS LOG HISTORY */}
        {activeTab === 'history' && (
          <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <History size={20} color="#a78bfa" /> سجل عمليات مسح البوابة
              </h3>
              
              <button 
                onClick={fetchScansHistory} 
                className="btn btn-secondary"
                style={{ padding: '0.3rem 0.7rem', borderRadius: '8px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
              >
                <RefreshCw size={14} /> تحديث
              </button>
            </div>

            {/* Filter */}
            <div style={{ display: 'flex', gap: '0.5rem' }}>
              {[
                { id: 'all', label: 'الكل' },
                { id: 'GRANTED', label: 'المقبول (Granted)' },
                { id: 'DENIED', label: 'المرفوض (Denied)' }
              ].map(f => (
                <button
                  key={f.id}
                  onClick={() => setHistoryFilter(f.id)}
                  style={{
                    flex: 1,
                    padding: '0.4rem',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.1)',
                    background: historyFilter === f.id ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
                    color: historyFilter === f.id ? '#60a5fa' : '#94a3b8',
                    fontSize: '0.8rem',
                    fontWeight: historyFilter === f.id ? 'bold' : 'normal',
                    cursor: 'pointer'
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {/* Scans List */}
            {historyLoading ? (
              <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
                <RefreshCw size={28} className="spin-animation" style={{ marginBottom: '0.5rem' }} />
                <p>جاري تحميل السجل...</p>
              </div>
            ) : filteredScans.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '3rem', background: 'rgba(30, 41, 59, 0.5)', borderRadius: '16px', color: '#94a3b8' }}>
                <History size={36} style={{ marginBottom: '0.5rem', opacity: 0.5 }} />
                <p>لا توجد سجلات مسح مسجلة حالياً</p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                {filteredScans.map((scan) => {
                  const isGranted = scan.result === 'GRANTED';
                  return (
                    <div 
                      key={scan.scan_id || scan.scanned_at}
                      style={{
                        background: 'rgba(30, 41, 59, 0.8)',
                        border: `1px solid ${isGranted ? 'rgba(16, 185, 129, 0.3)' : 'rgba(239, 68, 68, 0.3)'}`,
                        borderRight: `4px solid ${isGranted ? '#10b981' : '#ef4444'}`,
                        borderRadius: '12px',
                        padding: '1rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.4rem'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span style={{ fontWeight: 'bold', fontSize: '0.95rem', color: '#f8fafc' }}>
                          {scan.student_name || 'طالب مجهول'}
                        </span>
                        <span style={{ 
                          fontSize: '0.75rem', 
                          padding: '0.2rem 0.5rem', 
                          borderRadius: '6px',
                          background: isGranted ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                          color: isGranted ? '#34d399' : '#f87171',
                          fontWeight: 'bold'
                        }}>
                          {isGranted ? 'مسموح (GRANTED)' : 'مرفوض (DENIED)'}
                        </span>
                      </div>

                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.2rem' }}>
                        <span>رقم الطالب: {scan.university_id || scan.student_id || '—'}</span>
                        <span>{scan.scanned_at ? new Date(scan.scanned_at).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                      </div>

                      {scan.deny_reason && (
                        <div style={{ fontSize: '0.75rem', color: '#f87171', fontStyle: 'italic', marginTop: '0.2rem' }}>
                          سبب الرفض: {scan.deny_reason}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

      </div>

      {/* Mobile Bottom Navigation Bar (PWA Navigation) */}
      <div style={{
        position: 'fixed',
        bottom: 0, left: 0, right: 0,
        height: '65px',
        background: 'rgba(15, 23, 42, 0.98)',
        borderTop: '1px solid rgba(255, 255, 255, 0.1)',
        display: 'flex',
        justifyContent: 'space-around',
        alignItems: 'center',
        zIndex: 200,
        backdropFilter: 'blur(12px)'
      }}>
        <button
          onClick={() => setActiveTab('scanner')}
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.2rem',
            background: 'transparent',
            border: 'none',
            color: activeTab === 'scanner' ? '#38bdf8' : '#94a3b8',
            cursor: 'pointer',
            fontWeight: activeTab === 'scanner' ? 'bold' : 'normal'
          }}
        >
          <QrCode size={22} />
          <span style={{ fontSize: '0.75rem' }}>الماسح</span>
        </button>

        <button
          onClick={() => setActiveTab('search')}
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.2rem',
            background: 'transparent',
            border: 'none',
            color: activeTab === 'search' ? '#38bdf8' : '#94a3b8',
            cursor: 'pointer',
            fontWeight: activeTab === 'search' ? 'bold' : 'normal'
          }}
        >
          <Search size={22} />
          <span style={{ fontSize: '0.75rem' }}>بحث يدوي</span>
        </button>

        <button
          onClick={() => setActiveTab('history')}
          style={{
            flex: 1,
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.2rem',
            background: 'transparent',
            border: 'none',
            color: activeTab === 'history' ? '#38bdf8' : '#94a3b8',
            cursor: 'pointer',
            fontWeight: activeTab === 'history' ? 'bold' : 'normal'
          }}
        >
          <History size={22} />
          <span style={{ fontSize: '0.75rem' }}>سجل المسح</span>
        </button>
      </div>

    </div>
  );
};

export default GuardScanner;
