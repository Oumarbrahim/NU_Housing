import * as React from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import { Building2, CheckCircle2, DoorOpen, GraduationCap, IdCard } from 'lucide-react';
import { IStudentItem } from '../../types/models';

interface IDigitalHousingCardProps {
  student: IStudentItem | null;
  fallbackEmail: string;
  fallbackName: string;
}

export const DigitalHousingCard: React.FC<IDigitalHousingCardProps> = ({
  student,
  fallbackEmail,
  fallbackName
}) => {
  if (!student) {
    return (
      <div className="nu-card">
        <div className="nu-alert nu-alert-info" style={{ marginBottom: 0 }}>
          مرحباً {fallbackName} ({fallbackEmail}) — لم يتم العثور على سجل تسكين مرتبط ببريدك الجامعي في قائمة Students بعد. يرجى مراجعة إدارة السكن.
        </div>
      </div>
    );
  }

  return (
    <div className="nu-digital-card">
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1.25rem'
        }}
      >
        <div style={{ flex: '1 1 260px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem', opacity: 0.9 }}>
            <GraduationCap size={20} />
            <span style={{ fontSize: '0.88rem', fontWeight: 700 }}>
              جامعة نجران — بطاقة السكن الطلابي الرقمية
            </span>
          </div>

          <h2 style={{ margin: '0 0 0.75rem 0', fontSize: '1.45rem', fontWeight: 800, color: '#ffffff' }}>
            {student.Title}
          </h2>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '0.7rem' }}>
            <div style={{ background: 'rgba(255,255,255,0.1)', padding: '0.6rem 0.85rem', borderRadius: '10px' }}>
              <div style={{ fontSize: '0.75rem', opacity: 0.8, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <IdCard size={13} /> الرقم الجامعي
              </div>
              <div style={{ fontWeight: 800, fontSize: '1rem', marginTop: '2px' }}>{student.StudentID}</div>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.1)', padding: '0.6rem 0.85rem', borderRadius: '10px' }}>
              <div style={{ fontSize: '0.75rem', opacity: 0.8, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Building2 size={13} /> المبنى والغرفة
              </div>
              <div style={{ fontWeight: 800, fontSize: '1rem', marginTop: '2px' }}>
                {student.Building} — غرفة {student.RoomNumber}
              </div>
            </div>

            <div style={{ background: 'rgba(255,255,255,0.1)', padding: '0.6rem 0.85rem', borderRadius: '10px' }}>
              <div style={{ fontSize: '0.75rem', opacity: 0.8, display: 'flex', alignItems: 'center', gap: '4px' }}>
                <DoorOpen size={13} /> الحالة الحالية
              </div>
              <div style={{ fontWeight: 800, fontSize: '0.95rem', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <CheckCircle2 size={14} color={student.Status === 'داخل السكن' ? '#34d399' : '#fbbf24'} />
                {student.Status}
              </div>
            </div>
          </div>
        </div>

        {/* QR Code Box for Gate Guard Scanner */}
        <div style={{ textAlign: 'center' }}>
          <div className="nu-qr-box">
            <QRCodeCanvas
              value={student.StudentID}
              size={156}
              level="M"
              includeMargin={false}
            />
          </div>
          <div style={{ fontSize: '0.78rem', marginTop: '0.5rem', opacity: 0.85 }}>
            أبرز الكود لحارس البوابة عند الدخول أو الخروج
          </div>
        </div>
      </div>
    </div>
  );
};
