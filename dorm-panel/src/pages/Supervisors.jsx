import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { 
  UserPlus, Edit2, Trash2, Shield, UserCheck, UserX, 
  Eye, EyeOff, Clock, Users, Calendar, Check, X, 
  ShieldAlert, FileSpreadsheet, LogIn, LogOut, CheckCircle, 
  RefreshCw, Phone, Award, QrCode, Camera, Maximize2, Minimize2,
  Sparkles, CheckCircle2, AlertOctagon, Smartphone
} from 'lucide-react';
import { Scanner } from '@yudiel/react-qr-scanner';
import { API_BASE_URL } from '../config';
import StaffProfileModal from '../components/StaffProfileModal';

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
    default: return role;
  }
};

const getRoleBadgeStyle = (role) => {
  switch (role) {
    case 'Dorm_Manager':
      return {
        background: 'rgba(245, 158, 11, 0.15)',
        color: '#fbbf24',
        border: '1px solid rgba(245, 158, 11, 0.3)'
      };
    case 'Supervisor': case 'General_Supervisor':
      return {
        background: 'rgba(59, 130, 246, 0.15)',
        color: '#60a5fa',
        border: '1px solid rgba(59, 130, 246, 0.3)'
      };
    case 'Supervisor_Team_Leader': case 'Team_Leader':
      return {
        background: 'rgba(139, 92, 246, 0.15)',
        color: '#a78bfa',
        border: '1px solid rgba(139, 92, 246, 0.3)'
      };
    case 'Team_Member':
      return {
        background: 'rgba(99, 102, 241, 0.15)',
        color: '#818cf8',
        border: '1px solid rgba(99, 102, 241, 0.3)'
      };
    case 'Supervisor_System': case 'Internal_System_Officer':
      return {
        background: 'rgba(6, 182, 212, 0.15)',
        color: '#22d3ee',
        border: '1px solid rgba(6, 182, 212, 0.3)'
      };
    case 'Supervisor_Cleanliness': case 'Cleanliness_Officer':
      return {
        background: 'rgba(16, 185, 129, 0.15)',
        color: '#34d399',
        border: '1px solid rgba(16, 185, 129, 0.3)'
      };
    case 'Supervisor_Maintenance': case 'Maintenance_Officer':
      return {
        background: 'rgba(249, 115, 22, 0.15)',
        color: '#fb923c',
        border: '1px solid rgba(249, 115, 22, 0.3)'
      };
    case 'Guard': case 'Gate_Guard':
      return {
        background: 'rgba(16, 185, 129, 0.15)',
        color: '#34d399',
        border: '1px solid rgba(16, 185, 129, 0.3)'
      };
    case 'Technical_Support':
      return {
        background: 'rgba(59, 130, 246, 0.15)',
        color: '#60a5fa',
        border: '1px solid rgba(59, 130, 246, 0.3)'
      };
    case 'Data_Entry':
      return {
        background: 'rgba(236, 72, 153, 0.15)',
        color: '#f472b6',
        border: '1px solid rgba(236, 72, 153, 0.3)'
      };
    default:
      return {
        background: 'rgba(59, 130, 246, 0.15)',
        color: '#60a5fa',
        border: '1px solid rgba(59, 130, 246, 0.3)'
      };
  }
};

const Supervisors = () => {
  const currentRole = localStorage.getItem('role') || 'Supervisor';
  const isManagerOrGeneral = ['Dorm_Manager', 'General_Supervisor', 'Technical_Support'].includes(currentRole);
  
  // Tab controller: 'accounts' or 'attendance'
  const [activeTab, setActiveTab] = useState(isManagerOrGeneral ? 'accounts' : 'attendance');

  // ============================================================
  // TAB 1 STATE: SUPERVISORS ACCOUNTS CRUD
  // ============================================================
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [modalMode, setModalMode] = useState('create'); // 'create' or 'edit'
  const [selectedUser, setSelectedUser] = useState(null);
  const [showPassword, setShowPassword] = useState(false);

  // Form states
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [formRole, setFormRole] = useState('General_Supervisor');
  const [isActive, setIsActive] = useState(true);
  const [workHours, setWorkHours] = useState('');
  const [dormType, setDormType] = useState('both');
  
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [shifts, setShifts] = useState([]);

  // ============================================================
  // TAB 2 STATE: DAILY ATTENDANCE SYSTEM
  // ============================================================
  const [attendance, setAttendance] = useState([]);
  const [metrics, setMetrics] = useState({ present: 0, absent: 0, late: 0 });
  const [attendanceLoading, setAttendanceLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [actionLoading, setActionLoading] = useState(null); // stores staff_id currently mutating
  const [teamActionLoading, setTeamActionLoading] = useState(null); // stores team_id currently mutating in bulk
  const [successMsg, setSuccessMsg] = useState('');
  const [attError, setAttError] = useState('');
  const [loggedInName, setLoggedInName] = useState(localStorage.getItem('name') || '');
  const [selectedProfileStaffId, setSelectedProfileStaffId] = useState(null);

  // QR Attendance States (For Leader & Management)
  const [qrModalTeam, setQrModalTeam] = useState(null); // { teamId, teamName }
  const [qrLoading, setQrLoading] = useState(false);
  const [qrData, setQrData] = useState(null);
  const [qrError, setQrError] = useState('');
  const [qrFullscreen, setQrFullscreen] = useState(false);

  // Member Camera Scanner States
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [scanProcessing, setScanProcessing] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState('');
  const [cameraKey, setCameraKey] = useState(1);
  const [manualQrInput, setManualQrInput] = useState('');

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const token = localStorage.getItem('token');
        if (!token) return;
        const res = await axios.get(`${API_BASE_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (res.data.success && res.data.data.full_name) {
          setLoggedInName(res.data.data.full_name);
          localStorage.setItem('name', res.data.data.full_name);
        }
      } catch (err) {
        console.error("Failed to fetch profile:", err);
      }
    };
    fetchProfile();
  }, []);

  // ============================================================
  // TAB 1 ACTIONS: ACCOUNTS DIRECTORY
  // ============================================================
  const fetchUsers = useCallback(async () => {
    try {
      setUsersLoading(true);
      const token = localStorage.getItem('token');
      const genderFilter = localStorage.getItem('globalGenderFilter') || 'all';
      const res = await axios.get(`${API_BASE_URL}/api/users?gender=${genderFilter}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setUsers(res.data.data);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setUsersLoading(false);
    }
  }, []);

  const fetchShifts = useCallback(async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/attendance/shifts`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setShifts(res.data.data);
      }
    } catch (err) {
      console.error(err);
    }
  }, []);

  const handleOpenCreate = () => {
    setModalMode('create');
    setSelectedUser(null);
    setUsername('');
    setPassword('');
    setFullName('');
    setFormRole('General_Supervisor');
    setIsActive(true);
    setWorkHours('');
    setDormType('both');
    setError('');
    setShowModal(true);
  };

  const handleOpenEdit = (user) => {
    setModalMode('edit');
    setSelectedUser(user);
    setUsername(user.username);
    setPassword('');
    setFullName(user.full_name);
    setFormRole(user.role);
    setIsActive(user.is_active);
    setWorkHours(user.work_hours || '');
    setDormType(user.dorm_type || 'both');
    setError('');
    setShowModal(true);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const token = localStorage.getItem('token');
      
      if (modalMode === 'create') {
        const res = await axios.post(`${API_BASE_URL}/api/users`, {
          username,
          password,
          fullName,
          role: formRole,
          workHours,
          dormType
        }, {
          headers: { Authorization: `Bearer ${token}` }
        });
        
        if (res.data.success) {
          setUsers([...users, res.data.data]);
          setShowModal(false);
        }
      } else {
        const res = await axios.put(`${API_BASE_URL}/api/users/${selectedUser.user_id}`, {
          username,
          password: password.trim() !== '' ? password : undefined,
          fullName,
          role: formRole,
          isActive,
          workHours,
          dormType
        }, {
          headers: { Authorization: `Bearer ${token}` }
        });

        if (res.data.success) {
          setUsers(users.map(u => u.user_id === selectedUser.user_id ? res.data.data : u));
          setShowModal(false);
        }
      }
    } catch (err) {
      setError(err.response?.data?.message || 'حدث خطأ أثناء حفظ البيانات');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (userId, name) => {
    if (!window.confirm(`هل أنت متأكد من حذف الحساب الخاص بـ "${name}"؟`)) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.delete(`${API_BASE_URL}/api/users/${userId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        if (res.data.deactivated) {
          alert(res.data.message);
          fetchUsers();
        } else {
          setUsers(prev => prev.filter(u => u.user_id !== userId));
          if (res.data.message) {
            alert(res.data.message);
          }
        }
      }
    } catch (err) {
      alert(err.response?.data?.message || 'حدث خطأ أثناء حذف المستخدم');
    }
  };

  // ============================================================
  // TAB 2 ACTIONS: DAILY ATTENDANCE ROSTER
  // ============================================================
  const fetchAttendance = useCallback(async () => {
    try {
      setAttendanceLoading(true);
      setAttError('');
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const genderFilter = localStorage.getItem('globalGenderFilter') || 'all';

      const res = await axios.get(`${API_BASE_URL}/api/attendance/daily?date=${selectedDate}&gender=${genderFilter}`, { headers });
      
      if (res.data.success) {
        setAttendance(res.data.data);
        setMetrics(res.data.metrics);
      }
    } catch (err) {
      console.error(err);
      setAttError('فشل تحميل سجل حضور الموظفين');
    } finally {
      setAttendanceLoading(false);
    }
  }, [selectedDate]);

  const showAttToast = (msg, isSuccess = true) => {
    if (isSuccess) {
      setSuccessMsg(msg);
      setAttError('');
      setTimeout(() => setSuccessMsg(''), 4000);
    } else {
      setAttError(msg);
      setSuccessMsg('');
      setTimeout(() => setAttError(''), 4000);
    }
  };

  const handleCheckIn = async (staffId) => {
    setActionLoading(staffId);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const res = await axios.post(`${API_BASE_URL}/api/attendance/check-in`, { staffId, date: selectedDate }, { headers });
      
      if (res.data.success) {
        showAttToast(res.data.message || 'تم تسجيل الحضور بنجاح');
        fetchAttendance();
      }
    } catch (err) {
      showAttToast(err.response?.data?.message || 'فشل تسجيل الحضور للموظف', false);
    } finally {
      setActionLoading(null);
    }
  };

  const handleCheckOut = async (staffId) => {
    setActionLoading(staffId);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const res = await axios.post(`${API_BASE_URL}/api/attendance/check-out`, { staffId, date: selectedDate }, { headers });
      
      if (res.data.success) {
        showAttToast(res.data.message || 'تم تسجيل الانصراف بنجاح');
        fetchAttendance();
      }
    } catch (err) {
      showAttToast(err.response?.data?.message || 'فشل تسجيل الانصراف للموظف', false);
    } finally {
      setActionLoading(null);
    }
  };

  const handleTeamCheckIn = async (teamId, teamName) => {
    if (!window.confirm(`هل أنت متأكد من تحضير وتسجيل حضور كامل أعضاء "${teamName}" لهذا اليوم؟`)) return;
    setTeamActionLoading(`in-${teamId}`);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.post(`${API_BASE_URL}/api/attendance/team-check-in`, { teamId, date: selectedDate }, { headers });
      if (res.data.success) {
        showAttToast(res.data.message || 'تم تسجيل حضور أعضاء الفريق بنجاح');
        fetchAttendance();
      }
    } catch (err) {
      showAttToast(err.response?.data?.message || 'فشل تحضير الفريق', false);
    } finally {
      setTeamActionLoading(null);
    }
  };

  const handleTeamCheckOut = async (teamId, teamName) => {
    if (!window.confirm(`هل أنت متأكد من تسجيل انصراف كامل أعضاء "${teamName}" لهذا اليوم؟`)) return;
    setTeamActionLoading(`out-${teamId}`);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.post(`${API_BASE_URL}/api/attendance/team-check-out`, { teamId, date: selectedDate }, { headers });
      if (res.data.success) {
        showAttToast(res.data.message || 'تم تسجيل انصراف أعضاء الفريق بنجاح');
        fetchAttendance();
      }
    } catch (err) {
      showAttToast(err.response?.data?.message || 'فشل تسجيل انصراف الفريق', false);
    } finally {
      setTeamActionLoading(null);
    }
  };

  const handleDownloadExcel = () => {
    const token = localStorage.getItem('token');
    const url = `${API_BASE_URL}/api/reports/attendance?date=${selectedDate}&format=excel&token=${token}`;
    window.open(url, '_blank');
  };

  // ── Team Attendance QR (Leader & Management) ──
  const handleOpenTeamQR = async (teamId, teamName) => {
    setQrModalTeam({ teamId, teamName });
    setQrLoading(true);
    setQrData(null);
    setQrError('');
    setQrFullscreen(false);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.get(`${API_BASE_URL}/api/attendance/team-qr/${teamId}?date=${selectedDate}`, { headers });
      if (res.data.success) {
        setQrData(res.data.data);
      } else {
        setQrError(res.data.message || 'تعذر جلب رمز الـ QR لهذا الفريق');
      }
    } catch (err) {
      const msg = err.response?.data?.message || 'فشل توليد رمز QR لتحضير الفريق';
      setQrError(msg);
      showAttToast(msg, false);
    } finally {
      setQrLoading(false);
    }
  };

  // Live auto-refresh of attendance roster while leader's QR modal is open
  useEffect(() => {
    if (!qrModalTeam) return;
    const interval = setInterval(() => {
      fetchAttendance();
    }, 3000);
    return () => clearInterval(interval);
  }, [qrModalTeam, fetchAttendance]);

  // ── Member Attendance Scan ──
  const handleScanAttendanceQR = async (detectedCode) => {
    if (!detectedCode || scanProcessing) return;
    const cleanCode = String(detectedCode).trim();
    if (!cleanCode) return;

    setScanProcessing(true);
    setScanError('');
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      const res = await axios.post(`${API_BASE_URL}/api/attendance/scan-qr`, { qrToken: cleanCode }, { headers });
      if (res.data.success) {
        navigator.vibrate?.([60, 40, 60]);
        setScanResult(res.data);
        showAttToast(res.data.message || 'تم توثيق الحضور بنجاح!', true);
        fetchAttendance();
      } else {
        navigator.vibrate?.(200);
        setScanError(res.data.message || 'فشل تسجيل الحضور بهذا الرمز');
      }
    } catch (err) {
      navigator.vibrate?.(200);
      setScanError(err.response?.data?.message || 'فشل مسح رمز الحضور. تأكد من مسح الرمز من شاشة قائد فريقك.');
    } finally {
      setScanProcessing(false);
    }
  };

  // Helper to normalize Arabic names for comparison to avoid spelling/Hamza mismatches
  const normalizeArabicName = (str) => {
    if (!str) return '';
    return str
      .trim()
      .toLowerCase()
      .replace(/[أإآ]/g, 'ا')
      .replace(/ة/g, 'ه')
      .replace(/\s+/g, ' ');
  };

  // Find logged-in user's own record in the attendance list
  const myRecord = attendance.find(member => 
    normalizeArabicName(member.staff_name) === normalizeArabicName(loggedInName)
  );

  const isTeamLeader = ['Team_Leader', 'Supervisor_Team_Leader'].includes(currentRole);

  // Group attendance dynamically by team name
  // Dorm_Manager is the system administrator and does NOT appear in staff attendance rosters.
  const filteredAttendance = (
    (isManagerOrGeneral || isTeamLeader)
      ? attendance
      : myRecord && myRecord.team_id
        ? attendance.filter(member => member.team_id === myRecord.team_id)
        : attendance.filter(member => normalizeArabicName(member.staff_name) === normalizeArabicName(loggedInName))
  ).filter(member => member.team_role !== 'مدير السكن' && member.role !== 'Dorm_Manager');

  const groupedAttendance = filteredAttendance.reduce((acc, current) => {
    const teamName = current.team_name || 'كادر مستقل / Staff (No Team)';
    if (!acc[teamName]) {
      acc[teamName] = [];
    }
    acc[teamName].push(current);
    return acc;
  }, {});

  const sortedTeamNames = Object.keys(groupedAttendance).sort((a, b) => a.localeCompare(b, 'ar'));

  const getStatusBadge = (status) => {
    switch (status) {
      case 'Present':
        return <span className="status-badge status-active" style={{ fontSize: '0.75rem' }}><CheckCircle size={12}/> Present</span>;
      case 'Late':
        return <span className="status-badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: '1px solid rgba(245,158,11,0.2)', fontSize: '0.75rem' }}><Clock size={12}/> Late</span>;
      case 'Absent':
        return <span className="status-badge" style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#f87171', border: '1px solid rgba(239,68,68,0.2)', fontSize: '0.75rem' }}><ShieldAlert size={12}/> Absent</span>;
      default:
        return <span className="status-badge status-inactive" style={{ fontSize: '0.75rem' }}>{status}</span>;
    }
  };

  // ============================================================
  // EFFECT HOOKS
  // ============================================================
  useEffect(() => {
    fetchUsers();
    fetchShifts();
    if (activeTab === 'attendance') {
      fetchAttendance();
    }
  }, [activeTab, fetchUsers, fetchShifts, fetchAttendance]);

  const getShiftOptions = () => {
    const options = [];
    
    if (shifts && shifts.length > 0) {
      shifts.forEach(s => {
        const start = s.start_time ? s.start_time.substring(0, 5) : '';
        const end = s.end_time ? s.end_time.substring(0, 5) : '';
        const label = `${s.shift_name} (${start} - ${end})`;
        options.push({ value: label, label: label });
      });
    }
    
    const presets = [
      { value: 'دوام كامل (08:00 - 17:00)', label: 'دوام كامل (08:00 - 17:00)' }
    ];
    
    presets.forEach(p => {
      if (!options.some(opt => opt.value === p.value)) {
        options.push(p);
      }
    });

    return options;
  };

  return (
    <div className="fade-in" style={{ direction: 'rtl', fontFamily: "'Tajawal', sans-serif" }}>
      
      {/* Top Header */}
      <div className="topbar">
        <div>
          <h1>إدارة وحضور الكادر والطلب الإداري</h1>
          <p>
            {activeTab === 'accounts' 
              ? 'إضافة وتعديل وحذف حسابات مشرفي السكن وحراس البوابات' 
              : 'تسجيل الحضور والإنصراف وتوليد كشوفات الدوام لجامعة نجران'}
          </p>
        </div>
        
        <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center' }}>
          {activeTab === 'accounts' && isManagerOrGeneral && (
            <button className="btn btn-primary" onClick={handleOpenCreate}>
              <UserPlus size={20} /> إضافة حساب جديد
            </button>
          )}

          {activeTab === 'attendance' && (
            <>
              {/* Date Picker Input (For Manager, General Supervisor & Team Leader) */}
              {(isManagerOrGeneral || isTeamLeader) && (
                <div className="input-group" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(255,255,255,0.02)', padding: '0.3rem 0.8rem', borderRadius: '8px', border: '1px solid var(--border-color)' }}>
                  <Calendar size={18} color="var(--accent-primary)" />
                  <input 
                    type="date" 
                    className="input-field" 
                    style={{ margin: 0, background: 'none', border: 'none', color: 'white', padding: '0.3rem', width: '140px', cursor: 'pointer' }}
                    value={selectedDate}
                    onChange={e => setSelectedDate(e.target.value)}
                    onClick={(e) => e.target.showPicker && e.target.showPicker()}
                  />
                </div>
              )}

              <button className="btn btn-secondary" onClick={fetchAttendance} style={{ padding: '0.6rem 0.8rem' }}>
                <RefreshCw size={16} /> تحديث
              </button>
              
              {isManagerOrGeneral && (
                <button className="btn btn-primary" onClick={handleDownloadExcel} style={{ padding: '0.6rem 1rem', background: '#107c41', borderColor: '#0f6f3a', color: 'white' }}>
                  <FileSpreadsheet size={18} /> تصدير Excel اليوم
                </button>
              )}
            </>
          )}
        </div>
      </div>



      {/* Tabs Header - for Manager & General Supervisor */}
      {isManagerOrGeneral && (
        <div className="tabs-header-container">
          <button 
            style={{ padding: '1rem 0.5rem', background: 'none', border: 'none', color: activeTab === 'accounts' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'accounts' ? '2px solid var(--accent-primary)' : 'none', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            onClick={() => setActiveTab('accounts')}
          >
            <Users size={18} /> دليل المشرفين والحسابات
          </button>
          <button 
            style={{ padding: '1rem 0.5rem', background: 'none', border: 'none', color: activeTab === 'attendance' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'attendance' ? '2px solid var(--accent-primary)' : 'none', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
            onClick={() => setActiveTab('attendance')}
          >
            <Calendar size={18} /> تسجيل الحضور والانصراف اليومي
          </button>
        </div>
      )}

      {/* TAB 1 CONTENT: STAFF ACCOUNTS CRUD */}
      {activeTab === 'accounts' && isManagerOrGeneral && (
        <div className="glass-card slide-up" style={{ padding: '1.5rem', borderRadius: '16px' }}>
          <div className="table-container">
            <table className="data-table">
              <thead>
                <tr>
                  <th>الاسم الكامل</th>
                  <th>اسم المستخدم</th>
                  <th>الدور الوظيفي</th>
                  <th>السكن المخصص</th>
                  <th>وقت الدوام</th>
                  <th>الحالة</th>
                  <th>آخر تسجيل دخول</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {usersLoading ? (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '3rem' }}>
                      <div className="spinner" style={{ margin: '0 auto' }}></div>
                    </td>
                  </tr>
                ) : users.length === 0 ? (
                  <tr>
                    <td colSpan="8" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                      لا توجد حسابات مسجلة حالياً
                    </td>
                  </tr>
                ) : (
                  users.map(user => (
                    <tr key={user.user_id}>
                      <td style={{ fontWeight: '700' }}>
                        {user.role === 'Dorm_Manager' ? (
                          <span style={{ color: '#f8fafc' }}>{user.full_name}</span>
                        ) : (
                          <div 
                            style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', color: '#38bdf8' }}
                            onClick={() => setSelectedProfileStaffId(user.staff_id || `user-${user.user_id}`)}
                            title="انقر لعرض الملف الشخصي الكامل ونسبة الحضور"
                          >
                            <span>{user.full_name}</span>
                            <Award size={14} color="#fbbf24" />
                          </div>
                        )}
                        {user.team_name && (
                          <div style={{ fontSize: '0.75rem', color: '#a78bfa', marginTop: '0.25rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <Users size={12} />
                            <span>{user.team_name}</span>
                            {user.team_role && <span style={{ opacity: 0.85 }}>({user.team_role})</span>}
                          </div>
                        )}
                      </td>
                      <td style={{ fontFamily: 'monospace', color: 'var(--text-secondary)' }}>@{user.username}</td>
                      <td>
                        <span style={{ 
                          padding: '0.3rem 0.7rem', 
                          borderRadius: '12px', 
                          fontSize: '0.8rem',
                          fontWeight: 'bold',
                          ...getRoleBadgeStyle(user.role)
                        }}>
                          {getRoleLabel(user.role)}
                        </span>
                      </td>
                      <td>
                        {user.dorm_type === 'male' ? (
                          <span style={{ padding: '0.25rem 0.6rem', borderRadius: '12px', fontSize: '0.8rem', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.2)', fontWeight: 'bold' }}>سكن الطلاب</span>
                        ) : user.dorm_type === 'female' ? (
                          <span style={{ padding: '0.25rem 0.6rem', borderRadius: '12px', fontSize: '0.8rem', background: 'rgba(236, 72, 153, 0.15)', color: '#f472b6', border: '1px solid rgba(236, 72, 153, 0.2)', fontWeight: 'bold' }}>سكن الطالبات</span>
                        ) : (
                          <span style={{ padding: '0.25rem 0.6rem', borderRadius: '12px', fontSize: '0.8rem', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.2)', fontWeight: 'bold' }}>كلاهما (عام)</span>
                        )}
                      </td>
                      <td>
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-secondary)' }}>
                          <Clock size={15} style={{ color: 'var(--accent-primary)' }} />
                          {user.work_hours || 'غير محدد'}
                        </span>
                      </td>
                      <td>
                        {user.is_active ? (
                          <span className="status-badge status-active" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                            <UserCheck size={14} /> نشط
                          </span>
                        ) : (
                          <span className="status-badge status-inactive" style={{ display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                            <UserX size={14} /> معطل
                          </span>
                        )}
                      </td>
                      <td>
                        <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                          {user.last_login ? new Date(user.last_login).toLocaleString('ar-SA') : 'لم يدخل بعد'}
                        </span>
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '0.4rem' }}>
                          {user.role !== 'Dorm_Manager' && (
                            <button 
                              className="btn btn-secondary" 
                              style={{ padding: '0.4rem', borderRadius: '8px', color: '#38bdf8', borderColor: 'rgba(56, 189, 248, 0.3)' }}
                              onClick={() => setSelectedProfileStaffId(user.staff_id || `user-${user.user_id}`)}
                              title="عرض الملف الشخصي"
                            >
                              <Award size={16} color="#fbbf24" />
                            </button>
                          )}
                          {user.role === 'Dorm_Manager' && currentRole !== 'Dorm_Manager' && currentRole !== 'Technical_Support' ? (
                            <span 
                              style={{ 
                                padding: '0.4rem 0.6rem', 
                                borderRadius: '8px', 
                                background: 'rgba(255, 255, 255, 0.05)', 
                                color: 'var(--text-muted)', 
                                fontSize: '0.75rem',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem'
                              }}
                              title="حساب مدير السكن محمي"
                            >
                              <Shield size={14} /> محمي
                            </span>
                          ) : (
                            <>
                              <button 
                                className="btn btn-secondary" 
                                style={{ padding: '0.4rem', borderRadius: '8px' }}
                                onClick={() => handleOpenEdit(user)}
                                title="تعديل الحساب"
                              >
                                <Edit2 size={16} color="var(--accent-primary)" />
                              </button>
                              <button 
                                className="btn btn-secondary" 
                                style={{ padding: '0.4rem', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.05)' }}
                                onClick={() => handleDelete(user.user_id, user.full_name)}
                                title="حذف الحساب"
                              >
                                <Trash2 size={16} color="var(--accent-danger)" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2 CONTENT: DAILY ATTENDANCE ROSTER */}
      {activeTab === 'attendance' && (
        <div className="fade-in">
          
          {/* Attendance notifications */}
          {successMsg && (
            <div style={{ padding: '1rem', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', borderRadius: '8px', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckCircle size={20} /> {successMsg}
            </div>
          )}
          {attError && (
            <div style={{ padding: '1rem', background: 'rgba(239, 68, 68, 0.1)', color: '#f87171', borderRadius: '8px', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <X size={20} /> {attError}
            </div>
          )}

          {/* TOP KPI STRIP */}
          {currentRole === 'Dorm_Manager' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1.5rem', marginBottom: '2rem' }}>
              <div className="glass-card slide-up" style={{ borderTop: '3px solid #10b981', padding: '1.2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.4rem' }}>كادر متواجد (Present)</h3>
                    <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'white' }}>{metrics.present} موظف</span>
                  </div>
                  <div style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
                    <CheckCircle size={24} />
                  </div>
                </div>
              </div>

              <div className="glass-card slide-up" style={{ borderTop: '3px solid #fbbf24', padding: '1.2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.4rem' }}>كادر متأخر (Late)</h3>
                    <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'white' }}>{metrics.late} موظف</span>
                  </div>
                  <div style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24' }}>
                    <Clock size={24} />
                  </div>
                </div>
              </div>

              <div className="glass-card slide-up" style={{ borderTop: '3px solid #ef4444', padding: '1.2rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <h3 style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.4rem' }}>كادر غائب (Absent)</h3>
                    <span style={{ fontSize: '1.8rem', fontWeight: '800', color: 'white' }}>{metrics.absent} موظف</span>
                  </div>
                  <div style={{ padding: '0.6rem', borderRadius: 'var(--radius-sm)', background: 'rgba(239, 68, 68, 0.15)', color: '#ef4444' }}>
                    <ShieldAlert size={24} />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* QUICK QR ATTENDANCE BANNER */}
          <div 
            className="glass-card slide-up" 
            style={{ 
              marginBottom: '2rem', 
              padding: '1.2rem 1.5rem', 
              borderRadius: '16px',
              background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.7), rgba(15, 23, 42, 0.85))',
              border: '1px solid rgba(168, 85, 247, 0.35)',
              boxShadow: '0 8px 24px rgba(0, 0, 0, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1rem'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{
                width: '46px',
                height: '46px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #a855f7, #6366f1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: 'white',
                boxShadow: '0 4px 15px rgba(168, 85, 247, 0.4)'
              }}>
                <QrCode size={24} />
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  <span>نظام الحضور والانصراف الذكي عبر الـ QR Code</span>
                  <Sparkles size={15} color="#fbbf24" />
                </h3>
                <p style={{ margin: '0.25rem 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  الحضور والانصراف يتم حصرياً عبر الـ QR: يعرض قائد الفريق الرمز، ويمسحه العضو لتوثيق الحضور والانصراف فوراً.
                </p>
              </div>
            </div>

            <button
              className="btn btn-primary"
              style={{
                background: 'linear-gradient(135deg, #10b981, #059669)',
                padding: '0.6rem 1.3rem',
                borderRadius: '10px',
                fontSize: '0.9rem',
                fontWeight: 'bold',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                cursor: 'pointer'
              }}
              onClick={() => {
                setScanResult(null);
                setScanError('');
                setCameraKey(k => k + 1);
                setShowScannerModal(true);
              }}
            >
              <Camera size={18} />
              <span>مسح رمز الـ QR (حضور / انصراف)</span>
            </button>
          </div>

          {/* ATTENDANCE CARD ROSTER */}
          {attendanceLoading ? (
            <div style={{ display: 'flex', justifyContent: 'center', padding: '5rem 0' }}>
              <div className="spinner"></div>
            </div>
          ) : Object.keys(groupedAttendance).length === 0 ? (
            <div className="glass-card" style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Users size={50} style={{ marginBottom: '1.5rem', color: 'var(--text-muted)' }} />
              <h3>لا توجد بيانات حضور مدرجة لهذا اليوم</h3>
              <p>يرجى التوجه لمدير السكن لتسجيل الكادر والفرق بداخل النظام.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              {sortedTeamNames.map((teamName) => {
                const teamStaff = groupedAttendance[teamName];
                return (
                  <div key={teamName} className="glass-card slide-up" style={{ padding: '1.5rem', borderRadius: '16px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.8rem', flexWrap: 'wrap', gap: '0.8rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                        <Users size={20} color="var(--accent-primary)" />
                        <h2 style={{ margin: 0, fontSize: '1.2rem', color: 'white' }}>{teamName}</h2>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                        <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                          إجمالي الكادر بالفريق: <strong>{teamStaff.length}</strong> موظفين
                        </span>
                        {teamStaff[0]?.team_id && (
                          <div>
                            <button
                              className="btn"
                              style={{ 
                                background: 'linear-gradient(135deg, rgba(168, 85, 247, 0.35), rgba(147, 51, 234, 0.5))', 
                                color: '#ffffff', 
                                border: '1px solid rgba(168, 85, 247, 0.65)', 
                                padding: '0.45rem 1.1rem', 
                                fontSize: '0.85rem', 
                                borderRadius: '10px', 
                                display: 'flex', 
                                alignItems: 'center', 
                                gap: '0.45rem',
                                fontWeight: 'bold',
                                boxShadow: '0 4px 15px rgba(168, 85, 247, 0.35)',
                                cursor: 'pointer'
                              }}
                              onClick={() => handleOpenTeamQR(teamStaff[0].team_id, teamName)}
                              title="عرض رمز QR للحضور والانصراف الذكي لهذا الفريق على الشاشة"
                            >
                              <QrCode size={16} color="#ffffff" />
                              <span>رمز QR لتحضير الفريق</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="table-container">
                      <table className="data-table">
                        <thead>
                          <tr>
                            <th>اسم الموظف</th>
                            <th>ساعات الدوام (Shift)</th>
                            <th>وقت الحضور</th>
                            <th>وقت الانصراف</th>
                            <th>الحالة</th>
                            <th style={{ textAlign: 'center' }}>توثيق الـ QR</th>
                          </tr>
                        </thead>
                        <tbody>
                          {teamStaff.map(member => {
                            const shiftHours = member.start_time && member.end_time 
                              ? `${member.start_time.substring(0, 5)} - ${member.end_time.substring(0, 5)}`
                              : 'غير محدد';
                              
                            const inTime = member.check_in_time 
                              ? new Date(member.check_in_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
                              : '—';
                              
                            const outTime = member.check_out_time 
                              ? new Date(member.check_out_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: false })
                              : '—';

                            return (
                              <tr key={member.staff_id}>
                                <td>
                                  <div 
                                    style={{ fontWeight: 'bold', color: '#38bdf8', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
                                    onClick={() => setSelectedProfileStaffId(member.staff_id)}
                                    title="انقر لعرض شاشة ملف العضو ونسبة الحضور"
                                  >
                                    <span>{member.staff_name}</span>
                                    <Award size={14} color="#fbbf24" />
                                  </div>
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginTop: '0.25rem', flexWrap: 'wrap' }}>
                                    {member.team_role && (
                                      <span style={{ 
                                        fontSize: '0.7rem', 
                                        padding: '0.1rem 0.45rem', 
                                        borderRadius: '6px',
                                        fontWeight: member.team_role === 'قائد فريق' ? 'bold' : '500',
                                        background: member.team_role === 'قائد فريق' ? 'rgba(168, 85, 247, 0.2)' : member.team_role === 'مشرف عام' ? 'rgba(59, 130, 246, 0.2)' : 'rgba(255, 255, 255, 0.06)',
                                        color: member.team_role === 'قائد فريق' ? '#c084fc' : member.team_role === 'مشرف عام' ? '#60a5fa' : 'var(--text-secondary)',
                                        border: member.team_role === 'قائد فريق' ? '1px solid rgba(168, 85, 247, 0.35)' : member.team_role === 'مشرف عام' ? '1px solid rgba(59, 130, 246, 0.35)' : '1px solid rgba(255, 255, 255, 0.1)'
                                      }}>
                                        {member.team_role === 'قائد فريق' ? '⭐ قائد الفريق' : member.team_role === 'مشرف عام' ? '👑 مشرف عام' : member.team_role}
                                      </span>
                                    )}
                                    {member.staff_phone && (
                                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                                        <Phone size={10} /> {member.staff_phone}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td>
                                  <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
                                    <Clock size={12} /> {shiftHours}
                                  </span>
                                </td>
                                <td style={{ fontFamily: 'monospace', fontWeight: 'bold' }}>{inTime}</td>
                                <td style={{ fontFamily: 'monospace', fontWeight: 'bold' }}>{outTime}</td>
                                <td>{getStatusBadge(member.status)}</td>
                                <td style={{ width: '220px', textAlign: 'center' }}>
                                  <div style={{ display: 'flex', justifyContent: 'center' }}>
                                    {!member.check_in_time ? (
                                      <span 
                                        style={{ 
                                          background: 'rgba(239, 68, 68, 0.1)', 
                                          color: '#f87171', 
                                          border: '1px solid rgba(239, 68, 68, 0.25)', 
                                          padding: '0.35rem 0.8rem', 
                                          borderRadius: '20px', 
                                          display: 'inline-flex', 
                                          alignItems: 'center', 
                                          gap: '0.4rem', 
                                          fontSize: '0.8rem', 
                                          fontWeight: '600' 
                                        }}
                                        title="الحضور يتم حصرياً بمسح رمز QR الخاص بقائد الفريق"
                                      >
                                        <QrCode size={13} color="#f87171" />
                                        بانتظار مسح الـ QR
                                      </span>
                                    ) : !member.check_out_time ? (
                                      <span 
                                        style={{ 
                                          background: 'rgba(16, 185, 129, 0.12)', 
                                          color: '#34d399', 
                                          border: '1px solid rgba(16, 185, 129, 0.3)', 
                                          padding: '0.35rem 0.8rem', 
                                          borderRadius: '20px', 
                                          display: 'inline-flex', 
                                          alignItems: 'center', 
                                          gap: '0.4rem', 
                                          fontSize: '0.8rem', 
                                          fontWeight: '600' 
                                        }}
                                        title="تم توثيق الحضور عبر الـ QR - يمسح الرمز مرة أخرى لتوثيق الانصراف"
                                      >
                                        <CheckCircle size={13} color="#34d399" />
                                        حاضر (بانتظار الانصراف)
                                      </span>
                                    ) : (
                                      <span 
                                        style={{ 
                                          background: 'rgba(59, 130, 246, 0.12)', 
                                          color: '#60a5fa', 
                                          border: '1px solid rgba(59, 130, 246, 0.3)', 
                                          padding: '0.35rem 0.8rem', 
                                          borderRadius: '20px', 
                                          display: 'inline-flex', 
                                          alignItems: 'center', 
                                          gap: '0.4rem', 
                                          fontSize: '0.8rem', 
                                          fontWeight: '600' 
                                        }}
                                        title="تم توثيق الحضور والانصراف بالكامل عبر الـ QR Code"
                                      >
                                        <Check size={14} color="#60a5fa" />
                                        تم الحضور والانصراف بالـ QR ✅
                                      </span>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Creation/Edit Dialog Modal */}
      {showModal && (
        <div style={{ 
          position: 'fixed', 
          top: 0, left: 0, right: 0, bottom: 0, 
          background: 'rgba(0,0,0,0.7)', 
          display: 'flex', alignItems: 'center', justifyContent: 'center', 
          zIndex: 100, 
          backdropFilter: 'blur(8px)' 
        }} onClick={() => setShowModal(false)}>
          
          <div className="glass-card fade-in" style={{ 
            width: '100%', 
            maxWidth: '450px',
            border: '1px solid var(--border-color)',
            boxShadow: 'var(--shadow-glow)',
            background: 'var(--bg-secondary)'
          }} onClick={e => e.stopPropagation()}>
            
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '1.5rem' }}>
              <div style={{ 
                padding: '0.6rem', 
                borderRadius: '12px', 
                background: 'rgba(59, 130, 246, 0.15)', 
                color: 'var(--accent-primary)' 
              }}>
                <Shield size={22} />
              </div>
              <h2 style={{ margin: 0 }}>
                {modalMode === 'create' ? 'إضافة حساب جديد' : 'تعديل بيانات الحساب'}
              </h2>
            </div>

            {error && (
              <div style={{ 
                padding: '0.8rem', 
                background: 'rgba(239, 68, 68, 0.15)', 
                border: '1px solid var(--accent-danger)', 
                borderRadius: '8px', 
                color: '#f87171', 
                marginBottom: '1rem',
                fontSize: '0.9rem'
              }}>
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group">
                <label className="input-label">الاسم الكامل للمشرف / الحارس</label>
                <input 
                  type="text" 
                  className="input-field" 
                  required 
                  value={fullName} 
                  onChange={e => setFullName(e.target.value)} 
                  placeholder="مثال: أحمد عبد الله"
                />
              </div>

              <div className="input-group">
                <label className="input-label">اسم المستخدم (بالأحرف الإنجليزية)</label>
                <input 
                  type="text" 
                  className="input-field" 
                  required 
                  value={username} 
                  onChange={e => setUsername(e.target.value.toLowerCase().replace(/\s+/g, ''))} 
                  placeholder="مثال: ahmad_1"
                />
              </div>

              <div className="input-group">
                <label className="input-label">
                  {modalMode === 'create' ? 'كلمة المرور' : 'كلمة المرور الجديدة'}
                  {modalMode === 'edit' && <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginRight: '0.5rem' }}>(اتركه فارغاً للاحتفاظ بالقديمة)</span>}
                </label>
                <div style={{ position: 'relative' }}>
                  <input 
                    type={showPassword ? "text" : "password"} 
                    className="input-field" 
                    required={modalMode === 'create'}
                    value={password} 
                    onChange={e => setPassword(e.target.value)} 
                    placeholder={modalMode === 'create' ? "أدخل كلمة مرور قوية" : "تحديث كلمة المرور"}
                    style={{ paddingLeft: '2.5rem' }}
                  />
                  <button 
                    type="button" 
                    onClick={() => setShowPassword(!showPassword)}
                    style={{ 
                      position: 'absolute', 
                      left: '0.7rem', 
                      top: '50%', 
                      transform: 'translateY(-50%)', 
                      background: 'none', 
                      border: 'none', 
                      color: 'var(--text-muted)', 
                      cursor: 'pointer' 
                    }}
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              <div className="input-group">
                <label className="input-label">الدور الوظيفي</label>
                <select 
                  className="input-field" 
                  value={formRole} 
                  onChange={e => setFormRole(e.target.value)}
                >
                  {['Dorm_Manager', 'Technical_Support'].includes(currentRole) && (
                    <option value="Dorm_Manager">مدير السكن</option>
                  )}
                  <option value="General_Supervisor">مشرف عام</option>
                  <option value="Team_Leader">قائد فريق</option>
                  <option value="Team_Member">عضو فريق</option>
                  <option value="Gate_Guard">حارس</option>
                  <option value="Technical_Support">الدعم الفني</option>
                </select>
              </div>

              <div className="input-group">
                <label className="input-label">السكن المخصص للعمل</label>
                <select 
                  className="input-field" 
                  value={dormType} 
                  onChange={e => setDormType(e.target.value)}
                >
                  <option value="both">كلاهما / سكن عام</option>
                  <option value="male">سكن الطلاب (ذكور)</option>
                  <option value="female">سكن الطالبات (إناث)</option>
                </select>
              </div>

              <div className="input-group">
                <label className="input-label">وقت الدوام / ساعات العمل</label>
                <div style={{ position: 'relative' }}>
                  <select 
                    className="input-field" 
                    value={workHours} 
                    onChange={e => setWorkHours(e.target.value)}
                    style={{ paddingLeft: '2.5rem' }}
                  >
                    <option value="">اختر وقت الدوام...</option>
                    {getShiftOptions().map((opt, idx) => (
                      <option key={idx} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                  <div style={{ 
                    position: 'absolute', 
                    left: '0.7rem', 
                    top: '50%', 
                    transform: 'translateY(-50%)', 
                    color: 'var(--text-muted)',
                    pointerEvents: 'none'
                  }}>
                    <Clock size={18} />
                  </div>
                </div>
              </div>

              {modalMode === 'edit' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', padding: '0.5rem 0' }}>
                  <input 
                    type="checkbox" 
                    id="isActiveCheck" 
                    checked={isActive} 
                    onChange={e => setIsActive(e.target.checked)} 
                    style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                  />
                  <label htmlFor="isActiveCheck" style={{ fontWeight: 'bold', cursor: 'pointer', userSelect: 'none' }}>
                    الحساب نشط ومسموح له بالدخول
                  </label>
                </div>
              )}

              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={saving}>
                  {saving ? 'جاري الحفظ...' : 'حفظ البيانات'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STAFF PROFILE & ATTENDANCE PROGRESS MODAL */}
      {selectedProfileStaffId && (
        <StaffProfileModal 
          staffId={selectedProfileStaffId} 
          onClose={() => setSelectedProfileStaffId(null)} 
        />
      )}

      {/* ── 1. LEADER TEAM ATTENDANCE QR MODAL ── */}
      {qrModalTeam && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: qrFullscreen ? '#060a12' : 'rgba(0, 0, 0, 0.85)',
          backdropFilter: 'blur(12px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: qrFullscreen ? '1rem' : '1.5rem',
          overflowY: 'auto'
        }}>
          <div 
            className="glass-card fade-in"
            style={{
              maxWidth: qrFullscreen ? '100%' : '560px',
              width: '100%',
              borderRadius: qrFullscreen ? '0px' : '24px',
              border: '1px solid rgba(168, 85, 247, 0.4)',
              background: 'linear-gradient(145deg, rgba(15, 23, 42, 0.95), rgba(30, 41, 59, 0.98))',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.6), 0 0 40px rgba(168, 85, 247, 0.2)',
              padding: qrFullscreen ? '2rem' : '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              position: 'relative'
            }}
          >
            {/* Top Action Controls */}
            <div style={{
              width: '100%',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '1rem',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              paddingBottom: '0.8rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <div style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg, #a855f7, #6366f1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'white'
                }}>
                  <QrCode size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'white' }}>
                    رمز تحضير الفريق الذكي (Live QR)
                  </h3>
                  <span style={{ fontSize: '0.8rem', color: '#c084fc', fontWeight: 'bold' }}>
                    {qrModalTeam.teamName}
                  </span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  className="btn btn-secondary"
                  style={{ padding: '0.45rem', borderRadius: '8px' }}
                  onClick={() => handleOpenTeamQR(qrModalTeam.teamId, qrModalTeam.teamName)}
                  title="تحديث الرمز"
                >
                  <RefreshCw size={16} />
                </button>
                <button
                  className="btn btn-secondary"
                  style={{ padding: '0.45rem', borderRadius: '8px' }}
                  onClick={() => setQrFullscreen(!qrFullscreen)}
                  title={qrFullscreen ? "تصغير الشاشة" : "تكبير ملء الشاشة"}
                >
                  {qrFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
                <button
                  className="btn btn-secondary"
                  style={{ padding: '0.45rem', borderRadius: '8px', color: '#f87171' }}
                  onClick={() => { setQrModalTeam(null); setQrFullscreen(false); }}
                  title="إغلاق"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Shift & Time Details */}
            {qrData && (
              <div style={{
                display: 'flex',
                gap: '1rem',
                justifyContent: 'center',
                flexWrap: 'wrap',
                marginBottom: '1.25rem',
                width: '100%'
              }}>
                <span style={{
                  fontSize: '0.8rem',
                  padding: '0.25rem 0.65rem',
                  borderRadius: '20px',
                  background: 'rgba(59, 130, 246, 0.15)',
                  color: '#60a5fa',
                  border: '1px solid rgba(59, 130, 246, 0.3)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem'
                }}>
                  <Clock size={13} /> وردية الدوام: {qrData.shiftHours} ({qrData.shiftName || 'أساسي'})
                </span>
                <span style={{
                  fontSize: '0.8rem',
                  padding: '0.25rem 0.65rem',
                  borderRadius: '20px',
                  background: 'rgba(16, 185, 129, 0.15)',
                  color: '#34d399',
                  border: '1px solid rgba(16, 185, 129, 0.3)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem'
                }}>
                  <Calendar size={13} /> {qrData.date}
                </span>
                <span style={{
                  fontSize: '0.8rem',
                  padding: '0.25rem 0.65rem',
                  borderRadius: '20px',
                  background: 'rgba(168, 85, 247, 0.15)',
                  color: '#d8b4fe',
                  border: '1px solid rgba(168, 85, 247, 0.3)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem'
                }}>
                  👑 القائد: {qrData.leaderName}
                </span>
              </div>
            )}

            {/* QR Code Canvas Card */}
            {qrLoading ? (
              <div style={{ padding: '3.5rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
                <div className="spinner" />
                <span style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>جاري توليد وتشفير رمز الـ QR لجلسة الفريق...</span>
              </div>
            ) : qrError ? (
              <div style={{
                padding: '2rem 1.5rem',
                borderRadius: '16px',
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.3)',
                color: '#f87171',
                textAlign: 'center',
                margin: '1rem 0',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '0.8rem'
              }}>
                <AlertOctagon size={40} color="#f87171" />
                <h4 style={{ margin: 0, fontSize: '1rem', color: '#fca5a5' }}>{qrError}</h4>
                <button
                  className="btn btn-secondary"
                  style={{
                    padding: '0.5rem 1.3rem',
                    fontSize: '0.85rem',
                    borderRadius: '10px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    cursor: 'pointer'
                  }}
                  onClick={() => handleOpenTeamQR(qrModalTeam.teamId, qrModalTeam.teamName)}
                >
                  <RefreshCw size={14} />
                  <span>إعادة المحاولة</span>
                </button>
              </div>
            ) : qrData?.qrImage ? (
              <div style={{
                background: '#ffffff',
                padding: qrFullscreen ? '1.8rem' : '1.25rem',
                borderRadius: '24px',
                boxShadow: '0 15px 40px rgba(0, 0, 0, 0.5), 0 0 25px rgba(168, 85, 247, 0.35)',
                display: 'inline-block',
                textAlign: 'center',
                marginBottom: '1rem'
              }}>
                <img 
                  src={qrData.qrImage} 
                  alt="Team Attendance QR" 
                  style={{ 
                    width: qrFullscreen ? '360px' : '260px', 
                    height: qrFullscreen ? '360px' : '260px', 
                    display: 'block', 
                    margin: '0 auto',
                    borderRadius: '12px'
                  }} 
                />
                <div style={{
                  color: '#0f172a',
                  fontWeight: '800',
                  fontSize: '0.85rem',
                  marginTop: '0.6rem',
                  letterSpacing: '0.3px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '0.3rem'
                }}>
                  <Smartphone size={16} color="#7c3aed" />
                  <span>امسح بكاميرا هاتفك لتسجيل الحضور فوراً</span>
                </div>
              </div>
            ) : null}

            {/* Live Real-time Attendance Metrics for this team */}
            {(() => {
              const currentTeamStaff = groupedAttendance[qrModalTeam.teamName] || [];
              const presentCount = currentTeamStaff.filter(m => m.status === 'Present' || m.status === 'Late' || m.check_in_time).length;
              const totalCount = currentTeamStaff.length;
              const percent = totalCount > 0 ? Math.round((presentCount / totalCount) * 100) : 0;

              return (
                <div style={{ width: '100%', marginTop: '0.5rem' }}>
                  {/* Progress Header */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', fontSize: '0.88rem' }}>
                    <span style={{ color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                      <Users size={16} color="#38bdf8" />
                      <span>حالة تحضير أعضاء الفريق المباشرة:</span>
                    </span>
                    <strong style={{ color: percent === 100 ? '#34d399' : '#fbbf24', fontSize: '0.95rem' }}>
                      {presentCount} من أصل {totalCount} عضو حاضر ({percent}%)
                    </strong>
                  </div>

                  {/* Progress Bar */}
                  <div style={{
                    width: '100%',
                    height: '8px',
                    borderRadius: '999px',
                    background: 'rgba(255, 255, 255, 0.08)',
                    overflow: 'hidden',
                    marginBottom: '1rem'
                  }}>
                    <div style={{
                      height: '100%',
                      width: `${percent}%`,
                      background: percent === 100 
                        ? 'linear-gradient(90deg, #10b981, #059669)' 
                        : 'linear-gradient(90deg, #a855f7, #3b82f6)',
                      transition: 'width 0.4s ease'
                    }} />
                  </div>

                  {/* Members Chips Roster */}
                  <div style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    gap: '0.5rem',
                    maxHeight: qrFullscreen ? '180px' : '120px',
                    overflowY: 'auto',
                    padding: '0.3rem',
                    borderRadius: '12px',
                    background: 'rgba(0, 0, 0, 0.25)',
                    border: '1px solid rgba(255, 255, 255, 0.05)'
                  }}>
                    {currentTeamStaff.map(member => {
                      const isPresent = member.status === 'Present' || member.status === 'Late' || member.check_in_time;
                      const timeStr = member.check_in_time 
                        ? new Date(member.check_in_time).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })
                        : '';

                      return (
                        <div 
                          key={member.staff_id}
                          style={{
                            padding: '0.35rem 0.7rem',
                            borderRadius: '10px',
                            fontSize: '0.78rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.4rem',
                            background: isPresent ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 255, 255, 0.05)',
                            color: isPresent ? '#34d399' : 'var(--text-muted)',
                            border: isPresent ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(255, 255, 255, 0.08)',
                            fontWeight: isPresent ? 'bold' : 'normal'
                          }}
                        >
                          {isPresent ? <CheckCircle size={13} color="#10b981" /> : <Clock size={13} color="#94a3b8" />}
                          <span>{member.staff_name}</span>
                          {isPresent && <span style={{ fontSize: '0.72rem', opacity: 0.85 }}>({timeStr})</span>}
                          {!isPresent && <span style={{ fontSize: '0.7rem', opacity: 0.6 }}>(بانتظار المسح)</span>}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* Live Indicator Footer */}
            <div style={{
              marginTop: '1.2rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.78rem',
              color: '#34d399'
            }}>
              <span style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: '#10b981',
                boxShadow: '0 0 10px #10b981',
                display: 'inline-block'
              }} />
              <span>البث المباشر نشط: يتم تحديث حالة الحضور في شاشتك فور مسح العضو للرمز دون حاجة للتحديث.</span>
            </div>
          </div>
        </div>
      )}

      {/* ── 2. MEMBER CAMERA SCANNER MODAL ── */}
      {showScannerModal && (
        <div style={{
          position: 'fixed',
          top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0, 0, 0, 0.88)',
          backdropFilter: 'blur(12px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 10000,
          padding: '1.25rem'
        }}>
          <div 
            className="glass-card fade-in"
            style={{
              maxWidth: '520px',
              width: '100%',
              borderRadius: '24px',
              border: '1px solid rgba(16, 185, 129, 0.4)',
              background: 'linear-gradient(145deg, rgba(15, 23, 42, 0.95), rgba(30, 41, 59, 0.98))',
              boxShadow: '0 25px 60px rgba(0, 0, 0, 0.6), 0 0 35px rgba(16, 185, 129, 0.25)',
              padding: '1.75rem',
              display: 'flex',
              flexDirection: 'column',
              position: 'relative'
            }}
          >
            {/* Header */}
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginBottom: '1.2rem',
              borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
              paddingBottom: '0.8rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <div style={{
                  width: '38px',
                  height: '38px',
                  borderRadius: '10px',
                  background: 'linear-gradient(135deg, #10b981, #059669)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: 'white'
                }}>
                  <Camera size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'white' }}>
                    مسح رمز QR للتحضير
                  </h3>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                    وجّه الكاميرا نحو شاشة قائد الفريق
                  </span>
                </div>
              </div>

              <button
                className="btn btn-secondary"
                style={{ padding: '0.45rem', borderRadius: '8px' }}
                onClick={() => { setShowScannerModal(false); setScanResult(null); setScanError(''); }}
              >
                <X size={18} />
              </button>
            </div>

            {/* Celebratory Success View */}
            {scanResult ? (
              <div style={{
                textAlign: 'center',
                padding: '1.5rem 0.5rem',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: '1rem'
              }}>
                <div style={{
                  width: '76px',
                  height: '76px',
                  borderRadius: '50%',
                  background: 'rgba(16, 185, 129, 0.2)',
                  border: '3px solid #10b981',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 0 30px rgba(16, 185, 129, 0.5)'
                }}>
                  <CheckCircle2 size={44} color="#10b981" />
                </div>

                <h2 style={{ margin: 0, color: '#34d399', fontSize: '1.35rem' }}>
                  {scanResult.message || 'تم توثيق الحضور بنجاح!'}
                </h2>

                <div style={{
                  width: '100%',
                  background: 'rgba(255, 255, 255, 0.04)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  borderRadius: '16px',
                  padding: '1.2rem',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.65rem',
                  fontSize: '0.9rem',
                  textAlign: 'right'
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>اسم الموظف:</span>
                    <strong style={{ color: 'white' }}>{scanResult.data?.staffName || '—'}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>الفريق:</span>
                    <strong style={{ color: '#c084fc' }}>{scanResult.data?.teamName || '—'}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>وقت التوثيق:</span>
                    <strong style={{ color: '#60a5fa' }}>
                      {scanResult.data?.time ? new Date(scanResult.data.time).toLocaleTimeString('ar-SA') : 'الآن'}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span style={{ color: 'var(--text-muted)' }}>الحالة المعتمدة:</span>
                    <strong style={{ color: scanResult.data?.status === 'Late' ? '#fbbf24' : '#34d399' }}>
                      {scanResult.data?.status === 'Late' ? 'متأخر (Late)' : 'حاضر (Present)'}
                    </strong>
                  </div>
                  {scanResult.data?.leaderName && (
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: 'var(--text-muted)' }}>بإشراف قائد الفريق:</span>
                      <strong style={{ color: 'white' }}>{scanResult.data.leaderName}</strong>
                    </div>
                  )}
                </div>

                <button
                  className="btn btn-primary"
                  style={{
                    width: '100%',
                    padding: '0.8rem',
                    borderRadius: '12px',
                    fontSize: '1rem',
                    fontWeight: 'bold',
                    marginTop: '0.5rem'
                  }}
                  onClick={() => {
                    setShowScannerModal(false);
                    setScanResult(null);
                  }}
                >
                  تم (إغلاق)
                </button>
              </div>
            ) : (
              <>
                {/* Camera Viewfinder */}
                <div style={{
                  position: 'relative',
                  borderRadius: '20px',
                  overflow: 'hidden',
                  border: '2px solid rgba(16, 185, 129, 0.5)',
                  background: '#000000',
                  minHeight: '300px',
                  boxShadow: '0 10px 30px rgba(0, 0, 0, 0.5)'
                }}>
                  <Scanner 
                    key={cameraKey}
                    onScan={(detectedCodes) => {
                      if (detectedCodes && detectedCodes.length > 0) {
                        const code = detectedCodes[0]?.rawValue;
                        if (code && !scanProcessing) {
                          handleScanAttendanceQR(code);
                        }
                      }
                    }}
                    onError={(err) => {
                      console.error('Camera scanner error:', err);
                      setScanError(err?.message || 'تعذر تشغيل كاميرا الجوال');
                    }}
                    formats={['qr_code']}
                    scanDelay={400}
                    allowMultiple={true}
                    components={{ finder: true, torch: true }}
                    styles={{
                      container: { width: '100%', height: '100%', minHeight: '300px' },
                      video: { width: '100%', height: '100%', objectFit: 'cover' }
                    }}
                  />

                  {/* Processing Overlay */}
                  {scanProcessing && (
                    <div style={{
                      position: 'absolute',
                      top: 0, left: 0, right: 0, bottom: 0,
                      background: 'rgba(0, 0, 0, 0.75)',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '0.8rem',
                      zIndex: 10
                    }}>
                      <div className="spinner" />
                      <span style={{ color: '#34d399', fontWeight: 'bold' }}>جاري توثيق الحضور في النظام...</span>
                    </div>
                  )}
                </div>

                {/* Error Banner */}
                {scanError && (
                  <div style={{
                    marginTop: '1rem',
                    padding: '0.8rem 1rem',
                    background: 'rgba(239, 68, 68, 0.15)',
                    border: '1px solid rgba(239, 68, 68, 0.3)',
                    borderRadius: '12px',
                    color: '#f87171',
                    fontSize: '0.88rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.6rem'
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <AlertOctagon size={18} color="#ef4444" style={{ flexShrink: 0 }} />
                      <span>{scanError}</span>
                    </div>
                    <button
                      className="btn btn-secondary"
                      style={{ padding: '0.3rem 0.6rem', fontSize: '0.78rem' }}
                      onClick={() => { setScanError(''); setCameraKey(k => k + 1); }}
                    >
                      إعادة المحاولة
                    </button>
                  </div>
                )}

                {/* Manual Fallback Input */}
                <div style={{ marginTop: '1.25rem', borderTop: '1px solid rgba(255, 255, 255, 0.08)', paddingTop: '1rem' }}>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '0.5rem', display: 'block' }}>
                    أو الصق رمز التحضير يدوياً إذا تعذرت الكاميرا:
                  </span>
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (manualQrInput.trim()) {
                        handleScanAttendanceQR(manualQrInput.trim());
                      }
                    }}
                    style={{ display: 'flex', gap: '0.5rem' }}
                  >
                    <input
                      type="text"
                      className="input-field"
                      placeholder="الصق رمز التحضير هنا..."
                      value={manualQrInput}
                      onChange={e => setManualQrInput(e.target.value)}
                      style={{ flex: 1, marginBottom: 0, fontSize: '0.85rem' }}
                    />
                    <button type="submit" className="btn btn-primary" disabled={scanProcessing || !manualQrInput.trim()}>
                      تحضير
                    </button>
                  </form>
                </div>
              </>
            )}
          </div>
        </div>
      )}

    </div>
  );
};

export default Supervisors;
