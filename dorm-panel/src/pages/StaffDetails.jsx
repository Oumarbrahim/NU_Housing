import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  User, Phone, Shield, Calendar, Clock, ArrowRight, 
  CheckCircle, ShieldAlert, Users, Layers, Award,
  Activity, Briefcase, Printer, FileText, Check, X, RefreshCw
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const getRoleLabel = (role) => {
  switch (role) {
    case 'Dorm_Manager': return 'مدير السكن';
    case 'Supervisor': case 'General_Supervisor': return 'مشرف عام';
    case 'Supervisor_Team_Leader': case 'Team_Leader': return 'قائد فريق';
    case 'Team_Member': return 'عضو فريق';
    case 'Guard': case 'Gate_Guard': return 'حارس';
    case 'Technical_Support': return 'الدعم الفني';
    case 'Supervisor_System': case 'Internal_System_Officer': return 'مسؤول النظام الداخلي';
    case 'Supervisor_Cleanliness': case 'Cleanliness_Officer': return 'مسؤول النظافة';
    case 'Supervisor_Maintenance': case 'Maintenance_Officer': return 'مسؤول الصيانة';
    case 'Data_Entry': return 'مدخل بيانات';
    default: return role || 'عضو كادر';
  }
};

const getDormTypeLabel = (type) => {
  switch (type) {
    case 'male': return 'سكن الطلاب (بنين)';
    case 'female': return 'سكن الطالبات (بنات)';
    default: return 'كلا الفرعين (بنين وبنات)';
  }
};

const StaffDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);
  const [statusFilter, setStatusFilter] = useState('all');

  const fetchStaffDetails = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/attendance/staff/${id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.data.success) {
        setData(res.data.data);
      }
    } catch (err) {
      console.error("Error fetching staff details:", err);
      setError(err.response?.data?.message || 'تعذر تحميل بيانات عضو الكادر');
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchStaffDetails();
  }, [fetchStaffDetails]);

  if (loading) {
    return (
      <div className="fade-in" style={{ padding: '3rem', textAlign: 'center', color: '#94a3b8' }}>
        <RefreshCw size={36} className="spin-animation" style={{ marginBottom: '1rem' }} />
        <h3>جاري تحميل ملف عضو الفريق...</h3>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="fade-in" style={{ padding: '2rem', direction: 'rtl', fontFamily: "'Tajawal', sans-serif" }}>
        <button 
          onClick={() => navigate(-1)} 
          className="btn btn-secondary" 
          style={{ marginBottom: '1.5rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
        >
          <ArrowRight size={18} /> العودة للخلف
        </button>
        <div style={{ 
          background: 'rgba(239, 68, 68, 0.1)', 
          border: '1px solid rgba(239, 68, 68, 0.3)', 
          color: '#f87171', 
          padding: '1.5rem', 
          borderRadius: '12px',
          textAlign: 'center'
        }}>
          <ShieldAlert size={48} style={{ marginBottom: '0.5rem' }} />
          <h3>{error || 'لم يتم العثور على الموظف'}</h3>
        </div>
      </div>
    );
  }

  const { staff, user, metrics, history } = data;

  // Filter history records
  const filteredHistory = history.filter(item => {
    if (statusFilter === 'all') return true;
    return item.status === statusFilter;
  });

  // Calculate Progress bar color
  const getProgressColor = (rate) => {
    if (rate >= 85) return 'linear-gradient(90deg, #10b981 0%, #34d399 100%)';
    if (rate >= 60) return 'linear-gradient(90deg, #f59e0b 0%, #fbbf24 100%)';
    return 'linear-gradient(90deg, #ef4444 0%, #f87171 100%)';
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Present':
        return <span className="status-badge status-active" style={{ fontSize: '0.8rem' }}><CheckCircle size={14}/> حاضر (Present)</span>;
      case 'Late':
        return <span className="status-badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.3)', fontSize: '0.8rem' }}><Clock size={14}/> متأخر (Late)</span>;
      case 'Absent':
        return <span className="status-badge" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171', border: '1px solid rgba(239,68,68,0.3)', fontSize: '0.8rem' }}><ShieldAlert size={14}/> غائب (Absent)</span>;
      default:
        return <span className="status-badge status-inactive" style={{ fontSize: '0.8rem' }}>{status}</span>;
    }
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fade-in" style={{ direction: 'rtl', fontFamily: "'Tajawal', sans-serif", padding: '1.5rem 1rem' }}>
      
      {/* Navigation & Header Actions */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <button 
          onClick={() => navigate(-1)} 
          className="btn btn-secondary" 
          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', borderRadius: '10px' }}
        >
          <ArrowRight size={18} /> رجوع
        </button>

        <div style={{ display: 'flex', gap: '0.8rem' }}>
          <button 
            onClick={fetchStaffDetails} 
            className="btn btn-secondary"
            title="تحديث البيانات"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', borderRadius: '10px' }}
          >
            <RefreshCw size={18} /> تحديث
          </button>
          <button 
            onClick={handlePrint} 
            className="btn btn-primary"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', borderRadius: '10px', background: 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)' }}
          >
            <Printer size={18} /> طباعة التقرير
          </button>
        </div>
      </div>

      {/* Main Profile Header Card */}
      <div className="card" style={{ 
        background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.8) 0%, rgba(15, 23, 42, 0.95) 100%)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: '16px',
        padding: '2rem',
        marginBottom: '2rem',
        boxShadow: '0 10px 25px -5px rgba(0, 0, 0, 0.3)',
        backdropFilter: 'blur(10px)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
          {/* Avatar Icon */}
          <div style={{ 
            width: '80px', 
            height: '80px', 
            borderRadius: '50%', 
            background: 'linear-gradient(135deg, #6366f1 0%, #3b82f6 100%)', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center',
            boxShadow: '0 8px 16px rgba(59, 130, 246, 0.3)',
            flexShrink: 0
          }}>
            <User size={40} color="#ffffff" />
          </div>

          {/* Core Info */}
          <div style={{ flex: '1', minWidth: '240px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexWrap: 'wrap' }}>
              <h1 style={{ fontSize: '1.8rem', fontWeight: '700', margin: 0, color: '#f8fafc' }}>
                {staff.full_name}
              </h1>
              <span className={`status-badge ${staff.is_active ? 'status-active' : 'status-inactive'}`}>
                {staff.is_active ? 'حساب نشط' : 'حساب ممرر/معطل'}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', marginTop: '0.8rem', color: '#94a3b8', flexWrap: 'wrap', fontSize: '0.95rem' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Briefcase size={16} color="#38bdf8" /> 
                {staff.team_role === 'قائد فريق' ? (
                  <strong style={{ color: '#fbbf24' }}>⭐ قائد الفريق</strong>
                ) : staff.team_role === 'مشرف عام' ? (
                  <strong style={{ color: '#60a5fa' }}>👑 مشرف عام</strong>
                ) : staff.team_role === 'مدير السكن' ? (
                  <strong style={{ color: '#fbbf24' }}>🏢 مدير السكن</strong>
                ) : (
                  staff.team_role || 'عضو كادر'
                )}
              </span>
              <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Users size={16} color="#a78bfa" /> {staff.team_name || 'كادر إشرافي عام'}
              </span>
              {staff.phone && (
                <a href={`tel:${staff.phone}`} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#34d399', textDecoration: 'none' }}>
                  <Phone size={16} /> {staff.phone}
                </a>
              )}
            </div>
          </div>

          {/* Quick Attendance Rate Badge */}
          <div style={{ 
            background: 'rgba(255, 255, 255, 0.05)', 
            border: '1px solid rgba(255, 255, 255, 0.1)', 
            borderRadius: '14px', 
            padding: '1.2rem 1.8rem', 
            textAlign: 'center',
            minWidth: '160px'
          }}>
            <div style={{ fontSize: '0.85rem', color: '#94a3b8', marginBottom: '0.3rem' }}>
              {staff.is_system_account ? 'حالة الانضباط العام' : 'نسبة الالتزام العامة'}
            </div>
            <div style={{ 
              fontSize: '2.2rem', 
              fontWeight: '800', 
              color: metrics.attendanceRate >= 85 ? '#34d399' : metrics.attendanceRate >= 60 ? '#fbbf24' : '#f87171' 
            }}>
              {metrics.attendanceRate}%
            </div>
          </div>
        </div>
      </div>

      {/* Operational Stats Strip if available */}
      {data.operationalStats && (data.operationalStats.studentsRegistered > 0 || data.operationalStats.violationsReported > 0 || data.operationalStats.maintenanceReported > 0) && (
        <div style={{ 
          background: 'rgba(30, 41, 59, 0.7)', 
          border: '1px solid rgba(255, 255, 255, 0.1)', 
          borderRadius: '16px', 
          padding: '1.5rem', 
          marginBottom: '2rem',
          backdropFilter: 'blur(8px)'
        }}>
          <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.1rem', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Activity size={18} color="#38bdf8" /> إحصائيات النشاط والعمليات الميدانية
          </h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem' }}>
            <div style={{ background: 'rgba(59, 130, 246, 0.12)', border: '1px solid rgba(59, 130, 246, 0.25)', padding: '1rem', borderRadius: '12px', textAlign: 'center' }}>
              <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#60a5fa' }}>{data.operationalStats.studentsRegistered}</div>
              <div style={{ fontSize: '0.85rem', color: '#bfdbfe' }}>طلاب مسجلين بالنظام</div>
            </div>
            <div style={{ background: 'rgba(239, 68, 68, 0.12)', border: '1px solid rgba(239, 68, 68, 0.25)', padding: '1rem', borderRadius: '12px', textAlign: 'center' }}>
              <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#f87171' }}>{data.operationalStats.violationsReported}</div>
              <div style={{ fontSize: '0.85rem', color: '#fca5a5' }}>مخالفات تم رصدها</div>
            </div>
            <div style={{ background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.25)', padding: '1rem', borderRadius: '12px', textAlign: 'center' }}>
              <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#fbbf24' }}>{data.operationalStats.maintenanceReported}</div>
              <div style={{ fontSize: '0.85rem', color: '#fde68a' }}>بلاغات صيانة مرفوعة</div>
            </div>
          </div>
        </div>
      )}

      {staff.is_system_account && (
        <div style={{ 
          padding: '0.9rem 1.2rem', 
          background: 'rgba(59, 130, 246, 0.1)', 
          border: '1px solid rgba(59, 130, 246, 0.25)', 
          borderRadius: '12px', 
          color: '#93c5fd', 
          marginBottom: '1.5rem', 
          display: 'flex', 
          alignItems: 'center', 
          gap: '0.6rem',
          fontSize: '0.9rem' 
        }}>
          <Shield size={18} /> 
          <span>هذا الحساب يتبع الكادر الإداري والإشرافي العام (معفى من دوريات المناوبة الميدانية اليومية).</span>
        </div>
      )}

      {/* Attendance Progress & Metrics Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
        
        {/* Progress Card */}
        <div className="card" style={{ 
          background: 'rgba(30, 41, 59, 0.7)', 
          border: '1px solid rgba(255, 255, 255, 0.1)', 
          borderRadius: '16px', 
          padding: '1.8rem',
          backdropFilter: 'blur(8px)'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.1rem', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Award size={20} color="#fbbf24" /> مؤشر نسبة الحضور والتواجد
            </h3>
            <span style={{ fontSize: '1.2rem', fontWeight: '700', color: '#38bdf8' }}>
              {metrics.attendanceRate}%
            </span>
          </div>

          {/* Visual Progress Bar */}
          <div style={{ 
            width: '100%', 
            height: '14px', 
            background: 'rgba(15, 23, 42, 0.6)', 
            borderRadius: '10px', 
            overflow: 'hidden',
            border: '1px solid rgba(255, 255, 255, 0.05)',
            marginBottom: '1rem',
            position: 'relative'
          }}>
            <div style={{ 
              width: `${metrics.attendanceRate}%`, 
              height: '100%', 
              background: getProgressColor(metrics.attendanceRate),
              borderRadius: '10px',
              transition: 'width 0.8s ease-in-out',
              boxShadow: '0 0 12px rgba(52, 211, 153, 0.4)'
            }} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: '#94a3b8', marginTop: '0.8rem' }}>
            <span>نسبة الانضباط التام (بدون تأخير): <strong style={{ color: '#f8fafc' }}>{metrics.punctualityRate}%</strong></span>
            <span>الأيام المحتسبة: <strong style={{ color: '#f8fafc' }}>{metrics.totalDays} يوم</strong></span>
          </div>
        </div>

        {/* Breakdown Stats Cards */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '1rem' }}>
          
          <div className="card" style={{ 
            background: 'rgba(16, 185, 129, 0.1)', 
            border: '1px solid rgba(16, 185, 129, 0.25)', 
            borderRadius: '14px', 
            padding: '1.2rem', 
            textAlign: 'center' 
          }}>
            <CheckCircle size={26} color="#34d399" style={{ marginBottom: '0.4rem' }} />
            <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#34d399' }}>{metrics.presentDays}</div>
            <div style={{ fontSize: '0.85rem', color: '#a7f3d0' }}>أيام الحضور (Present)</div>
          </div>

          <div className="card" style={{ 
            background: 'rgba(245, 158, 11, 0.1)', 
            border: '1px solid rgba(245, 158, 11, 0.25)', 
            borderRadius: '14px', 
            padding: '1.2rem', 
            textAlign: 'center' 
          }}>
            <Clock size={26} color="#fbbf24" style={{ marginBottom: '0.4rem' }} />
            <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#fbbf24' }}>{metrics.lateDays}</div>
            <div style={{ fontSize: '0.85rem', color: '#fde68a' }}>أيام التأخير (Late)</div>
          </div>

          <div className="card" style={{ 
            background: 'rgba(239, 68, 68, 0.1)', 
            border: '1px solid rgba(239, 68, 68, 0.25)', 
            borderRadius: '14px', 
            padding: '1.2rem', 
            textAlign: 'center' 
          }}>
            <ShieldAlert size={26} color="#f87171" style={{ marginBottom: '0.4rem' }} />
            <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#f87171' }}>{metrics.absentDays}</div>
            <div style={{ fontSize: '0.85rem', color: '#fca5a5' }}>أيام الغياب (Absent)</div>
          </div>

          <div className="card" style={{ 
            background: 'rgba(59, 130, 246, 0.1)', 
            border: '1px solid rgba(59, 130, 246, 0.25)', 
            borderRadius: '14px', 
            padding: '1.2rem', 
            textAlign: 'center' 
          }}>
            <Calendar size={26} color="#60a5fa" style={{ marginBottom: '0.4rem' }} />
            <div style={{ fontSize: '1.8rem', fontWeight: '800', color: '#60a5fa' }}>{metrics.totalDays}</div>
            <div style={{ fontSize: '0.85rem', color: '#bfdbfe' }}>إجمالي الأيام المسجلة</div>
          </div>

        </div>

      </div>

      {/* Member Details Grid */}
      <div className="card" style={{ 
        background: 'rgba(30, 41, 59, 0.7)', 
        border: '1px solid rgba(255, 255, 255, 0.1)', 
        borderRadius: '16px', 
        padding: '1.8rem',
        marginBottom: '2rem',
        backdropFilter: 'blur(8px)'
      }}>
        <h3 style={{ margin: '0 0 1.5rem 0', fontSize: '1.2rem', color: '#f8fafc', borderBottom: '1px solid rgba(255, 255, 255, 0.1)', paddingBottom: '0.8rem' }}>
          📋 البيانات التفصيلية والإدارية
        </h3>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1.5rem' }}>
          
          <div>
            <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '0.3rem' }}>الاسم الكامل</label>
            <div style={{ fontSize: '1.05rem', fontWeight: '600', color: '#f8fafc' }}>{staff.full_name}</div>
          </div>

          <div>
            <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '0.3rem' }}>رقم الهاتف</label>
            <div style={{ fontSize: '1.05rem', fontWeight: '600', color: '#f8fafc' }}>{staff.phone || 'غير مسجل'}</div>
          </div>

          <div>
            <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '0.3rem' }}>الفريق المعتمد</label>
            <div style={{ fontSize: '1.05rem', fontWeight: '600', color: '#a78bfa' }}>{staff.team_name || 'غير معين بفريق'}</div>
          </div>

          <div>
            <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '0.3rem' }}>الدور والوظيفة بالفريق</label>
            <div style={{ fontSize: '1.05rem', fontWeight: '600', color: '#38bdf8' }}>{staff.team_role || 'عضو كادر'}</div>
          </div>

          <div>
            <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '0.3rem' }}>المناوبة الرسمية وساعات العمل</label>
            <div style={{ fontSize: '1.05rem', fontWeight: '600', color: '#f8fafc' }}>
              {staff.shift_name 
                ? `${staff.shift_name} (${staff.start_time?.substring(0,5)} - ${staff.end_time?.substring(0,5)})`
                : 'حسب الجدول العام'}
            </div>
          </div>

          <div>
            <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '0.3rem' }}>فرع السكن المصرح له</label>
            <div style={{ fontSize: '1.05rem', fontWeight: '600', color: '#f8fafc' }}>{getDormTypeLabel(staff.dorm_type)}</div>
          </div>

          <div>
            <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '0.3rem' }}>تاريخ الإضافة بالنظام</label>
            <div style={{ fontSize: '1.05rem', fontWeight: '600', color: '#f8fafc' }}>
              {staff.created_at ? new Date(staff.created_at).toLocaleDateString('ar-SA') : 'محدد سابقاً'}
            </div>
          </div>

          <div>
            <label style={{ fontSize: '0.85rem', color: '#94a3b8', display: 'block', marginBottom: '0.3rem' }}>حساب النظام المرتبط (User Account)</label>
            <div style={{ fontSize: '1.05rem', fontWeight: '600', color: user ? '#34d399' : '#f87171' }}>
              {user ? (
                <span>
                  {user.username} ({getRoleLabel(user.role)})
                </span>
              ) : (
                'لا يوجد حساب مستخدم مرتبط (كادر ميداني)'
              )}
            </div>
          </div>

        </div>
      </div>

      {/* Attendance History Table */}
      <div className="card" style={{ 
        background: 'rgba(30, 41, 59, 0.7)', 
        border: '1px solid rgba(255, 255, 255, 0.1)', 
        borderRadius: '16px', 
        padding: '1.8rem',
        backdropFilter: 'blur(8px)'
      }}>
        
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <h3 style={{ margin: 0, fontSize: '1.2rem', color: '#f8fafc' }}>
              📅 سجل الدوام وتتبع الحضور اليومي
            </h3>
            <p style={{ margin: '0.3rem 0 0 0', fontSize: '0.85rem', color: '#94a3b8' }}>
              جميع عمليات تسجيل الدخول والإنصراف والحالة اليومية المحتسبة
            </p>
          </div>

          {/* Filter Dropdown */}
          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            <span style={{ fontSize: '0.85rem', color: '#94a3b8' }}>تصفية حسب الحالة:</span>
            <select 
              value={statusFilter} 
              onChange={(e) => setStatusFilter(e.target.value)}
              className="form-control"
              style={{ padding: '0.4rem 0.8rem', borderRadius: '8px', fontSize: '0.85rem', minWidth: '130px' }}
            >
              <option value="all">جميع الحالات ({history.length})</option>
              <option value="Present">حاضر (Present)</option>
              <option value="Late">متأخر (Late)</option>
              <option value="Absent">غائب (Absent)</option>
            </select>
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem 1rem', color: '#94a3b8' }}>
            <FileText size={40} style={{ marginBottom: '0.8rem', opacity: 0.5 }} />
            <p>لا توجد سجلات حضور مسجلة تطابق التصفية الحالية</p>
          </div>
        ) : (
          <div className="table-responsive">
            <table className="table" style={{ width: '100%', textAlign: 'right' }}>
              <thead>
                <tr>
                  <th>تاريخ اليوم</th>
                  <th>اليوم</th>
                  <th>الحالة</th>
                  <th>وقت الدخول (Check-In)</th>
                  <th>وقت الانصراف (Check-Out)</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.map((item) => {
                  const dateObj = new Date(item.attendance_date);
                  const dayName = dateObj.toLocaleDateString('ar-SA', { weekday: 'long' });
                  const dateFormatted = dateObj.toISOString().split('T')[0];

                  const formatTime = (timeStr) => {
                    if (!timeStr) return '--:--';
                    return new Date(timeStr).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' });
                  };

                  return (
                    <tr key={item.attendance_id || item.attendance_date}>
                      <td style={{ fontWeight: '600', color: '#f8fafc' }}>{dateFormatted}</td>
                      <td style={{ color: '#94a3b8' }}>{dayName}</td>
                      <td>{getStatusBadge(item.status)}</td>
                      <td style={{ color: item.check_in_time ? '#34d399' : '#94a3b8' }}>
                        {formatTime(item.check_in_time)}
                      </td>
                      <td style={{ color: item.check_out_time ? '#60a5fa' : '#94a3b8' }}>
                        {formatTime(item.check_out_time)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

      </div>

    </div>
  );
};

export default StaffDetails;
