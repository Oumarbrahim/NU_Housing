import * as React from 'react';
import { useState } from 'react';
import { Paperclip, Wrench } from 'lucide-react';
import { SharePointService } from '../../services/SharePointService';
import { IMaintenanceRequestItem, MaintenanceStatus } from '../../types/models';
import { formatSaudiDateTime } from '../../utils/gpsUtils';

interface IMaintenanceTabProps {
  spService: SharePointService;
  requests: IMaintenanceRequestItem[];
  onRefresh: () => Promise<void>;
}

const STATUS_OPTIONS: MaintenanceStatus[] = ['جديد', 'قيد المعالجة', 'مكتمل'];

export const MaintenanceTab: React.FC<IMaintenanceTabProps> = ({
  spService,
  requests,
  onRefresh
}) => {
  const [filter, setFilter] = useState<string>('ALL');
  const [updatingId, setUpdatingId] = useState<number | null>(null);

  const filtered = requests.filter((r) => filter === 'ALL' || r.Status === filter);

  const handleStatusChange = async (id: number, status: MaintenanceStatus): Promise<void> => {
    try {
      setUpdatingId(id);
      await spService.updateMaintenanceStatus(id, status);
      await onRefresh();
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="nu-card">
      <div className="nu-card-header">
        <h2 className="nu-card-title">
          <Wrench size={20} color="#f59e0b" />
          بلاغات الصيانة ({filtered.length})
        </h2>
        <select
          className="nu-select"
          style={{ width: '190px' }}
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
        >
          <option value="ALL">جميع البلاغات</option>
          {STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      <div className="nu-table-wrap">
        <table className="nu-table">
          <thead>
            <tr>
              <th>العنوان</th>
              <th>الطالب</th>
              <th>المبنى والغرفة</th>
              <th>الوصف</th>
              <th>المرفقات</th>
              <th>التاريخ</th>
              <th>الحالة</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                  لا توجد بلاغات صيانة في هذا التصنيف.
                </td>
              </tr>
            ) : (
              filtered.map((req) => (
                <tr key={req.Id}>
                  <td style={{ fontWeight: 700 }}>{req.Title}</td>
                  <td>
                    <div>{req.StudentName}</div>
                    <small style={{ color: 'var(--text-muted)' }}>{req.StudentEmail}</small>
                  </td>
                  <td>{req.BuildingAndRoom}</td>
                  <td style={{ maxWidth: '280px' }}>{req.Description}</td>
                  <td>
                    {req.AttachmentFiles && req.AttachmentFiles.length > 0 ? (
                      req.AttachmentFiles.map((att) => (
                        <a
                          key={att.FileName}
                          href={att.ServerRelativeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="nu-badge nu-badge-info"
                          style={{ textDecoration: 'none', marginLeft: '4px' }}
                        >
                          <Paperclip size={12} />
                          صورة
                        </a>
                      ))
                    ) : (
                      <span style={{ color: 'var(--text-muted)' }}>—</span>
                    )}
                  </td>
                  <td>{formatSaudiDateTime(req.CreatedDate)}</td>
                  <td>
                    <select
                      className="nu-select"
                      style={{ width: '140px', padding: '0.35rem 0.5rem' }}
                      value={req.Status}
                      disabled={updatingId === req.Id}
                      onChange={(e) =>
                        handleStatusChange(req.Id, e.target.value as MaintenanceStatus)
                      }
                    >
                      {STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
