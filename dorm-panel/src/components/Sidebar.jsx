import { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Home, Users, Building, LogOut, Activity, UserCog, Wrench, FileText, CreditCard, AlertTriangle, Layers, Sun, Moon, X, Settings, Award, User, DoorOpen, Camera } from 'lucide-react';

const getRoleLabel = (role) => {
  switch (role) {
    case 'Dorm_Manager': return 'مدير السكن';
    case 'Supervisor': case 'General_Supervisor': return 'مشرف عام';
    case 'Supervisor_Team_Leader': case 'Team_Leader': return 'قائد فريق';
    case 'Team_Member': return 'عضو فريق';
    case 'Guard': case 'Gate_Guard': return 'حارس';
    case 'Technical_Support': return 'الدعم الفني';
    case 'Supervisor_System': case 'Internal_System_Officer': return 'مشرف التقنية والنظام';
    case 'Supervisor_Cleanliness': case 'Cleanliness_Officer': return 'مشرف النظافة';
    case 'Supervisor_Maintenance': case 'Maintenance_Officer': return 'مشرف الصيانة';
    case 'Data_Entry': return 'مدخل بيانات';
    default: return role;
  }
};

const Sidebar = ({ onClose }) => {
  const location = useLocation();
  const role = localStorage.getItem('role') || 'Supervisor';
  const name = localStorage.getItem('name') || 'المستخدم';

  const [theme, setTheme] = useState(localStorage.getItem('appTheme') || 'dark');

  useEffect(() => {
    if (theme === 'light') {
      document.body.classList.add('light-theme');
    } else {
      document.body.classList.remove('light-theme');
    }
    localStorage.setItem('appTheme', theme);
  }, [theme]);

  const toggleTheme = () => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  };

  let menuItems = [
    { path: '/', name: 'الرئيسية', icon: <Home size={20} /> },
    { path: '/gate-analytics', name: 'بوابة السكن والحركة', icon: <DoorOpen size={20} /> },
    { path: '/students', name: 'الطلاب', icon: <Users size={20} /> },
    { path: '/card-scanner', name: 'مسح البطاقة الذكية', icon: <Camera size={20} /> },
    { path: '/buildings', name: 'المباني', icon: <Building size={20} /> },
    { path: '/renewals', name: 'التجديد والمدفوعات', icon: <CreditCard size={20} /> },
    { path: '/violations', name: 'المخالفات الانضباطية', icon: <AlertTriangle size={20} /> },
    { path: '/supervisors', name: 'حضور وإدارة المشرفين', icon: <UserCog size={20} /> },
  ];

  if (role === 'Data_Entry') {
    menuItems = [
      { path: '/', name: 'الرئيسية', icon: <Home size={20} /> },
      { path: '/gate-analytics', name: 'بوابة السكن والحركة', icon: <DoorOpen size={20} /> },
      { path: '/students', name: 'الطلاب', icon: <Users size={20} /> },
      { path: '/card-scanner', name: 'مسح البطاقة الذكية', icon: <Camera size={20} /> },
      { path: '/buildings', name: 'المباني', icon: <Building size={20} /> },
    ];
  } else if (role === 'Team_Leader' || role === 'Supervisor_Team_Leader') {
    menuItems = [
      { path: '/', name: 'الرئيسية', icon: <Home size={20} /> },
      { path: '/students', name: 'الطلاب', icon: <Users size={20} /> },
      { path: '/card-scanner', name: 'مسح البطاقة الذكية', icon: <Camera size={20} /> },
      { path: '/buildings', name: 'المباني', icon: <Building size={20} /> },
      { path: '/violations', name: 'المخالفات الانضباطية', icon: <AlertTriangle size={20} /> },
      { path: '/maintenance', name: 'الصيانة', icon: <Wrench size={20} /> },
      { path: '/supervisors', name: 'تسجيل الحضور والانصراف', icon: <UserCog size={20} /> },
      { path: '/renewals', name: 'التجديد والمدفوعات', icon: <CreditCard size={20} /> },
      { path: '/reports', name: 'التقارير', icon: <FileText size={20} /> },
    ];
  } else if (['Team_Member', 'Cleanliness_Officer', 'Maintenance_Officer', 'Supervisor_Cleanliness', 'Supervisor_Maintenance', 'Internal_System_Officer', 'Supervisor_System'].includes(role)) {
    menuItems = [
      { path: '/', name: 'الرئيسية', icon: <Home size={20} /> },
      { path: '/students', name: 'الطلاب', icon: <Users size={20} /> },
      { path: '/card-scanner', name: 'مسح البطاقة الذكية', icon: <Camera size={20} /> },
      { path: '/buildings', name: 'المباني', icon: <Building size={20} /> },
      { path: '/violations', name: 'المخالفات الانضباطية', icon: <AlertTriangle size={20} /> },
      { path: '/maintenance', name: 'الصيانة', icon: <Wrench size={20} /> },
      { path: '/supervisors', name: 'تسجيل الحضور والانصراف', icon: <UserCog size={20} /> },
    ];
  } else {
    if (['Dorm_Manager', 'General_Supervisor', 'Technical_Support'].includes(role)) {
      menuItems.push({ path: '/activity', name: 'نشاط المشرفين', icon: <Activity size={20} /> });
      menuItems.push({ path: '/attendance-admin', name: 'إدارة الفرق والورديات', icon: <Layers size={20} /> });
      menuItems.push({ path: '/reports', name: 'التقارير', icon: <FileText size={20} /> });
    }

    if (['Dorm_Manager', 'Technical_Support'].includes(role)) {
      menuItems.push({ path: '/settings', name: 'إعدادات النظام', icon: <Settings size={20} /> });
    }

    // Maintenance is available to Managers, General Supervisors, Technical Support, and Maintenance/Cleanliness Officers
    if (['Dorm_Manager', 'General_Supervisor', 'Supervisor_Maintenance', 'Maintenance_Officer', 'Supervisor_Cleanliness', 'Cleanliness_Officer', 'Technical_Support', 'Team_Leader', 'Supervisor_Team_Leader', 'Team_Member'].includes(role)) {
      if (!menuItems.some(i => i.path === '/maintenance')) {
        menuItems.push({ path: '/maintenance', name: 'الصيانة', icon: <Wrench size={20} /> });
      }
    }
  }

  const handleLogout = () => {
    localStorage.clear();
    sessionStorage.clear();
    window.location.replace('/login');
  };

  return (
    <aside className="sidebar glass-panel">
      {/* Mobile Close Button */}
      {onClose && (
        <button 
          onClick={onClose}
          className="sidebar-close-btn hide-desktop"
          style={{
            position: 'absolute',
            top: '0.8rem',
            left: '0.8rem',
            background: 'rgba(255, 255, 255, 0.1)',
            border: '1px solid var(--border-color)',
            borderRadius: '50%',
            width: '32px',
            height: '32px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'var(--text-primary)',
            cursor: 'pointer',
            zIndex: 10
          }}
          aria-label="إغلاق القائمة"
        >
          <X size={18} />
        </button>
      )}

      <div style={{ marginBottom: '2rem', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
        <img 
          src={theme === 'light' ? '/LogoL.png' : '/logo.png'} 
          alt="شعار السكن الطلابي" 
          style={{ width: '80px', height: 'auto', marginBottom: '0.8rem', objectFit: 'contain', filter: 'drop-shadow(0 2px 8px rgba(0,0,0,0.15))' }} 
          onError={(e) => { e.target.onerror = null; e.target.src = '/LogoL.png'; }} 
        />
        <h2 style={{ background: 'linear-gradient(to right, #fcd34d, #fbbf24)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', margin: 0, fontSize: '1.2rem' }}>
          نظام السكن الذكي
        </h2>
        <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: '0.5rem' }}>مرحباً، {name}</p>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.6rem', marginTop: '0.5rem' }}>
          <span className="status-badge status-active">{getRoleLabel(role)}</span>
        </div>
        
        {role !== 'Dorm_Manager' && (
          <Link 
            to="/staff/me" 
            onClick={onClose}
            style={{ 
              marginTop: '0.6rem', 
              fontSize: '0.8rem', 
              display: 'inline-flex', 
              alignItems: 'center', 
              gap: '0.35rem', 
              color: '#38bdf8', 
              textDecoration: 'none', 
              background: 'rgba(56, 189, 248, 0.12)', 
              padding: '0.35rem 0.85rem', 
              borderRadius: '20px', 
              border: '1px solid rgba(56, 189, 248, 0.25)',
              fontWeight: 'bold',
              transition: 'all 0.2s'
            }}
            title="عرض ملفي الشخصي وإحصائياتي"
          >
            <Award size={13} color="#fbbf24" />
            <span>ملفي الشخصي</span>
          </Link>
        )}
      </div>

      <nav style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', flex: 1 }}>
        {menuItems.map((item) => {
          const isActive = location.pathname === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={onClose}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.8rem',
                padding: '0.8rem 1rem',
                minHeight: '48px',
                borderRadius: 'var(--radius-sm)',
                textDecoration: 'none',
                color: isActive ? 'white' : 'var(--text-secondary)',
                background: isActive ? 'linear-gradient(135deg, rgba(59,130,246,0.2), transparent)' : 'transparent',
                borderRight: isActive ? '3px solid var(--accent-primary)' : '3px solid transparent',
                transition: 'var(--transition)'
              }}
            >
              {item.icon}
              <span style={{ fontWeight: isActive ? '700' : '500' }}>{item.name}</span>
            </Link>
          );
        })}
      </nav>

      <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: '0.8rem', width: '100%' }}>
        <button 
          onClick={toggleTheme}
          className="btn btn-secondary" 
          style={{ width: '100%', border: 'none', background: 'rgba(255,255,255,0.05)', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
        >
          {theme === 'dark' ? <Sun size={20} style={{ color: '#fbbf24' }} /> : <Moon size={20} />}
          {theme === 'dark' ? 'الوضع المضيء' : 'الوضع الداكن'}
        </button>

        <button 
          onClick={handleLogout}
          className="btn btn-secondary" 
          style={{ width: '100%', border: 'none', background: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
        >
          <LogOut size={20} />
          تسجيل الخروج
        </button>
      </div>
    </aside>
  );
};

export default Sidebar;
