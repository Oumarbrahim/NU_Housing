import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { 
  Settings as SettingsIcon, Save, RefreshCw, DollarSign, 
  ShieldAlert, Building2, FileCheck, CheckCircle2, AlertCircle, Clock
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const Settings = () => {
  const [settings, setSettings] = useState({
    fee_double_room: '1200',
    fee_triple_room: '1000',
    allow_manager_custom_pricing: 'true',
    university_name: 'جامعة نجران',
    dorm_admin_title: 'عمادة شؤون الطلاب - إدارة الإسكان الطلابي',
    night_curfew_time: '23:00',
    auto_violation_pdf: 'true'
  });

  const [initialSettings, setInitialSettings] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null); // { type: 'success' | 'error', message: '' }
  const [activeTab, setActiveTab] = useState('all');

  const fetchSettings = useCallback(async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/settings`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.data.success && res.data.settingsMap) {
        setSettings(prev => ({ ...prev, ...res.data.settingsMap }));
        setInitialSettings(res.data.settingsMap);
      }
    } catch (err) {
      console.error('[Settings] Error fetching settings:', err);
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'تعذر تحميل إعدادات النظام من السيرفر'
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleChange = (key, value) => {
    setSettings(prev => ({
      ...prev,
      [key]: value
    }));
  };

  const handleToggle = (key) => {
    setSettings(prev => ({
      ...prev,
      [key]: prev[key] === 'true' ? 'false' : 'true'
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      setFeedback(null);
      const token = localStorage.getItem('token');
      const res = await axios.put(
        `${API_BASE_URL}/api/settings`,
        { settings },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        setInitialSettings(settings);
        setFeedback({
          type: 'success',
          message: res.data.message || 'تمت تحديث حفظ الإعدادات بنجاح'
        });
        setTimeout(() => setFeedback(null), 4000);
      }
    } catch (err) {
      console.error('[Settings] Save error:', err);
      setFeedback({
        type: 'error',
        message: err.response?.data?.message || 'حدث خطأ أثناء حفظ الإعدادات'
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setSettings({ ...initialSettings });
    setFeedback({
      type: 'success',
      message: 'تمت استعادة القيم السابقة'
    });
    setTimeout(() => setFeedback(null), 3000);
  };

  const isDirty = JSON.stringify(settings) !== JSON.stringify(initialSettings);

  if (loading) {
    return (
      <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
        <RefreshCw size={36} className="spin" style={{ color: 'var(--accent-primary)', marginBottom: '1rem' }} />
        <p style={{ color: 'var(--text-secondary)' }}>جاري تحميل إعدادات النظام...</p>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* Header Banner */}
      <div className="glass-panel" style={{ padding: '1.5rem 2rem', borderRadius: 'var(--radius-lg)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <div style={{ 
            width: '52px', height: '52px', borderRadius: '14px', 
            background: 'linear-gradient(135deg, rgba(59, 130, 246, 0.2), rgba(37, 99, 235, 0.4))',
            border: '1px solid rgba(59, 130, 246, 0.4)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#60a5fa' 
          }}>
            <SettingsIcon size={28} />
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.5rem', fontWeight: '700', color: 'var(--text-primary)' }}>
              إعدادات النظام الشاملة
            </h1>
            <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
              التحكم في السياسات المالية، شروط السكن، الهوية الرسمية، وإعدادات الأمن والتقارير
            </p>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '0.8rem' }}>
          {isDirty && (
            <button 
              type="button" 
              onClick={handleReset} 
              className="btn btn-secondary"
              style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            >
              <RefreshCw size={18} />
              إلغاء التغييرات
            </button>
          )}
          <button 
            type="button" 
            onClick={handleSubmit} 
            disabled={saving || !isDirty}
            className="btn btn-primary"
            style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', opacity: (!isDirty && !saving) ? 0.6 : 1 }}
          >
            {saving ? <RefreshCw size={18} className="spin" /> : <Save size={18} />}
            {saving ? 'جاري الحفظ...' : 'حفظ التعديلات'}
          </button>
        </div>
      </div>

      {/* Feedback Toast */}
      {feedback && (
        <div className={`glass-panel fade-in`} style={{
          padding: '1rem 1.5rem',
          borderRadius: 'var(--radius-md)',
          background: feedback.type === 'success' ? 'rgba(34, 197, 94, 0.15)' : 'rgba(239, 68, 68, 0.15)',
          border: `1px solid ${feedback.type === 'success' ? 'rgba(34, 197, 94, 0.4)' : 'rgba(239, 68, 68, 0.4)'}`,
          color: feedback.type === 'success' ? '#4ade80' : '#f87171',
          display: 'flex',
          alignItems: 'center',
          gap: '0.8rem'
        }}>
          {feedback.type === 'success' ? <CheckCircle2 size={22} /> : <AlertCircle size={22} />}
          <span style={{ fontWeight: '600' }}>{feedback.message}</span>
        </div>
      )}

      {/* Navigation Tabs */}
      <div style={{ display: 'flex', gap: '0.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.5rem' }}>
        {[
          { id: 'all', label: 'كافة الإعدادات', icon: <SettingsIcon size={18} /> },
          { id: 'financial', label: 'الإعدادات المالية', icon: <DollarSign size={18} /> },
          { id: 'branding', label: 'الهوية الرسمية', icon: <Building2 size={18} /> },
          { id: 'security', label: 'الأمان والحظر', icon: <ShieldAlert size={18} /> },
          { id: 'system', label: 'خيارات النظام', icon: <FileCheck size={18} /> },
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setActiveTab(tab.id)}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.6rem 1.2rem',
              borderRadius: 'var(--radius-sm)',
              background: activeTab === tab.id ? 'rgba(59, 130, 246, 0.2)' : 'transparent',
              color: activeTab === tab.id ? '#60a5fa' : 'var(--text-secondary)',
              border: activeTab === tab.id ? '1px solid rgba(59, 130, 246, 0.4)' : '1px solid transparent',
              cursor: 'pointer',
              fontWeight: activeTab === tab.id ? '600' : '500',
              transition: 'var(--transition)'
            }}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: '1.5rem' }}>
        {/* 1. Financial Section */}
        {(activeTab === 'all' || activeTab === 'financial') && (
          <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: 'var(--radius-lg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '1.2rem', paddingBottom: '0.8rem', borderBottom: '1px solid var(--border-color)' }}>
              <DollarSign size={22} style={{ color: '#fbbf24' }} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>رسوم التجديد والمالية</h3>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  رسوم الغرفة الثنائية (ر.س / الفصل)
                </label>
                <input 
                  type="number"
                  className="input-field"
                  value={settings.fee_double_room || ''}
                  onChange={(e) => handleChange('fee_double_room', e.target.value)}
                  placeholder="1200"
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  رسوم الغرفة الثلاثية (ر.س / الفصل)
                </label>
                <input 
                  type="number"
                  className="input-field"
                  value={settings.fee_triple_room || ''}
                  onChange={(e) => handleChange('fee_triple_room', e.target.value)}
                  placeholder="1000"
                  style={{ width: '100%' }}
                />
              </div>

              <div style={{ 
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', 
                padding: '0.8rem 1rem', background: 'rgba(255, 255, 255, 0.03)', 
                borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' 
              }}>
                <div>
                  <div style={{ fontWeight: '600', fontSize: '0.9rem', color: 'var(--text-primary)' }}>تعديل مخصص لمدير السكن</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>السماح بخصم أو تعديل مبلغ الطالب استثنائياً</div>
                </div>
                <input 
                  type="checkbox"
                  checked={settings.allow_manager_custom_pricing === 'true'}
                  onChange={() => handleToggle('allow_manager_custom_pricing')}
                  style={{ width: '20px', height: '20px', cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                />
              </div>
            </div>
          </div>
        )}

        {/* 2. Branding Section */}
        {(activeTab === 'all' || activeTab === 'branding') && (
          <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: 'var(--radius-lg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '1.2rem', paddingBottom: '0.8rem', borderBottom: '1px solid var(--border-color)' }}>
              <Building2 size={22} style={{ color: '#60a5fa' }} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>الهوية والترويسة الرسمية</h3>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  اسم الجامعة الرسمي
                </label>
                <input 
                  type="text"
                  className="input-field"
                  value={settings.university_name || ''}
                  onChange={(e) => handleChange('university_name', e.target.value)}
                  placeholder="جامعة نجران"
                  style={{ width: '100%' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  ترويسة إدارة الإسكان (تظهر بالتقارير والـ PDF)
                </label>
                <input 
                  type="text"
                  className="input-field"
                  value={settings.dorm_admin_title || ''}
                  onChange={(e) => handleChange('dorm_admin_title', e.target.value)}
                  placeholder="عمادة شؤون الطلاب - إدارة الإسكان الطلابي"
                  style={{ width: '100%' }}
                />
              </div>
            </div>
          </div>
        )}

        {/* 3. Security & Curfew Section */}
        {(activeTab === 'all' || activeTab === 'security') && (
          <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: 'var(--radius-lg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '1.2rem', paddingBottom: '0.8rem', borderBottom: '1px solid var(--border-color)' }}>
              <ShieldAlert size={22} style={{ color: '#f87171' }} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>الأمان والتصاريح والحظر</h3>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.9rem', color: 'var(--text-secondary)' }}>
                  <Clock size={14} style={{ display: 'inline', marginLeft: '4px' }} />
                  وقت إغلاق البوابات والحظر الليلي (توقيت 24 ساعة)
                </label>
                <input 
                  type="time"
                  className="input-field"
                  value={settings.night_curfew_time || ''}
                  onChange={(e) => handleChange('night_curfew_time', e.target.value)}
                  style={{ width: '100%' }}
                />
              </div>
            </div>
          </div>
        )}

        {/* 4. System & PDF Section */}
        {(activeTab === 'all' || activeTab === 'system') && (
          <div className="glass-panel" style={{ padding: '1.5rem', borderRadius: 'var(--radius-lg)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '1.2rem', paddingBottom: '0.8rem', borderBottom: '1px solid var(--border-color)' }}>
              <FileCheck size={22} style={{ color: '#34d399' }} />
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>خيارات النظام والتقارير</h3>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div style={{ 
                display: 'flex', alignItems: 'center', justifyContent: 'space-between', 
                padding: '0.8rem 1rem', background: 'rgba(255, 255, 255, 0.03)', 
                borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' 
              }}>
                <div>
                  <div style={{ fontWeight: '600', fontSize: '0.9rem', color: 'var(--text-primary)' }}>التوليد الآلي لملفات الـ PDF</div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>توليد وثيقة المخالفة رسمياً فور اعتمادها</div>
                </div>
                <input 
                  type="checkbox"
                  checked={settings.auto_violation_pdf === 'true'}
                  onChange={() => handleToggle('auto_violation_pdf')}
                  style={{ width: '20px', height: '20px', cursor: 'pointer', accentColor: 'var(--accent-primary)' }}
                />
              </div>
            </div>
          </div>
        )}
      </form>
    </div>
  );
};

export default Settings;
