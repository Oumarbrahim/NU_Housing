import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  TrendingUp, ArrowRight, Calendar, FileCheck, Search,
  Download, ExternalLink, X, Edit3, RefreshCw, Landmark,
  CheckCircle2, Archive, User, CreditCard, Clock, Trash2
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const Revenues = () => {
  const navigate = useNavigate();
  const token = localStorage.getItem('token');

  const [periods, setPeriods] = useState([]);
  const [selectedPeriodId, setSelectedPeriodId] = useState(null);
  const [selectedPeriodData, setSelectedPeriodData] = useState(null);
  const [records, setRecords] = useState([]);
  const [summary, setSummary] = useState({ total_revenue: 0, receipts_count: 0 });
  const [loadingPeriods, setLoadingPeriods] = useState(true);
  const [loadingRecords, setLoadingRecords] = useState(false);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  // Receipt preview modal
  const [viewingRecord, setViewingRecord] = useState(null);

  // Edit OCR fields modal
  const [editingRecord, setEditingRecord] = useState(null);
  const [editForm, setEditForm] = useState({
    sender_account_name: '',
    amount_paid: '',
    payment_date: '',
    reference_number: ''
  });
  const [savingEdit, setSavingEdit] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [deletingPeriod, setDeletingPeriod] = useState(false);

  const authHeaders = { Authorization: `Bearer ${token}` };

  const fetchPeriods = useCallback(async () => {
    try {
      setLoadingPeriods(true);
      setError('');
      const res = await axios.get(`${API_BASE_URL}/api/renewals/revenues/periods`, { headers: authHeaders });
      if (res.data.success) {
        const list = res.data.data || [];
        setPeriods(list);
        if (list.length > 0) {
          setSelectedPeriodId((prev) => prev || list[0].period_id);
        }
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'حدث خطأ أثناء تحميل فترات الإيرادات');
    } finally {
      setLoadingPeriods(false);
    }
  }, [token]);

  const fetchRevenuesForPeriod = useCallback(async (periodId) => {
    if (!periodId) return;
    try {
      setLoadingRecords(true);
      setError('');
      const res = await axios.get(`${API_BASE_URL}/api/renewals/revenues?period_id=${periodId}`, { headers: authHeaders });
      if (res.data.success) {
        setSelectedPeriodData(res.data.data.period);
        setSummary(res.data.data.summary || { total_revenue: 0, receipts_count: 0 });
        setRecords(res.data.data.records || []);
      }
    } catch (err) {
      console.error(err);
      setError(err.response?.data?.message || 'حدث خطأ أثناء تحميل سجل الإيرادات');
    } finally {
      setLoadingRecords(false);
    }
  }, [token]);

  useEffect(() => {
    fetchPeriods();
  }, [fetchPeriods]);

  useEffect(() => {
    if (selectedPeriodId) {
      fetchRevenuesForPeriod(selectedPeriodId);
    }
  }, [selectedPeriodId, fetchRevenuesForPeriod]);

  const handleOpenEdit = (rec) => {
    setEditingRecord(rec);
    let dateVal = '';
    if (rec.payment_date) {
      try {
        dateVal = new Date(rec.payment_date).toISOString().slice(0, 10);
      } catch {
        dateVal = '';
      }
    }
    setEditForm({
      sender_account_name: rec.sender_account_name || '',
      amount_paid: rec.amount_paid ?? '',
      payment_date: dateVal,
      reference_number: rec.reference_number || ''
    });
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!editingRecord) return;
    setSavingEdit(true);
    try {
      const res = await axios.put(
        `${API_BASE_URL}/api/renewals/revenues/${editingRecord.revenue_id}`,
        editForm,
        { headers: authHeaders }
      );
      if (res.data.success) {
        setEditingRecord(null);
        await fetchRevenuesForPeriod(selectedPeriodId);
        await fetchPeriods();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل تحديث بيانات الإيراد');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteRecord = async (rec) => {
    const confirmed = window.confirm(
      `هل أنت متأكد من حذف سجل الإيراد للطالب (${rec.student_name}) بمبلغ ${rec.amount_paid} ر.س؟\nهذا الإجراء نهائي ولا يمكن التراجع عنه.`
    );
    if (!confirmed) return;
    setDeletingId(rec.revenue_id);
    try {
      const res = await axios.delete(
        `${API_BASE_URL}/api/renewals/revenues/${rec.revenue_id}`,
        { headers: authHeaders }
      );
      if (res.data.success) {
        if (viewingRecord?.revenue_id === rec.revenue_id) setViewingRecord(null);
        await fetchRevenuesForPeriod(selectedPeriodId);
        await fetchPeriods();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل حذف سجل الإيراد');
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeletePeriodRevenues = async () => {
    if (!selectedPeriodData) return;
    const msg = selectedPeriodData.is_open
      ? `هل أنت متأكد من حذف جميع الإيرادات المسجلة في (${selectedPeriodData.semester} - ${selectedPeriodData.academic_year})؟\nسيتم مسح جميع السجلات والإيصالات المؤرشفة في هذا الفصل.`
      : `هل أنت متأكد من حذف (${selectedPeriodData.semester} - ${selectedPeriodData.academic_year}) وجميع إيراداته من الأرشيف؟`;
    if (!window.confirm(msg)) return;
    setDeletingPeriod(true);
    try {
      const res = await axios.delete(
        `${API_BASE_URL}/api/renewals/revenues/periods/${selectedPeriodData.period_id}`,
        { headers: authHeaders }
      );
      if (res.data.success) {
        alert(res.data.message || 'تم الحذف بنجاح.');
        setSelectedPeriodId(null);
        await fetchPeriods();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل حذف إيرادات الفصل');
    } finally {
      setDeletingPeriod(false);
    }
  };

  const filteredRecords = records.filter((rec) => {
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      (rec.student_name && rec.student_name.toLowerCase().includes(q)) ||
      (rec.university_id && String(rec.university_id).toLowerCase().includes(q)) ||
      (rec.sender_account_name && rec.sender_account_name.toLowerCase().includes(q)) ||
      (rec.reference_number && String(rec.reference_number).toLowerCase().includes(q))
    );
  });

  const exportToCSV = () => {
    if (filteredRecords.length === 0) return;
    const headers = [
      'اسم الطالب',
      'الرقم الجامعي',
      'اسم صاحب الحساب المرسل',
      'المبلغ (ر.س)',
      'تاريخ السداد',
      'نوع الغرفة',
      'الرقم المرجعي',
      'المشرف المعتمد'
    ];
    const rows = filteredRecords.map((r) => [
      r.student_name || '',
      r.university_id || '',
      r.sender_account_name || '',
      r.amount_paid || 0,
      r.payment_date ? new Date(r.payment_date).toLocaleDateString('ar-SA') : '',
      r.room_type || '',
      r.reference_number || '',
      r.approved_by_name || ''
    ]);
    const csvContent = '\uFEFF' + [headers, ...rows].map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    const fileLabel = selectedPeriodData ? `${selectedPeriodData.semester}_${selectedPeriodData.academic_year}` : 'revenues';
    link.download = `إيرادات_${fileLabel}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const getReceiptEndpointUrl = (revenueId) => {
    return `${API_BASE_URL}/api/renewals/revenues/${revenueId}/receipt?token=${encodeURIComponent(token || '')}`;
  };

  const totalAllTimeRevenue = periods.reduce((sum, p) => sum + parseFloat(p.total_revenue || 0), 0);

  return (
    <div className="fade-in">
      {/* Topbar */}
      <div className="topbar">
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <h1 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Landmark size={26} style={{ color: '#34d399' }} /> سجل الإيرادات وأرشيف الإيصالات
            </h1>
            <span style={{
              background: 'rgba(16, 185, 129, 0.15)',
              color: '#34d399',
              border: '1px solid rgba(16, 185, 129, 0.35)',
              borderRadius: '999px',
              padding: '0.2rem 0.7rem',
              fontSize: '0.75rem',
              fontWeight: 700
            }}>
              مدير السكن فقط
            </span>
          </div>
          <p style={{ marginTop: '0.3rem' }}>
            أرشيف إيرادات الفصول الدراسية والإيصالات المعتمدة مع القراءة الآلية لبيانات التحويل البنكي
          </p>
        </div>

        <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => { fetchPeriods(); if (selectedPeriodId) fetchRevenuesForPeriod(selectedPeriodId); }}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
          >
            <RefreshCw size={16} /> تحديث
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={exportToCSV}
            disabled={filteredRecords.length === 0}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', color: '#34d399', borderColor: 'rgba(16, 185, 129, 0.35)' }}
          >
            <Download size={16} /> تصدير Excel/CSV
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/renewals')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}
          >
            <ArrowRight size={16} /> العودة للتجديد والمدفوعات
          </button>
        </div>
      </div>

      {error && (
        <div style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.25rem', border: '1px solid rgba(239, 68, 68, 0.3)', textAlign: 'center' }}>
          {error}
        </div>
      )}

      {loadingPeriods ? (
        <div className="glass-card" style={{ textAlign: 'center', padding: '4rem' }}>
          <div className="spinner" style={{ margin: '0 auto 1rem auto' }}></div>
          <p style={{ color: 'var(--text-secondary)' }}>جاري تحميل أرشيف إيرادات الفصول الدراسية...</p>
        </div>
      ) : periods.length === 0 ? (
        <div className="glass-card slide-up" style={{ textAlign: 'center', padding: '4rem 2rem', border: '1px solid rgba(245, 158, 11, 0.3)' }}>
          <Archive size={54} color="#f59e0b" style={{ marginBottom: '1rem' }} />
          <h2 style={{ color: 'white', marginBottom: '0.75rem' }}>لا توجد فترات تجديد أو إيرادات مسجلة بعد</h2>
          <p style={{ color: 'var(--text-secondary)', maxWidth: '560px', margin: '0 auto 1.5rem' }}>
            بمجرد فتح فترة تجديد جديدة من صفحة التجديد والمدفوعات، سيُفتح هنا سجل إيرادات للفصل الدراسي تلقائياً وتُحفظ فيه جميع الإيصالات المعتمدة بشكل دائم.
          </p>
          <button className="btn btn-primary" onClick={() => navigate('/renewals')}>
            الانتقال لصفحة التجديد والمدفوعات
          </button>
        </div>
      ) : (
        <>
          {/* SEMESTERS ARCHIVE SELECTOR */}
          <div className="glass-card slide-up" style={{ marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <h3 style={{ margin: 0, fontSize: '1.05rem', display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'white' }}>
                <Calendar size={18} style={{ color: 'var(--accent-primary)' }} /> الفصول الدراسية المحفوظة ({periods.length})
              </h3>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                الإجمالي التراكمي لجميع الفصول: <strong style={{ color: '#34d399', fontSize: '0.95rem' }}>{totalAllTimeRevenue.toLocaleString('en-US')} ر.س</strong>
              </span>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: '0.85rem' }}>
              {periods.map((p) => {
                const isSelected = p.period_id === selectedPeriodId;
                return (
                  <button
                    key={p.period_id}
                    type="button"
                    onClick={() => setSelectedPeriodId(p.period_id)}
                    style={{
                      textAlign: 'right',
                      padding: '1rem 1.15rem',
                      borderRadius: '12px',
                      cursor: 'pointer',
                      background: isSelected ? 'rgba(16, 185, 129, 0.14)' : 'rgba(255, 255, 255, 0.03)',
                      border: isSelected ? '1.5px solid #10b981' : '1px solid rgba(255, 255, 255, 0.08)',
                      color: 'white',
                      transition: 'all 0.2s',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.45rem'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                        إيرادات {p.semester}
                      </span>
                      <span style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '0.15rem 0.55rem',
                        borderRadius: '999px',
                        background: p.is_open ? 'rgba(16, 185, 129, 0.2)' : 'rgba(148, 163, 184, 0.15)',
                        color: p.is_open ? '#34d399' : '#94a3b8'
                      }}>
                        {p.is_open ? '🟢 مفتوح حالياً' : '📁 محفوظ / مغلق'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      السنة الدراسية: <strong style={{ color: 'var(--text-secondary)' }}>{p.academic_year}</strong>
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.35rem', paddingTop: '0.45rem', borderTop: '1px solid rgba(255,255,255,0.06)' }}>
                      <span style={{ color: '#34d399', fontWeight: 800, fontSize: '0.95rem' }}>
                        {parseFloat(p.total_revenue || 0).toLocaleString('en-US')} ر.س
                      </span>
                      <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        {p.receipts_count || 0} إيصال معتمد
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SELECTED SEMESTER SUMMARY KPIS */}
          {selectedPeriodData && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1.25rem', marginBottom: '1.5rem' }}>
              <div className="glass-card slide-up" style={{ borderTop: '3px solid #10b981' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>إجمالي إيرادات الفصل</div>
                    <div style={{ fontSize: '1.75rem', fontWeight: 800, color: '#34d399' }}>
                      {parseFloat(summary.total_revenue || 0).toLocaleString('en-US')} ر.س
                    </div>
                  </div>
                  <div style={{ padding: '0.65rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.15)', color: '#34d399' }}>
                    <TrendingUp size={22} />
                  </div>
                </div>
              </div>

              <div className="glass-card slide-up" style={{ borderTop: '3px solid var(--accent-primary)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>عدد الإيصالات المؤرشفة</div>
                    <div style={{ fontSize: '1.75rem', fontWeight: 800, color: 'white' }}>
                      {summary.receipts_count} إيصال
                    </div>
                  </div>
                  <div style={{ padding: '0.65rem', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.15)', color: 'var(--accent-primary)' }}>
                    <FileCheck size={22} />
                  </div>
                </div>
              </div>

              <div className="glass-card slide-up" style={{ borderTop: '3px solid #a855f7' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', marginBottom: '0.4rem' }}>الفصل الدراسي المعروض</div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 700, color: 'white' }}>
                      {selectedPeriodData.semester} — {selectedPeriodData.academic_year}
                    </div>
                    <div style={{ fontSize: '0.78rem', color: selectedPeriodData.is_open ? '#34d399' : 'var(--text-muted)', marginTop: '0.25rem' }}>
                      {selectedPeriodData.is_open ? 'فترة مفتوحة ونشطة' : 'أرشيف محفوظ للفصل'}
                    </div>
                  </div>
                  <div style={{ padding: '0.65rem', borderRadius: '10px', background: 'rgba(168, 85, 247, 0.15)', color: '#c084fc' }}>
                    <Calendar size={22} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* REVENUES TABLE */}
          <div className="glass-card slide-up">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ position: 'relative', flex: '1', minWidth: '250px' }}>
                <Search size={18} style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  className="input-field"
                  placeholder="ابحث باسم الطالب، الرقم الجامعي، اسم صاحب الحساب المرسل، أو الرقم المرجعي..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  style={{ paddingRight: '2.8rem', margin: 0 }}
                />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                  تم العثور على {filteredRecords.length} سجل إيراد
                </span>
                {selectedPeriodData && (records.length > 0 || !selectedPeriodData.is_open) && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={deletingPeriod}
                    onClick={handleDeletePeriodRevenues}
                    style={{
                      padding: '0.4rem 0.85rem',
                      fontSize: '0.8rem',
                      background: 'rgba(239, 68, 68, 0.12)',
                      color: '#f87171',
                      borderColor: 'rgba(239, 68, 68, 0.35)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontWeight: 600
                    }}
                  >
                    <Trash2 size={14} /> {deletingPeriod ? 'جاري الحذف...' : (selectedPeriodData.is_open ? 'حذف إيرادات هذا الفصل' : 'حذف الفصل من الأرشيف')}
                  </button>
                )}
              </div>
            </div>

            {loadingRecords ? (
              <div style={{ textAlign: 'center', padding: '3rem' }}>
                <div className="spinner" style={{ margin: '0 auto 0.75rem auto' }}></div>
                <p style={{ color: 'var(--text-muted)' }}>جاري تحميل سجل الإيرادات...</p>
              </div>
            ) : (
              <div className="table-container" style={{ maxHeight: '600px', overflowY: 'auto' }}>
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>اسم الطالب</th>
                      <th>اسم صاحب الحساب المرسل</th>
                      <th>المبلغ المسدد</th>
                      <th>تاريخ السداد</th>
                      <th className="hide-mobile">نوع الغرفة</th>
                      <th className="hide-mobile">المشرف المعتمد</th>
                      <th>الإيصال</th>
                      <th>الإجراءات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRecords.length === 0 ? (
                      <tr>
                        <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                          لا توجد إيرادات معتمدة مسجلة في هذا الفصل حتى الآن.
                        </td>
                      </tr>
                    ) : (
                      filteredRecords.map((rec) => (
                        <tr key={rec.revenue_id}>
                          <td>
                            <div style={{ fontWeight: 700, color: 'white' }}>{rec.student_name}</div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                              {rec.university_id || rec.national_id || '—'}
                            </div>
                          </td>
                          <td>
                            <div style={{ fontWeight: 600, color: '#93c5fd', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                              <User size={14} /> {rec.sender_account_name || 'غير محدد'}
                            </div>
                            {rec.reference_number && (
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                                مرجع: {rec.reference_number}
                              </div>
                            )}
                          </td>
                          <td style={{ fontWeight: 800, color: '#34d399' }}>
                            {parseFloat(rec.amount_paid || 0).toLocaleString('en-US')} ر.س
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: '0.85rem' }}>
                              <Clock size={13} style={{ color: 'var(--text-muted)' }} />
                              {rec.payment_date ? new Date(rec.payment_date).toLocaleDateString('ar-SA') : '—'}
                            </div>
                          </td>
                          <td className="hide-mobile">{rec.room_type || '—'}</td>
                          <td className="hide-mobile" style={{ fontSize: '0.84rem', color: 'var(--text-secondary)' }}>
                            {rec.approved_by_name || '—'}
                          </td>
                          <td>
                            {rec.has_receipt ? (
                              <button
                                type="button"
                                className="btn btn-secondary"
                                style={{
                                  padding: '0.3rem 0.65rem',
                                  fontSize: '0.78rem',
                                  background: 'rgba(16, 185, 129, 0.12)',
                                  color: '#34d399',
                                  border: '1px solid rgba(16, 185, 129, 0.3)',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.3rem',
                                  fontWeight: 600
                                }}
                                onClick={() => setViewingRecord(rec)}
                              >
                                <FileCheck size={14} /> عرض الإيصال
                              </button>
                            ) : (
                              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>دفع يدوي</span>
                            )}
                          </td>
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                              <button
                                type="button"
                                style={{
                                  background: 'rgba(59, 130, 246, 0.12)',
                                  border: '1px solid rgba(59, 130, 246, 0.3)',
                                  color: '#60a5fa',
                                  cursor: 'pointer',
                                  borderRadius: '6px',
                                  padding: '0.3rem 0.55rem',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                  fontSize: '0.76rem',
                                  fontWeight: 600
                                }}
                                onClick={() => handleOpenEdit(rec)}
                                title="تعديل بيانات الإيصال المقروءة"
                              >
                                <Edit3 size={13} /> تعديل
                              </button>
                              <button
                                type="button"
                                disabled={deletingId === rec.revenue_id}
                                style={{
                                  background: 'rgba(239, 68, 68, 0.12)',
                                  border: '1px solid rgba(239, 68, 68, 0.35)',
                                  color: '#f87171',
                                  cursor: 'pointer',
                                  borderRadius: '6px',
                                  padding: '0.3rem 0.55rem',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                  fontSize: '0.76rem',
                                  fontWeight: 600
                                }}
                                onClick={() => handleDeleteRecord(rec)}
                                title="حذف سجل الإيراد"
                              >
                                <Trash2 size={13} /> {deletingId === rec.revenue_id ? '...' : 'حذف'}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* VIEW ARCHIVED RECEIPT MODAL */}
      {viewingRecord && (
        <div
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)', padding: '1rem' }}
          onClick={() => setViewingRecord(null)}
        >
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '800px', maxHeight: '92vh', display: 'flex', flexDirection: 'column', border: '1px solid rgba(16, 185, 129, 0.45)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '0.75rem' }}>
              <div>
                <h3 style={{ margin: 0, color: 'white', fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <CheckCircle2 size={20} style={{ color: '#34d399' }} /> إيصال سداد معتمد — {viewingRecord.student_name}
                </h3>
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
                  صاحب الحساب المرسل: <strong style={{ color: '#93c5fd' }}>{viewingRecord.sender_account_name}</strong> | المبلغ: <strong style={{ color: '#34d399' }}>{viewingRecord.amount_paid} ر.س</strong> | تاريخ السداد: <strong style={{ color: 'white' }}>{viewingRecord.payment_date ? new Date(viewingRecord.payment_date).toLocaleDateString('ar-SA') : '—'}</strong>
                </div>
              </div>
              <button onClick={() => setViewingRecord(null)} style={{ background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}>
                <X size={20} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#0a0d14', borderRadius: '8px', padding: '1rem', minHeight: '400px' }}>
              {viewingRecord.receipt_url && viewingRecord.receipt_url.toLowerCase().includes('.pdf') ? (
                <iframe
                  src={getReceiptEndpointUrl(viewingRecord.revenue_id)}
                  title="معاينة الإيصال المؤرشف"
                  style={{ width: '100%', height: '540px', border: 'none', borderRadius: '6px', background: '#fff' }}
                />
              ) : (
                <img
                  src={getReceiptEndpointUrl(viewingRecord.revenue_id)}
                  alt="إيصال السداد المؤرشف"
                  style={{ maxWidth: '100%', maxHeight: '540px', objectFit: 'contain', borderRadius: '6px' }}
                />
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color)', flexWrap: 'wrap', gap: '0.5rem' }}>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                اعتمده المشرف: {viewingRecord.approved_by_name || '—'} ({viewingRecord.approved_at ? new Date(viewingRecord.approved_at).toLocaleString('ar-SA') : ''})
              </span>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <a
                  href={getReceiptEndpointUrl(viewingRecord.revenue_id)}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary"
                  style={{ padding: '0.4rem 0.85rem', fontSize: '0.82rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <ExternalLink size={14} /> فتح بنافذة جديدة
                </a>
                <a
                  href={getReceiptEndpointUrl(viewingRecord.revenue_id)}
                  download={`receipt_${viewingRecord.university_id || viewingRecord.revenue_id}`}
                  className="btn btn-primary"
                  style={{ padding: '0.4rem 0.85rem', fontSize: '0.82rem', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                >
                  <Download size={14} /> تحميل الإيصال
                </a>
                <button type="button" className="btn btn-secondary" onClick={() => setViewingRecord(null)}>إغلاق</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* EDIT REVENUE RECORD MODAL */}
      {editingRecord && (
        <div
          style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)', padding: '1rem' }}
          onClick={() => setEditingRecord(null)}
        >
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '460px', border: '1px solid var(--accent-primary)' }} onClick={(e) => e.stopPropagation()}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '1.25rem', color: '#60a5fa' }}>
              <CreditCard size={24} />
              <h2 style={{ margin: 0, color: 'white', fontSize: '1.15rem' }}>تعديل بيانات الإيصال — {editingRecord.student_name}</h2>
            </div>

            <form onSubmit={handleSaveEdit}>
              <div className="input-group">
                <label className="input-label">اسم صاحب الحساب المرسل</label>
                <input
                  type="text"
                  className="input-field"
                  value={editForm.sender_account_name}
                  onChange={(e) => setEditForm({ ...editForm, sender_account_name: e.target.value })}
                  required
                />
              </div>

              <div className="input-group">
                <label className="input-label">المبلغ المسدد (ر.س)</label>
                <input
                  type="number"
                  className="input-field"
                  min="0"
                  step="0.01"
                  value={editForm.amount_paid}
                  onChange={(e) => setEditForm({ ...editForm, amount_paid: e.target.value })}
                  required
                />
              </div>

              <div className="input-group">
                <label className="input-label">تاريخ السداد</label>
                <input
                  type="date"
                  className="input-field"
                  value={editForm.payment_date}
                  onChange={(e) => setEditForm({ ...editForm, payment_date: e.target.value })}
                />
              </div>

              <div className="input-group">
                <label className="input-label">الرقم المرجعي (اختياري)</label>
                <input
                  type="text"
                  className="input-field"
                  value={editForm.reference_number}
                  onChange={(e) => setEditForm({ ...editForm, reference_number: e.target.value })}
                />
              </div>

              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1.5rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={savingEdit}>
                  {savingEdit ? 'جاري الحفظ...' : 'حفظ التعديلات'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setEditingRecord(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Revenues;
