import { useState, useEffect, useCallback } from 'react';
import axios from 'axios';
import { 
  Users, Clock, Calendar, Check, X, ShieldAlert, 
  FileText, LogIn, LogOut, CheckCircle, RefreshCw, Phone
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const RosterAttendance = () => {
  const [attendance, setAttendance] = useState([]);
  const [metrics, setMetrics] = useState({ present: 0, absent: 0, late: 0 });
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState(new Date().toISOString().split('T')[0]);
  const [actionLoading, setActionLoading] = useState(null); // stores staff_id currently mutating
  const [teamActionLoading, setTeamActionLoading] = useState(null); // stores team_id currently mutating in bulk

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const res = await axios.get(`${API_BASE_URL}/api/attendance/daily?date=${selectedDate}`, { headers });
      
      if (res.data.success) {
        setAttendance(res.data.data);
        setMetrics(res.data.metrics);
      }
    } catch (err) {
      console.error(err);
      setError('فشل تحميل سجل حضور الموظفين');
    } finally {
      setLoading(false);
    }
  }, [selectedDate]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Toast notifications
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

  // CHECK-IN ACTION
  const handleCheckIn = async (staffId) => {
    setActionLoading(staffId);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const res = await axios.post(`${API_BASE_URL}/api/attendance/check-in`, { staffId }, { headers });
      
      if (res.data.success) {
        showToast(res.data.message || 'تم تسجيل الحضور بنجاح');
        fetchData();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل تسجيل الحضور للموظف', false);
    } finally {
      setActionLoading(null);
    }
  };

  // CHECK-OUT ACTION
  const handleCheckOut = async (staffId) => {
    setActionLoading(staffId);
    try {
      const token = localStorage.getItem('token');
      const headers = { Authorization: `Bearer ${token}` };

      const res = await axios.post(`${API_BASE_URL}/api/attendance/check-out`, { staffId }, { headers });
      
      if (res.data.success) {
        showToast(res.data.message || 'تم تسجيل الانصراف بنجاح');
        fetchData();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل تسجيل الانصراف للموظف', false);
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
        showToast(res.data.message || 'تم تسجيل حضور أعضاء الفريق بنجاح');
        fetchData();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل تحضير الفريق', false);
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
        showToast(res.data.message || 'تم تسجيل انصراف أعضاء الفريق بنجاح');
        fetchData();
      }
    } catch (err) {
      showToast(err.response?.data?.message || 'فشل تسجيل انصراف الفريق', false);
    } finally {
      setTeamActionLoading(null);
    }
  };

  // PDF EXPORT
  const handleDownloadPDF = () => {
    const token = localStorage.getItem('token');
    const url = `${API_BASE_URL}/api/reports/attendance?date=${selectedDate}&token=${token}`;
    window.open(url, '_blank');
  };

  // Group attendance dynamically by team name
  const groupedAttendance = attendance.reduce((acc, current) => {
    const teamName = current.team_name || 'كادر مستقل / Staff (No Team)';
    if (!acc[teamName]) {
      acc[teamName] = [];
    }
    acc[teamName].push(current);
    return acc;
  }, {});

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

  return (
    <div className="fade-in" style={{ direction: 'rtl', fontFamily: "'Tajawal', sans-serif" }}>
      
      {/* Topbar */}
      <div className="topbar">
        <div>
          <h1>سجل حضور وغياب الكادر البشري اليومي</h1>
          <p>متابعة عمليات الحضور والإنصراف اليومية وتصدير البيانات لجامعة نجران</p>
        </div>
        
        <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center' }}>
          
          {/* Date Picker Input */}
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

          <button className="btn btn-secondary" onClick={fetchData} style={{ padding: '0.6rem 0.8rem' }}>
            <RefreshCw size={16} /> تحديث
          </button>
          
          <button className="btn btn-primary" onClick={handleDownloadPDF} style={{ padding: '0.6rem 1rem', background: '#7B1113', borderColor: '#9F1D22', color: 'white' }}>
            <FileText size={18} /> تصدير PDF اليوم
          </button>
        </div>
      </div>

      {/* Notifications */}
      {success && (
        <div style={{ padding: '1rem', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981', borderRadius: '8px', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <CheckCircle size={20} /> {success}
        </div>
      )}
      {error && (
        <div style={{ padding: '1rem', background: 'rgba(239, 68, 68, 0.1)', color: '#f87171', borderRadius: '8px', marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <X size={20} /> {error}
        </div>
      )}

      {/* TOP KPI STRIP */}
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

      {/* CORE ATTENDANCE GROUPS GRID */}
      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '5rem 0' }}>
          <div className="spinner"></div>
        </div>
      ) : Object.keys(groupedAttendance).length === 0 ? (
        <div className="glass-card" style={{ padding: '4rem', textAlign: 'center', color: 'var(--text-muted)' }}>
          <Users size={50} style={{ marginBottom: '1.5rem', color: 'var(--text-muted)' }} />
          <h3>لا توجد بيانات حضور مدرجة لهذا اليوم</h3>
          <p>يرجى التوجه للوحة الإدارية لتسجيل موظفين نشطين أولاً لتوليد كشوف الحضور التلقائية.</p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
          
          {Object.keys(groupedAttendance).map((teamName) => {
            const teamStaff = groupedAttendance[teamName];
            return (
              <div key={teamName} className="glass-card slide-up" style={{ padding: '1.5rem', borderRadius: '16px' }}>
                
                {/* Team Header Strip */}
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '0.8rem', flexWrap: 'wrap', gap: '0.8rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Users size={20} color="var(--accent-primary)" />
                    <h2 style={{ margin: 0, fontSize: '1.2rem', color: 'white' }}>{teamName}</h2>
                  </div>
                  
                  <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                      إجمالي الكادر بالفريق: <strong>{teamStaff.length}</strong> موظفين
                    </span>
                    {teamStaff[0]?.team_id && teamStaff.some(m => m.can_record_team || m.can_record) && (
                      <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button
                          className="btn"
                          style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#34d399', border: '1px solid rgba(16, 185, 129, 0.3)', padding: '0.35rem 0.75rem', fontSize: '0.8rem', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                          disabled={teamActionLoading === `in-${teamStaff[0].team_id}`}
                          onClick={() => handleTeamCheckIn(teamStaff[0].team_id, teamName)}
                          title="تسجيل حضور جميع أعضاء الفريق الغائبين لهذا اليوم دفعة واحدة"
                        >
                          <LogIn size={13} />
                          {teamActionLoading === `in-${teamStaff[0].team_id}` ? 'جاري التحضير...' : 'تحضير الفريق كاملاً'}
                        </button>
                        <button
                          className="btn"
                          style={{ background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', border: '1px solid rgba(59, 130, 246, 0.3)', padding: '0.35rem 0.75rem', fontSize: '0.8rem', borderRadius: '8px', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                          disabled={teamActionLoading === `out-${teamStaff[0].team_id}`}
                          onClick={() => handleTeamCheckOut(teamStaff[0].team_id, teamName)}
                          title="تسجيل انصراف جميع أعضاء الفريق الحاضرين لهذا اليوم دفعة واحدة"
                        >
                          <LogOut size={13} />
                          {teamActionLoading === `out-${teamStaff[0].team_id}` ? 'جاري الانصراف...' : 'انصراف الفريق كاملاً'}
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Team Table Roster */}
                <div className="table-container">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>اسم الموظف</th>
                        <th>ساعات الدوام (Shift)</th>
                        <th>وقت الحضور</th>
                        <th>وقت الانصراف</th>
                        <th>الحالة</th>
                        <th style={{ textAlign: 'center' }}>الإجراءات المتخذة</th>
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

                        const isCheckingMutating = actionLoading === member.staff_id;
                        const canClick = member.can_record !== undefined ? member.can_record : true;

                        return (
                          <tr key={member.staff_id}>
                            <td>
                              <div style={{ fontWeight: 'bold', color: 'white' }}>{member.staff_name}</div>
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
                            <td style={{ width: '180px' }}>
                              <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'center' }}>
                                {!canClick ? (
                                  <span style={{ color: 'var(--text-secondary)', fontSize: '1.2rem', fontWeight: 'bold' }}>—</span>
                                ) : (
                                  <>
                                    {/* CHECK IN BUTTON (Active when status is Absent) */}
                                    {member.status === 'Absent' && (
                                      <button 
                                        className="btn btn-primary"
                                        style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', background: '#10b981', display: 'flex', alignItems: 'center', gap: '0.3rem', width: '110px', justifyContent: 'center' }}
                                        disabled={isCheckingMutating}
                                        onClick={() => handleCheckIn(member.staff_id)}
                                      >
                                        <LogIn size={12} /> {isCheckingMutating ? 'تسجيل...' : 'تسجيل حضور'}
                                      </button>
                                    )}

                                    {/* CHECK OUT BUTTON (Active when checked in and check_out_time is empty) */}
                                    {member.check_in_time && !member.check_out_time && (
                                      <button 
                                        className="btn btn-primary"
                                        style={{ padding: '0.4rem 0.8rem', fontSize: '0.8rem', background: '#3b82f6', display: 'flex', alignItems: 'center', gap: '0.3rem', width: '110px', justifyContent: 'center' }}
                                        disabled={isCheckingMutating}
                                        onClick={() => handleCheckOut(member.staff_id)}
                                      >
                                        <LogOut size={12} /> {isCheckingMutating ? 'تسجيل...' : 'تسجيل انصراف'}
                                      </button>
                                    )}

                                    {/* WORK DAY OVER BUTTON */}
                                    {member.check_out_time && (
                                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', fontStyle: 'italic', display: 'inline-flex', alignItems: 'center', gap: '0.2rem' }}>
                                        <Check size={14} color="#10b981" /> تمت النوبة بالكامل
                                      </span>
                                    )}
                                  </>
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
  );
};

export default RosterAttendance;
