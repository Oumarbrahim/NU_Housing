import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  DollarSign, CheckCircle, Clock, ShieldOff, 
  Calendar, AlertTriangle, Search, PlusCircle, CreditCard, Edit3,
  ArrowUpCircle, RefreshCw, FileCheck, X, Download, ExternalLink, Lock, Trash2, Landmark
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const Renewals = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [renewals, setRenewals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  
  const userDormType = localStorage.getItem('dorm_type') || 'both';
  const [genderFilter] = useState(localStorage.getItem('globalGenderFilter') || (userDormType !== 'both' ? userDormType : 'all'));
  
  // Modal States
  const [showOpenModal, setShowOpenModal] = useState(false);
  const [academicYear, setAcademicYear] = useState('2026');
  const [semester, setSemester] = useState('الفصل الأول');
  const [endDate, setEndDate] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [closingPeriod, setClosingPeriod] = useState(false);
  const [deletingReceipt, setDeletingReceipt] = useState(false);

  // Manager Edit Amount State
  const [editingRenewal, setEditingRenewal] = useState(null);
  const [customAmount, setCustomAmount] = useState('');
  const [updatingAmount, setUpdatingAmount] = useState(false);
  
  // Payment confirmation state
  const [confirmPayment, setConfirmPayment] = useState(null);
  const [paying, setPaying] = useState(false);

  // Promote state
  const [promotingStudent, setPromotingStudent] = useState(null);
  const [promoting, setPromoting] = useState(false);

  // Viewing receipt state
  const [viewingReceipt, setViewingReceipt] = useState(null);

  const role = localStorage.getItem('role');

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      // 1. Fetch current stats
      try {
        const statsRes = await axios.get(`${API_BASE_URL}/api/renewals/current/stats?gender=${genderFilter}`, { headers });
        if (statsRes.data.success) {
          setStats(statsRes.data.data);
        }
      } catch (err) {
        if (err.response?.status === 404) {
          setStats(null); // No open period
        } else {
          throw err;
        }
      }

      // 2. Fetch renewals list (only if stats is available/there is an open period)
      try {
        const listRes = await axios.get(`${API_BASE_URL}/api/renewals?gender=${genderFilter}`, { headers });
        if (listRes.data.success) {
          setRenewals(listRes.data.data);
        }
      } catch (err) {
        if (err.response?.status === 404) {
          setRenewals([]);
        } else {
          throw err;
        }
      }

    } catch (err) {
      console.error(err);
      setError('حدث خطأ أثناء تحميل البيانات الماليّة');
    } finally {
      setLoading(false);
    }
  }, [genderFilter]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Open New Period handler
  const handleOpenPeriod = async (e) => {
    e.preventDefault();
    if (!academicYear || !semester) return;
    setSubmitting(true);
    try {
      const token = localStorage.getItem('token');
      const payload = { academic_year: academicYear, semester };
      if (endDate) payload.end_date = endDate;
      const res = await axios.post(
        `${API_BASE_URL}/api/renewals/open`,
        payload,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setShowOpenModal(false);
        setEndDate('');
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'حدث خطأ أثناء فتح فترة التجديد');
    } finally {
      setSubmitting(false);
    }
  };

  // Close / End Active Period handler
  const handleClosePeriod = async () => {
    const confirmed = window.confirm(
      'هل أنت متأكد من إغلاق وإنهاء فترة التجديد الحالية؟\nبعد الإغلاق لن يتمكن أي طالب من التجديد أو رفع إيصالات السداد عبر البوت أو النظام.'
    );
    if (!confirmed) return;
    setClosingPeriod(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/renewals/close`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        alert(res.data.message || 'تم إغلاق فترة التجديد بنجاح.');
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'حدث خطأ أثناء إغلاق فترة التجديد');
    } finally {
      setClosingPeriod(false);
    }
  };

  // Delete / Reject Uploaded Receipt handler
  const handleDeleteReceipt = async (renewal) => {
    if (!renewal?.renewal_id) return;
    const confirmed = window.confirm(
      `هل أنت متأكد من حذف إيصال السداد المرفوع للطالب (${renewal.full_name})؟\nسيُحذف الإيصال ليتمكن الطالب من رفع إيصال صحيح.`
    );
    if (!confirmed) return;
    setDeletingReceipt(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.delete(
        `${API_BASE_URL}/api/renewals/${renewal.renewal_id}/receipt`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setViewingReceipt(null);
        fetchData();
        alert(res.data.message || 'تم حذف الإيصال بنجاح.');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل حذف الإيصال');
    } finally {
      setDeletingReceipt(false);
    }
  };

  // Process Payment handler
  const handleProcessPayment = async () => {
    if (!confirmPayment) return;
    setPaying(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/renewals/${confirmPayment.renewal_id}/pay`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setConfirmPayment(null);
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل معالجة عملية الدفع');
    } finally {
      setPaying(false);
    }
  };

  // Manager Save Custom Amount handler
  const handleSaveCustomAmount = async (e) => {
    e.preventDefault();
    if (!editingRenewal || customAmount === '') return;
    setUpdatingAmount(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.put(
        `${API_BASE_URL}/api/renewals/${editingRenewal.renewal_id}/amount`,
        { amount_due: parseFloat(customAmount) },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setEditingRenewal(null);
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'حدث خطأ أثناء تعديل المبلغ');
    } finally {
      setUpdatingAmount(false);
    }
  };

  // Manual promote handler
  const handlePromoteStudent = async () => {
    if (!promotingStudent) return;
    setPromoting(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/renewals/${promotingStudent.student_id}/promote`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setPromotingStudent(null);
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل ترقية الطالب');
    } finally {
      setPromoting(false);
    }
  };

  // Transfer room handler removed — lives in StudentDetails page now


  // Filters mapping
  const filteredRenewals = renewals.filter(r => {
    const matchesSearch = 
      r.full_name.toLowerCase().includes(searchTerm.toLowerCase()) || 
      (r.national_id && r.national_id.includes(searchTerm));
    
    const matchesStatus = statusFilter === 'All' || r.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  const getCategoryLabel = (r) => {
    if (typeof r === 'string') {
      if (r === 'Scholarship_External' || r === 'Exempt') return 'منحة خارجية (معفى من السداد)';
      if (r === 'Regular_Triple') return 'غرفة ثلاثية (1000 ريال)';
      return 'غرفة ثنائية (1200 ريال)';
    }
    if (!r) return 'غرفة ثنائية (1200 ريال)';
    if (r.status === 'Exempt' || r.student_category === 'Scholarship_External' || r.student_category === 'Exempt') {
      return 'منحة خارجية (معفى من السداد)';
    }
    if (r.room_type_preference) {
      return r.room_type_preference === 'triple' ? 'غرفة ثلاثية (1,000 ريال)' : 'غرفة ثنائية (1,200 ريال)';
    }
    const cap = parseInt(r.room_capacity, 10);
    if (cap === 3 || r.student_category === 'Regular_Triple' || (r.room_type && String(r.room_type).includes('ثلاثية'))) {
      return 'غرفة ثلاثية (1000 ريال)';
    }
    return 'غرفة ثنائية (1200 ريال)';
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
        <div className="spinner"></div>
      </div>
    );
  }

  // Calculate payment progress percent
  const collected = stats?.kpis?.collected_amount || 0;
  const expected = stats?.kpis?.expected_amount || 0;
  const progressPercent = expected > 0 ? Math.min(Math.round((collected / expected) * 100), 100) : 0;

  return (
    <div className="fade-in">
      
      {/* Topbar */}
      <div className="topbar">
        <div>
          <h1>التجديد والمدفوعات الفصليّة</h1>
          <p>إدارة ترقية المستويات للطلاب وتدقيق الرسوم والمعاملات المالية</p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button 
            type="button"
            className="btn btn-secondary" 
            onClick={fetchData} 
            title="تحديث ومزامنة البيانات المالية لجميع الطلاب"
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.5rem', fontWeight: 600 }}
          >
            <RefreshCw size={18} /> تحديث ومزامنة البيانات
          </button>
          {['Dorm_Manager', 'Admin', 'SuperAdmin'].includes(role) && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/revenues')}
              style={{
                background: 'linear-gradient(135deg, #10b981, #059669)',
                boxShadow: '0 0 12px rgba(16, 185, 129, 0.28)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontWeight: 700
              }}
              title="عرض إيرادات الفصول الدراسية وأرشيف الإيصالات (مدير السكن فقط)"
            >
              <Landmark size={18} /> الإيرادات
            </button>
          )}
          {['Dorm_Manager', 'General_Supervisor'].includes(role) && stats && (
            <button
              type="button"
              className="btn btn-secondary"
              disabled={closingPeriod}
              onClick={handleClosePeriod}
              style={{
                background: 'rgba(239, 68, 68, 0.12)',
                color: '#f87171',
                borderColor: 'rgba(239, 68, 68, 0.35)',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontWeight: 600
              }}
              title="إغلاق وإنهاء فترة التجديد الحالية"
            >
              <Lock size={17} /> {closingPeriod ? 'جاري الإغلاق...' : 'إنهاء وإغلاق فترة التجديد'}
            </button>
          )}
          {['Dorm_Manager', 'General_Supervisor'].includes(role) && (
            <button className="btn btn-primary" onClick={() => { setError(''); setShowOpenModal(true); }}>
              <PlusCircle size={18} /> فتح فترة تجديد جديدة
            </button>
          )}
        </div>
      </div>

      {error && (
        <div style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.5rem', border: '1px solid rgba(239, 68, 68, 0.3)', textAlign: 'center' }}>
          {error}
        </div>
      )}

      {/* NO ACTIVE PERIOD STATE */}
      {!stats ? (
        <div className="glass-card slide-up" style={{ textAlign: 'center', padding: '4rem 2rem', marginTop: '1.5rem', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
          <AlertTriangle size={60} color="#f59e0b" style={{ marginBottom: '1.5rem' }} />
          <h2 style={{ color: 'white', marginBottom: '1rem' }}>لا توجد فترة تجديد فصلي مفتوحة حالياً</h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '600px', margin: '0 auto 2rem auto', lineHeight: '1.6' }}>
            لم يتم تفعيل أو فتح أي فترة تجديد أو تسوية دفعات للفصل الدراسي الحالي بعد. بمجرد فتح فترة جديدة، سيتم احتساب رسوم الطلاب تلقائياً وإنشاء سجلاتهم المالية للتدقيق.
          </p>
          {['Dorm_Manager', 'General_Supervisor'].includes(role) ? (
            <button className="btn btn-primary" onClick={() => setShowOpenModal(true)}>
              <Calendar size={18} /> البدء وفتح فترة تجديد الآن
            </button>
          ) : (
            <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>يرجى التواصل مع مدير السكن أو المشرف العام لفتح فترة تجديد فصلي.</span>
          )}
        </div>
      ) : (
        <>
          {/* ACTIVE PERIOD BANNER */}
          {stats?.period && (
            <div className="glass-card slide-up" style={{ marginBottom: '1.25rem', padding: '0.9rem 1.25rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', borderRight: '4px solid var(--accent-success)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                <span style={{ color: '#34d399', fontWeight: 700, fontSize: '0.92rem' }}>🟢 فترة التجديد مفتوحة حالياً:</span>
                <strong style={{ color: 'white', fontSize: '0.95rem' }}>{stats.period.semester} — {stats.period.academic_year}</strong>
              </div>
              {stats.period.end_date && (
                <span style={{ fontSize: '0.84rem', color: 'var(--accent-warning)', fontWeight: 600 }}>
                  ⏳ تنتهي تلقائياً بتاريخ: {new Date(stats.period.end_date).toLocaleString('ar-SA')}
                </span>
              )}
            </div>
          )}

          {/* KPI DASHBOARD CARDS */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
            
            {/* Collected Revenue Card */}
            <div className="glass-card slide-up" style={{ borderTop: '3px solid var(--accent-success)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.5rem' }}>المبالغ المحصّلة</h3>
                  <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'white' }}>{stats.kpis.collected_amount} ر.س</span>
                </div>
                <div style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', background: 'rgba(16, 185, 129, 0.15)', color: 'var(--accent-success)' }}>
                  <DollarSign size={20} />
                </div>
              </div>
              <div style={{ marginTop: '1rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>
                  <span>نسبة الإنجاز</span>
                  <span>{progressPercent}%</span>
                </div>
                <div style={{ width: '100%', height: '6px', background: 'rgba(255,255,255,0.05)', borderRadius: '4px', overflow: 'hidden' }}>
                  <div style={{ width: `${progressPercent}%`, height: '100%', background: 'var(--accent-success)', borderRadius: '4px', transition: 'width 0.5s ease-in-out' }}></div>
                </div>
              </div>
            </div>

            {/* Expected Revenue Card */}
            <div className="glass-card slide-up" style={{ borderTop: '3px solid var(--accent-primary)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.5rem' }}>المبالغ المتوقعة (المطلوبة)</h3>
                  <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'white' }}>{stats.kpis.expected_amount} ر.س</span>
                </div>
                <div style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', background: 'rgba(59, 130, 246, 0.15)', color: 'var(--accent-primary)' }}>
                  <DollarSign size={20} />
                </div>
              </div>
              <p style={{ margin: '1rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                الفصل الدراسي: {stats.period.semester} — {stats.period.academic_year}
              </p>
            </div>

            {/* Paid Count Card */}
            <div className="glass-card slide-up" style={{ borderTop: '3px solid #10b981' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.5rem' }}>تم السداد</h3>
                  <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'white' }}>{stats.kpis.paid_count} طالب</span>
                </div>
                <div style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
                  <CheckCircle size={20} />
                </div>
              </div>
              <p style={{ margin: '1.2rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                من إجمالي {stats.kpis.total_students} طالب مسجلين بالفصل.
              </p>
            </div>

            {/* Pending & Exempt Card */}
            <div className="glass-card slide-up" style={{ borderTop: '3px solid #f59e0b' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <div>
                  <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.5rem' }}>قيد الانتظار / الإعفاء</h3>
                  <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'white' }}>
                    {stats.kpis.pending_count} / {stats.kpis.exempt_count}
                  </span>
                </div>
                <div style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>
                  <Clock size={20} />
                </div>
              </div>
              <p style={{ margin: '1.2rem 0 0 0', fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                معفى من الرسوم: {stats.kpis.exempt_count} طالب (أصحاب المنح الخارجية).
              </p>
            </div>

          </div>

          {/* RENEWALS MANAGEMENT TABLE */}
          <div className="glass-card slide-up" style={{ padding: '1.5rem' }}>
            
            {/* Filter Bar */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', flex: 1, minWidth: '280px' }}>
                {/* Search Input */}
                <div className="input-group" style={{ margin: 0, flex: 1, position: 'relative' }}>
                  <input 
                    type="text" 
                    className="input-field" 
                    placeholder="ابحث عن طالب باسمه أو رقم هويته..."
                    style={{ paddingRight: '2.5rem' }}
                    value={searchTerm}
                    onChange={e => setSearchTerm(e.target.value)}
                  />
                  <Search size={18} color="var(--text-secondary)" style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)' }} />
                </div>

                {/* Status Dropdown */}
                <select 
                  className="input-field" 
                  style={{ width: '160px', padding: '0.6rem' }}
                  value={statusFilter}
                  onChange={e => setStatusFilter(e.target.value)}
                >
                  <option value="All">جميع الحالات</option>
                  <option value="Paid">مسدد</option>
                  <option value="Pending">قيد الانتظار</option>
                  <option value="Exempt">معفى</option>
                </select>
              </div>

              <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                تم العثور على <strong>{filteredRenewals.length}</strong> سجل مالي
              </div>

            </div>

            {/* Table */}
            <div className="table-container fade-in" style={{ maxHeight: '600px', overflowY: 'auto' }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>اسم الطالب</th>
                    <th className="hide-mobile">رقم الهوية</th>
                    <th>المستوى</th>
                    <th>فئة السكن (الرسوم)</th>
                    <th>المبلغ المطلوب</th>
                    <th>إيصال السداد</th>
                    <th>الحالة</th>
                    <th>تسجيل الدفع</th>
                    <th>الترقية</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredRenewals.length === 0 ? (
                    <tr>
                      <td colSpan="9" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                        لا توجد سجلات مطابقة للبحث أو الفلترة.
                      </td>
                    </tr>
                  ) : (
                    filteredRenewals.map(r => (
                      <tr key={r.renewal_id}>
                        <td style={{ fontWeight: 'bold', color: 'white' }}>{r.full_name}</td>
                        <td className="hide-mobile" style={{ fontFamily: 'monospace' }}>{r.national_id || '—'}</td>
                        <td>{r.level || '—'}</td>
                        <td>{getCategoryLabel(r)}</td>
                        <td style={{ fontWeight: 'bold' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                            <span>{r.amount_due} ر.س</span>
                            {['Dorm_Manager', 'General_Supervisor'].includes(role) && (
                              <button
                                style={{ 
                                  background: 'rgba(59, 130, 246, 0.12)', 
                                  border: '1px solid rgba(59, 130, 246, 0.3)', 
                                  color: '#60a5fa', 
                                  cursor: 'pointer', 
                                  borderRadius: '6px',
                                  padding: '0.2rem 0.4rem',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.2rem',
                                  fontSize: '0.75rem',
                                  fontWeight: 'bold'
                                }}
                                title="تعديل المبلغ المطلوب"
                                onClick={() => { setEditingRenewal(r); setCustomAmount(r.amount_due); }}
                              >
                                <Edit3 size={13} /> تعديل
                              </button>
                            )}
                          </div>
                        </td>
                        <td>
                          {r.status === 'Paid' ? (
                            <span style={{ fontSize: '0.76rem', color: '#34d399', fontWeight: 600 }}>
                              📁 مؤرشف بالإيرادات
                            </span>
                          ) : r.receipt_url ? (
                            <button
                              className="btn btn-secondary"
                              style={{
                                padding: '0.3rem 0.65rem',
                                fontSize: '0.78rem',
                                background: 'rgba(16, 185, 129, 0.12)',
                                color: '#34d399',
                                border: '1px solid rgba(16, 185, 129, 0.3)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.35rem',
                                cursor: 'pointer',
                                fontWeight: 600
                              }}
                              onClick={() => setViewingReceipt(r)}
                              title="معاينة إيصال السداد"
                            >
                              <FileCheck size={14} /> عرض الإيصال
                            </button>
                          ) : (
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>—</span>
                          )}
                        </td>
                        <td>
                          {r.status === 'Paid' && (
                            <span className="status-badge status-active"><CheckCircle size={14} /> مسدد</span>
                          )}
                          {r.status === 'Pending' && (
                            <span className="status-badge" style={{ background: 'rgba(245, 158, 11, 0.1)', color: '#f59e0b', border: '1px solid rgba(245, 158, 11, 0.2)' }}>
                              <Clock size={14} /> قيد الانتظار
                            </span>
                          )}
                          {r.status === 'Exempt' && (
                            <span className="status-badge" style={{ background: 'rgba(107, 114, 128, 0.1)', color: '#9ca3af', border: '1px solid rgba(107, 114, 128, 0.2)' }}>
                              <ShieldOff size={14} /> معفى
                            </span>
                          )}
                        </td>
                        <td>
                          {r.status === 'Pending' ? (
                            <button 
                              className="btn btn-primary" 
                              style={{ 
                                padding: '0.4rem 0.8rem', 
                                fontSize: '0.8rem', 
                                background: 'linear-gradient(135deg, #10b981, #059669)',
                                boxShadow: '0 0 10px rgba(16, 185, 129, 0.2)'
                              }}
                              onClick={() => setConfirmPayment(r)}
                            >
                              <CreditCard size={14} /> تسجيل الدفع
                            </button>
                          ) : (
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>—</span>
                          )}
                        </td>
                        <td>
                          {r.status === 'Paid' && (
                            <button
                              style={{
                                background: 'rgba(139, 92, 246, 0.15)',
                                border: '1px solid rgba(139, 92, 246, 0.4)',
                                color: '#a78bfa',
                                cursor: 'pointer',
                                borderRadius: '6px',
                                padding: '0.35rem 0.7rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                fontSize: '0.78rem',
                                fontWeight: 'bold'
                              }}
                              title="ترقية المستوى يدوياً"
                              onClick={() => setPromotingStudent(r)}
                            >
                              <ArrowUpCircle size={13} /> ترقية
                            </button>
                          )}
                          {!r.status || r.status === 'Pending' || r.status === 'Exempt' ? (
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>—</span>
                          ) : null}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

          </div>
        </>
      )}

      {/* OPEN PERIOD MODAL */}
      {showOpenModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '500px', border: '1px solid var(--accent-danger)' }}>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', color: '#f87171' }}>
              <AlertTriangle size={32} />
              <h2 style={{ margin: 0, color: '#f87171' }}>فتح فترة تجديد ودورة مالية جديدة</h2>
            </div>

            <form onSubmit={handleOpenPeriod}>
              <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', lineHeight: '1.6' }}>
                انتبه: هذا الإجراء حساس جداً وسيؤدي إلى **إغلاق أي فترة تجديد سابقة** واعتماد فترة التجديد الجديدة. سيقوم النظام آلياً بإنشاء مستحقات ورسوم مالية لكل طالب مسجل ونشط حالياً في السكن بناءً على فئة الغرفة الخاصة به.
              </p>
              
              <div className="input-group">
                <label className="input-label">السنة الأكاديمية</label>
                <input 
                  type="text" 
                  className="input-field" 
                  value={academicYear} 
                  onChange={e => setAcademicYear(e.target.value)} 
                  placeholder="مثال: 2026"
                  required
                />
              </div>

              <div className="input-group">
                <label className="input-label">الفصل الدراسي</label>
                <input 
                  type="text" 
                  className="input-field" 
                  value={semester} 
                  onChange={e => setSemester(e.target.value)} 
                  placeholder="مثال: الفصل الدراسي الثاني"
                  required
                />
              </div>

              <div className="input-group">
                <label className="input-label">تاريخ ووقت انتهاء فترة التجديد (اختياري)</label>
                <input 
                  type="datetime-local" 
                  className="input-field" 
                  value={endDate} 
                  onChange={e => setEndDate(e.target.value)} 
                />
                <small style={{ color: 'var(--text-muted)', fontSize: '0.78rem', display: 'block', marginTop: '0.35rem' }}>
                  في حال تحديد تاريخ انتهاء، ستُغلق فترة التجديد تلقائياً بعد هذا الموعد ولن يتمكن أي طالب من التجديد. ويمكنك أيضاً إغلاقها يدوياً في أي وقت.
                </small>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
                <button 
                  type="submit" 
                  className="btn btn-primary" 
                  style={{ flex: 1, background: '#d32f2f' }} 
                  disabled={submitting}
                >
                  {submitting ? 'جاري الفتح والتوليد...' : 'تأكيد فتح الدورة الجديدة'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowOpenModal(false)}>إلغاء</button>
              </div>
            </form>
            
          </div>
        </div>
      )}

      {/* CONFIRM PAYMENT MODAL */}
      {confirmPayment && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '450px', border: '1px solid var(--accent-success)' }}>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', color: 'var(--accent-success)' }}>
              <CreditCard size={32} />
              <h2 style={{ margin: 0, color: 'var(--accent-success)' }}>تأكيد تسوية الدفع والترقية</h2>
            </div>

            <div>
              <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', lineHeight: '1.6' }}>
                هل أنت متأكد من تسجيل استلام مبلغ الرسوم بقيمة <strong>{confirmPayment.amount_due} ر.س</strong> من الطالب <strong>{confirmPayment.full_name}</strong>؟
              </p>

              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: '8px', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
                <ul style={{ listStyle: 'none', padding: 0, margin: 0, lineHeight: '2' }}>
                  <li>👤 <strong>اسم الطالب:</strong> {confirmPayment.full_name}</li>
                  <li>🏷️ <strong>المستوى الحالي:</strong> {confirmPayment.level}</li>
                  <li>💰 <strong>المبلغ المطلوب:</strong> {confirmPayment.amount_due} ر.س</li>
                  <li>⚡ <strong>الإجراء:</strong> سيتم تسجيل استلام الدفع فقط. الترقية تتم يدوياً من قِبل المشرف.</li>
                </ul>
              </div>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <button 
                  className="btn btn-primary" 
                  style={{ flex: 1, background: 'var(--accent-success)' }} 
                  disabled={paying}
                  onClick={handleProcessPayment}
                >
                  {paying ? 'جاري معالجة الدفعة...' : 'نعم، تأكيد واستلام الدفع'}
                </button>
                <button className="btn btn-secondary" onClick={() => setConfirmPayment(null)}>إلغاء</button>
              </div>
            </div>
            
          </div>
        </div>
      )}

      {/* PROMOTE MODAL */}
      {promotingStudent && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '440px', border: '1px solid rgba(139,92,246,0.5)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', color: '#a78bfa' }}>
              <ArrowUpCircle size={30} />
              <h2 style={{ margin: 0, color: '#a78bfa' }}>ترقية مستوى الطالب يدوياً</h2>
            </div>
            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: '8px', marginBottom: '1.5rem', fontSize: '0.9rem', lineHeight: '2' }}>
              <p>👤 <strong>الطالب:</strong> {promotingStudent.full_name}</p>
              <p>🏷️ <strong>المستوى الحالي:</strong> {promotingStudent.level}</p>
              <p style={{ color: '#f59e0b', fontSize: '0.82rem' }}>⚠️ هذا الإجراء سيرقي الطالب للمستوى التالي، وعند إكمال المستويات سيتم تخريجه وإخلاء الغرفة.</p>
            </div>
            <div style={{ display: 'flex', gap: '1rem' }}>
              <button
                className="btn btn-primary"
                style={{ flex: 1, background: 'linear-gradient(135deg, #8b5cf6, #7c3aed)' }}
                disabled={promoting}
                onClick={handlePromoteStudent}
              >
                {promoting ? 'جاري الترقية...' : <><ArrowUpCircle size={15} /> تأكيد الترقية</>}
              </button>
              <button className="btn btn-secondary" onClick={() => setPromotingStudent(null)}>إلغاء</button>
            </div>
          </div>
        </div>
      )}

      {/* TRANSFER ROOM MODAL removed — lives in StudentDetails page */}

      {/* EDIT AMOUNT MODAL FOR DORM MANAGER */}
      {editingRenewal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '420px', border: '1px solid var(--accent-primary)' }}>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '1.2rem', color: '#60a5fa' }}>
              <Edit3 size={24} />
              <h2 style={{ margin: 0, color: 'white', fontSize: '1.2rem' }}>تعديل المبلغ المطلوب للطالب</h2>
            </div>

            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginBottom: '1.2rem' }}>
              الطالب: <strong style={{ color: 'white' }}>{editingRenewal.full_name}</strong>
            </p>

            <form onSubmit={handleSaveCustomAmount}>
              <div className="input-group">
                <label className="input-label">المبلغ المطلوب الجديد (بالريال السعودي)</label>
                <input 
                  type="number" 
                  className="input-field" 
                  min="0"
                  step="50"
                  value={customAmount} 
                  onChange={e => setCustomAmount(e.target.value)} 
                  placeholder="أدخل المبلغ المطلوب..."
                  required
                />
              </div>

              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
                💡 إدخال (0) سيُحيل حالة الطالب تلقائياً إلى (معفى من السداد).
              </p>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={updatingAmount}>
                  {updatingAmount ? 'جاري الحفظ...' : 'حفظ المبلغ الجديد'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setEditingRenewal(null)}>إلغاء</button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* VIEW RECEIPT MODAL */}
      {viewingReceipt && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)', padding: '1rem' }} onClick={() => setViewingReceipt(null)}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '750px', maxHeight: '90vh', display: 'flex', flexDirection: 'column', border: '1px solid rgba(16, 185, 129, 0.4)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <FileCheck size={22} style={{ color: 'var(--accent-success)' }} />
                <div>
                  <h3 style={{ margin: 0, color: 'white', fontSize: '1.1rem' }}>إيصال سداد التجديد — {viewingReceipt.full_name}</h3>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    نوع الغرفة: {getCategoryLabel(viewingReceipt)} | المبلغ: {viewingReceipt.amount_due} ر.س
                  </span>
                </div>
              </div>
              <button onClick={() => setViewingReceipt(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#0a0d14', borderRadius: '8px', padding: '1rem', minHeight: '380px' }}>
              {viewingReceipt.receipt_url ? (
                viewingReceipt.receipt_url.toLowerCase().includes('.pdf') || viewingReceipt.receipt_url.startsWith('data:application/pdf') ? (
                  <iframe
                    src={viewingReceipt.receipt_url.startsWith('http') || viewingReceipt.receipt_url.startsWith('data:') ? viewingReceipt.receipt_url : `${API_BASE_URL}${viewingReceipt.receipt_url}`}
                    title="معاينة إيصال السداد"
                    style={{ width: '100%', height: '520px', border: 'none', borderRadius: '6px', background: '#fff' }}
                  />
                ) : (
                  <img
                    src={viewingReceipt.receipt_url.startsWith('http') || viewingReceipt.receipt_url.startsWith('data:') ? viewingReceipt.receipt_url : `${API_BASE_URL}${viewingReceipt.receipt_url}`}
                    alt="إيصال السداد"
                    style={{ maxWidth: '100%', maxHeight: '520px', objectFit: 'contain', borderRadius: '6px' }}
                  />
                )
              ) : (
                <div style={{ color: 'var(--text-muted)' }}>لا يتوفر إيصال لهذا السجل</div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                {viewingReceipt.receipt_uploaded_at ? `تاريخ الرفع: ${new Date(viewingReceipt.receipt_uploaded_at).toLocaleString('ar-SA')}` : ''}
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                {viewingReceipt.receipt_url && (
                  <a
                    href={viewingReceipt.receipt_url.startsWith('http') || viewingReceipt.receipt_url.startsWith('data:') ? viewingReceipt.receipt_url : `${API_BASE_URL}${viewingReceipt.receipt_url}`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary"
                    style={{ padding: '0.4rem 0.8rem', fontSize: '0.82rem', textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <ExternalLink size={14} /> فتح بنافذة جديدة
                  </a>
                )}
                {viewingReceipt.status === 'Pending' && (
                  <>
                    <button
                      className="btn btn-primary"
                      style={{ padding: '0.4rem 0.8rem', fontSize: '0.82rem', background: 'linear-gradient(135deg, #10b981, #059669)' }}
                      onClick={() => {
                        const r = viewingReceipt;
                        setViewingReceipt(null);
                        setConfirmPayment(r);
                      }}
                    >
                      <CreditCard size={14} /> تأكيد وتجديد السكن
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={deletingReceipt}
                      style={{
                        padding: '0.4rem 0.8rem',
                        fontSize: '0.82rem',
                        background: 'rgba(239, 68, 68, 0.12)',
                        color: '#f87171',
                        borderColor: 'rgba(239, 68, 68, 0.35)',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem'
                      }}
                      onClick={() => handleDeleteReceipt(viewingReceipt)}
                    >
                      <Trash2 size={14} /> {deletingReceipt ? 'جاري الحذف...' : 'حذف الإيصال'}
                    </button>
                  </>
                )}
                <button type="button" className="btn btn-secondary" onClick={() => setViewingReceipt(null)}>إغلاق</button>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};

export default Renewals;
