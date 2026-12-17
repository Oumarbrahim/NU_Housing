import { useLocation, useNavigate } from 'react-router-dom';
import { Users, Building, AlertTriangle, Wrench, Camera } from 'lucide-react';

const BottomNav = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const currentPath = location.pathname;

  const isActive = (path) => {
    if (path === '/students') {
      return currentPath === '/students' || currentPath.startsWith('/students/');
    }
    if (path === '/buildings') {
      return currentPath === '/buildings' || currentPath.startsWith('/buildings/');
    }
    if (path === '/violations') {
      return currentPath === '/violations' || currentPath.startsWith('/violations/');
    }
    if (path === '/maintenance') {
      return currentPath === '/maintenance' || currentPath.startsWith('/maintenance/');
    }
    return currentPath.startsWith(path);
  };

  return (
    <nav 
      className="bottom-nav-bar" 
      aria-label="شريط التنقل السفلي"
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        height: '66px',
        backgroundColor: 'rgba(15, 23, 42, 0.94)',
        backdropFilter: 'blur(16px)',
        WebkitBackdropFilter: 'blur(16px)',
        borderTop: '1px solid rgba(255, 255, 255, 0.1)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-around',
        zIndex: 999,
        paddingBottom: 'env(safe-area-inset-bottom, 0px)',
        boxShadow: '0 -4px 25px rgba(0, 0, 0, 0.45)',
        direction: 'rtl'
      }}
    >
      {/* 1. الطلاب */}
      <button
        type="button"
        onClick={() => navigate('/students')}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '3px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '6px 0',
          color: isActive('/students') && currentPath !== '/card-scanner' ? '#38bdf8' : '#94a3b8',
          transition: 'all 0.2s ease',
        }}
      >
        <div style={{ position: 'relative' }}>
          <Users size={22} strokeWidth={isActive('/students') && currentPath !== '/card-scanner' ? 2.5 : 1.8} />
          {isActive('/students') && currentPath !== '/card-scanner' && (
            <span style={{
              position: 'absolute',
              bottom: '-4px',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '4px',
              height: '4px',
              borderRadius: '50%',
              backgroundColor: '#38bdf8'
            }} />
          )}
        </div>
        <span style={{ fontSize: '0.72rem', fontWeight: isActive('/students') && currentPath !== '/card-scanner' ? '700' : '500' }}>
          الطلاب
        </span>
      </button>

      {/* 2. المباني */}
      <button
        type="button"
        onClick={() => navigate('/buildings')}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '3px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '6px 0',
          color: isActive('/buildings') ? '#38bdf8' : '#94a3b8',
          transition: 'all 0.2s ease',
        }}
      >
        <div style={{ position: 'relative' }}>
          <Building size={22} strokeWidth={isActive('/buildings') ? 2.5 : 1.8} />
          {isActive('/buildings') && (
            <span style={{
              position: 'absolute',
              bottom: '-4px',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '4px',
              height: '4px',
              borderRadius: '50%',
              backgroundColor: '#38bdf8'
            }} />
          )}
        </div>
        <span style={{ fontSize: '0.72rem', fontWeight: isActive('/buildings') ? '700' : '500' }}>
          المباني
        </span>
      </button>

      {/* 3. زر مسح البطاقة الأوسط العائم (Center Action Button) */}
      <div style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
        <button
          type="button"
          onClick={() => navigate('/card-scanner')}
          aria-label="مسح بطاقة الطالب"
          style={{
            marginTop: '-22px',
            width: '54px',
            height: '54px',
            borderRadius: '50%',
            background: currentPath === '/card-scanner' 
              ? 'linear-gradient(135deg, #06b6d4 0%, #0284c7 100%)' 
              : 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
            border: '3px solid rgba(15, 23, 42, 0.95)',
            boxShadow: '0 6px 20px rgba(2, 132, 199, 0.55)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#ffffff',
            cursor: 'pointer',
            transition: 'all 0.25s cubic-bezier(0.34, 1.56, 0.64, 1)',
            transform: currentPath === '/card-scanner' ? 'scale(1.08)' : 'scale(1)',
          }}
          title="مسح بطاقة الطالب"
        >
          <Camera size={26} strokeWidth={2.2} />
        </button>
      </div>

      {/* 4. المخالفات */}
      <button
        type="button"
        onClick={() => navigate('/violations')}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '3px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '6px 0',
          color: isActive('/violations') ? '#f87171' : '#94a3b8',
          transition: 'all 0.2s ease',
        }}
      >
        <div style={{ position: 'relative' }}>
          <AlertTriangle size={22} strokeWidth={isActive('/violations') ? 2.5 : 1.8} />
          {isActive('/violations') && (
            <span style={{
              position: 'absolute',
              bottom: '-4px',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '4px',
              height: '4px',
              borderRadius: '50%',
              backgroundColor: '#f87171'
            }} />
          )}
        </div>
        <span style={{ fontSize: '0.72rem', fontWeight: isActive('/violations') ? '700' : '500' }}>
          المخالفات
        </span>
      </button>

      {/* 5. الصيانة */}
      <button
        type="button"
        onClick={() => navigate('/maintenance')}
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '3px',
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          padding: '6px 0',
          color: isActive('/maintenance') ? '#fbbf24' : '#94a3b8',
          transition: 'all 0.2s ease',
        }}
      >
        <div style={{ position: 'relative' }}>
          <Wrench size={22} strokeWidth={isActive('/maintenance') ? 2.5 : 1.8} />
          {isActive('/maintenance') && (
            <span style={{
              position: 'absolute',
              bottom: '-4px',
              left: '50%',
              transform: 'translateX(-50%)',
              width: '4px',
              height: '4px',
              borderRadius: '50%',
              backgroundColor: '#fbbf24'
            }} />
          )}
        </div>
        <span style={{ fontSize: '0.72rem', fontWeight: isActive('/maintenance') ? '700' : '500' }}>
          الصيانة
        </span>
      </button>
    </nav>
  );
};

export default BottomNav;
