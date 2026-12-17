import * as React from 'react';
import { useState } from 'react';
import { Plus, Search, Trash2, Users } from 'lucide-react';
import { SharePointService } from '../../services/SharePointService';
import { IStudentItem, StudentHousingStatus } from '../../types/models';

interface IStudentsTabProps {
  spService: SharePointService;
  students: IStudentItem[];
  onRefresh: () => Promise<void>;
}

export const StudentsTab: React.FC<IStudentsTabProps> = ({ spService, students, onRefresh }) => {
  const [search, setSearch] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [showAddForm, setShowAddForm] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string>('');

  const [form, setForm] = useState<{
    Title: string;
    StudentID: string;
    StudentEmail: string;
    Building: string;
    RoomNumber: string;
    Status: StudentHousingStatus;
  }>({
    Title: '',
    StudentID: '',
    StudentEmail: '',
    Building: 'مبنى الطلاب 1',
    RoomNumber: '',
    Status: 'داخل السكن'
  });

  const filtered = students.filter((s) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (s.Title || '').toLowerCase().includes(q) ||
      (s.StudentID || '').toLowerCase().includes(q) ||
      (s.StudentEmail || '').toLowerCase().includes(q) ||
      (s.Building || '').toLowerCase().includes(q) ||
      (s.RoomNumber || '').toLowerCase().includes(q);
    const matchesStatus = statusFilter === 'ALL' || s.Status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleAddStudent = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!form.Title.trim() || !form.StudentID.trim() || !form.StudentEmail.trim()) return;
    try {
      setSaving(true);
      await spService.addStudent(form);
      setForm({
        Title: '',
        StudentID: '',
        StudentEmail: '',
        Building: 'مبنى الطلاب 1',
        RoomNumber: '',
        Status: 'داخل السكن'
      });
      setShowAddForm(false);
      setFeedback('تمت إضافة الطالب إلى قائمة Students بنجاح.');
      await onRefresh();
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'تعذر إضافة الطالب.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (student: IStudentItem): Promise<void> => {
    const nextStatus: StudentHousingStatus =
      student.Status === 'داخل السكن' ? 'خارج السكن' : 'داخل السكن';
    await spService.updateStudent(student.Id, { Status: nextStatus });
    await onRefresh();
  };

  const handleDelete = async (student: IStudentItem): Promise<void> => {
    if (!window.confirm(`هل تريد حذف سجل الطالب "${student.Title}"؟`)) return;
    await spService.deleteStudent(student.Id);
    await onRefresh();
  };

  return (
    <div className="nu-card">
      <div className="nu-card-header">
        <h2 className="nu-card-title">
          <Users size={20} color="#3b82f6" />
          إدارة الطلاب المسكنين ({filtered.length})
        </h2>
        <button
          type="button"
          className="nu-btn nu-btn-primary"
          onClick={() => setShowAddForm(!showAddForm)}
        >
          <Plus size={16} />
          {showAddForm ? 'إغلاق النموذج' : 'إضافة طالب جديد'}
        </button>
      </div>

      {feedback && <div className="nu-alert nu-alert-info">{feedback}</div>}

      {showAddForm && (
        <form
          onSubmit={handleAddStudent}
          style={{
            padding: '1rem',
            marginBottom: '1.25rem',
            borderRadius: '12px',
            border: '1px solid var(--border-color)',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
            gap: '0.85rem'
          }}
        >
          <div>
            <label className="nu-label">اسم الطالب (Title)</label>
            <input
              className="nu-input"
              required
              value={form.Title}
              onChange={(e) => setForm({ ...form, Title: e.target.value })}
              placeholder="الاسم الرباعي"
            />
          </div>
          <div>
            <label className="nu-label">الرقم الجامعي (StudentID)</label>
            <input
              className="nu-input"
              required
              value={form.StudentID}
              onChange={(e) => setForm({ ...form, StudentID: e.target.value })}
              placeholder="مثال: 441234567"
            />
          </div>
          <div>
            <label className="nu-label">البريد الجامعي (StudentEmail)</label>
            <input
              className="nu-input"
              type="email"
              required
              value={form.StudentEmail}
              onChange={(e) => setForm({ ...form, StudentEmail: e.target.value })}
              placeholder="student@nu.edu.sa"
            />
          </div>
          <div>
            <label className="nu-label">المبنى (Building)</label>
            <input
              className="nu-input"
              required
              value={form.Building}
              onChange={(e) => setForm({ ...form, Building: e.target.value })}
              placeholder="مبنى الطلاب 1 / مبنى الطالبات 1"
            />
          </div>
          <div>
            <label className="nu-label">رقم الغرفة (RoomNumber)</label>
            <input
              className="nu-input"
              required
              value={form.RoomNumber}
              onChange={(e) => setForm({ ...form, RoomNumber: e.target.value })}
              placeholder="مثال: 204"
            />
          </div>
          <div style={{ display: 'flex', alignItems: 'flex-end' }}>
            <button type="submit" className="nu-btn nu-btn-success" disabled={saving} style={{ width: '100%' }}>
              {saving ? 'جاري الحفظ...' : 'حفظ في SharePoint'}
            </button>
          </div>
        </form>
      )}

      <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', marginBottom: '1rem' }}>
        <div style={{ flex: '1 1 260px', position: 'relative' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              right: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--text-muted)'
            }}
          />
          <input
            className="nu-input"
            style={{ paddingRight: '2.2rem' }}
            placeholder="ابحث بالاسم أو الرقم الجامعي أو البريد أو المبنى..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <select
          className="nu-select"
          style={{ width: '190px' }}
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="ALL">جميع الحالات</option>
          <option value="داخل السكن">داخل السكن</option>
          <option value="خارج السكن">خارج السكن</option>
        </select>
      </div>

      <div className="nu-table-wrap">
        <table className="nu-table">
          <thead>
            <tr>
              <th>الاسم</th>
              <th>الرقم الجامعي</th>
              <th>البريد الجامعي</th>
              <th>المبنى</th>
              <th>الغرفة</th>
              <th>الحالة</th>
              <th>إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={7} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: '2rem' }}>
                  لا توجد سجلات طلاب مطابقة.
                </td>
              </tr>
            ) : (
              filtered.map((s) => (
                <tr key={s.Id}>
                  <td style={{ fontWeight: 700 }}>{s.Title}</td>
                  <td>{s.StudentID}</td>
                  <td style={{ direction: 'ltr', textAlign: 'right' }}>{s.StudentEmail}</td>
                  <td>{s.Building}</td>
                  <td>{s.RoomNumber}</td>
                  <td>
                    <span
                      className={`nu-badge ${
                        s.Status === 'داخل السكن' ? 'nu-badge-success' : 'nu-badge-warning'
                      }`}
                    >
                      {s.Status}
                    </span>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        className="nu-btn nu-btn-ghost"
                        style={{ padding: '0.35rem 0.65rem', fontSize: '0.78rem' }}
                        onClick={() => handleToggleStatus(s)}
                      >
                        تبديل الحالة
                      </button>
                      <button
                        type="button"
                        className="nu-btn nu-btn-danger"
                        style={{ padding: '0.35rem 0.55rem' }}
                        onClick={() => handleDelete(s)}
                        title="حذف"
                      >
                        <Trash2 size={14} />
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
  );
};
