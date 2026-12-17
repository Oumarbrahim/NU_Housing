import * as React from 'react';
import { useCallback, useEffect, useState } from 'react';
import { SharePointService } from '../../services/SharePointService';
import { IMaintenanceRequestItem, IStudentItem } from '../../types/models';
import { DigitalHousingCard } from './DigitalHousingCard';
import { StudentMaintenance } from './StudentMaintenance';

export interface IStudentPortalProps {
  spService: SharePointService;
  studentEmail: string;
  displayName: string;
}

export const StudentPortal: React.FC<IStudentPortalProps> = ({
  spService,
  studentEmail,
  displayName
}) => {
  const [student, setStudent] = useState<IStudentItem | null>(null);
  const [requests, setRequests] = useState<IMaintenanceRequestItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');

  const loadStudentData = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const [studentRecord, myRequests] = await Promise.all([
        spService.getStudentByEmail(studentEmail),
        spService.getMaintenanceRequestsByStudent(studentEmail)
      ]);
      setStudent(studentRecord);
      setRequests(myRequests);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'تعذر تحميل بيانات الطالب من SharePoint.'
      );
    } finally {
      setLoading(false);
    }
  }, [spService, studentEmail]);

  useEffect(() => {
    loadStudentData().catch(() => undefined);
  }, [loadStudentData]);

  if (loading) {
    return <div className="nu-loading-box">جاري تحميل بطاقتك السكنية وبلاغات الصيانة...</div>;
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {error && <div className="nu-alert nu-alert-danger">{error}</div>}

      <DigitalHousingCard
        student={student}
        fallbackEmail={studentEmail}
        fallbackName={displayName}
      />

      <StudentMaintenance
        spService={spService}
        student={student}
        studentEmail={studentEmail}
        displayName={displayName}
        requests={requests}
        onRefresh={loadStudentData}
      />
    </div>
  );
};
