import * as React from 'react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Clock,
  MapPin,
  Navigation,
  Wrench,
  XCircle
} from 'lucide-react';
import { SharePointService } from '../../services/SharePointService';
import {
  IMaintenanceRequestItem,
  IShiftItem,
  IStudentItem,
  ISupervisorAttendanceItem,
  MaintenanceStatus
} from '../../types/models';
import {
  formatSaudiDateTime,
  getBrowserPosition,
  IDormGpsZones,
  isShiftActiveNow,
  verifyPositionInDormZones
} from '../../utils/gpsUtils';

export interface ISupervisorViewProps {
  spService: SharePointService;
  supervisorEmail: string;
  supervisorName: string;
  gpsZones: IDormGpsZones;
}

export const SupervisorView: React.FC<ISupervisorViewProps> = ({
  spService,
  supervisorEmail,
  supervisorName,
  gpsZones
}) => {
  const [shifts, setShifts] = useState<IShiftItem[]>([]);
  const [history, setHistory] = useState<ISupervisorAttendanceItem[]>([]);
  const [students, setStudents] = useState<IStudentItem[]>([]);
  const [maintenance, setMaintenance] = useState<IMaintenanceRequestItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [checkingIn, setCheckingIn] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger' | 'info'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    try {
      setLoading(true);
      const [myShifts, myHistory, allStudents, allMaint] = await Promise.all([
        spService.getShiftsBySupervisor(supervisorEmail),
        spService.getAttendanceBySupervisor(supervisorEmail, 15),
        spService.getAllStudents(),
        spService.getAllMaintenanceRequests(100)
      ]);
      setShifts(myShifts);
      setHistory(myHistory);
      setStudents(allStudents);
      setMaintenance(allMaint);
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof Error ? err.message : 'تعذر تحميل بيانات المشرف.'
      });
    } finally {
      setLoading(false);
    }
  }, [spService, supervisorEmail]);

  useEffect(() => {
    loadData().catch(() => undefined);
  }, [loadData]);

  const activeShift = useMemo(() => {
    const now = new Date();
    return shifts.find((s) => isShiftActiveNow(s, now)) || null;
  }, [shifts]);

  const buildingStats = useMemo(() => {
    const map = new Map<string, { total: number; inside: number }>();
    for (const s of students) {
      const b = s.Building || 'غير محدد';
      const cur = map.get(b) || { total: 0, inside: 0 };
      cur.total += 1;
      if (s.Status === 'داخل السكن') cur.inside += 1;
      map.set(b, cur);
    }
    return Array.from(map.entries());
  }, [students]);

  const handleGpsCheckIn = async (): Promise<void> => {
    if (shifts.length > 0 && !activeShift) {
      setFeedback({
        type: 'danger',
        text: 'لا توجد وردية نشطة لك في الوقت الحالي ضمن قائمة Shifts. يرجى تسجيل الحضور خلال وقت ورديتك فقط.'
      });
      return;
    }

    try {
      setCheckingIn(true);
      setFeedback({ type: 'info', text: 'جاري قراءة إحداثيات الـ GPS والتحقق من موقعك داخل السكن...' });

      const pos = await getBrowserPosition();
      const check = verifyPositionInDormZones(pos.latitude, pos.longitude, gpsZones);

      await spService.recordSupervisorCheckIn({
        supervisorName,
        supervisorEmail,
        latitude: pos.latitude,
        longitude: pos.longitude,
        isVerified: check.isInside
      });

      if (check.isInside) {
        setFeedback({
          type: 'success',
          text: `تم تسجيل حضورك بنجاح داخل نطاق ${check.nearestZone.name} (المسافة: ${check.distanceMeters} متر). موقعك ظاهر الآن لمدير السكن على الخريطة.`
        });
      } else {
        setFeedback({
          type: 'danger',
          text: `تم تسجيل المحاولة كـ (غير موثق) لأن موقعك يبعد ${check.distanceMeters} متر عن أقرب سكن (${check.nearestZone.name}).`
        });
      }

      await loadData();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof Error ? err.message : 'تعذر إتمام تسجيل الحضور عبر GPS.'
      });
    } finally {
      setCheckingIn(false);
    }
  };

  if (loading) {
    return <div className="nu-loading-box">جاري تحميل وردياتك وبيانات الإشراف...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {feedback && (
        <div
          className={`nu-alert ${
            feedback.type === 'success'
              ? 'nu-alert-success'
              : feedback.type === 'danger'
              ? 'nu-alert-danger'
              : 'nu-alert-info'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* GPS Check-In & Active Shift Card */}
      <div className="nu-grid-2">
        <div className="nu-card">
          <div className="nu-card-header">
            <h2 className="nu-card-title">
              <Navigation size={20} color="#10b981" />
              تحضير المشرف عبر GPS
            </h2>
            <span className={`nu-badge ${activeShift ? 'nu-badge-success' : 'nu-badge-warning'}`}>
              <Clock size={13} />
              {activeShift
                ? `وردية نشطة: ${activeShift.StartTime} - ${activeShift.EndTime}`
                : shifts.length === 0
                ? 'لا توجد وردية مقيدة'
                : 'خارج وقت الوردية'}
            </span>
          </div>

          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', marginTop: 0 }}>
            يتحقق النظام من موقعك الجغرافي ضمن نطاق سكن الطلاب والطالبات بجامعة نجران، ويعرض موقعك النشط مباشرة لمدير السكن على الخريطة.
          </p>

          <button
            type="button"
            className="nu-btn nu-btn-success"
            style={{ width: '100%', padding: '0.85rem', fontSize: '0.98rem' }}
            onClick={handleGpsCheckIn}
            disabled={checkingIn}
          >
            <MapPin size={18} />
            {checkingIn ? 'جاري التحقق من الموقع...' : 'تسجيل الحضور وتحديث موقعي (GPS)'}
          </button>

          {shifts.length > 0 && (
            <div style={{ marginTop: '1rem' }}>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, marginBottom: '0.45rem', color: 'var(--text-secondary)' }}>
                جدول وردياتك المسجلة:
              </div>
              {shifts.map((sh) => (
                <div
                  key={sh.Id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    padding: '0.45rem 0.65rem',
                    borderRadius: '8px',
                    border: '1px solid var(--border-color)',
                    marginBottom: '0.4rem',
                    fontSize: '0.84rem'
                  }}
                >
                  <span>
                    {sh.Title} ({sh.ShiftDay})
                  </span>
                  <strong>
                    {sh.StartTime} - {sh.EndTime}
                  </strong>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Recent Attendance History */}
        <div className="nu-card">
          <div className="nu-card-header">
            <h2 className="nu-card-title">
              <CheckCircle2 size={20} color="#3b82f6" />
              سجل تحضيرك الأخير
            </h2>
          </div>
          <div className="nu-table-wrap">
            <table className="nu-table">
              <thead>
                <tr>
                  <th>الوقت</th>
                  <th>الإحداثيات</th>
                  <th>التحقق</th>
                </tr>
              </thead>
              <tbody>
                {history.length === 0 ? (
                  <tr>
                    <td colSpan={3} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                      لم تسجل حضوراً بعد.
                    </td>
                  </tr>
                ) : (
                  history.slice(0, 6).map((h) => (
                    <tr key={h.Id}>
                      <td>{formatSaudiDateTime(h.CheckInTime)}</td>
                      <td style={{ direction: 'ltr', textAlign: 'right', fontSize: '0.8rem' }}>
                        {Number(h.Latitude).toFixed(4)}, {Number(h.Longitude).toFixed(4)}
                      </td>
                      <td>
                        <span className={`nu-badge ${h.IsVerified ? 'nu-badge-success' : 'nu-badge-danger'}`}>
                          {h.IsVerified ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                          {h.IsVerified ? 'موثق' : 'خارج النطاق'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Buildings Summary */}
      <div className="nu-card">
        <div className="nu-card-header">
          <h2 className="nu-card-title">
            <Building2 size={20} color="#3b82f6" />
            متابعة المباني والإشغال
          </h2>
        </div>
        <div className="nu-grid-4">
          {buildingStats.map(([building, info]) => (
            <div key={building} className="nu-stat-card">
              <div>
                <div className="nu-stat-label">{building}</div>
                <div className="nu-stat-value">{info.inside} / {info.total}</div>
                <small style={{ color: 'var(--text-muted)' }}>داخل السكن من الإجمالي</small>
              </div>
              <div className="nu-stat-icon" style={{ background: 'rgba(59,130,246,0.16)', color: '#3b82f6' }}>
                <Building2 size={20} />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Open Maintenance Requests for Supervisor Follow-up */}
      <div className="nu-card">
        <div className="nu-card-header">
          <h2 className="nu-card-title">
            <Wrench size={20} color="#f59e0b" />
            بلاغات الصيانة المفتوحة ({maintenance.filter((m) => m.Status !== 'مكتمل').length})
          </h2>
        </div>
        <div className="nu-table-wrap">
          <table className="nu-table">
            <thead>
              <tr>
                <th>البلاغ</th>
                <th>الطالب</th>
                <th>المبنى والغرفة</th>
                <th>الحالة</th>
              </tr>
            </thead>
            <tbody>
              {maintenance
                .filter((m) => m.Status !== 'مكتمل')
                .slice(0, 15)
                .map((req) => (
                  <tr key={req.Id}>
                    <td style={{ fontWeight: 700 }}>{req.Title}</td>
                    <td>{req.StudentName}</td>
                    <td>{req.BuildingAndRoom}</td>
                    <td>
                      <select
                        className="nu-select"
                        style={{ width: '135px', padding: '0.35rem 0.5rem' }}
                        value={req.Status}
                        onChange={async (e) => {
                          await spService.updateMaintenanceStatus(
                            req.Id,
                            e.target.value as MaintenanceStatus
                          );
                          await loadData();
                        }}
                      >
                        <option value="جديد">جديد</option>
                        <option value="قيد المعالجة">قيد المعالجة</option>
                        <option value="مكتمل">مكتمل</option>
                      </select>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
