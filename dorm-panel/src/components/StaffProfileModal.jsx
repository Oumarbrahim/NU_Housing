import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  X, User, Phone, Shield, Calendar, Clock, 
  CheckCircle, ShieldAlert, Users, Award, Briefcase, 
  ExternalLink, RefreshCw 
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const getDormTypeLabel = (type) => {
  switch (type) {
    case 'male': return 'سكن الطلاب (بنين)';
    case 'female': return 'سكن الطالبات (بنات)';
    default: return 'كلا الفرعين';
  }
};

const StaffProfileModal = ({ staffId, onClose }) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  const fetchDetails = useCallback(async () => {
    if (!staffId) return;
    try {
      setLoading(true);
      setError('');
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/attendance/staff/${staffId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setData(res.data.data);
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'تعذر تحميل بيانات العضو');
    } finally {
      setLoading(false);
    }
  }, [staffId]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  if (!staffId) return null;

  const getProgressColor = (rate) => {
    if (rate >= 85) return 'linear-gradient(90deg, #10b981 0%, #34d399 100%)';
    if (rate >= 60) return 'linear-gradient(90deg, #f59e0b 0%, #fbbf24 100%)';
    return 'linear-gradient(90deg, #ef4444 0%, #f87171 100%)';
  };

  return (
    <div className="modal-overlay fade-in" style={{
      position: 'fixed',
      top: 0, left: 0, right: 0, bottom: 0,
      background: 'rgba(0, 0, 0, 0.75)',
      backdropFilter: 'blur(6px)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      zIndex: 1100,
      padding: '1rem',
      direction: 'rtl',
      fontFamily: "'Tajawal', sans-serif"
    }}>
      <div className="modal-content" style={{
        background: '#1e293b',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: '20px',
        width: '100%',
        maxWidth: '680px',
        maxHeight: '90vh',
        overflowY: 'auto',
        padding: '1.8rem',
        boxShadow: '0 20px 40px rgba(0, 0, 0, 0.5)',
        color: '#f8fafc'
      }}>

        {/* Modal Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Award size={24} color="#fbbf24" />
            <h2 style={{ margin: 0, fontSize: '1.4rem', fontWeight: '700' }}>ملف عضو الفريق ونسبة الحضور</h2>
          </div>
          <button 
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '0.4rem', borderRadius: '8px' }}
          >
            <X size={22} />
          </button>
        </div>

        {loading ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: '#94a3b8' }}>
            <RefreshCw size={32} className="spin-animation" style={{ marginBottom: '1rem' }} />
            <p>جاري تحميل البيانات الإحصائية...</p>
          </div>
        ) : error || !data ? (
          <div style={{ textAlign: 'center', padding: '2rem', color: '#f87171' }}>
            <ShieldAlert size={40} style={{ marginBottom: '0.5rem' }} />
            <p>{error || 'حدث خطأ أثناء تحميل الملف'}</p>
          </div>
        ) : (
          <div>
            {/* Member Header Card */}
            <div style={{
              background: 'rgba(15, 23, 42, 0.6)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '14px',
              padding: '1.2rem',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem',
              marginBottom: '1.5rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                <div style={{
                  width: '56px', height: '56px', borderRadius: '50%',
                  background: (data.staff.team_role === 'مدير السكن' || data.user?.role === 'Dorm_Manager')
                    ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)'
                    : 'linear-gradient(135deg, #6366f1 0%, #3b82f6 100%)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  boxShadow: (data.staff.team_role === 'مدير السكن' || data.user?.role === 'Dorm_Manager')
                    ? '0 4px 12px rgba(245, 158, 11, 0.4)'
                    : '0 4px 12px rgba(99, 102, 241, 0.3)'
                }}>
                  {(data.staff.team_role === 'مدير السكن' || data.user?.role === 'Dorm_Manager') ? (
                    <Award size={28} color="#ffffff" />
                  ) : (
                    <User size={28} color="#ffffff" />
                  )}
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.3rem', color: '#f8fafc' }}>{data.staff.full_name}</h3>
                  <div style={{ fontSize: '0.85rem', color: '#94a3b8', marginTop: '0.2rem', display: 'flex', gap: '0.8rem', alignItems: 'center' }}>
                    <span>
                      <Briefcase size={13} color="#38bdf8" />{' '}
                      {data.staff.team_role === 'مدير السكن' ? (
                        <strong style={{ color: '#fbbf24' }}>🏢 مدير السكن العام</strong>
                      ) : data.staff.team_role === 'قائد فريق' ? (
                        <strong style={{ color: '#c084fc' }}>⭐ قائد الفريق</strong>
                      ) : data.staff.team_role === 'مشرف عام' ? (
                        <strong style={{ color: '#60a5fa' }}>👑 مشرف عام</strong>
                      ) : (
                        data.staff.team_role || 'عضو فريق'
                      )}
                    </span>
                    <span><Users size={13} color="#a78bfa" /> {data.staff.team_name || 'بدون فريق'}</span>
                  </div>
                </div>
              </div>

              <div style={{ textAlign: 'left' }}>
                <span className={`status-badge ${data.staff.is_active ? 'status-active' : 'status-inactive'}`}>
                  {data.staff.is_active ? 'نشط' : 'غير نشط'}
                </span>
              </div>
            </div>

            {/* Attendance Progress Section */}
            <div style={{
              background: 'rgba(30, 41, 59, 0.9)',
              border: '1px solid rgba(255, 255, 255, 0.08)',
              borderRadius: '14px',
              padding: '1.2rem',
              marginBottom: '1.5rem'
            }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.8rem' }}>
                <span style={{ fontSize: '0.95rem', fontWeight: '600', color: '#f8fafc' }}>نسبة الإلتزام والحضور:</span>
                <span style={{ fontSize: '1.4rem', fontWeight: '800', color: '#34d399' }}>{data.metrics.attendanceRate}%</span>
              </div>

              {/* Progress bar */}
              <div style={{
                width: '100%', height: '12px', background: 'rgba(15, 23, 42, 0.8)',
                borderRadius: '8px', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.05)',
                marginBottom: '1rem'
              }}>
                <div style={{
                  width: `${data.metrics.attendanceRate}%`,
                  height: '100%',
                  background: getProgressColor(data.metrics.attendanceRate),
                  borderRadius: '8px',
                  transition: 'width 0.6s ease'
                }} />
              </div>

              {/* Stats badges */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.6rem', textAlign: 'center' }}>
                <div style={{ background: 'rgba(16, 185, 129, 0.12)', padding: '0.6rem', borderRadius: '10px', border: '1px solid rgba(16, 185, 129, 0.2)' }}>
                  <div style={{ fontSize: '1.1rem', fontWeight: '700', color: '#34d399' }}>{data.metrics.presentDays}</div>
                  <div style={{ fontSize: '0.75rem', color: '#a7f3d0' }}>حاضر</div>
                </div>
                <div style={{ background: 'rgba(245, 158, 11, 0.12)', padding: '0.6rem', borderRadius: '10px', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
                  <div style={{ fontSize: '1.1rem', fontWeight: '700', color: '#fbbf24' }}>{data.metrics.lateDays}</div>
                  <div style={{ fontSize: '0.75rem', color: '#fde68a' }}>متأخر</div>
                </div>
                <div style={{ background: 'rgba(239, 68, 68, 0.12)', padding: '0.6rem', borderRadius: '10px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                  <div style={{ fontSize: '1.1rem', fontWeight: '700', color: '#f87171' }}>{data.metrics.absentDays}</div>
                  <div style={{ fontSize: '0.75rem', color: '#fca5a5' }}>غائب</div>
                </div>
                <div style={{ background: 'rgba(59, 130, 246, 0.12)', padding: '0.6rem', borderRadius: '10px', border: '1px solid rgba(59, 130, 246, 0.2)' }}>
                  <div style={{ fontSize: '1.1rem', fontWeight: '700', color: '#60a5fa' }}>{data.metrics.totalDays}</div>
                  <div style={{ fontSize: '0.75rem', color: '#bfdbfe' }}>الإجمالي</div>
                </div>
              </div>
            </div>

            {/* Operational stats if available */}
            {data.operationalStats && (data.operationalStats.studentsRegistered > 0 || data.operationalStats.violationsReported > 0 || data.operationalStats.maintenanceReported > 0) && (
              <div style={{
                background: 'rgba(30, 41, 59, 0.6)',
                border: '1px solid rgba(255, 255, 255, 0.08)',
                borderRadius: '12px',
                padding: '0.9rem',
                marginBottom: '1.2rem'
              }}>
                <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginBottom: '0.5rem', fontWeight: 'bold' }}>
                  📊 النشاط الإداري والعمليات:
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.5rem', textAlign: 'center', fontSize: '0.8rem' }}>
                  <div style={{ background: 'rgba(59, 130, 246, 0.1)', padding: '0.4rem', borderRadius: '8px', color: '#60a5fa' }}>
                    <strong style={{ display: 'block', fontSize: '1rem' }}>{data.operationalStats.studentsRegistered}</strong>
                    <span>تسجيل طلاب</span>
                  </div>
                  <div style={{ background: 'rgba(239, 68, 68, 0.1)', padding: '0.4rem', borderRadius: '8px', color: '#f87171' }}>
                    <strong style={{ display: 'block', fontSize: '1rem' }}>{data.operationalStats.violationsReported}</strong>
                    <span>مخالفات مرصودة</span>
                  </div>
                  <div style={{ background: 'rgba(245, 158, 11, 0.1)', padding: '0.4rem', borderRadius: '8px', color: '#fbbf24' }}>
                    <strong style={{ display: 'block', fontSize: '1rem' }}>{data.operationalStats.maintenanceReported}</strong>
                    <span>بلاغات صيانة</span>
                  </div>
                </div>
              </div>
            )}

            {/* General Info Grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
              <div style={{ background: 'rgba(15, 23, 42, 0.4)', padding: '0.8rem', borderRadius: '10px' }}>
                <span style={{ color: '#94a3b8', display: 'block', fontSize: '0.8rem' }}>المناوبة وساعات العمل</span>
                <span style={{ fontWeight: '600', color: '#f8fafc' }}>
                  {data.staff.shift_name ? `${data.staff.shift_name} (${data.staff.start_time?.substring(0,5)} - ${data.staff.end_time?.substring(0,5)})` : 'دوام إداري'}
                </span>
              </div>
              <div style={{ background: 'rgba(15, 23, 42, 0.4)', padding: '0.8rem', borderRadius: '10px' }}>
                <span style={{ color: '#94a3b8', display: 'block', fontSize: '0.8rem' }}>فرع السكن</span>
                <span style={{ fontWeight: '600', color: '#f8fafc' }}>{getDormTypeLabel(data.staff.dorm_type)}</span>
              </div>
              <div style={{ background: 'rgba(15, 23, 42, 0.4)', padding: '0.8rem', borderRadius: '10px' }}>
                <span style={{ color: '#94a3b8', display: 'block', fontSize: '0.8rem' }}>رقم التواصل</span>
                <span style={{ fontWeight: '600', color: '#f8fafc' }}>{data.staff.phone || 'غير مدخل'}</span>
              </div>
              <div style={{ background: 'rgba(15, 23, 42, 0.4)', padding: '0.8rem', borderRadius: '10px' }}>
                <span style={{ color: '#94a3b8', display: 'block', fontSize: '0.8rem' }}>حساب النظام</span>
                <span style={{ fontWeight: '600', color: data.user ? '#34d399' : '#94a3b8' }}>
                  {data.user ? `@${data.user.username}` : 'لا يوجد حساب مرتبط'}
                </span>
              </div>
            </div>

            {/* Modal Actions */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '1rem', borderTop: '1px solid rgba(255, 255, 255, 0.1)' }}>
              <button 
                onClick={() => {
                  onClose();
                  navigate(`/staff/${staffId}`);
                }}
                className="btn btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', borderRadius: '10px', background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)' }}
              >
                <ExternalLink size={16} /> فتح الشاشة الكاملة
              </button>

              <button 
                onClick={onClose}
                className="btn btn-secondary"
                style={{ borderRadius: '10px' }}
              >
                إغلاق
              </button>
            </div>
          </div>
        )}

      </div>
    </div>
  );
};

export default StaffProfileModal;
