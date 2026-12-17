import * as React from 'react';
import { useState } from 'react';
import { Paperclip, Send, Wrench } from 'lucide-react';
import { SharePointService } from '../../services/SharePointService';
import { IMaintenanceRequestItem, IStudentItem } from '../../types/models';
import { formatSaudiDateTime } from '../../utils/gpsUtils';

interface IStudentMaintenanceProps {
  spService: SharePointService;
  student: IStudentItem | null;
  studentEmail: string;
  displayName: string;
  requests: IMaintenanceRequestItem[];
  onRefresh: () => Promise<void>;
}

export const StudentMaintenance: React.FC<IStudentMaintenanceProps> = ({
  spService,
  student,
  studentEmail,
  displayName,
  requests,
  onRefresh
}) => {
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'danger'; text: string } | null>(null);

  const handleSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) return;

    try {
      setSubmitting(true);
      setFeedback(null);

      const buildingAndRoom = student
        ? `${student.Building} - غرفة ${student.RoomNumber}`
        : 'غير محدد';

      await spService.createMaintenanceRequest(
        {
          title: title.trim(),
          studentEmail,
          studentName: student?.Title || displayName,
          buildingAndRoom,
          description: description.trim()
        },
        file
      );

      setTitle('');
      setDescription('');
      setFile(null);
      setFeedback({ type: 'success', text: 'تم إرسال بلاغ الصيانة بنجاح إلى إدارة السكن.' });
      await onRefresh();
    } catch (err) {
      setFeedback({
        type: 'danger',
        text: err instanceof Error ? err.message : 'تعذر إرسال بلاغ الصيانة.'
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="nu-grid-2">
      {/* New Maintenance Request Form */}
      <div className="nu-card">
        <div className="nu-card-header">
          <h3 className="nu-card-title">
            <Wrench size={19} color="#f59e0b" />
            رفع بلاغ صيانة جديد
          </h3>
        </div>

        {feedback && (
          <div className={`nu-alert ${feedback.type === 'success' ? 'nu-alert-success' : 'nu-alert-danger'}`}>
            {feedback.text}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div>
            <label className="nu-label">عنوان العطل</label>
            <input
              className="nu-input"
              required
              placeholder="مثال: عطل في التكييف / تسريب مياه / إضاءة الغرفة"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </div>

          <div>
            <label className="nu-label">وصف تفصيلي للمشكلة</label>
            <textarea
              className="nu-textarea"
              rows={4}
              required
              placeholder="اشرح تفاصيل العطل والوقت المناسب لزيارة فني الصيانة..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>

          <div>
            <label className="nu-label">إرفاق صورة للعطل (اختياري)</label>
            <input
              className="nu-input"
              type="file"
              accept="image/*"
              onChange={(e) => setFile(e.target.files && e.target.files[0] ? e.target.files[0] : null)}
            />
          </div>

          <button type="submit" className="nu-btn nu-btn-primary" disabled={submitting}>
            <Send size={16} />
            {submitting ? 'جاري الإرسال...' : 'إرسال البلاغ'}
          </button>
        </form>
      </div>

      {/* Student's Previous Maintenance Requests */}
      <div className="nu-card">
        <div className="nu-card-header">
          <h3 className="nu-card-title">متابعة بلاغاتي السابقة ({requests.length})</h3>
        </div>

        <div className="nu-table-wrap">
          <table className="nu-table">
            <thead>
              <tr>
                <th>البلاغ</th>
                <th>الحالة</th>
                <th>المرفق</th>
                <th>التاريخ</th>
              </tr>
            </thead>
            <tbody>
              {requests.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                    لم تقم برفع أي بلاغات صيانة بعد.
                  </td>
                </tr>
              ) : (
                requests.map((r) => (
                  <tr key={r.Id}>
                    <td>
                      <div style={{ fontWeight: 700 }}>{r.Title}</div>
                      <small style={{ color: 'var(--text-muted)' }}>{r.Description}</small>
                    </td>
                    <td>
                      <span
                        className={`nu-badge ${
                          r.Status === 'مكتمل'
                            ? 'nu-badge-success'
                            : r.Status === 'قيد المعالجة'
                            ? 'nu-badge-info'
                            : 'nu-badge-warning'
                        }`}
                      >
                        {r.Status}
                      </span>
                    </td>
                    <td>
                      {r.AttachmentFiles && r.AttachmentFiles.length > 0 ? (
                        <a
                          href={r.AttachmentFiles[0].ServerRelativeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="nu-badge nu-badge-info"
                          style={{ textDecoration: 'none' }}
                        >
                          <Paperclip size={12} />
                          عرض
                        </a>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td>{formatSaudiDateTime(r.CreatedDate)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
