import * as React from 'react';
import { useCallback, useEffect, useState } from 'react';
import {
  DoorOpen,
  LayoutDashboard,
  MapPin,
  RefreshCw,
  Users,
  Wrench
} from 'lucide-react';
import { SharePointService } from '../../services/SharePointService';
import {
  IExitLogItem,
  IMaintenanceRequestItem,
  IShiftItem,
  IStudentItem,
  ISupervisorAttendanceItem
} from '../../types/models';
import { formatSaudiDateTime, IDormGpsZones } from '../../utils/gpsUtils';
import { ExitLogsTab } from './ExitLogsTab';
import { MaintenanceTab } from './MaintenanceTab';
import { ShiftsAttendanceTab } from './ShiftsAttendanceTab';
import { StudentsTab } from './StudentsTab';

export interface IAdminDashboardProps {
  spService: SharePointService;
  gpsZones: IDormGpsZones;
}

type AdminTab = 'overview' | 'students' | 'maintenance' | 'logs' | 'map';

export const AdminDashboard: React.FC<IAdminDashboardProps> = ({ spService, gpsZones }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  const [students, setStudents] = useState<IStudentItem[]>([]);
  const [exitLogs, setExitLogs] = useState<IExitLogItem[]>([]);
  const [shifts, setShifts] = useState<IShiftItem[]>([]);
  const [attendance, setAttendance] = useState<ISupervisorAttendanceItem[]>([]);
  const [maintenance, setMaintenance] = useState<IMaintenanceRequestItem[]>([]);

  const loadAll = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [st, logs, sh, att, mnt] = await Promise.all([
        spService.getAllStudents(),
        spService.getExitLogs(200),
        spService.getAllShifts(),
        spService.getSupervisorAttendance(200),
        spService.getAllMaintenanceRequests(200)
      ]);
      setStudents(st);
      setExitLogs(logs);
      setShifts(sh);
      setAttendance(att);
      setMaintenance(mnt);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'تعذر تحميل البيانات من قوائم SharePoint. تأكد من إنشاء القوائم الخمس والصلاحيات.'
      );
    } finally {
      setLoading(false);
    }
  }, [spService]);

  useEffect(() => {
    loadAll().catch(() => undefined);
  }, [loadAll]);

  const insideCount = students.filter((s) => s.Status === 'داخل السكن').length;
  const outsideCount = students.filter((s) => s.Status === 'خارج السكن').length;
  const openMaintenance = maintenance.filter((m) => m.Status !== 'مكتمل').length;
  const recentActiveSupervisors = attendance.filter((a) => {
    const ts = new Date(a.CheckInTime).getTime();
    return !isNaN(ts) && Date.now() - ts <= 12 * 60 * 60 * 1000 && a.IsVerified;
  }).length;

  return (
    <div>
      {/* Navigation Tabs */}
      <div className="nu-tabs">
        <button
          type="button"
          className={`nu-tab-btn ${activeTab === 'overview' ? 'active' : ''}`}
          onClick={() => setActiveTab('overview')}
        >
          <LayoutDashboard size={16} />
          نظرة عامة
        </button>
        <button
          type="button"
          className={`nu-tab-btn ${activeTab === 'students' ? 'active' : ''}`}
          onClick={() => setActiveTab('students')}
        >
          <Users size={16} />
          الطلاب ({students.length})
        </button>
        <button
          type="button"
          className={`nu-tab-btn ${activeTab === 'maintenance' ? 'active' : ''}`}
          onClick={() => setActiveTab('maintenance')}
        >
          <Wrench size={16} />
          بلاغات الصيانة ({openMaintenance})
        </button>
        <button
          type="button"
          className={`nu-tab-btn ${activeTab === 'logs' ? 'active' : ''}`}
          onClick={() => setActiveTab('logs')}
        >
          <DoorOpen size={16} />
          سجل البوابة
        </button>
        <button
          type="button"
          className={`nu-tab-btn ${activeTab === 'map' ? 'active' : ''}`}
          onClick={() => setActiveTab('map')}
        >
          <MapPin size={16} />
          خريطة المشرفين والورديات
        </button>

        <button
          type="button"
          className="nu-btn nu-btn-ghost"
          style={{ marginRight: 'auto' }}
          onClick={() => loadAll()}
          disabled={loading}
        >
          <RefreshCw size={15} />
          تحديث
        </button>
      </div>

      {error && <div className="nu-alert nu-alert-danger">{error}</div>}

      {loading && students.length === 0 ? (
        <div className="nu-loading-box">جاري تحميل بيانات السكن من SharePoint Lists...</div>
      ) : (
        <>
          {activeTab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="nu-grid-4">
                <div className="nu-stat-card" style={{ borderTop: '3px solid #3b82f6' }}>
                  <div>
                    <div className="nu-stat-label">إجمالي الطلاب المسكنين</div>
                    <div className="nu-stat-value">{students.length}</div>
                  </div>
                  <div className="nu-stat-icon" style={{ background: 'rgba(59,130,246,0.18)', color: '#3b82f6' }}>
                    <Users size={24} />
                  </div>
                </div>

                <div className="nu-stat-card" style={{ borderTop: '3px solid #10b981' }}>
                  <div>
                    <div className="nu-stat-label">داخل السكن حالياً</div>
                    <div className="nu-stat-value">{insideCount}</div>
                    <small style={{ color: 'var(--text-muted)' }}>خارج السكن: {outsideCount}</small>
                  </div>
                  <div className="nu-stat-icon" style={{ background: 'rgba(16,185,129,0.18)', color: '#10b981' }}>
                    <DoorOpen size={24} />
                  </div>
                </div>

                <div className="nu-stat-card" style={{ borderTop: '3px solid #f59e0b' }}>
                  <div>
                    <div className="nu-stat-label">بلاغات الصيانة المفتوحة</div>
                    <div className="nu-stat-value">{openMaintenance}</div>
                  </div>
                  <div className="nu-stat-icon" style={{ background: 'rgba(245,158,11,0.18)', color: '#f59e0b' }}>
                    <Wrench size={24} />
                  </div>
                </div>

                <div
                  className="nu-stat-card"
                  style={{ borderTop: '3px solid #8b5cf6', cursor: 'pointer' }}
                  onClick={() => setActiveTab('map')}
                >
                  <div>
                    <div className="nu-stat-label">المشرفون النشطون (GPS)</div>
                    <div className="nu-stat-value">{recentActiveSupervisors}</div>
                    <small style={{ color: '#60a5fa' }}>اضغط لفتح الخريطة الحية</small>
                  </div>
                  <div className="nu-stat-icon" style={{ background: 'rgba(139,92,246,0.18)', color: '#a78bfa' }}>
                    <MapPin size={24} />
                  </div>
                </div>
              </div>

              <div className="nu-grid-2">
                <div className="nu-card">
                  <div className="nu-card-header">
                    <h3 className="nu-card-title">أحدث حركات البوابة</h3>
                    <button
                      type="button"
                      className="nu-btn nu-btn-ghost"
                      style={{ padding: '0.35rem 0.7rem', fontSize: '0.8rem' }}
                      onClick={() => setActiveTab('logs')}
                    >
                      عرض الكل
                    </button>
                  </div>
                  <div className="nu-table-wrap">
                    <table className="nu-table">
                      <thead>
                        <tr>
                          <th>الطالب</th>
                          <th>الحركة</th>
                          <th>الوقت</th>
                        </tr>
                      </thead>
                      <tbody>
                        {exitLogs.slice(0, 6).map((l) => (
                          <tr key={l.Id}>
                            <td>{l.StudentName}</td>
                            <td>
                              <span
                                className={`nu-badge ${
                                  l.ActionType === 'عودة' ? 'nu-badge-success' : 'nu-badge-warning'
                                }`}
                              >
                                {l.ActionType}
                              </span>
                            </td>
                            <td>{formatSaudiDateTime(l.ActionTime)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="nu-card">
                  <div className="nu-card-header">
                    <h3 className="nu-card-title">أحدث بلاغات الصيانة</h3>
                    <button
                      type="button"
                      className="nu-btn nu-btn-ghost"
                      style={{ padding: '0.35rem 0.7rem', fontSize: '0.8rem' }}
                      onClick={() => setActiveTab('maintenance')}
                    >
                      إدارة البلاغات
                    </button>
                  </div>
                  <div className="nu-table-wrap">
                    <table className="nu-table">
                      <thead>
                        <tr>
                          <th>العنوان</th>
                          <th>المبنى والغرفة</th>
                          <th>الحالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {maintenance.slice(0, 6).map((m) => (
                          <tr key={m.Id}>
                            <td>{m.Title}</td>
                            <td>{m.BuildingAndRoom}</td>
                            <td>
                              <span
                                className={`nu-badge ${
                                  m.Status === 'مكتمل'
                                    ? 'nu-badge-success'
                                    : m.Status === 'قيد المعالجة'
                                    ? 'nu-badge-info'
                                    : 'nu-badge-warning'
                                }`}
                              >
                                {m.Status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'students' && (
            <StudentsTab spService={spService} students={students} onRefresh={loadAll} />
          )}

          {activeTab === 'maintenance' && (
            <MaintenanceTab spService={spService} requests={maintenance} onRefresh={loadAll} />
          )}

          {activeTab === 'logs' && <ExitLogsTab logs={exitLogs} />}

          {activeTab === 'map' && (
            <ShiftsAttendanceTab
              spService={spService}
              shifts={shifts}
              attendance={attendance}
              gpsZones={gpsZones}
              onRefresh={loadAll}
            />
          )}
        </>
      )}
    </div>
  );
};
