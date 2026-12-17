import * as React from 'react';
import { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, DoorOpen } from 'lucide-react';
import { IExitLogItem } from '../../types/models';
import { formatSaudiDateTime } from '../../utils/gpsUtils';

interface IExitLogsTabProps {
  logs: IExitLogItem[];
}

export const ExitLogsTab: React.FC<IExitLogsTabProps> = ({ logs }) => {
  const [search, setSearch] = useState<string>('');
  const [actionFilter, setActionFilter] = useState<string>('ALL');

  const filtered = logs.filter((l) => {
    const q = search.trim().toLowerCase();
    const matchesQ =
      !q ||
      (l.StudentName || '').toLowerCase().includes(q) ||
      (l.StudentID || '').toLowerCase().includes(q) ||
      (l.GuardEmail || '').toLowerCase().includes(q);
    const matchesAction = actionFilter === 'ALL' || l.ActionType === actionFilter;
    return matchesQ && matchesAction;
  });

  return (
    <div className="nu-card">
      <div className="nu-card-header">
        <h2 className="nu-card-title">
          <DoorOpen size={20} color="#10b981" />
          سجل حركات البوابة (ExitLogs) — {filtered.length}
        </h2>
        <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
          <input
            className="nu-input"
            style={{ width: '240px' }}
            placeholder="بحث باسم الطالب أو الرقم الجامعي..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select
            className="nu-select"
            style={{ width: '140px' }}
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
          >
            <option value="ALL">الكل</option>
            <option value="خروج">خروج</option>
            <option value="عودة">عودة</option>
          </select>
        </div>
      </div>

      <div className="nu-table-wrap">
        <table className="nu-table">
          <thead>
            <tr>
              <th>الطالب</th>
              <th>الرقم الجامعي</th>
              <th>نوع الحركة</th>
              <th>الوقت</th>
              <th>الحارس المناوب</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                  لا توجد حركات مسجلة.
                </td>
              </tr>
            ) : (
              filtered.map((log) => (
                <tr key={log.Id}>
                  <td style={{ fontWeight: 700 }}>{log.StudentName}</td>
                  <td>{log.StudentID}</td>
                  <td>
                    <span
                      className={`nu-badge ${
                        log.ActionType === 'عودة' ? 'nu-badge-success' : 'nu-badge-warning'
                      }`}
                    >
                      {log.ActionType === 'عودة' ? (
                        <ArrowDownLeft size={13} />
                      ) : (
                        <ArrowUpRight size={13} />
                      )}
                      {log.ActionType}
                    </span>
                  </td>
                  <td>{formatSaudiDateTime(log.ActionTime)}</td>
                  <td style={{ direction: 'ltr', textAlign: 'right' }}>{log.GuardEmail}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
