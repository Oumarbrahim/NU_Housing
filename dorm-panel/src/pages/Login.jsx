import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { LogIn } from 'lucide-react';
import { API_BASE_URL } from '../config';
import { getDeviceId, getDeviceInfo } from '../utils/device';

const Login = () => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [deviceNotice, setDeviceNotice] = useState(null); // { code, message }
  const navigate = useNavigate();

  useEffect(() => {
    const token = localStorage.getItem('token');
    const role = localStorage.getItem('role');
    const isMember = ['Team_Member', 'Cleanliness_Officer', 'Maintenance_Officer', 'Supervisor_Cleanliness', 'Supervisor_Maintenance', 'Internal_System_Officer', 'Supervisor_System'].includes(role);
    if (token) {
      if (role === 'Guard' || role === 'Gate_Guard') {
        navigate('/scanner', { replace: true });
      } else if (isMember) {
        navigate('/students', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
    }
  }, [navigate]);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setDeviceNotice(null);
    setLoading(true);

    try {
      // Hardcoded login for visual premium wow factor without backend dependency at first glance, 
      // but let's try real backend if available.
      const res = await axios.post(`${API_BASE_URL}/api/auth/login`, {
        username,
        password,
        device_id: getDeviceId(),
        device_info: getDeviceInfo(),
      });
      if (res.data.success) {
        const userRole = res.data.data.user.role;
        localStorage.setItem('token', res.data.data.token);
        localStorage.setItem('role', userRole);
        localStorage.setItem('name', res.data.data.user.fullName);
        localStorage.setItem('dorm_type', res.data.data.user.dorm_type || 'both');
        const isMember = ['Team_Member', 'Cleanliness_Officer', 'Maintenance_Officer', 'Supervisor_Cleanliness', 'Supervisor_Maintenance', 'Internal_System_Officer', 'Supervisor_System'].includes(userRole);
        if (userRole === 'Guard' || userRole === 'Gate_Guard') {
          navigate('/scanner');
        } else if (isMember) {
          navigate('/students');
        } else {
          navigate('/');
        }
      }
    } catch (err) {
      const data = err.response?.data;
      if (err.response?.status === 403 && data?.code?.startsWith('DEVICE_')) {
        setDeviceNotice({ code: data.code, message: data.message });
      } else {
        setError(data?.message || 'بيانات الدخول غير صحيحة');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div 
      className="login-container"
      style={{ 
        display: 'flex', 
        minHeight: '100vh',
        minHeight: '100dvh',
        width: '100%', 
        alignItems: 'center', 
        justifyContent: 'center', 
        background: 'radial-gradient(circle at top right, var(--bg-secondary), var(--bg-primary))',
        position: 'relative',
        overflow: 'hidden',
        padding: '1.25rem 1rem',
        boxSizing: 'border-box'
      }}
    >
      {/* Decorative Blur Orbs */}
      <div style={{ position: 'absolute', top: '10%', left: '10%', width: '260px', height: '260px', background: 'rgba(59, 130, 246, 0.2)', filter: 'blur(100px)', borderRadius: '50%', pointerEvents: 'none' }}></div>
      <div style={{ position: 'absolute', bottom: '10%', right: '10%', width: '260px', height: '260px', background: 'rgba(139, 92, 246, 0.15)', filter: 'blur(120px)', borderRadius: '50%', pointerEvents: 'none' }}></div>

      <div className="glass-panel slide-up login-card" style={{ width: '100%', maxWidth: '420px', padding: '2.5rem 1.5rem', position: 'relative', zIndex: 10, margin: '0 auto', boxSizing: 'border-box' }}>
        
        <div style={{ textAlign: 'center', marginBottom: '2.5rem' }}>
          <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', marginBottom: '1rem' }}>
            <img src="/logo.png" alt="شعار السكن" style={{ width: '90px', height: 'auto', filter: 'drop-shadow(0 4px 12px rgba(0, 0, 0, 0.3))' }} />
          </div>
          <h2>تسجيل الدخول</h2>
          <p>أهلاً بك في نظام السكن الطلابي الذكي</p>
        </div>

        {deviceNotice && (
          <div style={{ background: 'rgba(245, 158, 11, 0.1)', color: '#fbbf24', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.5rem', border: '1px solid rgba(245, 158, 11, 0.35)', textAlign: 'center', lineHeight: 1.8 }}>
            <div style={{ fontSize: '1.6rem', marginBottom: '0.3rem' }}>🔒</div>
            <strong style={{ display: 'block', marginBottom: '0.3rem' }}>
              {deviceNotice.code === 'DEVICE_PENDING' ? 'جهاز جديد بانتظار التوثيق' : 'الجهاز غير مسموح له بالدخول'}
            </strong>
            <span style={{ fontSize: '0.9rem' }}>{deviceNotice.message}</span>
          </div>
        )}

        {error && (
          <div style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.5rem', border: '1px solid rgba(239, 68, 68, 0.3)', textAlign: 'center' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleLogin}>
          <div className="input-group">
            <label className="input-label">اسم المستخدم</label>
            <input 
              type="text" 
              className="input-field" 
              placeholder="أدخل اسم المستخدم"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </div>

          <div className="input-group">
            <label className="input-label">كلمة المرور</label>
            <input 
              type="password" 
              className="input-field" 
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>

          <button type="submit" className="btn btn-primary" style={{ width: '100%', marginTop: '1rem' }} disabled={loading}>
            {loading ? <div className="spinner"></div> : 'تسجيل الدخول'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default Login;
