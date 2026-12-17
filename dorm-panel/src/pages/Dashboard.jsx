import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import axios from 'axios';
import { Users, DoorOpen, ShieldCheck, TrendingUp, AlertTriangle, Clock, Phone, Bell, Sparkles, Calendar, GraduationCap, ArrowUpRight, ArrowDownLeft, ArrowLeft, CheckCircle } from 'lucide-react';
import { API_BASE_URL } from '../config';

const StatCard = ({ title, value, icon, color, trend }) => (
  <div className="glass-card slide-up" style={{ display: 'flex', flexDirection: 'column', gap: '1rem', borderTop: `3px solid ${color}` }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
      <div>
        <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '0.5rem' }}>{title}</h3>
        <span style={{ fontSize: '2rem', fontWeight: '800', color: 'white' }}>{value}</span>
      </div>
      <div style={{ padding: '0.8rem', borderRadius: 'var(--radius-sm)', background: `${color}26`, color }}>
        {icon}
      </div>
    </div>
    {trend && (
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: 'var(--accent-success)' }}>
        <TrendingUp size={16} />
        <span>{trend}</span>
      </div>
    )}
  </div>
);

const Dashboard = () => {
  const [stats, setStats] = useState({
    students: { total: 0, active: 0 },
    rooms: { total: 0, available: 0 },
    complaints: { total: 0, pending: 0 },
    scansToday: 0,
    activePeriod: null,
    gateActivity: [],
    studentCategoryCounts: { saudi_count: 0, scholarship_internal_count: 0, scholarship_external_count: 0 }
  });
  const [activeViolationsCount, setActiveViolationsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [hoverIndex, setHoverIndex] = useState(null);
  
  const userDormType = localStorage.getItem('dorm_type') || 'both';
  const [genderFilter, setGenderFilter] = useState(localStorage.getItem('globalGenderFilter') || (userDormType !== 'both' ? userDormType : 'all'));
  
  // Telegram Complaints / Maintenance Notifications State
  const [complaints, setComplaints] = useState([]);
  const [showComplaintModal, setShowComplaintModal] = useState(false);
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [statusInput, setStatusInput] = useState('Pending');
  const [notesInput, setNotesInput] = useState('');
  const [assignedToInput, setAssignedToInput] = useState('');
  const [transactionNumberInput, setTransactionNumberInput] = useState('');
  const [morningTeamName, setMorningTeamName] = useState('فريق الدوام الصباحي (8ص - 15م)');
  const [supervisors, setSupervisors] = useState([]);
  const [updatingComplaintId, setUpdatingComplaintId] = useState(null);

  const fetchActiveComplaints = async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.get(`${API_BASE_URL}/api/complaints?gender=${genderFilter}`, { headers });
      if (res.data.success) {
        const activeComplaints = res.data.data.filter(c => c.status === 'Pending' || c.status === 'In Progress');
        setComplaints(activeComplaints);
      }
    } catch (err) {
      console.error("Failed to refresh complaints", err);
    }
  };

  const handleOpenComplaintModal = async (complaint) => {
    setSelectedComplaint(complaint);
    setStatusInput(complaint.status);
    setNotesInput(complaint.notes || '');
    setAssignedToInput(complaint.assigned_to || '');
    setTransactionNumberInput(complaint.transaction_number || '');
    setShowComplaintModal(true);

    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.get(`${API_BASE_URL}/api/complaints/assignees`, { headers });
      if (res.data.success) {
        setSupervisors(res.data.data);
        if (res.data.morningTeamName) {
          setMorningTeamName(res.data.morningTeamName);
        }
      }
    } catch (err) {
      console.error("Failed to load assignees", err);
    }
  };

  const handleUpdateComplaint = async (e) => {
    e.preventDefault();
    if (!selectedComplaint) return;
    setUpdatingComplaintId(selectedComplaint.complaint_id);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      
      const payload = {
        status: statusInput,
        notes: notesInput.trim(),
        assigned_to: assignedToInput ? parseInt(assignedToInput, 10) : null,
        transaction_number: transactionNumberInput.trim()
      };

      const res = await axios.patch(
        `${API_BASE_URL}/api/complaints/${selectedComplaint.complaint_id}/status`,
        payload,
        { headers }
      );

      if (res.data.success) {
        setShowComplaintModal(false);
        fetchActiveComplaints();
        
        // Also update dashboard stats
        const statsRes = await axios.get(`${API_BASE_URL}/api/dashboard/stats?gender=${genderFilter}`, { headers });
        if (statsRes.data.success) {
          setStats(statsRes.data.data);
        }
      }
    } catch (err) {
      console.error("Failed to update complaint", err);
      alert(err.response?.data?.message || "حدث خطأ أثناء تحديث حالة الشكوى");
    } finally {
      setUpdatingComplaintId(null);
    }
  };

  const getFormattedDates = () => {
    const today = new Date();
    
    // Hijri format with numbers (Day/Month/Year)
    const hijriNumericFormatter = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
    // Hijri format with month name
    const hijriTextFormatter = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });
    
    const hijriNum = hijriNumericFormatter.format(today);
    const hijriText = hijriTextFormatter.format(today);

    // Gregorian format with numbers
    const gregNumericFormatter = new Intl.DateTimeFormat('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    });
    // Gregorian format with month name
    const gregTextFormatter = new Intl.DateTimeFormat('ar-EG', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    });

    const gregNum = gregNumericFormatter.format(today);
    const gregText = gregTextFormatter.format(today);

    return {
      hijri: `${hijriNum} هـ (${hijriText})`,
      greg: `${gregNum} م (${gregText})`
    };
  };

  const { hijri, greg } = getFormattedDates();

  useEffect(() => {
    const fetchStats = async () => {
      try {
        const token = localStorage.getItem('token');
        const headers = { Authorization: `Bearer ${token}` };
        
        const [statsRes, vioRes, compRes] = await Promise.all([
          axios.get(`${API_BASE_URL}/api/dashboard/stats?gender=${genderFilter}`, { headers }),
          axios.get(`${API_BASE_URL}/api/violations?gender=${genderFilter}`, { headers }).catch(() => ({ data: { success: false, data: [] } })),
          axios.get(`${API_BASE_URL}/api/complaints?gender=${genderFilter}`, { headers }).catch(() => ({ data: { success: false, data: [] } }))
        ]);

        if (statsRes.data.success) {
          setStats(statsRes.data.data);
        }
        if (vioRes.data.success) {
          const activeCount = vioRes.data.data.filter(v => v.status !== 'Closed').length;
          setActiveViolationsCount(activeCount);
        }
        if (compRes.data.success) {
          const activeComplaints = (compRes.data.data || []).filter(c => c.status === 'Pending' || c.status === 'In Progress');
          setComplaints(activeComplaints);
        }
      } catch (err) {
        console.error("Failed to fetch stats", err);
      } finally {
        setLoading(false);
      }
    };
    fetchStats();

    // Auto-refresh active Telegram maintenance complaints every 15s so new requests appear live
    const interval = setInterval(fetchActiveComplaints, 15000);
    return () => clearInterval(interval);
  }, [genderFilter]);

  return (
    <div className="fade-in">
      <div className="topbar" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1.5rem', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem' }}>
          <div>
            <h1 style={{ marginBottom: '0.25rem' }}>لوحة القيادة</h1>
            <p style={{ color: 'var(--text-secondary)' }}>نظرة عامة على حالة السكن الطلابي</p>
          </div>
          {userDormType === 'both' && (
            <select 
              className="input-field" 
              value={genderFilter} 
              onChange={e => {
                setGenderFilter(e.target.value);
                localStorage.setItem('globalGenderFilter', e.target.value);
              }}
              style={{ width: '160px', margin: 0, padding: '0.4rem 0.8rem', height: 'var(--input-height)' }}
            >
              <option value="all">كل مباني السكن</option>
              <option value="male">سكن الطلاب</option>
              <option value="female">سكن الطالبات</option>
            </select>
          )}
        </div>
        
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', alignItems: 'stretch', width: '100%' }}>
          {/* Active Period / Academic Semester Card */}
          <div className="glass-card slide-up" style={{ 
            padding: '0.9rem 1.4rem', 
            display: 'flex', 
            alignItems: 'center',
            gap: '1rem',
            flex: '1 1 260px', 
            borderRight: '4px solid #38bdf8',
            background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.85) 0%, rgba(15, 23, 42, 0.95) 100%)',
            borderRadius: '16px',
            boxShadow: '0 8px 20px rgba(0, 0, 0, 0.3)',
            backdropFilter: 'blur(10px)'
          }}>
            <div style={{
              width: '48px', height: '48px', borderRadius: '12px',
              background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.2), rgba(37, 99, 235, 0.3))',
              border: '1px solid rgba(56, 189, 248, 0.4)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#38bdf8', flexShrink: 0
            }}>
              <GraduationCap size={26} />
            </div>
            <div>
              <span style={{ fontSize: '0.82rem', color: '#94a3b8', display: 'block', marginBottom: '0.2rem', fontWeight: '600' }}>الفصل الدراسي الحالي</span>
              <span style={{ fontSize: '1.25rem', fontWeight: '800', color: '#38bdf8', letterSpacing: '-0.01em' }}>
                {stats.activePeriod 
                  ? `${stats.activePeriod.semester} - ${stats.activePeriod.academic_year}` 
                  : 'لا يوجد فصل دراسي مفتوح'}
              </span>
            </div>
          </div>

          {/* Gregorian and Hijri Date Card */}
          <div className="glass-card slide-up" style={{ 
            padding: '0.9rem 1.4rem', 
            display: 'flex', 
            alignItems: 'center',
            gap: '1rem',
            flex: '1 1 320px',
            borderRight: '4px solid #34d399',
            background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.85) 0%, rgba(15, 23, 42, 0.95) 100%)',
            borderRadius: '16px',
            boxShadow: '0 8px 20px rgba(0, 0, 0, 0.3)',
            backdropFilter: 'blur(10px)'
          }}>
            <div style={{
              width: '48px', height: '48px', borderRadius: '12px',
              background: 'linear-gradient(135deg, rgba(52, 211, 153, 0.2), rgba(16, 185, 129, 0.3))',
              border: '1px solid rgba(52, 211, 153, 0.4)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: '#34d399', flexShrink: 0
            }}>
              <Calendar size={26} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', width: '100%' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ color: '#94a3b8', fontSize: '0.8rem', minWidth: '45px', fontWeight: '600' }}>الهجري:</span>
                <span style={{ fontWeight: '800', color: '#f8fafc', fontSize: '1.1rem' }}>{hijri}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ color: '#94a3b8', fontSize: '0.8rem', minWidth: '45px', fontWeight: '600' }}>الميلادي:</span>
                <span style={{ fontWeight: '700', color: '#38bdf8', fontSize: '1.1rem' }}>{greg}</span>
              </div>
            </div>
          </div>

          {/* Server Connection Status */}
          <div style={{ display: 'flex', alignItems: 'center' }}>
            <div className="status-badge status-active" style={{ height: 'fit-content', padding: '0.6rem 1rem', fontSize: '0.88rem', fontWeight: 'bold' }}>
              <ShieldCheck size={18} /> متصل بالسيرفر
            </div>
          </div>
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '3rem' }}>
          <div className="spinner"></div>
        </div>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
            <StatCard 
              title="إجمالي الطلاب (النشطين)" 
              value={`${stats.students.active} / ${stats.students.total}`} 
              icon={<Users size={24} />} 
              color="#3b82f6" /* Blue */
            />
            <StatCard 
              title="الغرف المتاحة" 
              value={`${stats.rooms.available} / ${stats.rooms.total}`} 
              icon={<DoorOpen size={24} />} 
              color="#10b981" /* Green */
            />
            <StatCard 
              title="عمليات المسح اليوم" 
              value={stats.scansToday} 
              icon={<ShieldCheck size={24} />} 
              color="#8b5cf6" /* Purple */
              trend="مقارنة بالأمس"
            />
            <StatCard 
              title="المخالفات السلوكية النشطة" 
              value={activeViolationsCount} 
              icon={<AlertTriangle size={24} />} 
              color="#ef4444" /* Red */
              trend="بلاغات قيد المتابعة"
            />
          </div>

          {/* Gate & Real-time Presence Analytics Card */}
          <div className="glass-card slide-up" style={{ padding: '1.5rem', marginBottom: '2rem', borderRight: '4px solid #10b981', direction: 'rtl' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.2rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <DoorOpen size={22} color="#10b981" />
                  حركة البوابة وحضور الطلاب المباشر
                </h3>
                <p style={{ margin: '0.3rem 0 0 0', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  إحصائيات دقيقة وفورية لحالات تواجد الطلاب داخل وخارج السكن وحركة اليوم
                </p>
              </div>
              <Link 
                to="/gate-analytics"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.5rem',
                  padding: '0.5rem 1rem',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2), rgba(6, 95, 70, 0.4))',
                  border: '1px solid rgba(16, 185, 129, 0.35)',
                  color: '#34d399',
                  textDecoration: 'none',
                  fontSize: '0.85rem',
                  fontWeight: '700',
                  transition: 'all 0.2s'
                }}
              >
                <span>لوحة تحليلات البوابة والطلاب بالخارج</span>
                <ArrowLeft size={16} />
              </Link>
            </div>

            {/* 4 Presence Indicators */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '1rem' }}>
              {/* Inside Dorm */}
              <div style={{ padding: '1.1rem', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>متواجدون داخل السكن</span>
                  <h4 style={{ margin: '0.3rem 0 0 0', fontSize: '1.7rem', fontWeight: '800', color: '#10b981' }}>
                    {stats.gateStats?.insideDorm ?? 0}
                  </h4>
                  <span style={{ fontSize: '0.72rem', color: '#34d399' }}>حالة نشطة داخل المبنى</span>
                </div>
                <div style={{ padding: '0.7rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.2)', color: '#10b981' }}>
                  <CheckCircle size={24} />
                </div>
              </div>

              {/* Outside Dorm */}
              <div style={{ padding: '1.1rem', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.25)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>خارج السكن حالياً</span>
                  <h4 style={{ margin: '0.3rem 0 0 0', fontSize: '1.7rem', fontWeight: '800', color: '#f59e0b' }}>
                    {stats.gateStats?.outsideDorm ?? 0}
                  </h4>
                  <Link to="/gate-analytics" style={{ fontSize: '0.72rem', color: '#fbbf24', textDecoration: 'underline' }}>
                    عرض قائمة الأسماء ←
                  </Link>
                </div>
                <div style={{ padding: '0.7rem', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.2)', color: '#f59e0b' }}>
                  <DoorOpen size={24} />
                </div>
              </div>

              {/* Today Exits */}
              <div style={{ padding: '1.1rem', borderRadius: '12px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>الذين خرجوا اليوم</span>
                  <h4 style={{ margin: '0.3rem 0 0 0', fontSize: '1.7rem', fontWeight: '800', color: '#ef4444' }}>
                    {stats.gateStats?.todayExits ?? 0}
                  </h4>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                    ({stats.gateStats?.uniqueStudentsExitedToday ?? 0} طالب مختلف)
                  </span>
                </div>
                <div style={{ padding: '0.7rem', borderRadius: '10px', background: 'rgba(239, 68, 68, 0.2)', color: '#ef4444' }}>
                  <ArrowUpRight size={24} />
                </div>
              </div>

              {/* Today Entries */}
              <div style={{ padding: '1.1rem', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>عمليات الدخول اليوم</span>
                  <h4 style={{ margin: '0.3rem 0 0 0', fontSize: '1.7rem', fontWeight: '800', color: '#60a5fa' }}>
                    {stats.gateStats?.todayEntries ?? 0}
                  </h4>
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>عبر قارئ البوابة</span>
                </div>
                <div style={{ padding: '0.7rem', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.2)', color: '#3b82f6' }}>
                  <ArrowDownLeft size={24} />
                </div>
              </div>
            </div>

            {/* Presence Progress Bar */}
            {(() => {
              const inside = stats.gateStats?.insideDorm ?? 0;
              const outside = stats.gateStats?.outsideDorm ?? 0;
              const totalActive = inside + outside || 1;
              const insidePct = Math.round((inside / totalActive) * 100);
              const outsidePct = 100 - insidePct;
              return (
                <div style={{ marginTop: '1.2rem', paddingTop: '1rem', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                    <span>النسبة داخل السكن: <strong style={{ color: '#10b981' }}>{insidePct}%</strong></span>
                    <span>النسبة خارج السكن: <strong style={{ color: '#f59e0b' }}>{outsidePct}%</strong></span>
                  </div>
                  <div style={{ width: '100%', height: '8px', background: 'rgba(255,255,255,0.06)', borderRadius: '4px', overflow: 'hidden', display: 'flex' }}>
                    <div style={{ width: `${insidePct}%`, background: 'linear-gradient(90deg, #10b981, #34d399)', transition: 'width 0.4s ease' }} title={`داخل السكن ${insidePct}%`}></div>
                    <div style={{ width: `${outsidePct}%`, background: 'linear-gradient(90deg, #f59e0b, #fbbf24)', transition: 'width 0.4s ease' }} title={`خارج السكن ${outsidePct}%`}></div>
                  </div>
                </div>
              );
            })()}
          </div>

          {/* Resident Students Classification (Saudi, Internal Scholarship, External Scholarship) */}
          <div className="glass-card slide-up" style={{ padding: '1.5rem', marginBottom: '2rem', borderRight: '4px solid var(--accent-primary)', direction: 'rtl' }}>
            <h3 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              📊 تصنيف الطلاب النشطين في السكن
            </h3>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
              
              {/* Saudi Card */}
              <div style={{ padding: '1rem', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.08)', border: '1px solid rgba(59, 130, 246, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>الطلاب السعوديون</span>
                  <h4 style={{ margin: '0.2rem 0 0 0', fontSize: '1.5rem', fontWeight: '800', color: 'white' }}>
                    {stats.studentCategoryCounts?.saudi_count || 0}
                  </h4>
                </div>
                <div style={{ padding: '0.5rem', borderRadius: '8px', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', fontSize: '0.8rem', fontWeight: 'bold' }}>
                  سعودي
                </div>
              </div>

              {/* Internal Scholarship Card */}
              <div style={{ padding: '1rem', borderRadius: '12px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>طلاب المنح الداخلية</span>
                  <h4 style={{ margin: '0.2rem 0 0 0', fontSize: '1.5rem', fontWeight: '800', color: 'white' }}>
                    {stats.studentCategoryCounts?.scholarship_internal_count || 0}
                  </h4>
                </div>
                <div style={{ padding: '0.5rem', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', fontSize: '0.8rem', fontWeight: 'bold' }}>
                  منحة داخلية
                </div>
              </div>

              {/* External Scholarship Card */}
              <div style={{ padding: '1rem', borderRadius: '12px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>طلاب المنح الخارجية</span>
                  <h4 style={{ margin: '0.2rem 0 0 0', fontSize: '1.5rem', fontWeight: '800', color: 'white' }}>
                    {stats.studentCategoryCounts?.scholarship_external_count || 0}
                  </h4>
                </div>
                <div style={{ padding: '0.5rem', borderRadius: '8px', background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', fontSize: '0.8rem', fontWeight: 'bold' }}>
                  منحة خارجية
                </div>
              </div>

            </div>
          </div>

          {/* Team and Roster Shift info block for Supervisors */}
          {stats.teamInfo && (
            <div className="glass-card slide-up" style={{ padding: '2rem', borderRadius: '16px', borderLeft: '4px solid var(--accent-primary)', marginBottom: '2rem', direction: 'rtl' }}>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '1rem', marginBottom: '1.5rem', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                  <div style={{ padding: '0.6rem', borderRadius: '12px', background: 'rgba(59, 130, 246, 0.15)', color: 'var(--accent-primary)' }}>
                    <Users size={24} />
                  </div>
                  <div>
                    <h2 style={{ margin: 0, fontSize: '1.3rem', color: 'white' }}>فريق العمل: {stats.teamInfo.teamName}</h2>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>أنت عضو نشط في هذا الفريق حالياً</span>
                  </div>
                </div>
                
                {stats.teamInfo.shiftName && (
                  <div style={{ padding: '0.5rem 1rem', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.12)', border: '1px solid rgba(245, 158, 11, 0.2)', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.85rem', color: '#fbbf24' }}>
                    <Clock size={16} />
                    <span>مناوبة الفريق: <strong>{stats.teamInfo.shiftName}</strong> ({stats.teamInfo.startTime.substring(0, 5)} - {stats.teamInfo.endTime.substring(0, 5)})</span>
                  </div>
                )}
              </div>

              <h3 style={{ fontSize: '1.1rem', color: 'white', marginBottom: '1rem' }}>أعضاء كادر الفريق ({stats.teamInfo.members.length})</h3>
              
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                {stats.teamInfo.members.map((member) => (
                  <div key={member.staff_id} style={{ padding: '1rem', borderRadius: '12px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontWeight: 'bold', color: 'white', fontSize: '0.95rem' }}>{member.full_name}</span>
                      {member.team_role && (
                        <span style={{ padding: '0.2rem 0.5rem', borderRadius: '6px', fontSize: '0.7rem', fontWeight: 'bold', background: 'rgba(59, 130, 246, 0.1)', color: '#60a5fa' }}>
                          {member.team_role}
                        </span>
                      )}
                    </div>
                    {member.phone && (
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                        <Phone size={12} /> {member.phone}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="grid-2-1" style={{ marginBottom: '2rem' }}>
            <div className="glass-card" style={{ padding: '1.5rem', borderRadius: '16px', direction: 'rtl' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'white' }}>نشاط البوابة الأخير (آخر 7 أيام)</h3>
                  <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>عدد عمليات مسح البطاقات اليومية</p>
                </div>
                
                {/* Chart Legend */}
                <div style={{ display: 'flex', gap: '1.5rem', fontSize: '0.85rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{ width: '12px', height: '12px', borderRadius: '3px', background: 'linear-gradient(135deg, #60a5fa, #2563eb)' }}></div>
                    <span style={{ color: 'white' }}>مسموح بالدخول</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <div style={{ width: '12px', height: '12px', borderRadius: '3px', background: 'linear-gradient(135deg, #f87171, #dc2626)' }}></div>
                    <span style={{ color: 'white' }}>مرفوض الدخول</span>
                  </div>
                </div>
              </div>

              {stats.gateActivity && stats.gateActivity.length > 0 ? (
                (() => {
                  const chartHeight = 160;
                  const chartWidth = 600;
                  const paddingLeft = 40;
                  const paddingRight = 10;
                  const paddingTop = 20;
                  const paddingBottom = 40;
                  const step = chartWidth / stats.gateActivity.length;
                  
                  // Calculate max value for scaling
                  const maxVal = Math.max(
                    ...stats.gateActivity.map(d => Math.max(d.allowed, d.denied)),
                    10 // default min height scale
                  );

                  // Round max value to clean numbers for grid (multiple of 5)
                  const cleanMax = Math.ceil(maxVal / 5) * 5;

                  return (
                    <div className="gate-chart-container" style={{ position: 'relative', width: '100%', maxWidth: '100%', overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
                      <svg viewBox="0 0 650 220" width="100%" height="auto" style={{ display: 'block', width: '100%', height: 'auto', minWidth: '320px', margin: '0 auto' }}>
                        <defs>
                          <linearGradient id="allowedGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#60a5fa" />
                            <stop offset="100%" stopColor="#2563eb" />
                          </linearGradient>
                          <linearGradient id="deniedGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#f87171" />
                            <stop offset="100%" stopColor="#dc2626" />
                          </linearGradient>
                        </defs>

                        {/* Y-Axis Grid Lines & Labels */}
                        {[0, 0.25, 0.5, 0.75, 1].map((pct, idx) => {
                          const y = paddingTop + chartHeight - (pct * chartHeight);
                          const val = Math.round(pct * cleanMax);
                          return (
                            <g key={idx}>
                              <line 
                                x1={paddingLeft} 
                                y1={y} 
                                x2={paddingLeft + chartWidth} 
                                y2={y} 
                                stroke="rgba(255,255,255,0.06)" 
                                strokeDasharray="3 3" 
                              />
                              <text 
                                x={paddingLeft - 10} 
                                y={y + 4} 
                                fill="var(--text-muted)" 
                                fontSize="11" 
                                textAnchor="end"
                              >
                                {val}
                              </text>
                            </g>
                          );
                        })}

                        {/* X-Axis Baseline */}
                        <line 
                          x1={paddingLeft} 
                          y1={paddingTop + chartHeight} 
                          x2={paddingLeft + chartWidth} 
                          y2={paddingTop + chartHeight} 
                          stroke="rgba(255,255,255,0.15)" 
                        />

                        {/* Columns and Bars */}
                        {stats.gateActivity.map((day, idx) => {
                          const x = paddingLeft + (idx * step);
                          const centerX = x + (step / 2);
                          
                          const allowedHeight = (day.allowed / cleanMax) * chartHeight;
                          const allowedY = paddingTop + chartHeight - allowedHeight;
                          
                          const deniedHeight = (day.denied / cleanMax) * chartHeight;
                          const deniedY = paddingTop + chartHeight - deniedHeight;

                          const isHovered = hoverIndex === idx;

                          return (
                            <g key={idx}>
                              {/* Highlight Area on Hover */}
                              {isHovered && (
                                <rect 
                                  x={x + 4} 
                                  y={paddingTop - 5} 
                                  width={step - 8} 
                                  height={chartHeight + 10} 
                                  fill="rgba(255, 255, 255, 0.04)" 
                                  rx="8" 
                                />
                              )}

                              {/* Allowed Bar */}
                              <rect 
                                x={centerX - 16} 
                                y={allowedY} 
                                width="12" 
                                height={Math.max(allowedHeight, 2)} 
                                fill="url(#allowedGrad)" 
                                rx="3"
                                style={{ transition: 'all 0.3s ease' }}
                              />

                              {/* Denied Bar */}
                              <rect 
                                x={centerX + 2} 
                                y={deniedY} 
                                width="12" 
                                height={Math.max(deniedHeight, 2)} 
                                fill="url(#deniedGrad)" 
                                rx="3"
                                style={{ transition: 'all 0.3s ease' }}
                              />

                              {/* Day Name Label */}
                              <text 
                                x={centerX} 
                                y={paddingTop + chartHeight + 20} 
                                fill={isHovered ? 'white' : 'var(--text-secondary)'} 
                                fontSize="12" 
                                fontWeight={isHovered ? 'bold' : 'normal'}
                                textAnchor="middle"
                              >
                                {day.dayName}
                              </text>

                              {/* Date Label */}
                              <text 
                                x={centerX} 
                                y={paddingTop + chartHeight + 34} 
                                fill="var(--text-muted)" 
                                fontSize="10" 
                                textAnchor="middle"
                              >
                                {day.date.substring(5).replace('-', '/')}
                              </text>

                              {/* Interactive Trigger */}
                              <rect 
                                x={x} 
                                y={paddingTop} 
                                width={step} 
                                height={chartHeight} 
                                fill="transparent" 
                                onMouseEnter={() => setHoverIndex(idx)} 
                                onMouseLeave={() => setHoverIndex(null)}
                                style={{ cursor: 'pointer' }}
                              />

                              {/* Custom Interactive Tooltip inside SVG */}
                              {isHovered && (
                                <g style={{ pointerEvents: 'none' }}>
                                  {/* Tooltip Background */}
                                  <rect 
                                    x={centerX - 55} 
                                    y={Math.min(allowedY, deniedY) - 58} 
                                    width="110" 
                                    height="46" 
                                    fill="rgba(15, 23, 42, 0.95)" 
                                    stroke="rgba(255, 255, 255, 0.15)"
                                    rx="6" 
                                  />
                                  {/* Tooltip Arrow */}
                                  <polygon 
                                    points={`${centerX - 6},${Math.min(allowedY, deniedY) - 13} ${centerX + 6},${Math.min(allowedY, deniedY) - 13} ${centerX},${Math.min(allowedY, deniedY) - 6}`}
                                    fill="rgba(15, 23, 42, 0.95)"
                                    stroke="rgba(255, 255, 255, 0.15)"
                                  />
                                  <polygon 
                                    points={`${centerX - 5},${Math.min(allowedY, deniedY) - 14} ${centerX + 5},${Math.min(allowedY, deniedY) - 14} ${centerX},${Math.min(allowedY, deniedY) - 7}`}
                                    fill="rgba(15, 23, 42, 0.95)"
                                  />
                                  {/* Tooltip text items */}
                                  <text x={centerX} y={Math.min(allowedY, deniedY) - 40} fill="#60a5fa" fontSize="10" fontWeight="bold" textAnchor="middle">
                                    مقبول: {day.allowed}
                                  </text>
                                  <text x={centerX} y={Math.min(allowedY, deniedY) - 26} fill="#f87171" fontSize="10" fontWeight="bold" textAnchor="middle">
                                    مرفوض: {day.denied}
                                  </text>
                                </g>
                              )}
                            </g>
                          );
                        })}
                      </svg>
                    </div>
                  );
                })()
              ) : (
                <div style={{ height: '200px', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)' }}>
                  لا توجد بيانات كافية لرسم المخطط
                </div>
              )}
            </div>

            {/* Telegram Notifications Panel */}
            <div className="glass-card slide-up dashboard-telegram-panel" style={{ padding: '1.25rem 1.5rem', borderRadius: '16px', direction: 'rtl', display: 'flex', flexDirection: 'column', minHeight: '360px', maxHeight: '480px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', borderBottom: '1px solid rgba(255, 255, 255, 0.08)', paddingBottom: '0.8rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <div style={{ padding: '0.5rem', borderRadius: '8px', background: 'rgba(59, 130, 246, 0.15)', color: 'var(--accent-primary)' }}>
                    <Bell size={20} />
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'white' }}>إشعارات الصيانة (Telegram)</h3>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>بلاغات الطلاب النشطة</span>
                  </div>
                </div>
                {complaints.length > 0 && (
                  <span style={{ padding: '0.2rem 0.6rem', borderRadius: 'var(--radius-full)', background: 'var(--accent-danger)', color: 'white', fontSize: '0.8rem', fontWeight: 'bold' }}>
                    {complaints.length} جديد
                  </span>
                )}
              </div>

              <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '1rem', paddingLeft: '4px' }}>
                {complaints.length === 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', gap: '0.8rem', color: 'var(--text-muted)', textAlign: 'center', padding: '2rem 0' }}>
                    <Sparkles size={36} color="var(--accent-success)" style={{ opacity: 0.7 }} />
                    <span style={{ fontSize: '0.95rem', fontWeight: 'bold', color: 'var(--text-secondary)' }}>لا توجد بلاغات معلقة من الطلاب</span>
                    <span style={{ fontSize: '0.8rem' }}>سيتم عرض أي طلبات يتم تقديمها عبر Telegram هنا فوراً.</span>
                  </div>
                ) : (
                  complaints.map(item => {
                    const timeAgo = (dateStr) => {
                      const created = new Date(dateStr);
                      const diffMs = new Date() - created;
                      const diffMins = Math.floor(diffMs / 60000);
                      const diffHrs = Math.floor(diffMins / 60);
                      const diffDays = Math.floor(diffHrs / 24);

                      if (diffMins < 1) return 'الآن';
                      if (diffMins < 60) return `منذ ${diffMins} دقيقة`;
                      if (diffHrs < 24) return `منذ ${diffHrs} ساعة`;
                      return `منذ ${diffDays} يوم`;
                    };

                    const getCategoryIcon = (cat) => {
                      switch (cat) {
                        case 'Plumbing': return '🔧';
                        case 'Electrical': return '⚡';
                        case 'Furniture': return '🪑';
                        case 'Cleaning': return '🧹';
                        default: return '📋';
                      }
                    };

                    const getCategoryLabel = (cat) => {
                      switch (cat) {
                        case 'Plumbing': return 'سباكة';
                        case 'Electrical': return 'كهرباء';
                        case 'Furniture': return 'أثاث';
                        case 'Cleaning': return 'نظافة';
                        default: return 'أخرى';
                      }
                    };

                    const getPriorityColor = (pri) => {
                      switch (pri) {
                        case 'Critical': return '#ef4444';
                        case 'High': return '#f59e0b';
                        case 'Medium': return '#3b82f6';
                        default: return '#10b981';
                      }
                    };

                    return (
                      <div 
                        key={item.complaint_id} 
                        style={{ 
                          padding: '1rem', 
                          borderRadius: '10px', 
                          background: 'rgba(255, 255, 255, 0.02)', 
                          border: `1px solid ${item.status === 'In Progress' ? 'rgba(59, 130, 246, 0.3)' : 'rgba(255,255,255,0.06)'}`,
                          borderRight: `4px solid ${getPriorityColor(item.priority)}`,
                          display: 'flex', 
                          flexDirection: 'column', 
                          gap: '0.6rem',
                          transition: 'var(--transition)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '0.9rem', fontWeight: 'bold', color: 'white', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            {getCategoryIcon(item.category)} {getCategoryLabel(item.category)}
                          </span>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            {timeAgo(item.created_at)}
                          </span>
                        </div>
                        
                        <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-secondary)', lineHeight: '1.4', wordBreak: 'break-word' }}>
                          {item.description}
                        </p>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid rgba(255,255,255,0.04)', paddingTop: '0.5rem', marginTop: '0.2rem' }}>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.18rem' }}>
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                              الطالب: <strong style={{ color: 'white' }}>{item.student_name || 'غير معروف'}</strong>
                              {(item.complaint_room || item.student_room) && (
                                <span> • غرفة <strong style={{ color: 'white' }}>{item.complaint_room || item.student_room}</strong></span>
                              )}
                            </span>
                            <div style={{ fontSize: '0.75rem', marginTop: '2px' }}>
                              {item.transaction_number ? (
                                <span style={{ color: '#38bdf8', display: 'inline-flex', alignItems: 'center', gap: '4px', flexWrap: 'wrap' }}>
                                  🏛️ رقم معاملة إنجاز: <strong style={{ fontFamily: 'monospace' }}>#{item.transaction_number}</strong>
                                  <span>• 🌅 متابعة فريق (8ص - 15م) مع مهندسي الصيانة</span>
                                  {item.assignee_name && <span>({item.assignee_name})</span>}
                                </span>
                              ) : (
                                <span style={{ color: '#fbbf24', fontWeight: 'bold' }}>
                                  ⏳ بانتظار قادة الفرق للرفع في منصة إنجاز وإدخال رقم المعاملة
                                </span>
                              )}
                            </div>
                          </div>
                          
                          <button 
                            className="btn btn-secondary" 
                            style={{ 
                              padding: '0.32rem 0.75rem', 
                              fontSize: '0.78rem', 
                              borderRadius: '6px', 
                              height: 'fit-content',
                              background: !item.transaction_number ? 'rgba(245, 158, 11, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                              borderColor: !item.transaction_number ? 'rgba(245, 158, 11, 0.4)' : 'rgba(59, 130, 246, 0.4)',
                              color: !item.transaction_number ? '#fbbf24' : '#60a5fa',
                              fontWeight: 'bold'
                            }}
                            onClick={() => handleOpenComplaintModal(item)}
                          >
                            {!item.transaction_number ? 'إدخال رقم معاملة إنجاز' : 'متابعة مع المهندسين'}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Edit Complaint Modal */}
      {showComplaintModal && selectedComplaint && (
        <div style={{ 
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', 
          zIndex: 100, backdropFilter: 'blur(8px)', padding: '1rem', overflowY: 'auto'
        }} onClick={() => setShowComplaintModal(false)}>
          <div className="glass-card fade-in" style={{ 
            width: '100%', maxWidth: '540px', border: '1px solid var(--border-color)',
            background: 'var(--bg-secondary)', padding: '1.8rem', maxHeight: '92vh', overflowY: 'auto'
          }} onClick={e => e.stopPropagation()}>
            <h2 style={{ marginBottom: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.2rem' }}>
              🛠️ {!selectedComplaint.transaction_number ? 'رفع البلاغ في منصة إنجاز' : 'متابعة البلاغ مع مهندسي الصيانة'}
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', marginBottom: '1.2rem' }}>
              {selectedComplaint.transaction_number
                ? `رقم المعاملة في منصة إنجاز: #${selectedComplaint.transaction_number} • متابعة فريق (8ص - 15م)`
                : 'يقوم قائد الفريق برفع البلاغ في منصة إنجاز ثم وضع رقم المعاملة المستلم هنا ليظهر لفريق (8ص - 15م)'}
            </p>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: '8px', marginBottom: '1.2rem', border: '1px solid rgba(255,255,255,0.05)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>تصنيف المشكلة:</span>
                <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'white' }}>
                  {selectedComplaint.category === 'Plumbing' ? '🔧 سباكة' : selectedComplaint.category === 'Electrical' ? '⚡ كهرباء' : selectedComplaint.category === 'AC' ? '❄️ تكييف' : selectedComplaint.category === 'Furniture' ? '🪑 أثاث' : selectedComplaint.category === 'Cleaning' ? '🧹 نظافة' : '📋 أخرى'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>صاحب البلاغ:</span>
                <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'white' }}>{selectedComplaint.student_name || 'غير معروف'}</span>
              </div>
              {(selectedComplaint.complaint_room || selectedComplaint.student_room) && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>رقم الغرفة:</span>
                  <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'white' }}>{selectedComplaint.complaint_room || selectedComplaint.student_room}</span>
                </div>
              )}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>وصف المشكلة:</span>
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'white', background: 'rgba(0,0,0,0.2)', padding: '0.6rem', borderRadius: '4px' }}>
                  {selectedComplaint.description}
                </p>
              </div>
            </div>

            <form onSubmit={handleUpdateComplaint} style={{ display: 'flex', flexDirection: 'column', gap: '1.05rem' }}>
              <div style={{
                background: 'rgba(245, 158, 11, 0.08)',
                border: '1px solid rgba(245, 158, 11, 0.3)',
                borderRadius: '10px',
                padding: '0.85rem 1rem'
              }}>
                <label className="input-label" style={{ color: '#fbbf24', fontWeight: '700', marginBottom: '0.35rem' }}>
                  🏛️ 1. رقم المعاملة المستلم من منصة إنجاز (لقادة الفرق)
                </label>
                <input
                  type="text"
                  className="input-field"
                  value={transactionNumberInput}
                  onChange={e => {
                    const val = e.target.value;
                    setTransactionNumberInput(val);
                    if (val.trim() && statusInput === 'Pending') {
                      setStatusInput('In Progress');
                    }
                  }}
                  placeholder="أدخل رقم المعاملة المستلم من منصة إنجاز..."
                  style={{ background: 'var(--bg-primary)', fontFamily: 'monospace', fontWeight: 'bold' }}
                />
                <div style={{ fontSize: '0.75rem', color: '#cbd5e1', marginTop: '0.35rem', lineHeight: '1.4' }}>
                  💡 بمجرد حفظ رقم المعاملة، ينتقل البلاغ تلقائياً إلى <strong>الفريق المناوب (8ص - 15م)</strong> ({morningTeamName}) لمتابعته مع <strong>مهندسي الصيانة</strong>.
                </div>
              </div>

              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">حالة البلاغ مع مهندسي الصيانة</label>
                <select 
                  className="input-field" 
                  value={statusInput} 
                  onChange={e => setStatusInput(e.target.value)}
                  style={{ background: 'var(--bg-primary)' }}
                >
                  <option value="Pending">قيد الانتظار - قبل الرفع في إنجاز (Pending)</option>
                  <option value="In Progress">جاري المتابعة مع مهندسي الصيانة (In Progress)</option>
                  <option value="Resolved">تم الإصلاح والحل مع مهندسي الصيانة (Resolved)</option>
                  <option value="Closed">مغلق (Closed)</option>
                </select>
              </div>

              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>المشرف / عضو فريق (8ص - 15م) المتابع (اختياري)</span>
                  {morningTeamName && (
                    <span style={{ fontSize: '0.74rem', color: '#38bdf8', fontWeight: 'bold' }}>
                      ({morningTeamName})
                    </span>
                  )}
                </label>
                <select 
                  className="input-field" 
                  value={assignedToInput} 
                  onChange={e => setAssignedToInput(e.target.value)}
                  style={{ background: 'var(--bg-primary)' }}
                >
                  <option value="">-- متابعة عامة بواسطة فريق الدوام (8ص - 15م) --</option>
                  {supervisors.map(sup => (
                    <option key={sup.user_id} value={sup.user_id}>
                      {sup.full_name} {sup.team_name ? `(${sup.team_name})` : `(${sup.role === 'Team_Leader' ? 'قائد فريق' : sup.role === 'Team_Member' ? 'عضو فريق' : sup.role})`}
                    </option>
                  ))}
                </select>
              </div>

              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">ملاحظات المتابعة مع مهندسي الصيانة</label>
                <textarea 
                  className="input-field" 
                  rows="3"
                  value={notesInput} 
                  onChange={e => setNotesInput(e.target.value)}
                  placeholder="سجّل مستجدات المتابعة مع مهندسي الصيانة..."
                  style={{ background: 'rgba(0, 0, 0, 0.2)' }}
                ></textarea>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.6rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={updatingComplaintId === selectedComplaint.complaint_id}>
                  {updatingComplaintId === selectedComplaint.complaint_id ? 'جاري الحفظ...' : 'حفظ رقم المعاملة والتحديثات'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowComplaintModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;
