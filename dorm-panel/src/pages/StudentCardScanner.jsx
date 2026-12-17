import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Scanner } from '@yudiel/react-qr-scanner';
import { 
  ArrowRight, Camera, Search, User, CheckCircle2, 
  AlertTriangle, RefreshCw, AlertOctagon, ExternalLink,
  Building2, Hash, IdCard, Sparkles
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const normalizeArabicDigits = (str) => {
  if (!str) return '';
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return str.toString().replace(/[٠-٩]/g, (d) => arabicDigits.indexOf(d).toString());
};

const StudentCardScanner = () => {
  const navigate = useNavigate();
  const [scannedStudent, setScannedStudent] = useState(null);
  const [scanBusy, setScanBusy] = useState(false);
  const [scanError, setScanError] = useState('');
  const [cameraError, setCameraError] = useState('');
  const [cameraKey, setCameraKey] = useState(1);
  const [manualInput, setManualInput] = useState('');

  const handleScanCard = async (rawCode) => {
    if (!rawCode || scanBusy) return;
    const cleanCode = normalizeArabicDigits(String(rawCode).trim().replace(/^[\x00-\x1F"'*$\s]+/, '').replace(/[\x00-\x1F"'*$\r\n\s]+$/, ''));
    if (!cleanCode) return;

    setScanBusy(true);
    setScanError('');

    try {
      // 1. Decode JWT payload if scanned code is a JWT from student badge or team attendance
      let targetStudentId = null;
      if (cleanCode.includes('.')) {
        try {
          const parts = cleanCode.split('.');
          if (parts.length === 3) {
            const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
            
            // Check if this is a Team Attendance QR Code
            if (payload.type === 'team_attendance') {
              const token = localStorage.getItem('token');
              const attRes = await axios.post(`${API_BASE_URL}/api/attendance/scan-qr`, { qrToken: cleanCode }, {
                headers: { Authorization: `Bearer ${token}` }
              });
              if (attRes.data?.success) {
                navigator.vibrate?.([60, 40, 60]);
                alert(`✅ ${attRes.data.message}\nالموظف: ${attRes.data.data?.staffName}\nالفريق: ${attRes.data.data?.teamName}`);
                navigate('/supervisors');
                return;
              }
            }

            if (payload.sub) {
              targetStudentId = payload.sub;
            }
          }
        } catch (e) {
          // not a jwt
        }
      }

      // 2. Query backend for student by student_id, university_id, or national_id
      const token = localStorage.getItem('token');
      const queryVal = targetStudentId || cleanCode;
      
      let matched = null;
      const res = await axios.get(`${API_BASE_URL}/api/students?identifier=${encodeURIComponent(queryVal)}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data?.success && res.data.data?.length > 0) {
        matched = res.data.data[0];
      } else {
        // Fallback: general search
        const searchRes = await axios.get(`${API_BASE_URL}/api/students?search=${encodeURIComponent(queryVal)}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (searchRes.data?.success && searchRes.data.data?.length > 0) {
          matched = searchRes.data.data[0];
        }
      }

      if (matched) {
        navigator.vibrate?.([60, 40, 60]);
        setScannedStudent(matched);
      } else {
        navigator.vibrate?.(200);
        setScanError(`لم يتم العثور على طالب يطابق الرمز: ${cleanCode}`);
      }
    } catch (err) {
      console.error(err);
      setScanError('حدث خطأ أثناء فحص رمز بطاقة الطالب');
    } finally {
      setScanBusy(false);
    }
  };

  const resetScanner = () => {
    setScannedStudent(null);
    setScanError('');
    setManualInput('');
    setCameraKey(prev => prev + 1);
  };

  return (
    <div className="fade-in" style={{ maxWidth: '600px', margin: '0 auto', paddingBottom: '2rem', direction: 'rtl' }}>
      
      {/* Top Header */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: '1.25rem',
        padding: '0.5rem 0',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            type="button"
            onClick={() => navigate(-1)}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '40px',
              height: '40px',
              borderRadius: '12px',
              background: 'rgba(255, 255, 255, 0.08)',
              border: '1px solid var(--border-color)',
              color: 'var(--text-primary)',
              cursor: 'pointer'
            }}
            title="رجوع"
          >
            <ArrowRight size={20} />
          </button>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: '800', color: 'var(--text-primary)' }}>
              مسح بطاقة الطالب
            </h1>
            <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              وجّه الكاميرا نحو باركود أو QR البطاقة
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => { setCameraError(''); setCameraKey(prev => prev + 1); }}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem',
            padding: '0.45rem 0.8rem',
            borderRadius: '10px',
            background: 'rgba(56, 189, 248, 0.12)',
            border: '1px solid rgba(56, 189, 248, 0.25)',
            color: '#38bdf8',
            fontSize: '0.8rem',
            fontWeight: 'bold',
            cursor: 'pointer'
          }}
        >
          <RefreshCw size={14} /> إعادة تشغيل
        </button>
      </div>

      {/* Main Content Area */}
      {!scannedStudent ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          
          {/* Viewfinder Container */}
          <div style={{
            position: 'relative',
            borderRadius: '22px',
            overflow: 'hidden',
            border: '2px solid rgba(2, 132, 199, 0.5)',
            background: '#000000',
            minHeight: '340px',
            boxShadow: '0 12px 36px rgba(0, 0, 0, 0.5)',
          }}>
            <Scanner 
              key={cameraKey}
              onScan={(detectedCodes) => {
                if (detectedCodes && detectedCodes.length > 0) {
                  const code = detectedCodes[0]?.rawValue;
                  if (code && !scanBusy) {
                    handleScanCard(code);
                  }
                }
              }}
              onError={(error) => {
                console.error('Scanner error:', error);
                setCameraError(error?.message || 'تعذر تشغيل كاميرا الجوال');
              }}
              formats={['qr_code', 'code_128', 'code_39']}
              scanDelay={350}
              allowMultiple={true}
              components={{
                finder: true,
                torch: true,
              }}
              styles={{
                container: { width: '100%', height: '100%', minHeight: '340px' },
                video: { width: '100%', height: '100%', objectFit: 'cover' }
              }}
            />

            {/* Target Reticle Overlay */}
            <div style={{
              position: 'absolute',
              top: '50%',
              left: '50%',
              transform: 'translate(-50%, -50%)',
              width: '240px',
              height: '240px',
              border: '2px dashed rgba(56, 189, 248, 0.65)',
              borderRadius: '20px',
              pointerEvents: 'none',
              boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <div style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: '2px',
                background: 'linear-gradient(90deg, transparent, #38bdf8, transparent)',
                animation: 'scannerLine 2s infinite ease-in-out',
                boxShadow: '0 0 12px #38bdf8'
              }} />
            </div>

            {/* Loading Spinner */}
            {scanBusy && (
              <div style={{
                position: 'absolute',
                inset: 0,
                background: 'rgba(15, 23, 42, 0.88)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '1rem',
                zIndex: 10,
                backdropFilter: 'blur(5px)'
              }}>
                <RefreshCw size={42} className="spin-animation" color="#38bdf8" />
                <span style={{ color: '#f8fafc', fontWeight: 'bold', fontSize: '1rem' }}>
                  جاري مطابقة بيانات الطالب...
                </span>
              </div>
            )}
          </div>

          {/* Camera Error Alert */}
          {cameraError && (
            <div style={{
              background: 'rgba(239, 68, 68, 0.15)',
              border: '1px solid rgba(239, 68, 68, 0.35)',
              borderRadius: '14px',
              padding: '1rem',
              color: '#f87171',
              fontSize: '0.88rem',
              textAlign: 'center'
            }}>
              <AlertTriangle size={22} style={{ display: 'inline', verticalAlign: 'middle', marginLeft: '6px' }} />
              {cameraError}. يرجى السماح للمتصفح بالوصول للكاميرا أو استخدام الإدخال اليدوي أدناه.
            </div>
          )}

          {/* Scan Not Found Alert */}
          {scanError && (
            <div style={{
              background: 'rgba(239, 68, 68, 0.18)',
              border: '1px solid rgba(239, 68, 68, 0.4)',
              borderRadius: '14px',
              padding: '1rem',
              color: '#fca5a5',
              fontSize: '0.92rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.75rem'
            }}>
              <AlertOctagon size={24} color="#ef4444" style={{ flexShrink: 0 }} />
              <span>{scanError}</span>
            </div>
          )}

          {/* Manual Search Fallback Card */}
          <div className="glass-card" style={{ padding: '1.25rem' }}>
            <div style={{ fontSize: '0.88rem', color: 'var(--text-muted)', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Search size={16} />
              <span>أو ابحث برقم الهوية أو الرقم الجامعي:</span>
            </div>
            <form 
              onSubmit={(e) => {
                e.preventDefault();
                if (manualInput.trim()) {
                  handleScanCard(manualInput.trim());
                }
              }}
              style={{ display: 'flex', gap: '0.6rem' }}
            >
              <input 
                type="text"
                className="input-field"
                placeholder="أدخل الرقم الجامعي أو رقم الهوية..."
                value={manualInput}
                onChange={(e) => setManualInput(e.target.value)}
                style={{ flex: 1, marginBottom: 0 }}
              />
              <button 
                type="submit" 
                className="btn btn-primary"
                disabled={!manualInput.trim() || scanBusy}
                style={{ whiteSpace: 'nowrap', padding: '0.65rem 1.4rem' }}
              >
                بحث
              </button>
            </form>
          </div>

        </div>
      ) : (
        /* Scanned Student Profile View */
        <div className="fade-in" style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
          
          <div style={{
            background: 'rgba(16, 185, 129, 0.15)',
            border: '1px solid rgba(16, 185, 129, 0.4)',
            borderRadius: '14px',
            padding: '1rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            color: '#34d399'
          }}>
            <CheckCircle2 size={26} color="#10b981" />
            <div>
              <div style={{ fontWeight: '800', fontSize: '1.05rem' }}>تم التعرّف على الطالب بنجاح!</div>
              <div style={{ fontSize: '0.82rem', color: '#a7f3d0' }}>بيانات الطالب مسجلة ونشطة في نظام السكن</div>
            </div>
          </div>

          {/* Student Profile Card */}
          <div className="glass-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
            <div style={{ display: 'flex', gap: '1.2rem', alignItems: 'center' }}>
              <div style={{
                width: '84px',
                height: '84px',
                borderRadius: '18px',
                overflow: 'hidden',
                background: 'rgba(255, 255, 255, 0.08)',
                border: '2px solid rgba(2, 132, 199, 0.4)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.25)'
              }}>
                {scannedStudent.photo_url || scannedStudent.student_image_url ? (
                  <img 
                    src={scannedStudent.photo_url || scannedStudent.student_image_url} 
                    alt={scannedStudent.full_name} 
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    onError={(e) => { e.target.style.display = 'none'; }}
                  />
                ) : (
                  <User size={42} color="var(--text-muted)" />
                )}
              </div>

              <div style={{ flex: 1, minWidth: 0 }}>
                <h2 style={{ margin: '0 0 0.35rem 0', fontSize: '1.25rem', color: 'var(--text-primary)', wordBreak: 'break-word' }}>
                  {scannedStudent.full_name}
                </h2>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginTop: '0.4rem' }}>
                  <span style={{
                    fontSize: '0.75rem',
                    background: 'rgba(56, 189, 248, 0.15)',
                    color: '#38bdf8',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '8px',
                    fontWeight: 'bold'
                  }}>
                    الجامعي: {scannedStudent.university_id || '—'}
                  </span>
                  <span style={{
                    fontSize: '0.75rem',
                    background: 'rgba(255, 255, 255, 0.08)',
                    color: 'var(--text-secondary)',
                    padding: '0.2rem 0.6rem',
                    borderRadius: '8px'
                  }}>
                    الهوية: {scannedStudent.national_id || '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Room & Building Info */}
            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, 1fr)',
              gap: '0.75rem',
              background: 'rgba(255, 255, 255, 0.03)',
              padding: '1rem',
              borderRadius: '14px',
              border: '1px solid var(--border-color)'
            }}>
              <div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>المبنى السكني</div>
                <div style={{ fontSize: '0.95rem', fontWeight: 'bold', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                  {scannedStudent.building_name || `مبنى ${scannedStudent.building_id || '—'}`}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>رقم الغرفة / الشقة</div>
                <div style={{ fontSize: '0.95rem', fontWeight: 'bold', color: '#38bdf8', marginTop: '0.2rem' }}>
                  غرفة {scannedStudent.room_number || '—'} {scannedStudent.apartment_number ? `(شقة ${scannedStudent.apartment_number})` : ''}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>التخصص والكلية</div>
                <div style={{ fontSize: '0.9rem', color: 'var(--text-primary)', marginTop: '0.2rem' }}>
                  {scannedStudent.major || 'غير محدد'}
                </div>
              </div>

              <div>
                <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>حالة التواجد بالسكن</div>
                <div style={{ fontSize: '0.9rem', fontWeight: 'bold', color: scannedStudent.in_dorm ? '#34d399' : '#fbbf24', marginTop: '0.2rem' }}>
                  {scannedStudent.in_dorm ? '🟢 داخل السكن' : '🟠 خارج السكن'}
                </div>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            <button 
              type="button"
              onClick={() => navigate(`/students/${scannedStudent.student_id}`)}
              className="btn btn-primary"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.6rem',
                padding: '0.95rem',
                fontSize: '1rem',
                fontWeight: 'bold',
                borderRadius: '14px',
                boxShadow: '0 4px 16px rgba(2, 132, 199, 0.4)'
              }}
            >
              <ExternalLink size={20} /> عرض الملف الشخصي الكامل للطالب
            </button>

            <button 
              type="button"
              onClick={() => navigate('/violations', { state: { preselectedStudent: scannedStudent } })}
              className="btn"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.6rem',
                padding: '0.95rem',
                fontSize: '1rem',
                background: 'rgba(239, 68, 68, 0.16)',
                color: '#f87171',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                fontWeight: 'bold',
                borderRadius: '14px',
                cursor: 'pointer'
              }}
            >
              <AlertTriangle size={20} /> تسجيل مخالفة انضباطية لهذا الطالب
            </button>

            <button 
              type="button"
              onClick={resetScanner}
              className="btn btn-secondary"
              style={{
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.6rem',
                padding: '0.85rem',
                borderRadius: '14px'
              }}
            >
              <Camera size={20} /> مسح بطاقة طالب آخر
            </button>
          </div>

        </div>
      )}

    </div>
  );
};

export default StudentCardScanner;
