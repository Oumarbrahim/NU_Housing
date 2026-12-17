import { useState, useEffect } from 'react';
import { Download, X, ShieldCheck, Smartphone, Laptop } from 'lucide-react';

const PWAInstallPrompt = () => {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showPrompt, setShowPrompt] = useState(false);

  useEffect(() => {
    // Check if user dismissed prompt during current session
    const dismissed = sessionStorage.getItem('pwaPromptDismissed');
    if (dismissed === 'true') return;

    const handleBeforeInstallPrompt = (e) => {
      e.preventDefault();
      setDeferredPrompt(e);
      setShowPrompt(true);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  const handleInstall = async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    console.log(`[System PWA] Install choice outcome: ${outcome}`);
    setDeferredPrompt(null);
    setShowPrompt(false);
  };

  const handleDismiss = () => {
    setShowPrompt(false);
    sessionStorage.setItem('pwaPromptDismissed', 'true');
  };

  if (!showPrompt) return null;

  return (
    <div className="fade-in" style={{
      position: 'fixed',
      bottom: '20px',
      left: '20px',
      right: '20px',
      maxWidth: '480px',
      margin: '0 auto',
      background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96) 0%, rgba(30, 41, 59, 0.98) 100%)',
      border: '1px solid rgba(59, 130, 246, 0.4)',
      borderRadius: '16px',
      padding: '1rem 1.2rem',
      boxShadow: '0 12px 30px rgba(0, 0, 0, 0.6)',
      zIndex: 9999,
      direction: 'rtl',
      fontFamily: "'Tajawal', sans-serif",
      backdropFilter: 'blur(12px)',
      color: '#f8fafc',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '1rem'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
        <div style={{
          width: '44px',
          height: '44px',
          borderRadius: '12px',
          background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          boxShadow: '0 4px 10px rgba(59, 130, 246, 0.3)',
          flexShrink: 0
        }}>
          <Smartphone size={24} color="#ffffff" />
        </div>

        <div>
          <div style={{ fontWeight: '700', fontSize: '0.95rem', color: '#f8fafc' }}>
            تثبيت تطبيق السكن الطلابي (PWA)
          </div>
          <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.1rem' }}>
            احصل على إمكانية الوصول السريع والتنبيهات المباشرة من الشاشة الرئيسية
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexShrink: 0 }}>
        <button
          onClick={handleInstall}
          style={{
            background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
            color: '#ffffff',
            border: 'none',
            padding: '0.5rem 0.9rem',
            borderRadius: '10px',
            fontWeight: 'bold',
            fontSize: '0.82rem',
            cursor: 'pointer',
            boxShadow: '0 4px 10px rgba(59, 130, 246, 0.3)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            whiteSpace: 'nowrap'
          }}
        >
          <Download size={15} /> تثبيت الآن
        </button>

        <button
          onClick={handleDismiss}
          style={{
            background: 'rgba(255, 255, 255, 0.08)',
            color: '#94a3b8',
            border: 'none',
            padding: '0.4rem',
            borderRadius: '8px',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center'
          }}
          title="إغلاق"
        >
          <X size={18} />
        </button>
      </div>
    </div>
  );
};

export default PWAInstallPrompt;
