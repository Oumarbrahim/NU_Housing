import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { 
  Users, Clock, Trash2, Edit2, Shield, Phone, 
  Check, X, RefreshCw, Layers, UserPlus, Briefcase, Eye, Award 
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import StaffProfileModal from '../components/StaffProfileModal';

const TeamShiftManagement = () => {
  const [shifts, setShifts] = useState([]);
  const [teams, setTeams] = useState([]);
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  
  // Profile modal state
  const [profileModalStaffId, setProfileModalStaffId] = useState(null);

  // Modals & Mode controls
  const [activeTab, setActiveTab] = useState('staff'); // staff, teams, shifts
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [showTeamModal, setShowTeamModal] = useState(false);
  const [showStaffModal, setShowStaffModal] = useState(false);
  
  // Shift Form State
  const [editingShiftId, setEditingShiftId] = useState(null);
  const [shiftName, setShiftName] = useState('');
  const [startTime, setStartTime] = useState('08:00');
  const [endTime, setEndTime] = useState('16:00');

  // Team Form State
  const [editingTeamId, setEditingTeamId] = useState(null);
  const [teamName, setTeamName] = useState('');
  const [teamShiftId, setTeamShiftId] = useState('');
  const [teamShiftType, setTeamShiftType] = useState('existing'); // 'existing' or 'custom'
  const [teamStartTime, setTeamStartTime] = useState('08:00');
  const [teamEndTime, setTeamEndTime] = useState('16:00');
  const [teamDormType, setTeamDormType] = useState('both');

  // Staff Form State
  const [editingStaffId, setEditingStaffId] = useState(null);
  const [staffFullName, setStaffFullName] = useState('');
  const [staffPhone, setStaffPhone] = useState('');
  const [staffTeamId, setStaffTeamId] = useState('');
  const [staffTeamRole, setStaffTeamRole] = useState('');
  const [staffIsActive, setStaffIsActive] = useState(true);
  const [staffDormType, setStaffDormType] = useState('both');

  // General Status States
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const role = localStorage.getItem('role');

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const genderFilter = localStorage.getItem('globalGenderFilter') || 'all';

      const [shiftsRes, teamsRes, staffRes] = await Promise.all([
        axios.get(`${API_BASE_URL}/api/attendance/shifts`, { headers }),
        axios.get(`${API_BASE_URL}/api/attendance/teams?gender=${genderFilter}`, { headers }),
        axios.get(`${API_BASE_URL}/api/attendance/staff?gender=${genderFilter}`, { headers })
      ]);

      if (shiftsRes.data.success) setShifts(shiftsRes.data.data);
      if (teamsRes.data.success) setTeams(teamsRes.data.data);
      if (staffRes.data.success) setStaff(staffRes.data.data);

    } catch (err) {
      console.error(err);
      setError('فشل تحميل معلومات الكادر والورديات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Toast Helpers
  const showToast = (msg, isSuccess = true) => {
    if (isSuccess) {
      setSuccess(msg);
      setError('');
      setTimeout(() => setSuccess(''), 4000);
    } else {
      setError(msg);
      setSuccess('');
      setTimeout(() => setError(''), 4000);
    }
  };

  // ============================================================
  // SHIFT ACTIONS
  // ============================================================
  const handleShiftSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      
      const payload = {
        shift_name: shiftName,
        start_time: startTime + ':00',
        end_time: endTime + ':00'
      };

      if (editingShiftId) {
        const res = await axios.put(`${API_BASE_URL}/api/attendance/shifts/${editingShiftId}`, payload, { headers });
        if (res.data.success) {
          showToast('تم تحديث المناوبة بنجاح');
        }
      } else {
        const res = await axios.post(`${API_BASE_URL}/api/attendance/shifts`, payload, { headers });
        if (res.data.success) {
          showToast('تم إضافة المناوبة الجديدة بنجاح');
        }
      }
      setShowShiftModal(false);
      fetchData();
      resetShiftForm();
    } catch (err) {
      showToast(err.response?.data?.message || 'حدث خطأ أثناء معالجة بيانات المناوبة', false);
    } finally {
      setSubmitting(false);
    }
  };

  const openEditShift = (shift) => {
    setEditingShiftId(shift.shift_id);
    setShiftName(shift.shift_name);
    setStartTime(shift.start_time.substring(0, 5));
    setEndTime(shift.end_time.substring(0, 5));
    setShowShiftModal(true);
  };

  const resetShiftForm = () => {
    setEditingShiftId(null);
    setShiftName('');
    setStartTime('08:00');
    setEndTime('16:00');
  };

  const handleDeleteShift = async (shiftId) => {
    if (!window.confirm('هل أنت متأكد من حذف هذه المناوبة؟ سيتم تعيين المناوبات المرتبطة بالفرق إلى فارغ.')) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.delete(`${API_BASE_URL}/api/attendance/shifts/${shiftId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        showToast('تم إزالة المناوبة بنجاح');
        fetchData();
      }
    } catch {
      showToast('فشل حذف المناوبة، يرجى المحاولة لاحقاً', false);
    }
  };

  // ============================================================
  // TEAM ACTIONS
  // ============================================================
  const handleTeamSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      
      let finalShiftId = teamShiftId ? parseInt(teamShiftId, 10) : null;
      
      // If user selected custom shift, create a new shift record first
      if (teamShiftType === 'custom') {
        const shiftPayload = {
          shift_name: `دوام ${teamName}`,
          start_time: teamStartTime + ':00',
          end_time: teamEndTime + ':00'
        };
        const shiftRes = await axios.post(`${API_BASE_URL}/api/attendance/shifts`, shiftPayload, { headers });
        if (shiftRes.data.success) {
          finalShiftId = shiftRes.data.data.shift_id;
        }
      }
      
      const payload = {
        team_name: teamName,
        shift_id: finalShiftId,
        dormType: teamDormType
      };

      if (editingTeamId) {
        const res = await axios.put(`${API_BASE_URL}/api/attendance/teams/${editingTeamId}`, payload, { headers });
        if (res.data.success) {
          showToast('تم تحديث بيانات الفريق بنجاح');
        }
      } else {
        const res = await axios.post(`${API_BASE_URL}/api/attendance/teams`, payload, { headers });
        if (res.data.success) {
          showToast('تم تشكيل الفريق الجديد بنجاح');
        }
      }
      setShowTeamModal(false);
      fetchData();
      resetTeamForm();
    } catch (err) {
      showToast(err.response?.data?.message || 'حدث خطأ أثناء معالجة بيانات الفريق', false);
    } finally {
      setSubmitting(false);
    }
  };

  const openEditTeam = (team) => {
    setEditingTeamId(team.team_id);
    setTeamName(team.team_name);
    setTeamShiftId(team.shift_id || '');
    setTeamShiftType('existing');
    setTeamStartTime('08:00');
    setTeamEndTime('16:00');
    setTeamDormType(team.dorm_type || 'both');
    setShowTeamModal(true);
  };

  const resetTeamForm = () => {
    setEditingTeamId(null);
    setTeamName('');
    setTeamShiftId('');
    setTeamShiftType('existing');
    setTeamStartTime('08:00');
    setTeamEndTime('16:00');
    setTeamDormType('both');
  };

  const handleDeleteTeam = async (teamId) => {
    if (!window.confirm('هل أنت متأكد من تفكيك وحذف هذا الفريق؟')) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.delete(`${API_BASE_URL}/api/attendance/teams/${teamId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        showToast('تم تفكيك الفريق بنجاح');
        fetchData();
      }
    } catch {
      showToast('فشل حذف الفريق', false);
    }
  };

  // ============================================================
  // STAFF ACTIONS
  // ============================================================
  const handleStaffSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };
      
      const payload = {
        full_name: staffFullName,
        phone: staffPhone,
        team_id: staffTeamId ? parseInt(staffTeamId, 10) : null,
        team_role: staffTeamId ? staffTeamRole : null,
        is_active: staffIsActive,
        dormType: staffDormType
      };

      if (editingStaffId) {
        const res = await axios.put(`${API_BASE_URL}/api/attendance/staff/${editingStaffId}`, payload, { headers });
        if (res.data.success) {
          showToast('تم تحديث بيانات الموظف بنجاح');
        }
      } else {
        const res = await axios.post(`${API_BASE_URL}/api/attendance/staff`, payload, { headers });
        if (res.data.success) {
          showToast('تم إضافة الموظف الجديد للرابطة');
        }
      }
      setShowStaffModal(false);
      fetchData();
      resetStaffForm();
    } catch (err) {
      showToast(err.response?.data?.message || 'حدث خطأ أثناء معالجة بيانات الموظف', false);
    } finally {
      setSubmitting(false);
    }
  };

  const openEditStaff = (member) => {
    setEditingStaffId(member.staff_id);
    setStaffFullName(member.full_name);
    setStaffPhone(member.phone || '');
    setStaffTeamId(member.team_id || '');
    setStaffTeamRole(member.team_role || '');
    setStaffIsActive(member.is_active);
    setStaffDormType(member.dorm_type || 'both');
    setShowStaffModal(true);
  };

  const resetStaffForm = () => {
    setEditingStaffId(null);
    setStaffFullName('');
    setStaffPhone('');
    setStaffTeamId('');
    setStaffTeamRole('');
    setStaffIsActive(true);
    setStaffDormType('both');
  };

  const handleDeleteStaff = async (staffId) => {
    if (!window.confirm('هل تريد حذف هذا الموظف نهائياً من قاعدة البيانات وسجلات الدوام؟')) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.delete(`${API_BASE_URL}/api/attendance/staff/${staffId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        showToast('تم حذف سجل الموظف نهائياً');
        fetchData();
      }
    } catch {
      showToast('فشل حذف الموظف', false);
    }
  };

  if (role !== 'Dorm_Manager') {
    return (
      <div style={{ textAlign: 'center', padding: '5rem 1rem' }}>
        <Shield size={60} color="var(--accent-danger)" style={{ marginBottom: '1.5rem' }} />
        <h2>غير مصرح لك بالدخول</h2>
        <p style={{ color: 'var(--text-muted)' }}>هذه اللوحة الإدارية مخصصة لمدير السكن فقط لتهيئة هيكلة الفرق والورديات.</p>
      </div>
    );
  }

  return (
    <div className="fade-in" style={{ direction: 'rtl', fontFamily: "'Tajawal', sans-serif" }}>
      
      {/* Topbar */}
      <div className="topbar">
        <div>
          <h1>لوحة إدارة الفرق والورديات الديناميكية</h1>
          <p>تهيئة جداول المناوبات، بناء المجموعات، وتسجيل ملف الكادر البشري العام</p>
        </div>
        
        <div style={{ display: 'flex', gap: '0.8rem' }}>
          <button className="btn btn-secondary" onClick={fetchData} style={{ padding: '0.6rem 1rem' }}>
            <RefreshCw size={16} /> تحديث
          </button>
          
          {activeTab === 'staff' && (
            <button className="btn btn-primary" onClick={() => { resetStaffForm(); setShowStaffModal(true); }}>
              <UserPlus size={18} /> إضافة موظف جديد
            </button>
          )}
          {activeTab === 'teams' && (
            <button className="btn btn-primary" onClick={() => { resetTeamForm(); setShowTeamModal(true); }}>
              <Layers size={18} /> تشكيل فريق عمل
            </button>
          )}
          {activeTab === 'shifts' && (
            <button className="btn btn-primary" onClick={() => { resetShiftForm(); setShowShiftModal(true); }}>
              <Clock size={18} /> تهيئة مناوبة جديدة
            </button>
          )}
        </div>
      </div>

      {/* Notifications */}
      {success && (
        <div style={{ padding: '1rem', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', borderRadius: '8px', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Check size={20} /> {success}
        </div>
      )}
      {error && (
        <div style={{ padding: '1rem', background: 'rgba(239, 68, 68, 0.1)', color: '#f87171', borderRadius: '8px', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <X size={20} /> {error}
        </div>
      )}

      {/* Tab Switcher */}
      <div style={{ display: 'flex', borderBottom: '1px solid var(--border-color)', marginBottom: '2rem', gap: '2rem' }}>
        <button 
          style={{ padding: '1rem 0.5rem', background: 'none', border: 'none', color: activeTab === 'staff' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'staff' ? '2px solid var(--accent-primary)' : 'none', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          onClick={() => setActiveTab('staff')}
        >
          <Users size={18} /> دليل الموظفين ({staff.length})
        </button>
        <button 
          style={{ padding: '1rem 0.5rem', background: 'none', border: 'none', color: activeTab === 'teams' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'teams' ? '2px solid var(--accent-primary)' : 'none', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          onClick={() => setActiveTab('teams')}
        >
          <Layers size={18} /> هيكل المجموعات والفرق ({teams.length})
        </button>
        <button 
          style={{ padding: '1rem 0.5rem', background: 'none', border: 'none', color: activeTab === 'shifts' ? 'var(--accent-primary)' : 'var(--text-muted)', borderBottom: activeTab === 'shifts' ? '2px solid var(--accent-primary)' : 'none', fontWeight: 'bold', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.5rem' }}
          onClick={() => setActiveTab('shifts')}
        >
          <Clock size={18} /> إدارة المناوبات والورديات ({shifts.length})
        </button>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '5rem 0' }}>
          <div className="spinner"></div>
        </div>
      ) : (
        <div className="fade-in">
          
          {/* TAB 1: STAFF DIRECTORY */}
          {activeTab === 'staff' && (
            <div className="glass-card slide-up" style={{ padding: '1.5rem' }}>
              <h2 style={{ marginBottom: '1.2rem', fontSize: '1.2rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Users size={20} color="var(--accent-primary)" /> دليل أعضاء الكادر الوظيفي العام
              </h2>
              
              <div className="table-container">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>اسم الموظف</th>
                      <th>رقم الهاتف</th>
                      <th>الفريق المنتسب له</th>
                      <th>المناوبة المنظمة</th>
                      <th>الحالة</th>
                      <th>الخيارات</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staff.length === 0 ? (
                      <tr>
                        <td colSpan="6" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                          لا يوجد أي موظف مسجل حالياً. ابدأ بإضافة الكادر الأول!
                        </td>
                      </tr>
                    ) : (
                      staff.map(sm => (
                        <tr key={sm.staff_id}>
                          <td style={{ fontWeight: 'bold' }}>
                            <div 
                              style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.4rem', color: '#38bdf8' }}
                              onClick={() => setProfileModalStaffId(sm.staff_id)}
                              title="انقر لعرض الملف الشخصي الكامل ونسبة الحضور"
                            >
                              <span>{sm.full_name}</span>
                              <Award size={14} color="#fbbf24" />
                            </div>
                          </td>
                          <td>
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', color: 'var(--text-secondary)' }}>
                              <Phone size={12} /> {sm.phone || '—'}
                            </span>
                          </td>
                          <td>
                            {sm.team_name ? (
                              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '0.2rem' }}>
                                <span className="status-badge" style={{ background: 'rgba(139, 92, 246, 0.15)', color: '#c084fc' }}>
                                  {sm.team_name}
                                </span>
                                {sm.team_role && (
                                  <span style={{ fontSize: '0.75rem', color: sm.team_role === 'قائد فريق' ? '#fbbf24' : '#c084fc', fontWeight: sm.team_role === 'قائد فريق' ? 'bold' : 'normal' }}>
                                    {sm.team_role === 'قائد فريق' ? '⭐ قائد الفريق' : `(${sm.team_role})`}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span style={{ color: 'var(--text-muted)', fontSize: '0.85rem' }}>كادر مستقل (بلا فريق)</span>
                            )}
                          </td>
                          <td>
                            {sm.shift_name ? (
                              <span style={{ fontSize: '0.85rem', color: 'white' }}>
                                {sm.shift_name} ({sm.start_time.substring(0, 5)} - {sm.end_time.substring(0, 5)})
                              </span>
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>—</span>
                            )}
                          </td>
                          <td>
                            {sm.is_active ? (
                              <span className="status-badge status-active">نشط / Active</span>
                            ) : (
                              <span className="status-badge status-inactive">معطل / Inactive</span>
                            )}
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '0.5rem' }}>
                              <button className="btn btn-secondary" style={{ padding: '0.4rem 0.6rem', fontSize: '0.8rem', color: '#38bdf8', borderColor: 'rgba(56, 189, 248, 0.3)' }} onClick={() => setProfileModalStaffId(sm.staff_id)} title="عرض الملف الشخصي ونسبة الحضور">
                                <Award size={12} /> الملف والنسبة
                              </button>
                              <button className="btn btn-secondary" style={{ padding: '0.4rem 0.6rem', fontSize: '0.8rem' }} onClick={() => openEditStaff(sm)}>
                                <Edit2 size={12} /> تعديل
                              </button>
                              <button className="btn btn-secondary" style={{ padding: '0.4rem 0.6rem', fontSize: '0.8rem', borderColor: 'rgba(239, 68, 68, 0.3)', color: 'var(--accent-danger)' }} onClick={() => handleDeleteStaff(sm.staff_id)}>
                                <Trash2 size={12} /> حذف
                              </button>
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

          {/* TAB 2: TEAMS STRUCTURE */}
          {activeTab === 'teams' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '1.5rem' }}>
              {teams.length === 0 ? (
                <div className="glass-card" style={{ padding: '3rem', gridColumn: '1 / -1', textAlign: 'center', color: 'var(--text-muted)' }}>
                  <Layers size={40} style={{ marginBottom: '1rem', color: 'var(--text-muted)' }} />
                  <p>لا توجد فرق نشطة مسجلة. قم بتشكيل المجموعات وتخصيص دوريات العمل.</p>
                </div>
              ) : (
                teams.map(t => {
                  const teamMembers = staff.filter(s => s.team_id === t.team_id);
                  return (
                    <div key={t.team_id} className="glass-card slide-up" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', borderTop: '3px solid var(--accent-primary)' }}>
                      <div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                          <h3 style={{ margin: 0, color: 'white', fontSize: '1.15rem' }}>{t.team_name}</h3>
                          <span style={{ fontSize: '0.8rem', padding: '0.2rem 0.6rem', borderRadius: '4px', background: 'rgba(59, 130, 246, 0.1)', color: 'var(--accent-primary)', fontWeight: 'bold' }}>
                            {t.shift_name || 'بلا وردية مرتبطة'}
                          </span>
                        </div>

                        {t.start_time && (
                          <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <Clock size={12} /> ساعات الدوام: {t.start_time.substring(0, 5)} - {t.end_time.substring(0, 5)}
                          </p>
                        )}

                        <div style={{ borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '0.8rem' }}>
                          <h4 style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', marginBottom: '0.5rem' }}>أعضاء الفريق المنتسبين ({teamMembers.length}):</h4>
                          {teamMembers.length === 0 ? (
                            <p style={{ fontStyle: 'italic', fontSize: '0.8rem', color: 'var(--text-muted)' }}>لا يوجد موظفون في هذا الفريق حالياً.</p>
                          ) : (
                            <ul style={{ paddingRight: '1rem', margin: 0, fontSize: '0.85rem', color: 'white', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                              {teamMembers.map(tm => (
                                <li 
                                  key={tm.staff_id}
                                  onClick={() => setProfileModalStaffId(tm.staff_id)}
                                  style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.4rem', padding: '0.2rem 0' }}
                                  title="انقر لعرض الملف الشخصي الكامل"
                                >
                                  <span style={{ color: '#38bdf8', textDecoration: 'underline', textUnderlineOffset: '3px' }}>{tm.full_name}</span>
                                  {tm.team_role === 'قائد فريق' ? (
                                    <span style={{ color: '#fbbf24', fontSize: '0.75rem', fontWeight: 'bold', background: 'rgba(251, 191, 36, 0.15)', padding: '0.1rem 0.4rem', borderRadius: '4px' }}>⭐ قائد الفريق</span>
                                  ) : tm.team_role ? (
                                    <span style={{ color: '#c084fc', fontSize: '0.75rem' }}>({tm.team_role})</span>
                                  ) : null}
                                  {!tm.is_active && <span style={{ color: 'var(--accent-danger)', fontSize: '0.7rem' }}> (معطل)</span>}
                                </li>
                              ))}
                            </ul>
                          )}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem', borderTop: '1px solid rgba(255,255,255,0.05)', paddingTop: '1rem' }}>
                        <button className="btn btn-secondary" style={{ flex: 1, padding: '0.4rem', fontSize: '0.8rem' }} onClick={() => openEditTeam(t)}>
                          <Edit2 size={12} /> تعديل
                        </button>
                        <button className="btn btn-secondary" style={{ flex: 1, padding: '0.4rem', fontSize: '0.8rem', color: 'var(--accent-danger)', borderColor: 'rgba(239, 68, 68, 0.3)' }} onClick={() => handleDeleteTeam(t.team_id)}>
                          <Trash2 size={12} /> تفكيك
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* TAB 3: SHIFT CONFIGS */}
          {activeTab === 'shifts' && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.5rem' }}>
              {shifts.length === 0 ? (
                <div className="glass-card" style={{ padding: '3rem', gridColumn: '1 / -1', textAlign: 'center', color: 'var(--text-muted)' }}>
                  <Clock size={40} style={{ marginBottom: '1rem', color: 'var(--text-muted)' }} />
                  <p>لا توجد مناوبات عمل مهيأة حتى الآن. قم بتهيئة ورديات الدوام.</p>
                </div>
              ) : (
                shifts.map(s => {
                  const associatedTeamsCount = teams.filter(t => t.shift_id === s.shift_id).length;
                  return (
                    <div key={s.shift_id} className="glass-card slide-up" style={{ padding: '1.5rem', borderTop: '3px solid #10b981' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
                        <h3 style={{ margin: 0, color: 'white', fontSize: '1.1rem' }}>{s.shift_name}</h3>
                        <span style={{ fontSize: '0.8rem', padding: '0.2rem 0.5rem', borderRadius: '4px', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', fontWeight: 'bold' }}>
                          {associatedTeamsCount} فرق
                        </span>
                      </div>
                      
                      <div style={{ background: 'rgba(255,255,255,0.02)', padding: '0.8rem', borderRadius: '8px', fontSize: '0.85rem', color: 'white', display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '1.5rem' }}>
                        <div>🌅 <strong>بداية الدوام:</strong> {s.start_time.substring(0, 5)}</div>
                        <div>🌇 <strong>نهاية الدوام:</strong> {s.end_time.substring(0, 5)}</div>
                      </div>

                      <div style={{ display: 'flex', gap: '1rem' }}>
                        <button className="btn btn-secondary" style={{ flex: 1, padding: '0.4rem', fontSize: '0.8rem' }} onClick={() => openEditShift(s)}>
                          <Edit2 size={12} /> تعديل
                        </button>
                        <button className="btn btn-secondary" style={{ flex: 1, padding: '0.4rem', fontSize: '0.8rem', color: 'var(--accent-danger)', borderColor: 'rgba(239, 68, 68, 0.3)' }} onClick={() => handleDeleteShift(s.shift_id)}>
                          <Trash2 size={12} /> حذف
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

        </div>
      )}

      {/* SHIFT FORM MODAL */}
      {showShiftModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '450px', background: 'var(--bg-secondary)', border: '1px solid #10b981' }}>
            <h2 style={{ marginBottom: '1.5rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Clock size={24} color="#10b981" /> {editingShiftId ? 'تعديل بيانات المناوبة' : 'تهيئة وردية دوام جديدة'}
            </h2>
            <form onSubmit={handleShiftSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group">
                <label className="input-label">اسم المناوبة / الوردية</label>
                <input 
                  type="text" className="input-field" required placeholder="مثال: المناوبة الأولى، الوردية الليلية..."
                  value={shiftName} onChange={e => setShiftName(e.target.value)}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div className="input-group">
                  <label className="input-label">وقت البدء (Start Time)</label>
                  <input 
                    type="time" className="input-field" required
                    value={startTime} onChange={e => setStartTime(e.target.value)}
                  />
                </div>
                <div className="input-group">
                  <label className="input-label">وقت الانتهاء (End Time)</label>
                  <input 
                    type="time" className="input-field" required
                    value={endTime} onChange={e => setEndTime(e.target.value)}
                  />
                </div>
              </div>
              
              <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1, background: '#10b981' }} disabled={submitting}>
                  {submitting ? 'جاري المعالجة...' : 'نعم، حفظ البيانات'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowShiftModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* TEAM FORM MODAL */}
      {showTeamModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '450px', background: 'var(--bg-secondary)', border: '1px solid var(--accent-primary)' }}>
            <h2 style={{ marginBottom: '1.5rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Layers size={24} color="var(--accent-primary)" /> {editingTeamId ? 'تعديل بيانات الفريق' : 'تشكيل فريق عمل جديد'}
            </h2>
            <form onSubmit={handleTeamSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group">
                <label className="input-label">اسم الفريق / المجموعة</label>
                <input 
                  type="text" className="input-field" required placeholder="مثال: فريق طوارئ الصيانة، مجموعة النظافة والترتيب..."
                  value={teamName} onChange={e => setTeamName(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label className="input-label">نطاق عمل الفريق</label>
                <select className="input-field" value={teamDormType} onChange={e => setTeamDormType(e.target.value)}>
                  <option value="both">كلاهما (عام)</option>
                  <option value="male">سكن الطلاب</option>
                  <option value="female">سكن الطالبات</option>
                </select>
              </div>
              <div className="input-group">
                <label className="input-label">تحديد وقت الدوام اليومي للفريق</label>
                <div style={{ display: 'flex', gap: '1.5rem', marginTop: '0.25rem', marginBottom: '0.25rem' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'white', cursor: 'pointer', fontSize: '0.9rem' }}>
                    <input 
                      type="radio" 
                      name="teamShiftType" 
                      value="existing" 
                      checked={teamShiftType === 'existing'} 
                      onChange={() => setTeamShiftType('existing')} 
                    />
                    ربط بوردية جاهزة
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'white', cursor: 'pointer', fontSize: '0.9rem' }}>
                    <input 
                      type="radio" 
                      name="teamShiftType" 
                      value="custom" 
                      checked={teamShiftType === 'custom'} 
                      onChange={() => setTeamShiftType('custom')} 
                    />
                    دوام مخصص للفريق
                  </label>
                </div>
              </div>

              {teamShiftType === 'existing' ? (
                <div className="input-group">
                  <label className="input-label">وردية العمل المقترنة (Shift)</label>
                  <select className="input-field" value={teamShiftId} onChange={e => setTeamShiftId(e.target.value)} required={teamShiftType === 'existing'}>
                    <option value="">-- اختر الوردية المقترنة --</option>
                    {shifts.map(s => (
                      <option key={s.shift_id} value={s.shift_id}>
                        {s.shift_name} ({s.start_time.substring(0, 5)} - {s.end_time.substring(0, 5)})
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }} className="slide-up">
                  <div className="input-group">
                    <label className="input-label">وقت بدء الدوام</label>
                    <input 
                      type="time" 
                      className="input-field" 
                      value={teamStartTime} 
                      onChange={e => setTeamStartTime(e.target.value)} 
                      onClick={(e) => e.target.showPicker && e.target.showPicker()}
                      style={{ cursor: 'pointer' }}
                      required={teamShiftType === 'custom'}
                    />
                  </div>
                  <div className="input-group">
                    <label className="input-label">وقت انتهاء الدوام</label>
                    <input 
                      type="time" 
                      className="input-field" 
                      value={teamEndTime} 
                      onChange={e => setTeamEndTime(e.target.value)} 
                      onClick={(e) => e.target.showPicker && e.target.showPicker()}
                      style={{ cursor: 'pointer' }}
                      required={teamShiftType === 'custom'}
                    />
                  </div>
                </div>
              )}
              
              <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={submitting}>
                  {submitting ? 'جاري التشكيل...' : 'حفظ وإرسال'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowTeamModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STAFF FORM MODAL */}
      {showStaffModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '450px', background: 'var(--bg-secondary)', border: '1px solid var(--accent-primary)' }}>
            <h2 style={{ marginBottom: '1.5rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Briefcase size={24} color="var(--accent-primary)" /> {editingStaffId ? 'تعديل ملف الموظف' : 'تسجيل موظف جديد في الرابطة'}
            </h2>
            <form onSubmit={handleStaffSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group">
                <label className="input-label">الاسم الكامل للموظف</label>
                <input 
                  type="text" className="input-field" required placeholder="أدخل الاسم الرباعي للموظف..."
                  value={staffFullName} onChange={e => setStaffFullName(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label className="input-label">رقم الهاتف</label>
                <input 
                  type="text" className="input-field" placeholder="مثال: 05XXXXXXXX"
                  value={staffPhone} onChange={e => setStaffPhone(e.target.value)}
                />
              </div>
              <div className="input-group">
                <label className="input-label">نطاق العمل للموظف</label>
                <select className="input-field" value={staffDormType} onChange={e => setStaffDormType(e.target.value)}>
                  <option value="both">كلاهما (عام)</option>
                  <option value="male">سكن الطلاب</option>
                  <option value="female">سكن الطالبات</option>
                </select>
              </div>
              <div className="input-group">
                <label className="input-label">الانتساب للفريق / المجموعة</label>
                <select 
                  className="input-field" 
                  value={staffTeamId} 
                  onChange={e => {
                    const newTeamId = e.target.value;
                    setStaffTeamId(newTeamId);
                    if (!newTeamId) {
                      setStaffTeamRole('');
                    }
                  }}
                >
                  <option value="">-- كادر مستقل (بدون انتساب لفريق) --</option>
                  {teams.map(t => (
                    <option key={t.team_id} value={t.team_id}>
                      {t.team_name}
                    </option>
                  ))}
                </select>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.3rem' }}>
                  *إن نقل موظف إلى فريق آخر يتم ببساطة عبر تغيير انتسابه للفريق هنا.
                </span>
              </div>
              
              {staffTeamId && (
                <div className="input-group slide-up">
                  <label className="input-label">دور الموظف في الفريق</label>
                  <select 
                    className="input-field" 
                    value={staffTeamRole} 
                    onChange={e => setStaffTeamRole(e.target.value)}
                  >
                    <option value="">-- بدون دور خاص --</option>
                    <option value="قائد فريق">قائد فريق</option>
                    <option value="عضو فريق">عضو فريق</option>
                    <option value="مشرف عام">مشرف عام</option>
                  </select>
                </div>
              )}
              
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.5rem' }}>
                <input 
                  type="checkbox" id="staffIsActive" checked={staffIsActive}
                  onChange={e => setStaffIsActive(e.target.checked)}
                  style={{ width: '18px', height: '18px', cursor: 'pointer' }}
                />
                <label htmlFor="staffIsActive" style={{ color: 'white', fontSize: '0.9rem', cursor: 'pointer' }}>هذا الحساب نشط حالياً لجدولة الدوام والحضور اليومي</label>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={submitting}>
                  {submitting ? 'جاري الحفظ...' : 'نعم، حفظ البيانات'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowStaffModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STAFF PROFILE & ATTENDANCE PROGRESS MODAL */}
      {profileModalStaffId && (
        <StaffProfileModal 
          staffId={profileModalStaffId} 
          onClose={() => setProfileModalStaffId(null)} 
        />
      )}

    </div>
  );
};

export default TeamShiftManagement;
