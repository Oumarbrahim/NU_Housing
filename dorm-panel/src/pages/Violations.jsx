import { useState, useEffect, useCallback } from 'react';
import { useLocation } from 'react-router-dom';
import axios from 'axios';
import { 
  AlertTriangle, Search, FileText, CheckCircle2, 
  Clock, ShieldAlert, PlusCircle, Check, X, Shield,
  Edit3, Trash2, Share2
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const STANDARD_VIOLATIONS = [
  'التدخين داخل السكن',
  'تكسير الاثاث',
  'رفع صوت المذياع او التلفاز',
  'مخالفة شروط النظافة العامة',
  'تكرار التأخير على موعد الدخول الى السكن',
  'استقبال زوار داخل الغرفة',
  'تسليم مفتاح الغرفة لشخص اخر',
  'الطبخ داخل السكن',
  'الانقطاع عن السكن لمدة اربع عشر',
  'اللبس المخالف للعادات والتقاليد الاسلامية'
];

const Violations = () => {
  const [violations, setViolations] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  
  // Search & Filter
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');

  // Intake Form State (Violation)
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [selectedStudent, setSelectedStudent] = useState(null);
  const [studentSearchInput, setStudentSearchInput] = useState('');
  const [showStudentSuggestions, setShowStudentSuggestions] = useState(false);
  const [violationDetails, setViolationDetails] = useState('');
  const [violationTime, setViolationTime] = useState(new Date().toISOString().substring(0, 16));
  const [submitting, setSubmitting] = useState(false);

  // Incident Report Form State (محضر واقعة)
  const [showIncidentForm, setShowIncidentForm] = useState(false);
  const [incidentStudent, setIncidentStudent] = useState(null);
  const [incidentStudentInput, setIncidentStudentInput] = useState('');
  const [showIncidentSuggestions, setShowIncidentSuggestions] = useState(false);
  const [incidentLocation, setIncidentLocation] = useState('');
  const [incidentDetails, setIncidentDetails] = useState('');
  const [incidentTime, setIncidentTime] = useState(new Date().toISOString().substring(0, 16));
  const [submittingIncident, setSubmittingIncident] = useState(false);

  // Review status modal state
  const [reviewItem, setReviewItem] = useState(null);
  const [reviewing, setReviewing] = useState(false);

  // Edit Form State
  const [showEditForm, setShowEditForm] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [editDetails, setEditDetails] = useState('');
  const [editTime, setEditTime] = useState('');
  const [updating, setUpdating] = useState(false);

  const role = localStorage.getItem('role');
  const location = useLocation();

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      // 1. Fetch violations list
      const vioRes = await axios.get(`${API_BASE_URL}/api/violations`, { headers });
      if (vioRes.data.success) {
        setViolations(vioRes.data.data);
      }

      // 2. Fetch students list for autocomplete lookup (limited to 500 active)
      const stuRes = await axios.get(`${API_BASE_URL}/api/students?limit=500&is_active=true`, { headers });
      if (stuRes.data.success) {
        setStudents(stuRes.data.data);
      }

    } catch (err) {
      console.error(err);
      setError('حدث خطأ أثناء تحميل سجلات المخالفات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    if (location.state?.preselectedStudent) {
      const s = location.state.preselectedStudent;
      setSelectedStudent(s);
      setStudentSearchInput(`${s.full_name} (${s.university_id || '—'})`);
      setShowCreateForm(true);
    }
  }, [location.state]);

  // Handle autocomplete student click
  const selectStudent = (student) => {
    setSelectedStudent(student);
    setStudentSearchInput(`${student.full_name} (${student.university_id || '—'})`);
    setShowStudentSuggestions(false);
  };

  const selectIncidentStudent = (student) => {
    setIncidentStudent(student);
    setIncidentStudentInput(`${student.full_name} (${student.university_id || '—'})`);
    if (!incidentLocation) {
      setIncidentLocation(
        `مبنى ${student.building_id || '—'} / شقة ${student.apartment_number || '—'} / غرفة ${student.room_number || '—'}`
      );
    }
    setShowIncidentSuggestions(false);
  };

  // Submit Violation handler
  const handleCreateViolation = async (e) => {
    e.preventDefault();
    if (!selectedStudent || !violationDetails) return;
    setSubmitting(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/violations`,
        { 
          studentId: selectedStudent.student_id, 
          violationDetails, 
          violationTime,
          recordType: 'violation'
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setShowCreateForm(false);
        setSelectedStudent(null);
        setStudentSearchInput('');
        setViolationDetails('');
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'حدث خطأ أثناء تسجيل المخالفة');
    } finally {
      setSubmitting(false);
    }
  };

  // Submit Incident Report handler (محضر واقعة)
  const handleCreateIncidentReport = async (e) => {
    e.preventDefault();
    if (!incidentDetails) return;
    setSubmittingIncident(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/violations`,
        {
          studentId: incidentStudent ? incidentStudent.student_id : null,
          violationDetails: incidentDetails,
          violationTime: incidentTime,
          recordType: 'incident',
          incidentLocation: incidentLocation || ''
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setShowIncidentForm(false);
        setIncidentStudent(null);
        setIncidentStudentInput('');
        setIncidentLocation('');
        setIncidentDetails('');
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'حدث خطأ أثناء إضافة محضر الواقعة');
    } finally {
      setSubmittingIncident(false);
    }
  };

  // Mutate Violation Status handler
  const handleReviewViolation = async (newStatus) => {
    if (!reviewItem) return;
    setReviewing(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.put(
        `${API_BASE_URL}/api/violations/${reviewItem.violation_id}/review`,
        { status: newStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setReviewItem(null);
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل تعديل حالة البلاغ');
    } finally {
      setReviewing(false);
    }
  };

  // Share Violation PDF link helper
  const handleShareViolation = (item) => {
    if (!item || !item.pdf_report_path) return;
    const shareUrl = `${API_BASE_URL}${item.pdf_report_path}`;
    if (navigator.share) {
      navigator.share({
        title: `محضر مخالفة رقم ${item.transaction_number}`,
        text: `معاينة المحضر السلوكي والانضباطي للطالب: ${item.student_name}`,
        url: shareUrl
      }).catch(err => console.error(err));
    } else {
      navigator.clipboard.writeText(shareUrl);
      alert('📋 تم نسخ رابط المستند إلى الحافظة بنجاح لمشاركته!');
    }
  };

  // Edit form trigger
  const startEdit = (item) => {
    setEditItem(item);
    setEditDetails(item.violation_details);
    setEditTime(new Date(item.violation_time).toISOString().substring(0, 16));
    setShowEditForm(true);
  };

  // Update Violation Handler
  const handleUpdateViolation = async (e) => {
    e.preventDefault();
    if (!editItem || !editDetails) return;
    setUpdating(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.put(
        `${API_BASE_URL}/api/violations/${editItem.violation_id}`,
        { 
          violationDetails: editDetails, 
          violationTime: editTime 
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setShowEditForm(false);
        setEditItem(null);
        setEditDetails('');
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'حدث خطأ أثناء تعديل المخالفة');
    } finally {
      setUpdating(false);
    }
  };

  // Delete Violation Handler
  const handleDeleteViolation = async (violationId, transactionNumber) => {
    if (!window.confirm(`⚠️ هل أنت متأكد من حذف المخالفة رقم "${transactionNumber}" نهائياً؟ لا يمكن التراجع عن هذا الإجراء.`)) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.delete(
        `${API_BASE_URL}/api/violations/${violationId}`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        fetchData();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل حذف المخالفة');
    }
  };

  // Suggestions search logic
  const filteredSuggestions = students.filter(s => {
    if (!studentSearchInput || selectedStudent) return false;
    return s.full_name.toLowerCase().includes(studentSearchInput.toLowerCase()) ||
           (s.university_id && s.university_id.includes(studentSearchInput));
  });

  const filteredIncidentSuggestions = students.filter(s => {
    if (!incidentStudentInput || incidentStudent) return false;
    return s.full_name.toLowerCase().includes(incidentStudentInput.toLowerCase()) ||
           (s.university_id && s.university_id.includes(incidentStudentInput));
  });

  // Table filtering
  const filteredViolations = violations.filter(v => {
    const studentNameStr = (v.student_name || '').toLowerCase();
    const incidentTitleStr = (v.incident_title || '').toLowerCase();
    const txStr = (v.transaction_number || '').toLowerCase();
    const q = searchTerm.toLowerCase();

    const matchesSearch = 
      studentNameStr.includes(q) || 
      incidentTitleStr.includes(q) ||
      (v.university_id && v.university_id.includes(searchTerm)) ||
      txStr.includes(q);
    
    const matchesStatus = statusFilter === 'All' || v.status === statusFilter;
    
    return matchesSearch && matchesStatus;
  });

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
        <div className="spinner"></div>
      </div>
    );
  }

  // Stats Counters
  const submittedCount = violations.filter(v => v.status === 'Submitted').length;
  const reviewedCount = violations.filter(v => v.status === 'Reviewed').length;
  const closedCount = violations.filter(v => v.status === 'Closed').length;

  return (
    <div className="fade-in">
      
      {/* Topbar */}
      <div className="topbar">
        <div>
          <h1>مركز إدارة المخالفات الانضباطية</h1>
          <p>تسجيل وإثبات التجاوزات السلوكية للطلاب ومحاضر الوقائع وتوليد التقارير الرسمية</p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => setShowCreateForm(true)}>
            <PlusCircle size={18} /> تسجيل مخالفة مسلكية
          </button>
          <button
            className="btn btn-primary"
            onClick={() => setShowIncidentForm(true)}
            style={{
              background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
              borderColor: 'rgba(245, 158, 11, 0.5)',
              color: '#ffffff',
              boxShadow: '0 4px 14px rgba(245, 158, 11, 0.25)'
            }}
          >
            <FileText size={18} /> إضافة محضر واقعة
          </button>
        </div>
      </div>

      {error && (
        <div style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.5rem', border: '1px solid rgba(239, 68, 68, 0.3)', textAlign: 'center' }}>
          {error}
        </div>
      )}

      {/* KPI STATS TILES */}
      <div className="violations-kpi-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
        <div className="glass-card slide-up" style={{ borderTop: '3px solid var(--accent-danger)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.5rem' }}>مخالفات قيد الدراسة</h3>
              <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'white' }}>{submittedCount} بلاغ</span>
            </div>
            <div className="kpi-icon" style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', background: 'rgba(239, 68, 68, 0.15)', color: 'var(--accent-danger)' }}>
              <ShieldAlert size={20} />
            </div>
          </div>
        </div>

        <div className="glass-card slide-up" style={{ borderTop: '3px solid #3b82f6' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.5rem' }}>تمت مراجعتها واعتمادها</h3>
              <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'white' }}>{reviewedCount} بلاغ</span>
            </div>
            <div className="kpi-icon" style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6' }}>
              <Clock size={20} />
            </div>
          </div>
        </div>

        <div className="glass-card slide-up" style={{ borderTop: '3px solid #10b981' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.5rem' }}>مخالفات مغلقة ومسواة</h3>
              <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'white' }}>{closedCount} بلاغ</span>
            </div>
            <div className="kpi-icon" style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
              <CheckCircle2 size={20} />
            </div>
          </div>
        </div>
      </div>

      {/* SEARCH AND DATA TABLE */}
      <div className="glass-card slide-up" style={{ padding: '1.5rem' }}>
        
        {/* Filters */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '1rem', flex: 1, minWidth: '280px' }}>
            
            {/* Search Input */}
            <div className="input-group" style={{ margin: 0, flex: 1, position: 'relative' }}>
              <input 
                type="text" 
                className="input-field" 
                placeholder="ابحث برقم المعاملة، اسم الطالب أو رقمه الجامعي..."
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
              <option value="Submitted">Submitted (قيد الدراسة)</option>
              <option value="Reviewed">Reviewed (تمت مراجعتها)</option>
              <option value="Closed">Closed (مغلقة ومسواة)</option>
            </select>
          </div>

          <div style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
            تم العثور على <strong>{filteredViolations.length}</strong> معاملة سلوكية
          </div>
        </div>

        {/* Violations Table */}
        <div className="table-container fade-in" style={{ maxHeight: '600px', overflowY: 'auto' }}>
          <table className="data-table">
            <thead>
              <tr>
                <th className="hide-mobile">رقم المعاملة</th>
                <th>اسم الطالب</th>
                <th className="hide-mobile">الموقع التسكيني</th>
                <th className="hide-mobile">تاريخ التجاوز</th>
                <th>الحالة</th>
                <th className="hide-mobile">المبلغ للمخالفة</th>
                <th>الإجراءات</th>
              </tr>
            </thead>
            <tbody>
              {filteredViolations.length === 0 ? (
                <tr>
                  <td colSpan="7" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                    لا توجد أي معاملات مسلكية مطابقة للمواصفات حالياً.
                  </td>
                </tr>
              ) : (
                filteredViolations.map(v => {
                  const isIncident = v.record_type === 'incident' || (v.transaction_number && v.transaction_number.startsWith('INC-'));
                  return (
                  <tr key={v.violation_id}>
                    <td className="hide-mobile" style={{ fontWeight: 'bold', color: 'white', fontFamily: 'monospace' }}>
                      <div>{v.transaction_number}</div>
                      <span style={{
                        display: 'inline-block',
                        marginTop: '3px',
                        fontSize: '0.7rem',
                        padding: '1px 7px',
                        borderRadius: '6px',
                        fontFamily: "'Tajawal', sans-serif",
                        background: isIncident ? 'rgba(245, 158, 11, 0.15)' : 'rgba(239, 68, 68, 0.12)',
                        color: isIncident ? '#fbbf24' : '#f87171',
                        border: isIncident ? '1px solid rgba(245, 158, 11, 0.35)' : '1px solid rgba(239, 68, 68, 0.25)'
                      }}>
                        {isIncident ? '📋 محضر واقعة' : '⚠️ مخالفة سلوكية'}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 'bold', color: 'var(--text-primary)' }}>
                        {v.student_name}
                      </div>
                      {v.university_id ? (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>رقم جامعي: {v.university_id}</div>
                      ) : isIncident && v.incident_title ? (
                        <div style={{ fontSize: '0.75rem', color: '#fbbf24' }}>محضر واقعة رسمي</div>
                      ) : (
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>—</div>
                      )}
                      <div className="hide-desktop" style={{ fontSize: '0.72rem', color: 'rgba(255,255,255,0.45)', marginTop: '3px' }}>
                        <span style={{ fontFamily: 'monospace' }}>#{v.transaction_number}</span>
                        <span> • {isIncident ? 'محضر واقعة' : 'مخالفة'}</span>
                        {v.building_number ? ` • مبنى ${v.building_number}` : v.incident_location ? ` • ${v.incident_location}` : ''}
                        {v.room_number ? ` (غ ${v.room_number})` : ''}
                        <span> • {new Date(v.violation_time).toLocaleDateString('ar-SA')}</span>
                      </div>
                    </td>
                    <td className="hide-mobile" style={{ fontSize: '0.85rem' }}>
                      {v.building_number || v.room_number
                        ? `مبنى ${v.building_number || '—'} / شقة ${v.apartment_number || '—'} / غرفة ${v.room_number || '—'}`
                        : (v.incident_location || 'السكن الطلابي العام')}
                    </td>
                    <td className="hide-mobile" style={{ fontSize: '0.8rem' }}>
                      {new Date(v.violation_time).toLocaleDateString('ar-SA')}
                    </td>
                    <td>
                      {v.status === 'Submitted' && (
                        <span className="status-badge" style={{ background: 'rgba(239, 68, 68, 0.1)', color: 'var(--accent-danger)', border: '1px solid rgba(239, 68, 68, 0.2)' }}>Submitted</span>
                      )}
                      {v.status === 'Reviewed' && (
                        <span className="status-badge" style={{ background: 'rgba(59, 130, 246, 0.1)', color: '#3b82f6', border: '1px solid rgba(59, 130, 246, 0.2)' }}>Reviewed</span>
                      )}
                      {v.status === 'Closed' && (
                        <span className="status-badge status-active">Closed</span>
                      )}
                    </td>
                    <td className="hide-mobile" style={{ fontSize: '0.85rem' }}>
                      {v.reporter_name || 'مشرف السكن'}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center', flexWrap: 'wrap' }}>
                        {v.pdf_report_path && (
                          <a 
                            href={`${API_BASE_URL}${v.pdf_report_path}`} 
                            target="_blank" 
                            rel="noopener noreferrer" 
                            className="btn btn-secondary"
                            title="طباعة التقرير"
                            style={{ padding: '0.35rem 0.55rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem' }}
                          >
                            <FileText size={14} /> <span className="hide-mobile">طباعة</span>
                          </a>
                        )}
                        {v.status !== 'Closed' && (
                          <button 
                            className="btn btn-secondary"
                            title="تعديل المخالفة"
                            style={{ padding: '0.35rem 0.55rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem', color: 'var(--accent-primary)', borderColor: 'var(--accent-primary)' }}
                            onClick={() => startEdit(v)}
                          >
                            <Edit3 size={14} /> <span className="hide-mobile">تعديل</span>
                          </button>
                        )}
                        {['Dorm_Manager', 'General_Supervisor'].includes(role) && v.status !== 'Closed' && (
                          <button 
                            className="btn btn-primary"
                            title="مراجعة واعتماد"
                            style={{ padding: '0.35rem 0.55rem', fontSize: '0.75rem', background: '#3b82f6', display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}
                            onClick={() => setReviewItem(v)}
                          >
                            <CheckCircle2 size={14} /> <span className="hide-mobile">مراجعة</span>
                          </button>
                        )}
                        {['Dorm_Manager', 'General_Supervisor'].includes(role) && (
                          <button 
                            className="btn btn-secondary"
                            title="حذف المخالفة"
                            style={{ padding: '0.35rem 0.55rem', display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.75rem', color: 'var(--accent-danger)', borderColor: 'var(--accent-danger)' }}
                            onClick={() => handleDeleteViolation(v.violation_id, v.transaction_number)}
                          >
                            <Trash2 size={14} /> <span className="hide-mobile">حذف</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

      </div>

      {/* CREATE INCIDENT REPORT MODAL (إضافة محضر واقعة) */}
      {showIncidentForm && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)', padding: '1rem', overflowY: 'auto' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '580px', border: '1px solid #f59e0b', maxHeight: '92vh', overflowY: 'auto' }}>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', marginBottom: '1.25rem', color: '#fbbf24' }}>
              <FileText size={28} />
              <div>
                <h2 style={{ margin: 0, color: '#fbbf24', fontSize: '1.3rem' }}>إضافة محضر واقعة رسمي</h2>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)' }}>توثيق واقعة إدارية أو ميدانية في السكن وإصدار محضر PDF رسمي</span>
              </div>
            </div>

            <form onSubmit={handleCreateIncidentReport}>
              {/* Optional Student Lookup */}
              <div className="input-group" style={{ position: 'relative' }}>
                <label className="input-label">الطالب المعني بالواقعة (اختياري - إن وجد)</label>
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="ابحث باسم الطالب أو رقمه الجامعي (أو اتركه فارغاً للوقائع العامة)..."
                  value={incidentStudentInput}
                  onChange={e => {
                    setIncidentStudentInput(e.target.value);
                    setIncidentStudent(null);
                    setShowIncidentSuggestions(true);
                  }}
                />
                
                {showIncidentSuggestions && filteredIncidentSuggestions.length > 0 && (
                  <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#162032', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', zIndex: 10, maxHeight: '180px', overflowY: 'auto', boxShadow: 'var(--shadow-glow)' }}>
                    {filteredIncidentSuggestions.map(s => (
                      <div 
                        key={s.student_id}
                        style={{ padding: '0.75rem 1rem', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.05)', color: 'white', fontSize: '0.9rem' }}
                        onClick={() => selectIncidentStudent(s)}
                      >
                        <strong>{s.full_name}</strong> - الرقم الجامعي: {s.university_id || '—'}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Location and Date/Time */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '1rem' }}>
                <div className="input-group">
                  <label className="input-label">اسم المقر ورقمه (المبنى / الغرفة / المرفق)</label>
                  <input 
                    type="text" 
                    className="input-field" 
                    placeholder="مثال: مبنى 2 - غرفة 105 / البوابة الرئيسية..."
                    value={incidentLocation}
                    onChange={e => setIncidentLocation(e.target.value)}
                    required
                  />
                </div>

                <div className="input-group">
                  <label className="input-label">اليوم / التاريخ والوقت</label>
                  <input 
                    type="datetime-local" 
                    className="input-field"
                    value={incidentTime}
                    onChange={e => setIncidentTime(e.target.value)}
                    onClick={(e) => e.target.showPicker && e.target.showPicker()}
                    style={{ cursor: 'pointer' }}
                    required
                  />
                </div>
              </div>

              {/* Incident Details */}
              <div className="input-group">
                <label className="input-label">تفاصيل الواقعة</label>
                <textarea 
                  className="input-field" 
                  style={{ minHeight: '140px', resize: 'vertical', padding: '0.8rem' }}
                  placeholder="اكتب تفاصيل الواقعة كاملة لتوثيقها في محضر الواقعة الرسمي..."
                  value={incidentDetails}
                  onChange={e => setIncidentDetails(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem' }}>
                <button 
                  type="submit" 
                  className="btn btn-primary" 
                  style={{ flex: 1, background: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)', borderColor: '#f59e0b' }} 
                  disabled={submittingIncident || !incidentDetails}
                >
                  {submittingIncident ? 'جاري التوثيق وتوليد المحضر...' : 'حفظ وإصدار محضر الواقعة (PDF)'}
                </button>
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  onClick={() => {
                    setShowIncidentForm(false);
                    setIncidentStudent(null);
                    setIncidentStudentInput('');
                    setIncidentLocation('');
                    setIncidentDetails('');
                  }}
                >
                  إلغاء
                </button>
              </div>
            </form>
            
          </div>
        </div>
      )}

      {/* CREATE INTAKE FORM MODAL */}
      {showCreateForm && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '550px', border: '1px solid var(--accent-danger)' }}>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', color: 'var(--accent-danger)' }}>
              <AlertTriangle size={30} />
              <h2 style={{ margin: 0, color: 'var(--accent-danger)' }}>تسجيل محضر مخالفة مسلكية رسمي</h2>
            </div>

            <form onSubmit={handleCreateViolation}>
              {/* Autocomplete Student lookup */}
              <div className="input-group" style={{ position: 'relative' }}>
                <label className="input-label">البحث عن الطالب (اسم أو رقم جامعي)</label>
                <input 
                  type="text" 
                  className="input-field" 
                  placeholder="ابدأ في كتابة اسم الطالب أو رقمه الجامعي..."
                  value={studentSearchInput}
                  onChange={e => {
                    setStudentSearchInput(e.target.value);
                    setSelectedStudent(null);
                    setShowStudentSuggestions(true);
                  }}
                  required
                />
                
                {/* Autocomplete suggestions box */}
                {showStudentSuggestions && filteredSuggestions.length > 0 && (
                  <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, background: '#162032', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', zIndex: 10, maxHeight: '200px', overflowY: 'auto', boxShadow: 'var(--shadow-glow)' }}>
                    {filteredSuggestions.map(s => (
                      <div 
                        key={s.student_id}
                        style={{ padding: '0.8rem 1rem', cursor: 'pointer', borderBottom: '1px solid rgba(255,255,255,0.05)', color: 'white', fontSize: '0.9rem' }}
                        onClick={() => selectStudent(s)}
                      >
                        <strong>{s.full_name}</strong> - الرقم الجامعي: {s.university_id || '—'}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Housing vectors autofilled */}
              {selectedStudent && (
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.5rem', fontSize: '0.85rem' }}>
                  <h4 style={{ color: 'var(--accent-primary)', margin: '0 0 0.5rem 0' }}>📍 موقع السكن المستخرج تلقائياً:</h4>
                  <div className="grid-3" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem', color: 'white' }}>
                    <div>🏢 <strong>المبنى:</strong> مبنى رقم {selectedStudent.building_id || '—'}</div>
                    <div>🚪 <strong>الشقة:</strong> شقة {selectedStudent.apartment_number || '—'}</div>
                    <div>🔑 <strong>الغرفة:</strong> غرفة {selectedStudent.room_number || '—'}</div>
                  </div>
                </div>
              )}

              {/* Date and time picker */}
              <div className="input-group">
                <label className="input-label">تاريخ ووقت حدوث المخالفة</label>
                <input 
                  type="datetime-local" 
                  className="input-field"
                  value={violationTime}
                  onChange={e => setViolationTime(e.target.value)}
                  onClick={(e) => e.target.showPicker && e.target.showPicker()}
                  style={{ cursor: 'pointer' }}
                  required
                />
              </div>

              {/* Standard Violation Dropdown */}
              <div className="input-group">
                <label className="input-label">نوع المخالفة</label>
                <select 
                  className="input-field"
                  onChange={e => {
                    const val = e.target.value;
                    if (val !== "other" && val !== "") {
                      setViolationDetails(val);
                    }
                  }}
                  defaultValue=""
                >
                  <option value="" disabled>-- اختر نوع المخالفة القياسية لتعبئة التفاصيل --</option>
                  {STANDARD_VIOLATIONS.map((v, i) => (
                    <option key={i} value={v}>{i + 1}. {v}</option>
                  ))}
                  <option value="other">أخرى (كتابة تفاصيل مخصصة)</option>
                </select>
              </div>

              {/* Details textarea */}
              <div className="input-group">
                <label className="input-label">تفاصيل وجوهر المخالفة المسلكية</label>
                <textarea 
                  className="input-field" 
                  style={{ minHeight: '120px', resize: 'vertical', padding: '0.8rem' }}
                  placeholder="اكتب تفاصيل وجوهر ما حدث بدقة لتوثيقه بالمستند الرسمي..."
                  value={violationDetails}
                  onChange={e => setViolationDetails(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
                <button 
                  type="submit" 
                  className="btn btn-primary" 
                  style={{ flex: 1, background: 'var(--accent-danger)' }} 
                  disabled={submitting || !selectedStudent}
                >
                  {submitting ? 'جاري التوثيق والتوليد...' : 'نعم، إثبات وتوليد المحضر'}
                </button>
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  onClick={() => {
                    setShowCreateForm(false);
                    setSelectedStudent(null);
                    setStudentSearchInput('');
                    setViolationDetails('');
                  }}
                >
                  إلغاء
                </button>
              </div>
            </form>
            
          </div>
        </div>
      )}

      {/* REVIEW STATUS MODAL */}
      {reviewItem && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '90%', maxWidth: reviewItem.pdf_report_path ? '900px' : '450px', maxHeight: '90vh', overflowY: 'auto', border: '1px solid #3b82f6', display: 'flex', flexDirection: 'column' }}>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', color: '#3b82f6' }}>
              <Shield size={30} />
              <h2 style={{ margin: 0, color: '#3b82f6' }}>مراجعة وتعديل حالة المعاملة</h2>
            </div>

            <div style={{ display: 'flex', flexDirection: reviewItem.pdf_report_path ? 'row-reverse' : 'column', gap: '1.5rem', flexWrap: 'wrap' }}>
              {/* PDF Preview Frame */}
              {reviewItem.pdf_report_path && (
                <div style={{ flex: '1 1 450px', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>📄 مستند إثبات المخالفة الرسمي:</span>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                      <a 
                        href={`${API_BASE_URL}${reviewItem.pdf_report_path}`} 
                        target="_blank" 
                        rel="noopener noreferrer" 
                        className="btn btn-secondary"
                        style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                      >
                        <FileText size={14} /> فتح لـ (طباعة/تنزيل)
                      </a>
                      <button 
                        type="button" 
                        className="btn btn-secondary"
                        style={{ padding: '0.3rem 0.6rem', fontSize: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                        onClick={() => handleShareViolation(reviewItem)}
                      >
                        <Share2 size={14} /> مشاركة المستند
                      </button>
                    </div>
                  </div>
                  <iframe 
                    src={`${API_BASE_URL}${reviewItem.pdf_report_path}#toolbar=1`} 
                    style={{ width: '100%', height: '400px', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-sm)', background: '#1e293b' }}
                    title="PDF Preview"
                  />
                </div>
              )}

              {/* Review Actions Panel */}
              <div style={{ flex: '1 1 300px', display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', lineHeight: '1.6' }}>
                  بصفتك **مدير السكن**، يرجى تحديد الإجراء الإداري للمخالفة رقم <strong>{reviewItem.transaction_number}</strong> الخاصة بالطالب <strong>{reviewItem.student_name}</strong>.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  <button 
                    className="btn btn-primary"
                    style={{ background: '#3b82f6', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
                    disabled={reviewing}
                    onClick={() => handleReviewViolation('Reviewed')}
                  >
                    <Check size={18} /> نقل الحالة إلى Reviewed (تمت المراجعة والاعتماد)
                  </button>
                  
                  <button 
                    className="btn btn-primary"
                    style={{ background: '#10b981', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}
                    disabled={reviewing}
                    onClick={() => handleReviewViolation('Closed')}
                  >
                    <CheckCircle2 size={18} /> نقل الحالة إلى Closed (إغلاق وتسوية المخالفة)
                  </button>

                  <button 
                    type="button" 
                    className="btn btn-secondary" 
                    onClick={() => setReviewItem(null)}
                  >
                    <X size={18} /> إلغاء
                  </button>
                </div>
              </div>
            </div>
            
          </div>
        </div>
      )}

      {/* EDIT INTAKE FORM MODAL */}
      {showEditForm && editItem && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '550px', border: '1px solid var(--accent-primary)' }}>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', color: 'var(--accent-primary)' }}>
              <Edit3 size={30} />
              <h2 style={{ margin: 0, color: 'var(--accent-primary)' }}>تعديل محضر المخالفة</h2>
            </div>

            <form onSubmit={handleUpdateViolation}>
              {/* Student info (Read-only) */}
              <div style={{ background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: 'var(--radius-sm)', marginBottom: '1.5rem', fontSize: '0.85rem' }}>
                <h4 style={{ color: 'white', margin: '0 0 0.5rem 0', direction: 'rtl' }}>👤 الطالب المعني:</h4>
                <div className="grid-2" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', color: 'var(--text-secondary)', direction: 'rtl' }}>
                  <div><strong>الاسم:</strong> {editItem.student_name}</div>
                  <div><strong>الرقم الجامعي:</strong> {editItem.university_id || '—'}</div>
                </div>
              </div>

              {/* Date and time picker */}
              <div className="input-group">
                <label className="input-label">تاريخ ووقت حدوث المخالفة</label>
                <input 
                  type="datetime-local" 
                  className="input-field"
                  value={editTime}
                  onChange={e => setEditTime(e.target.value)}
                  onClick={(e) => e.target.showPicker && e.target.showPicker()}
                  style={{ cursor: 'pointer' }}
                  required
                />
              </div>

              {/* Standard Violation Dropdown */}
              <div className="input-group">
                <label className="input-label">تغيير نوع المخالفة</label>
                <select 
                  className="input-field"
                  onChange={e => {
                    const val = e.target.value;
                    if (val !== "other" && val !== "") {
                      setEditDetails(val);
                    }
                  }}
                  defaultValue=""
                >
                  <option value="" disabled>-- اختر نوع مخالفة قياسية لتحديث النص --</option>
                  {STANDARD_VIOLATIONS.map((v, i) => (
                    <option key={i} value={v}>{i + 1}. {v}</option>
                  ))}
                  <option value="other">أخرى (تعديل يدوي)</option>
                </select>
              </div>

              {/* Details textarea */}
              <div className="input-group">
                <label className="input-label">تفاصيل وجوهر المخالفة المسلكية</label>
                <textarea 
                  className="input-field" 
                  style={{ minHeight: '120px', resize: 'vertical', padding: '0.8rem' }}
                  placeholder="اكتب تفاصيل وجوهر ما حدث بدقة لتوثيقه بالمستند الرسمي..."
                  value={editDetails}
                  onChange={e => setEditDetails(e.target.value)}
                  required
                />
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '2rem' }}>
                <button 
                  type="submit" 
                  className="btn btn-primary" 
                  style={{ flex: 1 }} 
                  disabled={updating}
                >
                  {updating ? 'جاري التعديل والتحديث...' : 'حفظ التعديلات وتحديث ملف PDF'}
                </button>
                <button 
                  type="button" 
                  className="btn btn-secondary" 
                  onClick={() => {
                    setShowEditForm(false);
                    setEditItem(null);
                    setEditDetails('');
                  }}
                >
                  إلغاء
                </button>
              </div>
            </form>
            
          </div>
        </div>
      )}

    </div>
  );
};

export default Violations;
