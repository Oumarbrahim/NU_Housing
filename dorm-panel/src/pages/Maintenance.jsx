import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { Wrench, Plus, CheckCircle, Clock, AlertTriangle, Zap, Droplet, Wind, MessageSquare, FileSpreadsheet, FileText, Trash2, RefreshCw } from 'lucide-react';
import { API_BASE_URL } from '../config';

const Maintenance = () => {
  const [requests, setRequests] = useState([]);
  const [stats, setStats] = useState({ 
    daily: 0, 
    weekly: 0, 
    monthly: 0, 
    term: 0,
    telegram: 0,
    telegramAC: 0,
    telegramPlumbing: 0,
    telegramElectrical: 0
  });
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  
  // Form State
  const [facilityId, setFacilityId] = useState('1');
  const [assetId, setAssetId] = useState('1');
  const [categoryInput, setCategoryInput] = useState('Electrical');
  const [issueDescription, setIssueDescription] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Follow Up / Enjaz & Engineer Follow-Up Modal State
  const [showEditModal, setShowEditModal] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState(null);
  const [editTransactionNumber, setEditTransactionNumber] = useState('');
  const [editStatus, setEditStatus] = useState('Pending');
  const [editNotes, setEditNotes] = useState('');
  const [editAssignedTo, setEditAssignedTo] = useState('');
  const [assigneesList, setAssigneesList] = useState([]);
  const [morningTeamName, setMorningTeamName] = useState('فريق الدوام الصباحي (8ص - 15م)');
  const [updatingReq, setUpdatingReq] = useState(false);
  const [workflowFilter, setWorkflowFilter] = useState('ALL'); // ALL, NEEDS_ENJAZ, ENGINEER_FOLLOWUP, COMPLETED

  const role = localStorage.getItem('role');
  const isTeamLeader = ['Team_Leader', 'Supervisor_Team_Leader'].includes(role);
  const isTeamMember = ['Team_Member', 'Cleanliness_Officer', 'Maintenance_Officer', 'Supervisor_Cleanliness', 'Supervisor_Maintenance'].includes(role);

  const handleOpenEditModal = async (req) => {
    setSelectedRequest(req);
    setEditTransactionNumber(req.transaction_number || '');
    setEditStatus(req.status || 'Pending');
    setEditNotes(req.notes || '');
    setEditAssignedTo(req.assigned_to || '');
    setShowEditModal(true);

    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/complaints/assignees`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setAssigneesList(res.data.data);
        if (res.data.morningTeamName) {
          setMorningTeamName(res.data.morningTeamName);
        }
      }
    } catch (err) {
      console.error('Failed to load assignees in Maintenance page', err);
    }
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!selectedRequest) return;
    setUpdatingReq(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const payload = {
        transaction_number: editTransactionNumber.trim(),
        status: editStatus,
        notes: editNotes.trim(),
        assigned_to: editAssignedTo ? parseInt(editAssignedTo, 10) : null
      };

      let url;
      if (selectedRequest.source_type === 'complaint' || String(selectedRequest.maintenance_id).startsWith('C-')) {
        const compId = selectedRequest.raw_id || selectedRequest.complaint_id || String(selectedRequest.maintenance_id).replace('C-', '');
        url = `${API_BASE_URL}/api/complaints/${compId}/status`;
      } else {
        const mntId = selectedRequest.raw_id || selectedRequest.maintenance_id;
        url = `${API_BASE_URL}/api/maintenance/requests/${mntId}/status`;
      }

      const res = await axios.patch(url, payload, { headers });
      if (res.data.success) {
        setShowEditModal(false);
        setSuccessMsg(res.data.message || 'تم حفظ رقم المعاملة وتحديث حالة البلاغ بنجاح');
        fetchMaintenanceData();
      }
    } catch (err) {
      console.error('Failed to update maintenance request', err);
      alert(err.response?.data?.message || 'حدث خطأ أثناء تحديث البلاغ');
    } finally {
      setUpdatingReq(false);
    }
  };

  const fetchMaintenanceData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const token = localStorage.getItem('token');
      
      let url = `${API_BASE_URL}/api/reports/maintenance`;
      const queryParams = [];
      if (startDate) queryParams.push(`startDate=${startDate}`);
      if (endDate) queryParams.push(`endDate=${endDate}`);
      if (queryParams.length > 0) {
        url += `?${queryParams.join('&')}`;
      }

      const res = await axios.get(url, {
        headers: { Authorization: `Bearer ${token}` }
      });
      
      if (res.data.success) {
        setRequests(res.data.data.details.all || []);
        setStats({
          daily: res.data.data.intervals.dailyCount,
          weekly: res.data.data.intervals.weeklyCount,
          monthly: res.data.data.intervals.monthlyCount,
          term: res.data.data.intervals.termCount,
          telegram: res.data.data.intervals.totalCount || res.data.data.intervals.termCount || 0,
          telegramAC: res.data.data.intervals.acCount || res.data.data.intervals.telegramACCount || 0,
          telegramPlumbing: res.data.data.intervals.plumbingCount || res.data.data.intervals.telegramPlumbingCount || 0,
          telegramElectrical: res.data.data.intervals.electricalCount || res.data.data.intervals.telegramElectricalCount || 0
        });
      }
    } catch (err) {
      console.error('Error fetching maintenance data:', err);
      setError(err.response?.data?.message || 'تعذر تحميل بيانات الصيانة من الخادم.');
    } finally {
      setLoading(false);
    }
  }, [startDate, endDate]);

  useEffect(() => {
    fetchMaintenanceData();
  }, [fetchMaintenanceData]);

  const handleExportPDF = async (category = selectedCategory) => {
    try {
      const token = localStorage.getItem('token');
      let url = `${API_BASE_URL}/api/reports/maintenance?format=pdf`;
      if (category && category !== 'ALL') url += `&category=${category}`;
      if (startDate) url += `&startDate=${startDate}`;
      if (endDate) url += `&endDate=${endDate}`;

      const res = await axios.get(url, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });

      const catLabel = category === 'Plumbing' ? 'plumbing' :
                       category === 'Electrical' ? 'electrical' :
                       category === 'AC' ? 'ac' : 'comprehensive';

      const blobUrl = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', `maintenance_${catLabel}_report.pdf`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('PDF Export error:', err);
      alert('حدث خطأ أثناء تصدير ملف PDF.');
    }
  };

  const handleExportExcel = async (category = selectedCategory) => {
    try {
      const token = localStorage.getItem('token');
      let url = `${API_BASE_URL}/api/reports/maintenance?format=excel`;
      if (category && category !== 'ALL') url += `&category=${category}`;
      if (startDate) url += `&startDate=${startDate}`;
      if (endDate) url += `&endDate=${endDate}`;

      const res = await axios.get(url, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });

      const catLabel = category === 'Plumbing' ? 'plumbing' :
                       category === 'Electrical' ? 'electrical' :
                       category === 'AC' ? 'ac' : 'comprehensive';

      const blobUrl = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', `maintenance_${catLabel}_report.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);
    } catch (err) {
      console.error('Export error:', err);
      alert('حدث خطأ أثناء تصدير التقرير.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    setError('');
    setSuccessMsg('');
    
    try {
      const token = localStorage.getItem('token');
      const catLabel = categoryInput === 'Electrical' ? 'كهرباء' :
                       categoryInput === 'Plumbing' ? 'سباكة' :
                       categoryInput === 'AC' ? 'تكييف' : 'صيانة عامة';

      const finalDescription = `[${catLabel}] ${issueDescription}`;

      const res = await axios.post(`${API_BASE_URL}/api/maintenance/requests`, {
        facilityId: parseInt(facilityId, 10),
        assetId: parseInt(assetId, 10),
        issueDescription: finalDescription
      }, {
        headers: { Authorization: `Bearer ${token}` }
      });

      if (res.data.success) {
        setSuccessMsg(res.data.message);
        setIssueDescription('');
        setShowModal(false);
        fetchMaintenanceData(); // Refresh the list
      }
    } catch (err) {
      setError(err.response?.data?.message || 'حدث خطأ أثناء إرسال طلب الصيانة');
    } finally {
      setSubmitting(false);
    }
  };

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Pending':
        return <span className="status-badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}><Clock size={14}/> قيد الانتظار</span>;
      case 'In Progress':
        return <span className="status-badge" style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa' }}><Wrench size={14}/> جاري العمل</span>;
      case 'Completed':
      case 'Resolved':
        return <span className="status-badge status-active"><CheckCircle size={14}/> مكتمل</span>;
      default:
        return <span className="status-badge status-inactive">{status}</span>;
    }
  };

  const getCategoryBadge = (categoryType) => {
    switch (categoryType) {
      case 'Electrical':
        return (
          <span style={{ 
            background: 'rgba(245, 158, 11, 0.15)', 
            color: '#fbbf24', 
            border: '1px solid rgba(245, 158, 11, 0.3)', 
            padding: '4px 10px', 
            borderRadius: '12px', 
            fontSize: '0.82rem', 
            fontWeight: 'bold', 
            display: 'inline-flex', 
            alignItems: 'center', 
            gap: '4px' 
          }}>
            <Zap size={13} /> كهرباء
          </span>
        );
      case 'Plumbing':
        return (
          <span style={{ 
            background: 'rgba(59, 130, 246, 0.15)', 
            color: '#60a5fa', 
            border: '1px solid rgba(59, 130, 246, 0.3)', 
            padding: '4px 10px', 
            borderRadius: '12px', 
            fontSize: '0.82rem', 
            fontWeight: 'bold', 
            display: 'inline-flex', 
            alignItems: 'center', 
            gap: '4px' 
          }}>
            <Droplet size={13} /> سباكة
          </span>
        );
      case 'AC':
        return (
          <span style={{ 
            background: 'rgba(16, 185, 129, 0.15)', 
            color: '#10b981', 
            border: '1px solid rgba(16, 185, 129, 0.3)', 
            padding: '4px 10px', 
            borderRadius: '12px', 
            fontSize: '0.82rem', 
            fontWeight: 'bold', 
            display: 'inline-flex', 
            alignItems: 'center', 
            gap: '4px' 
          }}>
            <Wind size={13} /> تكييف
          </span>
        );
      default:
        return (
          <span style={{ 
            background: 'rgba(148, 163, 184, 0.15)', 
            color: '#94a3b8', 
            border: '1px solid rgba(148, 163, 184, 0.3)', 
            padding: '4px 10px', 
            borderRadius: '12px', 
            fontSize: '0.82rem', 
            fontWeight: 'bold', 
            display: 'inline-flex', 
            alignItems: 'center', 
            gap: '4px' 
          }}>
            <Wrench size={13} /> أخرى
          </span>
        );
    }
  };

  const filteredRequests = requests.filter(req => {
    if (selectedCategory !== 'ALL' && req.category_type !== selectedCategory) return false;
    if (workflowFilter === 'NEEDS_ENJAZ') return !req.transaction_number;
    if (workflowFilter === 'ENGINEER_FOLLOWUP') return Boolean(req.transaction_number) && req.status !== 'Resolved' && req.status !== 'Completed' && req.status !== 'Closed';
    if (workflowFilter === 'COMPLETED') return req.status === 'Resolved' || req.status === 'Completed' || req.status === 'Closed';
    return true;
  });

  const needsEnjazCount = requests.filter(r => !r.transaction_number).length;
  const engineerFollowupCount = requests.filter(r => Boolean(r.transaction_number) && r.status !== 'Resolved' && r.status !== 'Completed' && r.status !== 'Closed').length;
  const completedCount = requests.filter(r => r.status === 'Resolved' || r.status === 'Completed' || r.status === 'Closed').length;

  const categoryTabs = [
    { id: 'ALL', label: 'جميع البلاغات', icon: <MessageSquare size={16} />, count: requests.length },
    { id: 'Electrical', label: 'طلبات الكهرباء', icon: <Zap size={16} />, count: stats.telegramElectrical },
    { id: 'Plumbing', label: 'طلبات السباكة', icon: <Droplet size={16} />, count: stats.telegramPlumbing },
    { id: 'AC', label: 'طلبات التكييف', icon: <Wind size={16} />, count: stats.telegramAC },
    { id: 'Other', label: 'طلبات أخرى', icon: <Wrench size={16} />, count: requests.filter(r => r.category_type === 'Other').length },
  ];

  const handleClearAll = async () => {
    const confirmText = prompt('تنبيه أمني: هل أنت متأكد من رغبتك في تصفير وحذف جميع طلبات وبلاغات الصيانة نهائياً من النظام؟\nاكتب "تصفير" للتأكيد:');
    if (confirmText !== 'تصفير') {
      return;
    }

    try {
      setClearing(true);
      const token = localStorage.getItem('token');
      const res = await axios.delete(`${API_BASE_URL}/api/maintenance/clear-all`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setSuccessMsg(res.data.message || 'تم تصفير جميع طلبات الصيانة بنجاح');
        fetchMaintenanceData();
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'فشل تصفير طلبات الصيانة');
    } finally {
      setClearing(false);
    }
  };

  return (
    <div className="fade-in" style={{ direction: 'rtl', fontFamily: "'Tajawal', sans-serif" }}>
      <div className="topbar">
        <div>
          <h1>إدارة طلبات الصيانة</h1>
          <p>متابعة وتصنيف تذاكر صيانة الكهرباء، السباكة، والتكييف</p>
        </div>
        <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {['Dorm_Manager', 'Technical_Support', 'General_Supervisor'].includes(role) && (
            <button 
              className="btn btn-secondary" 
              onClick={handleClearAll}
              disabled={clearing || requests.length === 0}
              style={{ color: '#ef4444', borderColor: 'rgba(239, 68, 68, 0.4)', background: 'rgba(239, 68, 68, 0.1)' }}
            >
              <Trash2 size={18} /> {clearing ? 'جاري التصفير...' : 'تصفير جميع البلاغات'}
            </button>
          )}
          <button className="btn btn-primary" onClick={() => { setShowModal(true); setError(''); setSuccessMsg(''); }}>
            <Plus size={20} /> طلب صيانة جديد
          </button>
        </div>
      </div>

      {successMsg && (
        <div style={{ padding: '1rem', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', borderRadius: '8px', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle size={20} />
          {successMsg}
        </div>
      )}

      {error && (
        <div style={{ padding: '1rem 1.25rem', background: 'rgba(239, 68, 68, 0.15)', border: '1px solid rgba(239, 68, 68, 0.4)', color: '#fca5a5', borderRadius: '10px', marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertTriangle size={20} color="#f87171" />
            <span>{error}</span>
          </div>
          <button className="btn btn-secondary" onClick={fetchMaintenanceData} style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}>إعادة المحاولة</button>
        </div>
      )}

      {/* Workflow Stages Banner: Student -> Team Leaders (Enjaz Platform) -> 8am-3pm Team (Maintenance Engineers) */}
      <div style={{
        background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.85) 0%, rgba(30, 58, 138, 0.35) 100%)',
        border: '1px solid rgba(59, 130, 246, 0.35)',
        borderRadius: '14px',
        padding: '1.1rem 1.35rem',
        marginBottom: '1.5rem',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.9rem'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.8rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
            <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: 'rgba(59, 130, 246, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#60a5fa' }}>
              <Wrench size={20} />
            </div>
            <div>
              <div style={{ fontWeight: '700', fontSize: '0.98rem', color: '#f8fafc' }}>
                {isTeamLeader
                  ? `مسار بلاغات الصيانة — قادة الفرق (الرفع في منصة إنجاز)`
                  : isTeamMember
                  ? `فريق المتابعة الصباحي (8ص - 15م) — متابعة الطلبات مع مهندسي الصيانة`
                  : `مسار اعتماد ومتابعة بلاغات الصيانة (منصة إنجاز ← فريق 8ص - 15م)`}
              </div>
              <div style={{ fontSize: '0.82rem', color: '#94a3b8', marginTop: '2px' }}>
                1️⃣ يرفع الطالب البلاغ ← يظهر لقادة الفرق لرفعه في <strong>منصة إنجاز</strong> وإدخال <strong>رقم المعاملة</strong> ← 2️⃣ يقوم <strong>الفريق المناوب (8ص - 15م)</strong> بمتابعة الطلبات مع <strong>مهندسي الصيانة</strong>
              </div>
            </div>
          </div>
          <button 
            className="btn btn-secondary" 
            onClick={fetchMaintenanceData}
            style={{ padding: '0.4rem 0.9rem', fontSize: '0.82rem', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'rgba(59, 130, 246, 0.2)', borderColor: 'rgba(59, 130, 246, 0.5)', color: '#60a5fa' }}
          >
            <RefreshCw size={15} /> تحديث البلاغات
          </button>
        </div>

        {/* Workflow Stage Filter Pills */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.6rem', paddingTop: '0.4rem', borderTop: '1px solid rgba(255,255,255,0.07)' }}>
          <button
            type="button"
            onClick={() => setWorkflowFilter('ALL')}
            style={{
              padding: '0.45rem 0.95rem',
              borderRadius: '10px',
              border: workflowFilter === 'ALL' ? '1px solid #3b82f6' : '1px solid rgba(255,255,255,0.1)',
              background: workflowFilter === 'ALL' ? 'rgba(59, 130, 246, 0.25)' : 'rgba(15, 23, 42, 0.5)',
              color: workflowFilter === 'ALL' ? '#ffffff' : '#cbd5e1',
              fontSize: '0.82rem',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem'
            }}
          >
            <span>📋 جميع المراحل</span>
            <span style={{ background: 'rgba(255,255,255,0.15)', padding: '1px 7px', borderRadius: '8px', fontSize: '0.76rem' }}>{requests.length}</span>
          </button>

          <button
            type="button"
            onClick={() => setWorkflowFilter('NEEDS_ENJAZ')}
            style={{
              padding: '0.45rem 0.95rem',
              borderRadius: '10px',
              border: workflowFilter === 'NEEDS_ENJAZ' ? '1px solid #f59e0b' : '1px solid rgba(245, 158, 11, 0.25)',
              background: workflowFilter === 'NEEDS_ENJAZ' ? 'rgba(245, 158, 11, 0.25)' : 'rgba(245, 158, 11, 0.08)',
              color: '#fbbf24',
              fontSize: '0.82rem',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem'
            }}
          >
            <span>1️⃣ بانتظار الرفع في منصة إنجاز (قادة الفرق)</span>
            <span style={{ background: 'rgba(245, 158, 11, 0.25)', padding: '1px 7px', borderRadius: '8px', fontSize: '0.76rem', color: '#fef3c7' }}>{needsEnjazCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setWorkflowFilter('ENGINEER_FOLLOWUP')}
            style={{
              padding: '0.45rem 0.95rem',
              borderRadius: '10px',
              border: workflowFilter === 'ENGINEER_FOLLOWUP' ? '1px solid #38bdf8' : '1px solid rgba(56, 189, 248, 0.25)',
              background: workflowFilter === 'ENGINEER_FOLLOWUP' ? 'rgba(56, 189, 248, 0.25)' : 'rgba(56, 189, 248, 0.08)',
              color: '#38bdf8',
              fontSize: '0.82rem',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem'
            }}
          >
            <span>2️⃣ متابعة فريق (8ص - 15م) مع مهندسي الصيانة</span>
            <span style={{ background: 'rgba(56, 189, 248, 0.25)', padding: '1px 7px', borderRadius: '8px', fontSize: '0.76rem', color: '#e0f2fe' }}>{engineerFollowupCount}</span>
          </button>

          <button
            type="button"
            onClick={() => setWorkflowFilter('COMPLETED')}
            style={{
              padding: '0.45rem 0.95rem',
              borderRadius: '10px',
              border: workflowFilter === 'COMPLETED' ? '1px solid #10b981' : '1px solid rgba(16, 185, 129, 0.25)',
              background: workflowFilter === 'COMPLETED' ? 'rgba(16, 185, 129, 0.25)' : 'rgba(16, 185, 129, 0.08)',
              color: '#34d399',
              fontSize: '0.82rem',
              fontWeight: '700',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '0.45rem'
            }}
          >
            <span>✅ مكتملة / تم الإصلاح</span>
            <span style={{ background: 'rgba(16, 185, 129, 0.25)', padding: '1px 7px', borderRadius: '8px', fontSize: '0.76rem', color: '#d1fae5' }}>{completedCount}</span>
          </button>
        </div>
      </div>

      {/* Date Filter Bar */}
      <div className="glass-panel" style={{ 
        padding: '1.2rem', 
        borderRadius: '16px', 
        marginBottom: '2rem', 
        display: 'flex', 
        flexWrap: 'wrap', 
        alignItems: 'center', 
        justifyContent: 'space-between',
        gap: '1rem',
        border: '1px solid var(--border-color)'
      }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '1.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>من تاريخ:</span>
            <input 
              type="date" 
              value={startDate} 
              onChange={e => setStartDate(e.target.value)}
              style={{
                background: 'rgba(0, 0, 0, 0.2)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                color: 'var(--text-primary)',
                padding: '0.4rem 0.8rem',
                fontFamily: 'inherit',
                fontSize: '0.9rem',
                outline: 'none'
              }}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <span style={{ fontSize: '0.9rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>إلى تاريخ:</span>
            <input 
              type="date" 
              value={endDate} 
              onChange={e => setEndDate(e.target.value)}
              style={{
                background: 'rgba(0, 0, 0, 0.2)',
                border: '1px solid var(--border-color)',
                borderRadius: '8px',
                color: 'var(--text-primary)',
                padding: '0.4rem 0.8rem',
                fontFamily: 'inherit',
                fontSize: '0.9rem',
                outline: 'none'
              }}
            />
          </div>
          {(startDate || endDate) && (
            <button 
              onClick={() => { setStartDate(''); setEndDate(''); }}
              style={{
                background: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#f87171',
                borderRadius: '8px',
                padding: '0.4rem 1rem',
                fontSize: '0.85rem',
                fontWeight: 'bold',
                cursor: 'pointer',
                transition: 'all 0.2s'
              }}
            >
              إعادة تعيين الفلتر
            </button>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
          {/* Quick export for the 3 specialized files */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', background: 'rgba(0,0,0,0.25)', padding: '5px 10px', borderRadius: '10px', border: '1px solid var(--border-color)', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 'bold' }}>تصدير الملفات الثلاثة:</span>
            
            {/* Plumbing */}
            <button 
              title="تصدير ملف السباكة (PDF)"
              onClick={() => handleExportPDF('Plumbing')}
              style={{ background: 'rgba(13, 148, 136, 0.2)', color: '#0d9488', border: '1px solid rgba(13, 148, 136, 0.4)', borderRadius: '6px', padding: '4px 9px', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <Droplet size={13} /> ملف السباكة
            </button>

            {/* Electrical */}
            <button 
              title="تصدير ملف الكهرباء (PDF)"
              onClick={() => handleExportPDF('Electrical')}
              style={{ background: 'rgba(217, 119, 6, 0.2)', color: '#fbbf24', border: '1px solid rgba(217, 119, 6, 0.4)', borderRadius: '6px', padding: '4px 9px', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <Zap size={13} /> ملف الكهرباء
            </button>

            {/* AC */}
            <button 
              title="تصدير ملف التكييف (PDF)"
              onClick={() => handleExportPDF('AC')}
              style={{ background: 'rgba(2, 132, 199, 0.2)', color: '#38bdf8', border: '1px solid rgba(2, 132, 199, 0.4)', borderRadius: '6px', padding: '4px 9px', fontSize: '0.8rem', fontWeight: 'bold', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
            >
              <Wind size={13} /> ملف التكييف
            </button>
          </div>

          {/* Current Selection / Comprehensive Export */}
          <button 
            className="btn btn-secondary"
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.4rem', 
              background: 'rgba(225, 29, 72, 0.15)', 
              color: '#f43f5e', 
              border: '1px solid rgba(225, 29, 72, 0.3)',
              borderRadius: '8px',
              padding: '0.5rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 'bold',
              cursor: 'pointer'
            }}
            onClick={() => handleExportPDF(selectedCategory)}
          >
            <FileText size={16} />
            {selectedCategory === 'ALL' ? 'تصدير التقرير الشامل (PDF)' : `تصدير ${selectedCategory === 'Electrical' ? 'الكهرباء' : selectedCategory === 'Plumbing' ? 'السباكة' : selectedCategory === 'AC' ? 'التكييف' : 'المعروض'} (PDF)`}
          </button>

          <button 
            className="btn btn-secondary"
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              gap: '0.4rem', 
              background: 'rgba(16, 124, 65, 0.15)', 
              color: '#107c41', 
              border: '1px solid rgba(16, 124, 65, 0.3)',
              borderRadius: '8px',
              padding: '0.5rem 1rem',
              fontSize: '0.85rem',
              fontWeight: 'bold',
              cursor: 'pointer'
            }}
            onClick={() => handleExportExcel(selectedCategory)}
          >
            <FileSpreadsheet size={16} />
            تصدير (Excel)
          </button>
        </div>
      </div>

      <style>{`
        .telegram-stats-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
          gap: 1.5rem;
          margin-bottom: 2.5rem;
        }
        .telegram-stat-square {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          aspect-ratio: 1 / 1;
          border-radius: 24px;
          background: rgba(30, 41, 59, 0.45);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          border: 1px solid rgba(255, 255, 255, 0.08);
          padding: 1.5rem;
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
          position: relative;
          box-shadow: 0 4px 20px rgba(0,0,0,0.15);
          text-align: center;
          cursor: pointer;
        }
        .telegram-stat-square:hover {
          transform: translateY(-8px);
          box-shadow: 0 12px 30px rgba(0,0,0,0.3);
          background: rgba(30, 41, 59, 0.65);
        }
        .telegram-stat-square.active {
          border-width: 2px;
          background: rgba(30, 41, 59, 0.8);
        }
        
        .telegram-stat-square.electrical:hover, .telegram-stat-square.electrical.active {
          border-color: rgba(245, 158, 11, 0.8);
          box-shadow: 0 12px 30px rgba(245, 158, 11, 0.25);
        }
        .telegram-stat-square.plumbing:hover, .telegram-stat-square.plumbing.active {
          border-color: rgba(59, 130, 246, 0.8);
          box-shadow: 0 12px 30px rgba(59, 130, 246, 0.25);
        }
        .telegram-stat-square.ac:hover, .telegram-stat-square.ac.active {
          border-color: rgba(16, 185, 129, 0.8);
          box-shadow: 0 12px 30px rgba(16, 185, 129, 0.25);
        }
        .telegram-stat-square.total:hover, .telegram-stat-square.total.active {
          border-color: rgba(139, 92, 246, 0.8);
          box-shadow: 0 12px 30px rgba(139, 92, 246, 0.25);
        }

        .telegram-stat-square .icon-wrapper {
          width: 54px;
          height: 54px;
          border-radius: 16px;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 1.2rem;
          transition: all 0.3s ease;
        }
        .telegram-stat-square:hover .icon-wrapper {
          transform: scale(1.1) rotate(5deg);
        }
        
        .telegram-stat-square .stat-val {
          font-size: 2.8rem;
          font-weight: 800;
          line-height: 1;
          margin-bottom: 0.5rem;
        }
        
        .telegram-stat-square.electrical .stat-val {
          background: linear-gradient(135deg, #FFE082, #FFB300);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        .telegram-stat-square.plumbing .stat-val {
          background: linear-gradient(135deg, #90CAF9, #1E88E5);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        .telegram-stat-square.ac .stat-val {
          background: linear-gradient(135deg, #A7F3D0, #059669);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }
        .telegram-stat-square.total .stat-val {
          background: linear-gradient(135deg, #DDD6FE, #7C3AED);
          -webkit-background-clip: text;
          -webkit-text-fill-color: transparent;
        }

        .telegram-stat-square .stat-label {
          font-size: 0.95rem;
          font-weight: 600;
          color: var(--text-secondary);
        }

        .category-tab-btn {
          display: flex;
          align-items: center;
          gap: 0.6rem;
          padding: 0.65rem 1.2rem;
          border-radius: 12px;
          border: 1px solid var(--border-color);
          background: rgba(30, 41, 59, 0.4);
          color: var(--text-secondary);
          font-weight: 600;
          font-size: 0.92rem;
          cursor: pointer;
          transition: all 0.2s ease;
          font-family: inherit;
        }
        .category-tab-btn:hover {
          background: rgba(30, 41, 59, 0.7);
          color: var(--text-primary);
          border-color: rgba(255, 255, 255, 0.2);
        }
        .category-tab-btn.active {
          background: var(--accent-primary, #3b82f6);
          color: #ffffff;
          border-color: var(--accent-primary, #3b82f6);
          box-shadow: 0 4px 14px rgba(59, 130, 246, 0.3);
        }
        .category-tab-badge {
          background: rgba(255, 255, 255, 0.18);
          padding: 2px 8px;
          border-radius: 10px;
          font-size: 0.8rem;
        }
        @media (max-width: 768px) {
          .telegram-stats-grid {
            grid-template-columns: 1fr 1fr !important;
            gap: 0.75rem !important;
            margin-bottom: 1.25rem !important;
          }
          .telegram-stat-square {
            aspect-ratio: auto !important;
            padding: 1rem 0.6rem !important;
            border-radius: 16px !important;
          }
          .telegram-stat-square .icon-wrapper {
            width: 38px !important;
            height: 38px !important;
            margin-bottom: 0.5rem !important;
          }
          .telegram-stat-square .stat-val {
            font-size: 1.8rem !important;
            margin-bottom: 0.25rem !important;
          }
          .telegram-stat-square .stat-label {
            font-size: 0.8rem !important;
          }
          .maintenance-category-tabs {
            display: flex !important;
            flex-wrap: nowrap !important;
            overflow-x: auto !important;
            -webkit-overflow-scrolling: touch !important;
            gap: 0.5rem !important;
            padding-bottom: 8px !important;
            width: 100% !important;
          }
          .category-tab-btn {
            white-space: nowrap !important;
            flex-shrink: 0 !important;
            padding: 0.5rem 0.85rem !important;
            font-size: 0.82rem !important;
          }
        }
      `}</style>

      <h2 style={{ marginBottom: '1.2rem', fontSize: '1.3rem', fontWeight: '700', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
        <span>📊 إحصائيات بلاغات الفترة المحددة</span>
        <span style={{ fontSize: '0.85rem', fontWeight: 'normal', color: 'rgba(255,255,255,0.4)', background: 'rgba(255,255,255,0.05)', padding: '2px 8px', borderRadius: '12px' }}>
          اضغط على القسم للتصفية الفورية
        </span>
      </h2>
      <div className="telegram-stats-grid">
        <div 
          className={`telegram-stat-square electrical ${selectedCategory === 'Electrical' ? 'active' : ''}`}
          onClick={() => setSelectedCategory('Electrical')}
        >
          <div className="icon-wrapper" style={{ background: 'rgba(245, 158, 11, 0.12)', color: '#fbbf24' }}>
            <Zap size={26} />
          </div>
          <div className="stat-val">{stats.telegramElectrical}</div>
          <div className="stat-label">طلبات الكهرباء</div>
        </div>
        <div 
          className={`telegram-stat-square plumbing ${selectedCategory === 'Plumbing' ? 'active' : ''}`}
          onClick={() => setSelectedCategory('Plumbing')}
        >
          <div className="icon-wrapper" style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#60a5fa' }}>
            <Droplet size={26} />
          </div>
          <div className="stat-val">{stats.telegramPlumbing}</div>
          <div className="stat-label">طلبات السباكة</div>
        </div>
        <div 
          className={`telegram-stat-square ac ${selectedCategory === 'AC' ? 'active' : ''}`}
          onClick={() => setSelectedCategory('AC')}
        >
          <div className="icon-wrapper" style={{ background: 'rgba(16, 185, 129, 0.12)', color: '#10b981' }}>
            <Wind size={26} />
          </div>
          <div className="stat-val">{stats.telegramAC}</div>
          <div className="stat-label">طلبات التكييف</div>
        </div>
        <div 
          className={`telegram-stat-square total ${selectedCategory === 'ALL' ? 'active' : ''}`}
          onClick={() => setSelectedCategory('ALL')}
        >
          <div className="icon-wrapper" style={{ background: 'rgba(139, 92, 246, 0.12)', color: '#a78bfa' }}>
            <MessageSquare size={26} />
          </div>
          <div className="stat-val">{stats.telegram}</div>
          <div className="stat-label">إجمالي بلاغات الفترة</div>
        </div>
      </div>

      {/* Requests Table & Category Filter Tabs */}
      <div className="glass-card slide-up" style={{ padding: '1.5rem', borderRadius: '16px' }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', marginBottom: '1.5rem', gap: '1rem' }}>
          <div>
            <h2 style={{ fontSize: '1.2rem', margin: 0 }}>طلبات البلاغات والصيانة</h2>
            <p style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', margin: '0.2rem 0 0 0' }}>
              معروض الان: {selectedCategory === 'ALL' ? 'جميع البلاغات' : selectedCategory === 'Electrical' ? 'طلبات الكهرباء' : selectedCategory === 'Plumbing' ? 'طلبات السباكة' : selectedCategory === 'AC' ? 'طلبات التكييف' : 'طلبات أخرى'} ({filteredRequests.length} طلب)
            </p>
          </div>

          {/* Filter Tabs */}
          <div className="maintenance-category-tabs" style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
            {categoryTabs.map(tab => (
              <button
                key={tab.id}
                className={`category-tab-btn ${selectedCategory === tab.id ? 'active' : ''}`}
                onClick={() => setSelectedCategory(tab.id)}
              >
                {tab.icon}
                <span>{tab.label}</span>
                <span className="category-tab-badge">{tab.count}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="table-container">
          <table className="data-table">
            <thead>
              <tr>
                <th className="hide-mobile">رقم المعاملة (منصة إنجاز)</th>
                <th className="hide-mobile">التصنيف</th>
                <th className="hide-mobile">المرفق / الأصل المتأثر</th>
                <th className="hide-mobile">الموقع / المبنى</th>
                <th>البلاغ والموقع</th>
                <th className="hide-mobile">المُبلغ</th>
                <th className="hide-mobile">الجهة المتابعة / الفريق المكلف</th>
                <th className="hide-mobile">التاريخ</th>
                <th>الحالة</th>
                <th>الإجراء</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr>
                  <td colSpan="10" style={{ textAlign: 'center', padding: '3rem' }}>
                    <div className="spinner" style={{ margin: '0 auto' }}></div>
                  </td>
                </tr>
              ) : filteredRequests.length === 0 ? (
                <tr>
                  <td colSpan="10" style={{ textAlign: 'center', padding: '3.5rem 1rem', color: 'var(--text-muted)' }}>
                    <div style={{ fontSize: '1.05rem', fontWeight: '600', color: '#e2e8f0', marginBottom: '0.4rem' }}>
                      {isTeamMember 
                        ? 'لا توجد طلبات صيانة جاهزة للمتابعة حالياً' 
                        : 'لا توجد طلبات صيانة مطابقة للفلتر المحدد'}
                    </div>
                    <p style={{ fontSize: '0.85rem', color: '#94a3b8', maxWidth: '460px', margin: '0 auto 1.2rem auto', lineHeight: '1.5' }}>
                      {isTeamMember 
                        ? 'عندما يقوم قائد الفريق برفع البلاغ في منصة إنجاز وإدخال رقم المعاملة، سيظهر الطلب هنا لفريق دوام (8ص - 15م) لمتابعته مع مهندسي الصيانة.' 
                        : 'لم يتم العثور على أي بلاغات مطابقة للشروط أو الفلاتر الحالية.'}
                    </p>
                    <button 
                      className="btn btn-secondary" 
                      onClick={fetchMaintenanceData}
                      style={{ fontSize: '0.82rem', padding: '0.45rem 1.1rem', borderRadius: '8px' }}
                    >
                      🔄 تحديث البيانات
                    </button>
                  </td>
                </tr>
              ) : (
                filteredRequests.map(req => {
                  const hasEnjaz = Boolean(req.transaction_number && String(req.transaction_number).trim() !== '');
                  return (
                    <tr key={req.maintenance_id}>
                      <td className="hide-mobile">
                        {hasEnjaz ? (
                          <div>
                            <span style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              fontFamily: 'monospace',
                              fontWeight: 'bold',
                              fontSize: '0.86rem',
                              color: '#38bdf8',
                              background: 'rgba(56, 189, 248, 0.12)',
                              border: '1px solid rgba(56, 189, 248, 0.35)',
                              padding: '3px 9px',
                              borderRadius: '8px'
                            }}>
                              🏛️ #{req.transaction_number}
                            </span>
                            {req.enjaz_submitted_by_name && (
                              <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                                رُفع بواسطة: {req.enjaz_submitted_by_name}
                              </div>
                            )}
                          </div>
                        ) : (
                          <span style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            fontSize: '0.76rem',
                            fontWeight: 'bold',
                            color: '#fbbf24',
                            background: 'rgba(245, 158, 11, 0.12)',
                            border: '1px solid rgba(245, 158, 11, 0.35)',
                            padding: '4px 9px',
                            borderRadius: '8px'
                          }}>
                            ⏳ بانتظار الرفع في إنجاز
                          </span>
                        )}
                      </td>
                      <td className="hide-mobile">{getCategoryBadge(req.category_type)}</td>
                      <td className="hide-mobile">{req.asset_name && req.asset_name !== '—' ? req.asset_name : (req.facility_type === 'Kitchen' ? 'مطبخ مشترك' : req.facility_type === 'Bathroom' ? 'حمام مشترك' : req.facility_type || 'مرفق')}</td>
                      <td className="hide-mobile">
                        {req.building_name || 'المبنى الرئيسي'}
                        {req.apartment_number ? ` (شقة ${req.apartment_number})` : ''}
                        {req.room_number ? ` (غرفة ${req.room_number})` : ''}
                      </td>
                      <td>
                        <div className="hide-desktop" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                          {getCategoryBadge(req.category_type)}
                          {hasEnjaz ? (
                            <span style={{ fontFamily: 'monospace', fontSize: '0.74rem', color: '#38bdf8', background: 'rgba(56, 189, 248, 0.12)', padding: '2px 7px', borderRadius: '6px', fontWeight: 'bold' }}>
                              🏛️ إنجاز: #{req.transaction_number}
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.72rem', color: '#fbbf24', background: 'rgba(245, 158, 11, 0.12)', padding: '2px 7px', borderRadius: '6px', fontWeight: 'bold' }}>
                              ⏳ بانتظار رقم معاملة إنجاز
                            </span>
                          )}
                        </div>
                        <div style={{ fontWeight: '600', color: 'var(--text-primary)', marginBottom: '0.2rem', whiteSpace: 'normal', lineHeight: '1.4' }}>
                          {req.issue_description}
                        </div>
                        {req.notes && (
                          <div style={{ fontSize: '0.76rem', color: '#93c5fd', background: 'rgba(59, 130, 246, 0.08)', padding: '4px 8px', borderRadius: '6px', marginTop: '4px' }}>
                            💬 ملاحظات المتابعة: {req.notes}
                          </div>
                        )}
                        <div className="hide-desktop" style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                          📍 {req.building_name || 'المبنى الرئيسي'}
                          {req.apartment_number ? ` • شقة ${req.apartment_number}` : ''}
                          {req.room_number ? ` • غرفة ${req.room_number}` : ''}
                          {req.asset_name && req.asset_name !== '—' ? ` (${req.asset_name})` : ''}
                        </div>
                        <div className="hide-desktop" style={{ fontSize: '0.7rem', color: 'rgba(255,255,255,0.4)', marginTop: '2px' }}>
                          بواسطة: {req.reporter_name || 'غير معروف'} • {new Date(req.created_at).toLocaleDateString('ar-SA')}
                        </div>
                        <div className="hide-desktop" style={{ fontSize: '0.75rem', marginTop: '6px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '4px' }}>
                          <span>
                            {!hasEnjaz ? (
                              <span style={{ color: '#fbbf24', fontWeight: 'bold' }}>1️⃣ لدى قادة الفرق (للرفع في إنجاز)</span>
                            ) : (
                              <span style={{ color: '#38bdf8', fontWeight: 'bold' }}>
                                🌅 متابعة فريق (8ص - 15م) مع مهندسي الصيانة
                                {req.assignee_name ? ` • ${req.assignee_name}` : ''}
                              </span>
                            )}
                          </span>
                          <button 
                            className="btn btn-secondary" 
                            onClick={() => handleOpenEditModal(req)}
                            style={{ padding: '3px 8px', fontSize: '0.72rem', borderRadius: '6px', background: !hasEnjaz ? 'rgba(245, 158, 11, 0.2)' : 'rgba(59, 130, 246, 0.2)', color: !hasEnjaz ? '#fbbf24' : '#60a5fa', border: 'none', cursor: 'pointer' }}
                          >
                            {!hasEnjaz ? 'إدخال رقم المعاملة' : 'متابعة المهندسين'}
                          </button>
                        </div>
                      </td>
                      <td className="hide-mobile">{req.reporter_name || 'غير معروف'}</td>
                      <td className="hide-mobile">
                        {!hasEnjaz ? (
                          <div>
                            <span style={{ color: '#fbbf24', fontSize: '0.78rem', fontWeight: 'bold', background: 'rgba(245, 158, 11, 0.12)', padding: '3px 8px', borderRadius: '6px', display: 'inline-block' }}>
                              1️⃣ لدى قادة الفرق
                            </span>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '3px' }}>
                              بانتظار الرفع في منصة إنجاز
                            </div>
                          </div>
                        ) : (
                          <div>
                            <span style={{ color: '#38bdf8', fontWeight: 'bold', fontSize: '0.82rem', display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                              🌅 {req.assignee_team || 'فريق الدوام (8ص - 15م)'}
                            </span>
                            <div style={{ fontSize: '0.73rem', color: '#93c5fd', marginTop: '2px' }}>
                              متابعة مع مهندسي الصيانة
                            </div>
                            {req.assignee_name && (
                              <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                👤 المتابع: {req.assignee_name}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td className="hide-mobile">{new Date(req.created_at).toLocaleDateString('ar-SA')}</td>
                      <td style={{ verticalAlign: 'middle', whiteSpace: 'nowrap' }}>{getStatusBadge(req.status)}</td>
                      <td style={{ verticalAlign: 'middle', whiteSpace: 'nowrap' }}>
                        <button 
                          className="btn btn-secondary" 
                          onClick={() => handleOpenEditModal(req)}
                          style={{ 
                            padding: '0.38rem 0.8rem', 
                            fontSize: '0.78rem', 
                            borderRadius: '8px', 
                            background: !hasEnjaz ? 'rgba(245, 158, 11, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                            borderColor: !hasEnjaz ? 'rgba(245, 158, 11, 0.4)' : 'rgba(59, 130, 246, 0.4)',
                            color: !hasEnjaz ? '#fbbf24' : '#60a5fa',
                            fontWeight: 'bold',
                            cursor: 'pointer'
                          }}
                        >
                          {!hasEnjaz ? '📝 إدخال رقم معاملة إنجاز' : '🔧 متابعة مع مهندسي الصيانة'}
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create Request Modal */}
      {showModal && (
        <div style={{ 
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', 
          zIndex: 100, backdropFilter: 'blur(8px)' 
        }} onClick={() => setShowModal(false)}>
          <div className="glass-card fade-in" style={{ 
            width: '100%', maxWidth: '500px', border: '1px solid var(--border-color)',
            background: 'var(--bg-secondary)'
          }} onClick={e => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Wrench size={24} color="var(--accent-primary)" /> إضافة بلاغ صيانة جديد
            </h2>

            {error && (
              <div style={{ padding: '0.8rem', background: 'rgba(239, 68, 68, 0.15)', color: '#f87171', borderRadius: '8px', marginBottom: '1rem' }}>
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group">
                <label className="input-label">قسم وتصنيف الصيانة</label>
                <select 
                  className="input-field" 
                  value={categoryInput} 
                  onChange={e => setCategoryInput(e.target.value)}
                  style={{ background: 'var(--bg-primary)', color: 'var(--text-primary)', outline: 'none' }}
                >
                  <option value="Electrical">⚡ كهرباء وإضاءة</option>
                  <option value="Plumbing">🚿 سباكة ومياه</option>
                  <option value="AC">❄️ تكييف وتبريد</option>
                  <option value="Other">🔧 صيانة عامة / أخرى</option>
                </select>
              </div>
              <div className="input-group">
                <label className="input-label">رقم المرفق (Facility ID)</label>
                <input 
                  type="number" className="input-field" required min="1"
                  value={facilityId} onChange={e => setFacilityId(e.target.value)} 
                />
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>*أدخل رقم المرفق (مثال: 1 للمطبخ المشترك)</span>
              </div>
              <div className="input-group">
                <label className="input-label">رقم الأصل (Asset ID)</label>
                <input 
                  type="number" className="input-field" required min="1"
                  value={assetId} onChange={e => setAssetId(e.target.value)} 
                />
              </div>
              <div className="input-group">
                <label className="input-label">وصف المشكلة / العطل بالتفصيل</label>
                <textarea 
                  className="input-field" required rows="4"
                  value={issueDescription} onChange={e => setIssueDescription(e.target.value)} 
                  placeholder="مثال: المكيف لا يبرد بشكل جيد في الغرفة..."
                ></textarea>
              </div>
              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={submitting}>
                  {submitting ? 'جاري الإرسال...' : 'إرسال البلاغ'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Follow-up & Enjaz Transaction Modal */}
      {showEditModal && selectedRequest && (
        <div style={{ 
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, 
          background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', 
          zIndex: 100, backdropFilter: 'blur(8px)', padding: '1rem', overflowY: 'auto'
        }} onClick={() => setShowEditModal(false)}>
          <div className="glass-card fade-in" style={{ 
            width: '100%', maxWidth: '560px', border: '1px solid var(--border-color)',
            background: 'var(--bg-secondary)', padding: '1.8rem', maxHeight: '92vh', overflowY: 'auto'
          }} onClick={e => e.stopPropagation()}>
            <h2 style={{ marginBottom: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.2rem' }}>
              <Wrench size={22} color="var(--accent-primary)" />
              {!selectedRequest.transaction_number
                ? 'رفع البلاغ في منصة إنجاز وإدخال رقم المعاملة'
                : 'متابعة طلب الصيانة مع مهندسي الصيانة'}
            </h2>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.84rem', marginBottom: '1.1rem' }}>
              {selectedRequest.transaction_number ? (
                <>رقم المعاملة في منصة إنجاز: <span style={{ fontFamily: 'monospace', color: '#38bdf8', fontWeight: 'bold' }}>#{selectedRequest.transaction_number}</span></>
              ) : (
                <span style={{ color: '#fbbf24' }}>⏳ لم يتم إدخال رقم معاملة منصة إنجاز بعد (بانتظار قائد الفريق)</span>
              )}
            </p>

            <div style={{ background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: '10px', marginBottom: '1.15rem', border: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>التصنيف والمصدر:</span>
                <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'white' }}>
                  {getCategoryBadge(selectedRequest.category_type)} ({selectedRequest.source})
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>الموقع:</span>
                <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'white' }}>
                  {selectedRequest.building_name || 'المبنى الرئيسي'}
                  {selectedRequest.apartment_number ? ` (شقة ${selectedRequest.apartment_number})` : ''}
                  {selectedRequest.room_number ? ` (غرفة ${selectedRequest.room_number})` : ''}
                </span>
              </div>
              {selectedRequest.reporter_name && (
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>صاحب البلاغ:</span>
                  <span style={{ fontSize: '0.85rem', fontWeight: 'bold', color: 'white' }}>{selectedRequest.reporter_name}</span>
                </div>
              )}
              <div style={{ marginTop: '0.5rem' }}>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-secondary)', display: 'block', marginBottom: '0.2rem' }}>وصف البلاغ:</span>
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'white', background: 'rgba(0,0,0,0.25)', padding: '0.6rem', borderRadius: '6px', lineHeight: '1.4' }}>
                  {selectedRequest.issue_description}
                </p>
              </div>
            </div>

            <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '1.05rem' }}>
              {/* Step 1: Enjaz Platform Transaction Number (Team Leader) */}
              <div style={{
                background: 'rgba(245, 158, 11, 0.08)',
                border: '1px solid rgba(245, 158, 11, 0.3)',
                borderRadius: '10px',
                padding: '0.9rem 1rem'
              }}>
                <label className="input-label" style={{ color: '#fbbf24', fontWeight: '700', marginBottom: '0.4rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>🏛️ 1. رقم المعاملة المستلم من منصة إنجاز (لقادة الفرق)</span>
                  {selectedRequest.enjaz_submitted_by_name && (
                    <span style={{ fontSize: '0.74rem', color: '#cbd5e1', fontWeight: 'normal' }}>
                      رُفع بواسطة: {selectedRequest.enjaz_submitted_by_name}
                    </span>
                  )}
                </label>
                <input
                  type="text"
                  className="input-field"
                  value={editTransactionNumber}
                  onChange={e => {
                    const val = e.target.value;
                    setEditTransactionNumber(val);
                    if (val.trim() && editStatus === 'Pending') {
                      setEditStatus('In Progress');
                    }
                  }}
                  placeholder="أدخل رقم المعاملة المستلم بعد رفع البلاغ في منصة إنجاز..."
                  style={{ background: 'var(--bg-primary)', fontFamily: 'monospace', fontWeight: 'bold', letterSpacing: '0.5px' }}
                />
                <div style={{ fontSize: '0.76rem', color: '#cbd5e1', marginTop: '0.4rem', lineHeight: '1.45' }}>
                  💡 عند إدخال رقم المعاملة من قائد الفريق، يتحول البلاغ تلقائياً إلى <strong>الفريق الذي يداوم من الساعة 8ص - 15م</strong> ({morningTeamName}) لمتابعة الطلب مع <strong>مهندسي الصيانة</strong>.
                </div>
              </div>

              {/* Step 2: 8am - 3pm Team Follow-up with Maintenance Engineers */}
              <div style={{
                background: 'rgba(56, 189, 248, 0.06)',
                border: '1px solid rgba(56, 189, 248, 0.25)',
                borderRadius: '10px',
                padding: '0.95rem 1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.9rem'
              }}>
                <div style={{ fontSize: '0.88rem', fontWeight: '700', color: '#38bdf8' }}>
                  🌅 2. متابعة الفريق المناوب (8ص - 15م) مع مهندسي الصيانة
                </div>

                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label className="input-label">حالة البلاغ مع مهندسي الصيانة</label>
                  <select 
                    className="input-field" 
                    value={editStatus} 
                    onChange={e => setEditStatus(e.target.value)}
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
                    <span>المشرف / عضو فريق (8ص - 15م) المتابع مع المهندسين (اختياري)</span>
                    {morningTeamName && (
                      <span style={{ fontSize: '0.74rem', color: '#38bdf8', fontWeight: 'bold' }}>
                        ({morningTeamName})
                      </span>
                    )}
                  </label>
                  <select 
                    className="input-field" 
                    value={editAssignedTo} 
                    onChange={e => setEditAssignedTo(e.target.value)}
                    style={{ background: 'var(--bg-primary)' }}
                  >
                    <option value="">-- متابعة عامة بواسطة فريق الدوام (8ص - 15م) --</option>
                    {assigneesList.map(sup => (
                      <option key={sup.user_id} value={sup.user_id}>
                        {sup.full_name} {sup.team_name ? `(${sup.team_name}${sup.shift_start ? ` • ${String(sup.shift_start).slice(0,5)}-${String(sup.shift_end).slice(0,5)}` : ''})` : `(${sup.role === 'Team_Leader' ? 'قائد فريق' : sup.role === 'Team_Member' ? 'عضو فريق' : sup.role})`}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="input-group" style={{ marginBottom: 0 }}>
                  <label className="input-label">ملاحظات المتابعة مع مهندسي الصيانة</label>
                  <textarea 
                    className="input-field" 
                    rows="3"
                    value={editNotes} 
                    onChange={e => setEditNotes(e.target.value)}
                    placeholder="سجّل مستجدات المتابعة مع مهندسي الصيانة وما تم إنجازه..."
                    style={{ background: 'rgba(0, 0, 0, 0.2)' }}
                  ></textarea>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.4rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={updatingReq}>
                  {updatingReq ? 'جاري الحفظ...' : 'حفظ رقم المعاملة والتحديثات'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowEditModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default Maintenance;
