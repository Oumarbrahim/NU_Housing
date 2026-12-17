import * as React from 'react';
import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  ExternalLink,
  MapPin,
  Plus,
  Trash2,
  XCircle
} from 'lucide-react';
import { SharePointService } from '../../services/SharePointService';
import { IShiftItem, ISupervisorAttendanceItem } from '../../types/models';
import {
  formatSaudiDateTime,
  IDormGpsZones,
  verifyPositionInDormZones
} from '../../utils/gpsUtils';

interface IShiftsAttendanceTabProps {
  spService: SharePointService;
  shifts: IShiftItem[];
  attendance: ISupervisorAttendanceItem[];
  gpsZones: IDormGpsZones;
  onRefresh: () => Promise<void>;
}

/**
 * Builds an OpenStreetMap embed URL centered on the selected GPS coordinates with a marker.
 */
function buildOsmEmbedUrl(lat: number, lng: number): string {
  const delta = 0.0045;
  const minLng = (lng - delta).toFixed(6);
  const minLat = (lat - delta).toFixed(6);
  const maxLng = (lng + delta).toFixed(6);
  const maxLat = (lat + delta).toFixed(6);
  return `https://www.openstreetmap.org/export/embed.html?bbox=${minLng}%2C${minLat}%2C${maxLng}%2C${maxLat}&layer=mapnik&marker=${lat.toFixed(
    6
  )}%2C${lng.toFixed(6)}`;
}

export const ShiftsAttendanceTab: React.FC<IShiftsAttendanceTabProps> = ({
  spService,
  shifts,
  attendance,
  gpsZones,
  onRefresh
}) => {
  // Latest check-in per supervisor within the last 12 hours = "Active Supervisors"
  const activeSupervisors = useMemo(() => {
    const cutoff = Date.now() - 12 * 60 * 60 * 1000;
    const latestByEmail = new Map<string, ISupervisorAttendanceItem>();

    for (const rec of attendance) {
      const email = (rec.SupervisorEmail || '').toLowerCase();
      if (!email) continue;
      const ts = new Date(rec.CheckInTime).getTime();
      if (isNaN(ts) || ts < cutoff) continue;
      if (!latestByEmail.has(email)) {
        latestByEmail.set(email, rec);
      }
    }
    return Array.from(latestByEmail.values());
  }, [attendance]);

  const [selectedSupervisorId, setSelectedSupervisorId] = useState<number | null>(null);
  const [selectedZoneIdx, setSelectedZoneIdx] = useState<number>(0);

  const selectedRecord = useMemo(() => {
    if (selectedSupervisorId !== null) {
      const match = activeSupervisors.find((a) => a.Id === selectedSupervisorId);
      if (match) return match;
    }
    return activeSupervisors[0] || null;
  }, [activeSupervisors, selectedSupervisorId]);

  const mapCenterLat =
    selectedRecord && selectedRecord.Latitude
      ? Number(selectedRecord.Latitude)
      : gpsZones.zones[selectedZoneIdx]?.latitude || 17.6305;
  const mapCenterLng =
    selectedRecord && selectedRecord.Longitude
      ? Number(selectedRecord.Longitude)
      : gpsZones.zones[selectedZoneIdx]?.longitude || 44.5315;

  // Add Shift Form
  const [shiftForm, setShiftForm] = useState({
    Title: '',
    SupervisorEmail: '',
    ShiftDay: 'يومي',
    StartTime: '16:00',
    EndTime: '23:00'
  });
  const [savingShift, setSavingShift] = useState<boolean>(false);

  const handleAddShift = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!shiftForm.SupervisorEmail.trim()) return;
    try {
      setSavingShift(true);
      await spService.addShift({
        Title: shiftForm.Title.trim() || `وردية ${shiftForm.ShiftDay}`,
        SupervisorEmail: shiftForm.SupervisorEmail.trim(),
        ShiftDay: shiftForm.ShiftDay,
        StartTime: shiftForm.StartTime,
        EndTime: shiftForm.EndTime
      });
      setShiftForm({
        Title: '',
        SupervisorEmail: '',
        ShiftDay: 'يومي',
        StartTime: '16:00',
        EndTime: '23:00'
      });
      await onRefresh();
    } finally {
      setSavingShift(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Live Supervisor GPS Map Panel for Dorm Manager */}
      <div className="nu-card">
        <div className="nu-card-header">
          <h2 className="nu-card-title">
            <MapPin size={20} color="#10b981" />
            خريطة المشرفين النشطين ومواقع تواجدهم (GPS — سكن الطلاب والطالبات)
          </h2>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
            {gpsZones.zones.map((z, idx) => (
              <button
                key={z.id}
                type="button"
                className={`nu-btn ${
                  !selectedRecord && selectedZoneIdx === idx ? 'nu-btn-primary' : 'nu-btn-ghost'
                }`}
                style={{ padding: '0.4rem 0.75rem', fontSize: '0.8rem' }}
                onClick={() => {
                  setSelectedSupervisorId(null);
                  setSelectedZoneIdx(idx);
                }}
              >
                <MapPin size={14} />
                {z.name}
              </button>
            ))}
          </div>
        </div>

        <div className="nu-grid-2">
          {/* Interactive OpenStreetMap View */}
          <div>
            <iframe
              title="خريطة تواجد المشرفين النشطين"
              className="nu-map-frame"
              src={buildOsmEmbedUrl(mapCenterLat, mapCenterLng)}
            />
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '0.6rem',
                fontSize: '0.82rem',
                color: 'var(--text-secondary)'
              }}
            >
              <span>
                الإحداثيات المعروضة: {mapCenterLat.toFixed(5)}, {mapCenterLng.toFixed(5)}
              </span>
              <a
                href={`https://www.google.com/maps?q=${mapCenterLat},${mapCenterLng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="nu-badge nu-badge-info"
                style={{ textDecoration: 'none' }}
              >
                <ExternalLink size={12} />
                فتح في خرائط Google
              </a>
            </div>
          </div>

          {/* Active Supervisors List (Last 12 Hours) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', maxHeight: '420px', overflowY: 'auto' }}>
            <div style={{ fontSize: '0.88rem', fontWeight: 700, color: 'var(--text-secondary)' }}>
              المشرفون النشطون خلال آخر 12 ساعة ({activeSupervisors.length}) — اضغط على أي مشرف لعرض موقعه على الخريطة:
            </div>

            {activeSupervisors.length === 0 ? (
              <div className="nu-alert nu-alert-info">
                لا يوجد مشرفون مسجلون حضورهم حالياً خلال آخر 12 ساعة.
              </div>
            ) : (
              activeSupervisors.map((rec) => {
                const lat = Number(rec.Latitude);
                const lng = Number(rec.Longitude);
                const gpsCheck = verifyPositionInDormZones(lat, lng, gpsZones);
                const isSelected = selectedRecord?.Id === rec.Id;

                return (
                  <div
                    key={rec.Id}
                    className={`nu-supervisor-pin-card ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedSupervisorId(rec.Id)}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
                      <strong style={{ fontSize: '0.95rem' }}>{rec.Title}</strong>
                      <span
                        className={`nu-badge ${
                          rec.IsVerified ? 'nu-badge-success' : 'nu-badge-danger'
                        }`}
                      >
                        {rec.IsVerified ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                        {rec.IsVerified ? 'داخل النطاق' : 'خارج النطاق'}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: '0.35rem' }}>
                      {rec.SupervisorEmail}
                    </div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '0.4rem',
                        fontSize: '0.78rem',
                        color: 'var(--text-muted)',
                        marginTop: '0.45rem'
                      }}
                    >
                      <span>
                        أقرب نطاق: <strong>{gpsCheck.nearestZone.name}</strong> ({gpsCheck.distanceMeters}م)
                      </span>
                      <span>وقت التحضير: {formatSaudiDateTime(rec.CheckInTime)}</span>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Shifts Schedule Management */}
      <div className="nu-card">
        <div className="nu-card-header">
          <h2 className="nu-card-title">
            <Clock size={20} color="#3b82f6" />
            جدول ورديات المشرفين (Shifts) — {shifts.length}
          </h2>
        </div>

        <form
          onSubmit={handleAddShift}
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
            gap: '0.75rem',
            marginBottom: '1rem'
          }}
        >
          <div>
            <label className="nu-label">اسم الوردية</label>
            <input
              className="nu-input"
              placeholder="مثال: الوردية المسائية"
              value={shiftForm.Title}
              onChange={(e) => setShiftForm({ ...shiftForm, Title: e.target.value })}
            />
          </div>
          <div>
            <label className="nu-label">بريد المشرف الجامعي</label>
            <input
              className="nu-input"
              type="email"
              required
              placeholder="supervisor@nu.edu.sa"
              value={shiftForm.SupervisorEmail}
              onChange={(e) => setShiftForm({ ...shiftForm, SupervisorEmail: e.target.value })}
            />
          </div>
          <div>
            <label className="nu-label">اليوم (ShiftDay)</label>
            <select
              className="nu-select"
              value={shiftForm.ShiftDay}
              onChange={(e) => setShiftForm({ ...shiftForm, ShiftDay: e.target.value })}
            >
              <option value="يومي">يومي</option>
              <option value="الأحد">الأحد</option>
              <option value="الاثنين">الاثنين</option>
              <option value="الثلاثاء">الثلاثاء</option>
              <option value="الأربعاء">الأربعاء</option>
              <option value="الخميس">الخميس</option>
              <option value="الجمعة">الجمعة</option>
              <option value="السبت">السبت</option>
            </select>
          </div>
          <div>
            <label className="nu-label">بداية الوردية</label>
            <input
              className="nu-input"
              type="time"
              value={shiftForm.StartTime}
              onChange={(e) => setShiftForm({ ...shiftForm, StartTime: e.target.value })}
            />
          </div>
          <div>
            <label className="nu-label">نهاية الوردية</label>
            <input
              className="nu-input"
              type="time"
              value={shiftForm.EndTime}
              onChange={(e) => setShiftForm({ ...shiftForm, EndTime: e.target.value })}
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="nu-btn nu-btn-primary" disabled={savingShift} style={{ width: '100%' }}>
              <Plus size={15} />
              {savingShift ? 'جاري الإضافة...' : 'إضافة وردية'}
            </button>
          </div>
        </form>

        <div className="nu-table-wrap">
          <table className="nu-table">
            <thead>
              <tr>
                <th>الوردية</th>
                <th>بريد المشرف</th>
                <th>اليوم</th>
                <th>من</th>
                <th>إلى</th>
                <th>حذف</th>
              </tr>
            </thead>
            <tbody>
              {shifts.map((sh) => (
                <tr key={sh.Id}>
                  <td style={{ fontWeight: 700 }}>{sh.Title}</td>
                  <td style={{ direction: 'ltr', textAlign: 'right' }}>{sh.SupervisorEmail}</td>
                  <td>{sh.ShiftDay}</td>
                  <td>{sh.StartTime}</td>
                  <td>{sh.EndTime}</td>
                  <td>
                    <button
                      type="button"
                      className="nu-btn nu-btn-danger"
                      style={{ padding: '0.3rem 0.55rem' }}
                      onClick={async () => {
                        await spService.deleteShift(sh.Id);
                        await onRefresh();
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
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
