import { useState, useEffect, useCallback, useMemo } from 'react';
import axios from 'axios';
import { 
  Users, DoorOpen, LogOut, LogIn, Clock, Phone, AlertTriangle, 
  RefreshCw, Search, ShieldCheck, ShieldAlert, FileSpreadsheet, 
  ArrowUpRight, ArrowDownLeft, CheckCircle, ExternalLink, Calendar,
  TrendingUp, Activity, UserCheck, UserX, ChevronDown, Check, X
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const GateAnalytics = () => {
  const userDormType = localStorage.getItem('dorm_type') || 'both';
  const [genderFilter, setGenderFilter] = useState(
    localStorage.getItem('globalGenderFilter') || (userDormType !== 'both' ? userDormType : 'all')
  );
  
  const [activeTab, setActiveTab] = useState('outside'); // 'outside' | 'charts' | 'scans'
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  
  // Data states
  const [statsData, setStatsData] = useState({
    summary: {
      totalActiveStudents: 0,
      insideDormCount: 0,
      outsideDormCount: 0,
      presenceRate: 0,
      outsideRate: 0,
      todayExits: 0,
      todayEntries: 0,
      todayDenied: 0,
      uniqueStudentsExitedToday: 0,
      uniqueStudentsEnteredToday: 0,
      todayTotalScans: 0
    },
    dailyMovements: [],
    hourlyActivity: []
  });

  const [outsideStudents, setOutsideStudents] = useState([]);
  const [outsideLoading, setOutsideLoading] = useState(true);
  const [outsideSearch, setOutsideSearch] = useState('');
  const [outsideScope, setOutsideScope] = useState('all_outside'); // 'all_outside' | 'today_exits' | 'all'
  const [hoursFilter, setHoursFilter] = useState('all'); // 'all', 'over4', 'over8', 'over24'
  
  const [liveScans, setLiveScans] = useState([]);
  const [scansLoading, setScansLoading] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState('');
  const [togglingStudentId, setTogglingStudentId] = useState(null);

  // Fetch Summary Stats
  const fetchStats = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.get(`${API_BASE_URL}/api/gate/stats?gender=${genderFilter}`, { headers });
      if (res.data.success) {
        setStatsData(res.data.data);
      }
    } catch (err) {
      console.error("Failed to load gate stats:", err);
    }
  }, [genderFilter]);

  // Fetch Outside Students List
  const fetchOutsideStudents = useCallback(async () => {
    try {
      setOutsideLoading(true);
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.get(`${API_BASE_URL}/api/gate/outside-students?gender=${genderFilter}&scope=${outsideScope}`, { headers });
      if (res.data.success) {
        setOutsideStudents(res.data.data || []);
      }
    } catch (err) {
      console.error("Failed to load outside students:", err);
    } finally {
      setOutsideLoading(false);
    }
  }, [genderFilter, outsideScope]);

  // Fetch Live Scans
  const fetchLiveScans = useCallback(async () => {
    try {
      setScansLoading(true);
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.get(`${API_BASE_URL}/api/gate/scans?limit=60`, { headers });
      if (res.data.success) {
        setLiveScans(res.data.data || []);
      }
    } catch (err) {
      console.error("Failed to load live scans:", err);
    } finally {
      setScansLoading(false);
    }
  }, []);

  const handleRefreshAll = async () => {
    setRefreshing(true);
    await Promise.all([fetchStats(), fetchOutsideStudents(), fetchLiveScans()]);
    setRefreshing(false);
  };

  useEffect(() => {
    setLoading(true);
    Promise.all([fetchStats(), fetchOutsideStudents()]).finally(() => setLoading(false));
  }, [fetchStats, fetchOutsideStudents]);

  useEffect(() => {
    if (activeTab === 'scans') {
      fetchLiveScans();
    }
  }, [activeTab, fetchLiveScans]);

  // Filter Outside Students
  const filteredOutsideStudents = useMemo(() => {
    return outsideStudents.filter(student => {
      // Search text filter
      const term = outsideSearch.trim().toLowerCase();
      const matchesSearch = !term || (
        (student.full_name && student.full_name.toLowerCase().includes(term)) ||
        (student.university_id && student.university_id.toLowerCase().includes(term)) ||
        (student.national_id && student.national_id.toLowerCase().includes(term)) ||
        (student.phone && student.phone.includes(term)) ||
        (student.building_name && student.building_name.toLowerCase().includes(term)) ||
        (student.room_number && String(student.room_number).includes(term))
      );

      // Duration outside filter
      const hours = parseFloat(student.hours_outside) || 0;
      let matchesHours = true;
      if (hoursFilter === 'over4') matchesHours = hours >= 4;
      if (hoursFilter === 'over8') matchesHours = hours >= 8;
      if (hoursFilter === 'over24') matchesHours = hours >= 24;

      return matchesSearch && matchesHours;
    });
  }, [outsideStudents, outsideSearch, hoursFilter]);

  // Manual Check-In Action
  const handleManualCheckIn = async (studentId, studentName) => {
    if (!window.confirm(`هل أنت متأكد من تسجيل عودة الطالب "${studentName}" إلى السكن يدوياً؟`)) return;
    setTogglingStudentId(studentId);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.post(`${API_BASE_URL}/api/gate/toggle-presence`, {
        student_id: studentId,
        in_dorm: true,
        reason: 'تسجيل عودة يدوي من لوحة إدارة البوابة'
      }, { headers });

      if (res.data.success) {
        setActionSuccessMsg(`تم تسجيل عودة الطالب "${studentName}" للسكن بنجاح`);
        setTimeout(() => setActionSuccessMsg(''), 4000);
        fetchStats();
        fetchOutsideStudents();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل تحديث حالة الطالب');
    } finally {
      setTogglingStudentId(null);
    }
  };

  // Export to Excel / CSV
  const handleExportOutsideExcel = () => {
    const headers = ['الاسم الكامل', 'الرقم الجامعي', 'رقم الهوية', 'الجنس', 'المبنى', 'الشقة', 'الغرفة', 'رقم الهاتف', 'حالة التواجد', 'تاريخ ووقت الخروج', 'المدة بالخارج (ساعة)', 'الحارس المسؤول'];
    const rows = filteredOutsideStudents.map(s => [
      s.full_name || '',
      s.university_id || '',
      s.national_id || '',
      s.gender === 'female' ? 'طالبة' : 'طالب',
      s.building_name || '',
      s.apartment_number || '',
      s.room_number || '',
      s.phone || '',
      s.in_dorm ? 'داخل السكن' : 'خارج السكن',
      s.exit_time ? new Date(s.exit_time).toLocaleString('ar-SA') : 'غير مسجل',
      s.hours_outside || '0',
      s.guard_name || 'بوابة رئيسية'
    ]);

    const csvContent = '\uFEFF' + [headers, ...rows].map(e => e.map(i => `"${String(i).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.setAttribute('download', `كشف_الطلاب_خارج_السكن_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const { summary, dailyMovements, hourlyActivity } = statsData;

  return (
    <div className="fade-in" style={{ direction: 'rtl', fontFamily: "'Tajawal', sans-serif" }}>
      
      {/* Top Header Bar */}
      <div className="topbar" style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', marginBottom: '1.8rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
            <div style={{ padding: '0.6rem', borderRadius: '12px', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
              <DoorOpen size={28} />
            </div>
            <div>
              <h1 style={{ margin: 0, fontSize: '1.6rem', fontWeight: '800', color: '#f8fafc' }}>
                بوابة السكن والتواجد اللحظي
              </h1>
              <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
                إحصائيات دقيقة لحركة الدخول والخروج والطلاب المتواجدين داخل وخارج السكن
              </p>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexWrap: 'wrap' }}>
          {userDormType === 'both' && (
            <select 
              className="input-field" 
              value={genderFilter} 
              onChange={e => {
                setGenderFilter(e.target.value);
                localStorage.setItem('globalGenderFilter', e.target.value);
              }}
              style={{ width: '170px', margin: 0, padding: '0.45rem 0.8rem', height: 'auto', background: 'rgba(30, 41, 59, 0.8)' }}
            >
              <option value="all">🏢 جميع الفروع</option>
              <option value="male">👨 سكن الطلاب (بنين)</option>
              <option value="female">👩 سكن الطالبات (بنات)</option>
            </select>
          )}

          <button 
            className="btn btn-secondary" 
            onClick={handleRefreshAll}
            disabled={refreshing}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem' }}
          >
            <RefreshCw size={16} className={refreshing ? 'spin-animation' : ''} />
            <span>تحديث فوري</span>
          </button>
        </div>
      </div>

      {actionSuccessMsg && (
        <div className="slide-up" style={{ padding: '0.9rem 1.2rem', background: 'rgba(16, 185, 129, 0.15)', border: '1px solid rgba(16, 185, 129, 0.3)', color: '#34d399', borderRadius: '12px', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.6rem', fontWeight: 'bold' }}>
          <CheckCircle size={20} />
          <span>{actionSuccessMsg}</span>
        </div>
      )}

      {/* 4 PRIMARY METRIC CARDS */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '1.2rem', marginBottom: '1.8rem' }}>
        
        {/* Card 1: Students Inside Dorm */}
        <div className="glass-card slide-up" style={{ 
          padding: '1.4rem', 
          borderRadius: '16px', 
          borderRight: '4px solid #10b981',
          background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.85) 0%, rgba(15, 23, 42, 0.95) 100%)',
          position: 'relative',
          overflow: 'hidden'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981', display: 'inline-block', boxShadow: '0 0 8px #10b981' }}></span>
                <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: '600' }}>المتواجدون في السكن</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                <span style={{ fontSize: '2.2rem', fontWeight: '900', color: '#34d399' }}>
                  {summary.insideDormCount}
                </span>
                <span style={{ fontSize: '0.9rem', color: '#94a3b8' }}>طالب</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#6ee7b7', marginTop: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <UserCheck size={14} />
                <span>{summary.presenceRate}% من إجمالي الطلاب</span>
              </div>
            </div>
            <div style={{ padding: '0.75rem', borderRadius: '14px', background: 'rgba(16, 185, 129, 0.15)', color: '#34d399' }}>
              <Users size={26} />
            </div>
          </div>
        </div>

        {/* Card 2: Students Outside Dorm */}
        <div className="glass-card slide-up" style={{ 
          padding: '1.4rem', 
          borderRadius: '16px', 
          borderRight: '4px solid #f59e0b',
          background: outsideScope === 'all_outside' && activeTab === 'outside'
            ? 'linear-gradient(135deg, rgba(245, 158, 11, 0.18) 0%, rgba(15, 23, 42, 0.95) 100%)'
            : 'linear-gradient(135deg, rgba(30, 41, 59, 0.85) 0%, rgba(15, 23, 42, 0.95) 100%)',
          position: 'relative',
          overflow: 'hidden',
          cursor: 'pointer',
          outline: outsideScope === 'all_outside' && activeTab === 'outside' ? '2px solid rgba(245, 158, 11, 0.5)' : 'none',
          transition: 'all 0.2s'
        }} onClick={() => { setActiveTab('outside'); setOutsideScope('all_outside'); }} title="اضغط لعرض الطلاب خارج السكن حالياً">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
                <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#f59e0b', display: 'inline-block', boxShadow: '0 0 8px #f59e0b' }}></span>
                <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: '600' }}>المتواجدون خارج السكن</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                <span style={{ fontSize: '2.2rem', fontWeight: '900', color: '#fbbf24' }}>
                  {summary.outsideDormCount}
                </span>
                <span style={{ fontSize: '0.9rem', color: '#94a3b8' }}>طالب</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#fcd34d', marginTop: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                <Clock size={14} />
                <span>{summary.outsideRate}% خارج السكن حالياً</span>
              </div>
            </div>
            <div style={{ padding: '0.75rem', borderRadius: '14px', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}>
              <LogOut size={26} />
            </div>
          </div>
        </div>

        {/* Card 3: Today's Exits */}
        <div className="glass-card slide-up" style={{ 
          padding: '1.4rem', 
          borderRadius: '16px', 
          borderRight: '4px solid #f97316',
          background: outsideScope === 'today_exits' && activeTab === 'outside'
            ? 'linear-gradient(135deg, rgba(249, 115, 22, 0.18) 0%, rgba(15, 23, 42, 0.95) 100%)'
            : 'linear-gradient(135deg, rgba(30, 41, 59, 0.85) 0%, rgba(15, 23, 42, 0.95) 100%)',
          position: 'relative',
          cursor: 'pointer',
          outline: outsideScope === 'today_exits' && activeTab === 'outside' ? '2px solid rgba(249, 115, 22, 0.5)' : 'none',
          transition: 'all 0.2s'
        }} onClick={() => { setActiveTab('outside'); setOutsideScope('today_exits'); }} title="اضغط لعرض الطلاب الذين خرجوا اليوم">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
                <ArrowUpRight size={14} color="#f97316" />
                <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: '600' }}>الذين خرجوا اليوم</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                <span style={{ fontSize: '2.2rem', fontWeight: '900', color: '#fb923c' }}>
                  {summary.todayExits}
                </span>
                <span style={{ fontSize: '0.9rem', color: '#94a3b8' }}>حركة خروج</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#fed7aa', marginTop: '0.4rem' }}>
                ({summary.uniqueStudentsExitedToday} طالب فريد خرجوا اليوم)
              </div>
            </div>
            <div style={{ padding: '0.75rem', borderRadius: '14px', background: 'rgba(249, 115, 22, 0.15)', color: '#fb923c' }}>
              <ArrowUpRight size={26} />
            </div>
          </div>
        </div>

        {/* Card 4: Today's Entries */}
        <div className="glass-card slide-up" style={{ 
          padding: '1.4rem', 
          borderRadius: '16px', 
          borderRight: '4px solid #38bdf8',
          background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.85) 0%, rgba(15, 23, 42, 0.95) 100%)',
          position: 'relative'
        }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
                <ArrowDownLeft size={14} color="#38bdf8" />
                <span style={{ fontSize: '0.85rem', color: '#94a3b8', fontWeight: '600' }}>الذين دخلوا اليوم</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                <span style={{ fontSize: '2.2rem', fontWeight: '900', color: '#38bdf8' }}>
                  {summary.todayEntries}
                </span>
                <span style={{ fontSize: '0.9rem', color: '#94a3b8' }}>حركة دخول</span>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#bae6fd', marginTop: '0.4rem' }}>
                ({summary.uniqueStudentsEnteredToday} طالب فريد عادوا للسكن)
              </div>
            </div>
            <div style={{ padding: '0.75rem', borderRadius: '14px', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8' }}>
              <ArrowDownLeft size={26} />
            </div>
          </div>
        </div>

      </div>

      {/* DUAL-TONE PRESENCE VISUAL BAR */}
      <div className="glass-card slide-up" style={{ padding: '1.2rem 1.6rem', borderRadius: '16px', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.8rem', flexWrap: 'wrap', gap: '0.8rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.95rem', fontWeight: '700', color: '#f8fafc' }}>
              مؤشر التواجد اللحظي للطلاب:
            </span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#10b981' }}></span>
              <span style={{ fontSize: '0.85rem', color: '#34d399', fontWeight: 'bold' }}>
                داخل السكن: {summary.insideDormCount} ({summary.presenceRate}%)
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '3px', background: '#f59e0b' }}></span>
              <span style={{ fontSize: '0.85rem', color: '#fbbf24', fontWeight: 'bold' }}>
                خارج السكن: {summary.outsideDormCount} ({summary.outsideRate}%)
              </span>
            </div>
          </div>

          <span style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
            إجمالي الطلاب المسجلين بالفرع: <strong>{summary.totalActiveStudents}</strong> طالب
          </span>
        </div>

        {/* Dual Progress Bar */}
        <div style={{
          width: '100%',
          height: '14px',
          background: 'rgba(15, 23, 42, 0.8)',
          borderRadius: '10px',
          overflow: 'hidden',
          display: 'flex',
          border: '1px solid rgba(255, 255, 255, 0.08)'
        }}>
          <div 
            style={{
              width: `${summary.presenceRate}%`,
              background: 'linear-gradient(90deg, #10b981 0%, #34d399 100%)',
              height: '100%',
              transition: 'width 0.6s ease'
            }}
            title={`داخل السكن: ${summary.insideDormCount} طالب (${summary.presenceRate}%)`}
          />
          <div 
            style={{
              width: `${summary.outsideRate}%`,
              background: 'linear-gradient(90deg, #f59e0b 0%, #fbbf24 100%)',
              height: '100%',
              transition: 'width 0.6s ease'
            }}
            title={`خارج السكن: ${summary.outsideDormCount} طالب (${summary.outsideRate}%)`}
          />
        </div>
      </div>

      {/* TABS NAVIGATION */}
      <div className="tabs-header-container" style={{ marginBottom: '1.5rem', display: 'flex', gap: '0.8rem', borderBottom: '1px solid rgba(255,255,255,0.08)', paddingBottom: '0.5rem' }}>
        <button 
          style={{
            padding: '0.8rem 1.2rem',
            background: 'none',
            border: 'none',
            color: activeTab === 'outside' ? '#38bdf8' : 'var(--text-muted)',
            borderBottom: activeTab === 'outside' ? '3px solid #38bdf8' : 'none',
            fontWeight: 'bold',
            fontSize: '0.95rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
          onClick={() => setActiveTab('outside')}
        >
          <LogOut size={18} />
          <span>
            {outsideScope === 'today_exits' 
              ? `الطلاب الذين خرجوا اليوم (${summary.uniqueStudentsExitedToday || summary.todayExits})`
              : outsideScope === 'all'
              ? `كشف حركات الطلاب (${outsideStudents.length})`
              : `الطلاب المتواجدون خارج السكن حالياً (${summary.outsideDormCount})`}
          </span>
        </button>

        <button 
          style={{
            padding: '0.8rem 1.2rem',
            background: 'none',
            border: 'none',
            color: activeTab === 'charts' ? '#38bdf8' : 'var(--text-muted)',
            borderBottom: activeTab === 'charts' ? '3px solid #38bdf8' : 'none',
            fontWeight: 'bold',
            fontSize: '0.95rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
          onClick={() => setActiveTab('charts')}
        >
          <TrendingUp size={18} />
          <span>الرسوم البيانية والحركة اليومية (14 يوماً)</span>
        </button>

        <button 
          style={{
            padding: '0.8rem 1.2rem',
            background: 'none',
            border: 'none',
            color: activeTab === 'scans' ? '#38bdf8' : 'var(--text-muted)',
            borderBottom: activeTab === 'scans' ? '3px solid #38bdf8' : 'none',
            fontWeight: 'bold',
            fontSize: '0.95rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
          onClick={() => setActiveTab('scans')}
        >
          <Activity size={18} />
          <span>سجل حركات البوابة المباشر</span>
        </button>
      </div>

      {/* TAB 1: OUTSIDE STUDENTS DIRECTORY */}
      {activeTab === 'outside' && (
        <div className="glass-card slide-up" style={{ padding: '1.5rem', borderRadius: '16px' }}>
          
          {/* Scope Filter Pills */}
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', marginBottom: '1.2rem', paddingBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.06)' }}>
            <button
              type="button"
              onClick={() => setOutsideScope('all_outside')}
              style={{
                padding: '0.5rem 1.1rem',
                borderRadius: '20px',
                border: outsideScope === 'all_outside' ? '1px solid #f59e0b' : '1px solid rgba(255,255,255,0.1)',
                background: outsideScope === 'all_outside' ? 'rgba(245, 158, 11, 0.22)' : 'rgba(255,255,255,0.03)',
                color: outsideScope === 'all_outside' ? '#fbbf24' : 'var(--text-secondary)',
                cursor: 'pointer',
                fontWeight: outsideScope === 'all_outside' ? '800' : '500',
                fontSize: '0.88rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                transition: 'all 0.2s'
              }}
            >
              <span>🟡 المتواجدون خارج السكن حالياً</span>
              <span style={{ padding: '0.1rem 0.5rem', borderRadius: '10px', background: outsideScope === 'all_outside' ? 'rgba(245, 158, 11, 0.35)' : 'rgba(255,255,255,0.08)', fontSize: '0.78rem', fontWeight: 'bold' }}>
                {summary.outsideDormCount}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setOutsideScope('today_exits')}
              style={{
                padding: '0.5rem 1.1rem',
                borderRadius: '20px',
                border: outsideScope === 'today_exits' ? '1px solid #f97316' : '1px solid rgba(255,255,255,0.1)',
                background: outsideScope === 'today_exits' ? 'rgba(249, 115, 22, 0.22)' : 'rgba(255,255,255,0.03)',
                color: outsideScope === 'today_exits' ? '#fb923c' : 'var(--text-secondary)',
                cursor: 'pointer',
                fontWeight: outsideScope === 'today_exits' ? '800' : '500',
                fontSize: '0.88rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                transition: 'all 0.2s'
              }}
            >
              <span>🚪↗️ الطلاب الذين خرجوا اليوم</span>
              <span style={{ padding: '0.1rem 0.5rem', borderRadius: '10px', background: outsideScope === 'today_exits' ? 'rgba(249, 115, 22, 0.35)' : 'rgba(255,255,255,0.08)', fontSize: '0.78rem', fontWeight: 'bold' }}>
                {summary.uniqueStudentsExitedToday || summary.todayExits}
              </span>
            </button>

            <button
              type="button"
              onClick={() => setOutsideScope('all')}
              style={{
                padding: '0.5rem 1.1rem',
                borderRadius: '20px',
                border: outsideScope === 'all' ? '1px solid #38bdf8' : '1px solid rgba(255,255,255,0.1)',
                background: outsideScope === 'all' ? 'rgba(56, 189, 248, 0.22)' : 'rgba(255,255,255,0.03)',
                color: outsideScope === 'all' ? '#38bdf8' : 'var(--text-secondary)',
                cursor: 'pointer',
                fontWeight: outsideScope === 'all' ? '800' : '500',
                fontSize: '0.88rem',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.5rem',
                transition: 'all 0.2s'
              }}
            >
              <span>📋 عرض الكل (الخارجين وحركات اليوم)</span>
            </button>
          </div>

          {/* Controls Bar: Search & Filter & Export */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flex: '1', minWidth: '280px', maxWidth: '450px' }}>
              <div style={{ position: 'relative', width: '100%' }}>
                <Search size={18} style={{ position: 'absolute', right: '0.8rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input 
                  type="text"
                  className="input-field"
                  placeholder="ابحث بالاسم، الرقم الجامعي، المبنى، الغرفة..."
                  value={outsideSearch}
                  onChange={e => setOutsideSearch(e.target.value)}
                  style={{ paddingRight: '2.5rem', margin: 0, width: '100%', background: 'rgba(15, 23, 42, 0.6)' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', flexWrap: 'wrap' }}>
              <select 
                className="input-field"
                value={hoursFilter}
                onChange={e => setHoursFilter(e.target.value)}
                style={{ width: '160px', margin: 0, padding: '0.45rem 0.8rem', background: 'rgba(15, 23, 42, 0.6)' }}
              >
                <option value="all">كل الفترات بالخارج</option>
                <option value="over4">أكثر من 4 ساعات</option>
                <option value="over8">أكثر من 8 ساعات</option>
                <option value="over24">أكثر من 24 ساعة (يوم+)</option>
              </select>

              <button 
                className="btn btn-secondary"
                onClick={handleExportOutsideExcel}
                disabled={filteredOutsideStudents.length === 0}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', padding: '0.5rem 1rem', background: '#107c41', borderColor: '#0f6f3a', color: 'white' }}
              >
                <FileSpreadsheet size={16} />
                <span>تصدير Excel</span>
              </button>
            </div>
          </div>

          {/* Table */}
          {outsideLoading ? (
            <div style={{ textAlign: 'center', padding: '4rem 0' }}>
              <div className="spinner" style={{ margin: '0 auto' }}></div>
              <p style={{ marginTop: '1rem', color: '#94a3b8' }}>جاري تحميل كشف الطلاب...</p>
            </div>
          ) : filteredOutsideStudents.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '4rem 0', color: 'var(--text-muted)' }}>
              <CheckCircle size={48} color="#10b981" style={{ marginBottom: '1rem' }} />
              <h3 style={{ color: '#f8fafc' }}>
                {outsideScope === 'today_exits' 
                  ? 'لم يسجل خروج أي طالب اليوم'
                  : outsideScope === 'all'
                  ? 'لا توجد حركات خروج أو طلاب بالخارج حالياً'
                  : 'لا يوجد طلاب خارج السكن حالياً'}
              </h3>
              <p>
                {outsideScope === 'today_exits' 
                  ? 'لم تسجل بوابة السكن أي حركة خروج للطلاب خلال تاريخ اليوم.'
                  : 'جميع الطلاب المسجلين بالفرع متواجدون داخل مباني السكن الطلابي.'}
              </p>
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>اسم الطالب</th>
                    <th>الرقم الجامعي</th>
                    <th>المبنى / الغرفة</th>
                    <th>حالة التواجد</th>
                    <th>وقت الخروج المسجل</th>
                    <th>المدة بالخارج</th>
                    <th>رقم التواصل</th>
                    <th style={{ textAlign: 'center' }}>إجراء سريع</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredOutsideStudents.map(student => {
                    const hours = student.hours_outside !== null ? parseFloat(student.hours_outside) : null;
                    const isLongOut = hours !== null && hours >= 8;
                    const isVeryLongOut = hours !== null && hours >= 24;

                    return (
                      <tr key={student.student_id}>
                        <td style={{ fontWeight: 'bold' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <span style={{ color: '#f8fafc' }}>{student.full_name}</span>
                            {student.gender === 'female' && (
                              <span style={{ fontSize: '0.7rem', padding: '0.1rem 0.4rem', borderRadius: '4px', background: 'rgba(236,72,153,0.15)', color: '#f472b6' }}>طالبة</span>
                            )}
                            {student.exited_today && (
                              <span style={{ fontSize: '0.7rem', padding: '0.1rem 0.45rem', borderRadius: '4px', background: 'rgba(249, 115, 22, 0.15)', color: '#fb923c', border: '1px solid rgba(249, 115, 22, 0.3)' }}>
                                خرج اليوم ↗️
                              </span>
                            )}
                          </div>
                        </td>
                        <td style={{ fontFamily: 'monospace', color: 'var(--text-secondary)' }}>
                          {student.university_id || '—'}
                        </td>
                        <td>
                          <span style={{ fontSize: '0.85rem', color: '#e2e8f0' }}>
                            {student.building_name || 'مبنى غير محدد'} • غ {student.room_number || '—'}
                          </span>
                        </td>
                        <td>
                          {student.in_dorm ? (
                            <span style={{ padding: '0.2rem 0.5rem', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 'bold', background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.3)' }}>
                              🟢 داخل السكن
                            </span>
                          ) : (
                            <span style={{ padding: '0.2rem 0.5rem', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 'bold', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
                              🟡 خارج السكن
                            </span>
                          )}
                        </td>
                        <td>
                          <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                            <Clock size={13} color="var(--accent-primary)" />
                            {student.exit_time ? new Date(student.exit_time).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' }) : 'مسجل كنظام'}
                            {student.exit_time && <span style={{ fontSize: '0.75rem', opacity: 0.8 }}>({new Date(student.exit_time).toLocaleDateString('ar-SA')})</span>}
                          </span>
                        </td>
                        <td>
                          {hours !== null ? (
                            <span style={{ 
                              padding: '0.25rem 0.6rem', 
                              borderRadius: '8px', 
                              fontSize: '0.8rem', 
                              fontWeight: 'bold',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.3rem',
                              background: isVeryLongOut ? 'rgba(239, 68, 68, 0.15)' : isLongOut ? 'rgba(245, 158, 11, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                              color: isVeryLongOut ? '#f87171' : isLongOut ? '#fbbf24' : '#60a5fa',
                              border: isVeryLongOut ? '1px solid rgba(239, 68, 68, 0.3)' : isLongOut ? '1px solid rgba(245, 158, 11, 0.3)' : '1px solid rgba(59, 130, 246, 0.3)'
                            }}>
                              <Clock size={12} />
                              {hours >= 24 
                                ? `${(hours / 24).toFixed(1)} يوم بالخارج` 
                                : `${hours.toFixed(1)} ساعة بالخارج`}
                            </span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>—</span>
                          )}
                        </td>
                        <td>
                          {student.phone ? (
                            <a href={`tel:${student.phone}`} style={{ color: '#38bdf8', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.8rem' }}>
                              <Phone size={11} /> {student.phone}
                            </a>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.8rem' }}>لا يوجد هاتف</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'center' }}>
                          {!student.in_dorm ? (
                            <button
                              className="btn btn-secondary"
                              onClick={() => handleManualCheckIn(student.student_id, student.full_name)}
                              disabled={togglingStudentId === student.student_id}
                              style={{ 
                                padding: '0.35rem 0.75rem', 
                                fontSize: '0.8rem', 
                                borderRadius: '8px', 
                                background: 'rgba(16, 185, 129, 0.12)', 
                                color: '#34d399', 
                                borderColor: 'rgba(16, 185, 129, 0.25)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                              title="تسجيل عودة الطالب للسكن فوراً إذا دخل بدون مسح"
                            >
                              <LogIn size={13} />
                              <span>{togglingStudentId === student.student_id ? 'جاري التسجيل...' : 'تسجيل عودة'}</span>
                            </button>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>متواجد بالسكن</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

        </div>
      )}

      {/* TAB 2: DAILY CHARTS & MOVEMENTS */}
      {activeTab === 'charts' && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          
          {/* 14-Day Exits vs Entries Chart Card */}
          <div className="glass-card slide-up" style={{ padding: '1.8rem', borderRadius: '16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.5rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.3rem', color: 'white', fontWeight: '800' }}>
                  حركة الخروج والدخول اليومية (آخر 14 يوماً)
                </h3>
                <p style={{ margin: '0.3rem 0 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                  إحصائيات مقارنة بين أعداد الخارجين والداخلين عبر بوابات السكن يومياً
                </p>
              </div>

              {/* Chart Legend */}
              <div style={{ display: 'flex', gap: '1.5rem', fontSize: '0.85rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <div style={{ width: '12px', height: '12px', borderRadius: '3px', background: 'linear-gradient(135deg, #f97316, #ea580c)' }}></div>
                  <span style={{ color: 'white' }}>حركات خروج (Exit)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <div style={{ width: '12px', height: '12px', borderRadius: '3px', background: 'linear-gradient(135deg, #38bdf8, #0284c7)' }}></div>
                  <span style={{ color: 'white' }}>حركات دخول (Entry)</span>
                </div>
              </div>
            </div>

            {/* Daily Bars Visualizer */}
            <div style={{ display: 'grid', gridTemplateColumns: `repeat(${dailyMovements.length || 14}, 1fr)`, gap: '0.6rem', alignItems: 'flex-end', height: '220px', padding: '1rem 0', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
              {dailyMovements.map((day, idx) => {
                const maxVal = Math.max(...dailyMovements.map(d => Math.max(d.exits, d.entries)), 10);
                const exitHeightPct = Math.round((day.exits / maxVal) * 100);
                const entryHeightPct = Math.round((day.entries / maxVal) * 100);

                return (
                  <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', height: '100%', justifyContent: 'flex-end', gap: '0.4rem' }}>
                    <div style={{ display: 'flex', gap: '3px', alignItems: 'flex-end', height: '160px', width: '100%', justifyContent: 'center' }}>
                      {/* Exit bar */}
                      <div 
                        style={{ 
                          width: '12px', 
                          height: `${Math.max(exitHeightPct, 4)}%`, 
                          background: 'linear-gradient(180deg, #f97316 0%, #ea580c 100%)', 
                          borderRadius: '4px 4px 0 0',
                          transition: 'height 0.4s ease'
                        }}
                        title={`${day.dayName} (${day.date}): ${day.exits} حركة خروج`}
                      />
                      {/* Entry bar */}
                      <div 
                        style={{ 
                          width: '12px', 
                          height: `${Math.max(entryHeightPct, 4)}%`, 
                          background: 'linear-gradient(180deg, #38bdf8 0%, #0284c7 100%)', 
                          borderRadius: '4px 4px 0 0',
                          transition: 'height 0.4s ease'
                        }}
                        title={`${day.dayName} (${day.date}): ${day.entries} حركة دخول`}
                      />
                    </div>
                    <span style={{ fontSize: '0.75rem', color: '#94a3b8', whiteSpace: 'nowrap' }}>
                      {day.dayName ? day.dayName.substring(0, 3) : ''}
                    </span>
                    <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                      {day.date ? day.date.substring(5) : ''}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Daily Table Breakdown */}
          <div className="glass-card slide-up" style={{ padding: '1.5rem', borderRadius: '16px' }}>
            <h3 style={{ margin: '0 0 1rem 0', fontSize: '1.2rem', color: 'white' }}>
              جدول إحصائيات الأيام (اليوم والتاريخ)
            </h3>
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>اليوم</th>
                    <th>التاريخ</th>
                    <th>حركات الخروج (الذين خرجوا)</th>
                    <th>الطلاب الفريدون الذين خرجوا</th>
                    <th>حركات الدخول</th>
                    <th>محاولات مرفوضة</th>
                  </tr>
                </thead>
                <tbody>
                  {dailyMovements.slice().reverse().map((d, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 'bold', color: '#f8fafc' }}>{d.dayName}</td>
                      <td style={{ fontFamily: 'monospace', color: 'var(--text-secondary)' }}>{d.date}</td>
                      <td>
                        <span style={{ color: '#fb923c', fontWeight: 'bold' }}>{d.exits} خروج</span>
                      </td>
                      <td>
                        <span style={{ color: '#fcd34d' }}>{d.unique_exited} طالب</span>
                      </td>
                      <td>
                        <span style={{ color: '#38bdf8', fontWeight: 'bold' }}>{d.entries} دخول</span>
                      </td>
                      <td>
                        {d.denied > 0 ? (
                          <span style={{ color: '#f87171', fontWeight: 'bold' }}>{d.denied} مرفوض</span>
                        ) : (
                          <span style={{ color: 'var(--text-muted)' }}>0</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

        </div>
      )}

      {/* TAB 3: LIVE SCANS FEED */}
      {activeTab === 'scans' && (
        <div className="glass-card slide-up" style={{ padding: '1.5rem', borderRadius: '16px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem' }}>
            <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'white' }}>سجل عمليات المسح والبوابة المباشرة</h3>
            <button className="btn btn-secondary" onClick={fetchLiveScans} disabled={scansLoading} style={{ padding: '0.4rem 0.8rem', fontSize: '0.85rem' }}>
              <RefreshCw size={14} className={scansLoading ? 'spin-animation' : ''} /> تحديث السجل
            </button>
          </div>

          {scansLoading ? (
            <div style={{ textAlign: 'center', padding: '3rem' }}>
              <div className="spinner" style={{ margin: '0 auto' }}></div>
            </div>
          ) : liveScans.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
              لا توجد عمليات مسح مسجلة حديثاً
            </div>
          ) : (
            <div className="table-container">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>اسم الطالب</th>
                    <th>نوع الحركة</th>
                    <th>النتيجة</th>
                    <th>وقت المسح</th>
                    <th>الحارس المسؤول</th>
                  </tr>
                </thead>
                <tbody>
                  {liveScans.map(scan => (
                    <tr key={scan.scan_id}>
                      <td style={{ fontWeight: 'bold', color: '#f8fafc' }}>
                        {scan.student_name || 'طالب مجهول'}
                      </td>
                      <td>
                        {scan.action_type === 'OUT' ? (
                          <span style={{ color: '#fb923c', fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                            <ArrowUpRight size={14} /> خروج من السكن
                          </span>
                        ) : scan.action_type === 'IN' ? (
                          <span style={{ color: '#38bdf8', fontWeight: 'bold', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                            <ArrowDownLeft size={14} /> دخول إلى السكن
                          </span>
                        ) : (
                          <span style={{ color: '#94a3b8' }}>تحقق فقط</span>
                        )}
                      </td>
                      <td>
                        {scan.result === 'GRANTED' ? (
                          <span className="status-badge status-active">مصرح (GRANTED)</span>
                        ) : (
                          <span className="status-badge status-inactive">مرفوض: {scan.deny_reason || 'غير محدد'}</span>
                        )}
                      </td>
                      <td>
                        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                          {scan.scanned_at ? new Date(scan.scanned_at).toLocaleTimeString('ar-SA') : '—'}
                          <span style={{ fontSize: '0.75rem', opacity: 0.7, marginRight: '0.4rem' }}>
                            ({scan.scanned_at ? new Date(scan.scanned_at).toLocaleDateString('ar-SA') : ''})
                          </span>
                        </span>
                      </td>
                      <td>
                        <span style={{ fontSize: '0.85rem', color: '#cbd5e1' }}>
                          {scan.guard_name || 'بوابة إلكترونية'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

    </div>
  );
};

export default GateAnalytics;
