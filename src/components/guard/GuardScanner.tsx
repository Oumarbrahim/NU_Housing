import * as React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  CameraOff,
  CheckCircle2,
  History,
  QrCode,
  Search,
  XCircle
} from 'lucide-react';
import { SharePointService } from '../../services/SharePointService';
import { ExitActionType, IExitLogItem, IStudentItem } from '../../types/models';
import { formatSaudiDateTime } from '../../utils/gpsUtils';

export interface IGuardScannerProps {
  spService: SharePointService;
  guardEmail: string;
}

const SCANNER_REGION_ID = 'nu-guard-qr-reader';

export const GuardScanner: React.FC<IGuardScannerProps> = ({ spService, guardEmail }) => {
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [scanMode, setScanMode] = useState<'auto' | ExitActionType>('auto');
  const [manualId, setManualId] = useState<string>('');
  const [processing, setProcessing] = useState<boolean>(false);
  const [logs, setLogs] = useState<IExitLogItem[]>([]);
  const [lastResult, setLastResult] = useState<{
    success: boolean;
    message: string;
    student?: IStudentItem;
    actionType?: ExitActionType;
  } | null>(null);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const cooldownRef = useRef<number>(0);

  const loadLogs = useCallback(async () => {
    try {
      const data = await spService.getExitLogs(40);
      setLogs(data);
    } catch {
      // Ignore transient load error
    }
  }, [spService]);

  useEffect(() => {
    loadLogs().catch(() => undefined);
  }, [loadLogs]);

  const processStudentId = useCallback(
    async (rawCode: string) => {
      const cleaned = rawCode.trim();
      if (!cleaned) return;

      // Prevent duplicate rapid scans within 3 seconds
      const now = Date.now();
      if (now - cooldownRef.current < 3000) return;
      cooldownRef.current = now;

      try {
        setProcessing(true);
        const student = await spService.getStudentByStudentId(cleaned);
        if (!student) {
          setLastResult({
            success: false,
            message: `لم يتم العثور على طالب بالرقم الجامعي: ${cleaned}`
          });
          return;
        }

        const forcedAction = scanMode === 'auto' ? undefined : scanMode;
        const result = await spService.recordGateScan(student, guardEmail, forcedAction);

        setLastResult({
          success: true,
          message: `تم تسجيل (${result.actionType}) للطالب ${student.Title} — الحالة الحالية: ${result.newStatus}`,
          student: { ...student, Status: result.newStatus },
          actionType: result.actionType
        });

        await loadLogs();
      } catch (err) {
        setLastResult({
          success: false,
          message: err instanceof Error ? err.message : 'فشل تسجيل الحركة في SharePoint.'
        });
      } finally {
        setProcessing(false);
      }
    },
    [guardEmail, loadLogs, scanMode, spService]
  );

  const stopCamera = useCallback(async () => {
    if (scannerRef.current) {
      try {
        if (scannerRef.current.isScanning) {
          await scannerRef.current.stop();
        }
        scannerRef.current.clear();
      } catch {
        // Safe cleanup
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = async (): Promise<void> => {
    await stopCamera();
    try {
      const qr = new Html5Qrcode(SCANNER_REGION_ID);
      scannerRef.current = qr;
      setCameraActive(true);
      await qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          processStudentId(decodedText).catch(() => undefined);
        },
        () => undefined
      );
    } catch (err) {
      setCameraActive(false);
      setLastResult({
        success: false,
        message:
          err instanceof Error
            ? `تعذر تشغيل الكاميرا: ${err.message}`
            : 'تعذر الوصول إلى الكاميرا. يمكنك استخدام الإدخال اليدوي أدناه.'
      });
    }
  };

  useEffect(() => {
    return () => {
      stopCamera().catch(() => undefined);
    };
  }, [stopCamera]);

  const handleManualSubmit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault();
    if (!manualId.trim()) return;
    cooldownRef.current = 0; // Allow immediate manual submit
    await processStudentId(manualId);
    setManualId('');
  };

  return (
    <div className="nu-grid-2">
      {/* Scanner Card */}
      <div className="nu-card">
        <div className="nu-card-header">
          <h2 className="nu-card-title">
            <QrCode size={20} color="#3b82f6" />
            ماسح بطاقة السكن — بوابة الحارس
          </h2>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            {cameraActive ? (
              <button type="button" className="nu-btn nu-btn-danger" onClick={() => stopCamera()}>
                <CameraOff size={16} />
                إيقاف الكاميرا
              </button>
            ) : (
              <button type="button" className="nu-btn nu-btn-primary" onClick={() => startCamera()}>
                <Camera size={16} />
                تشغيل الكاميرا
              </button>
            )}
          </div>
        </div>

        {/* Mode Selector */}
        <div style={{ display: 'flex', gap: '0.5rem', marginBottom: '1rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`nu-btn ${scanMode === 'auto' ? 'nu-btn-primary' : 'nu-btn-ghost'}`}
            onClick={() => setScanMode('auto')}
          >
            تبديل تلقائي (خروج / عودة)
          </button>
          <button
            type="button"
            className={`nu-btn ${scanMode === 'خروج' ? 'nu-btn-primary' : 'nu-btn-ghost'}`}
            onClick={() => setScanMode('خروج')}
          >
            <ArrowUpRight size={15} />
            تسجيل خروج
          </button>
          <button
            type="button"
            className={`nu-btn ${scanMode === 'عودة' ? 'nu-btn-success' : 'nu-btn-ghost'}`}
            onClick={() => setScanMode('عودة')}
          >
            <ArrowDownLeft size={15} />
            تسجيل عودة
          </button>
        </div>

        {/* Camera Viewport */}
        <div
          id={SCANNER_REGION_ID}
          style={{
            width: '100%',
            minHeight: cameraActive ? '280px' : '120px',
            borderRadius: '12px',
            border: '1px dashed var(--border-color)',
            overflow: 'hidden',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: '1rem',
            background: 'rgba(15, 23, 42, 0.35)'
          }}
        >
          {!cameraActive && (
            <span style={{ color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              اضغط على «تشغيل الكاميرا» لمسح رمز QR من بطاقة الطالب الرقمية
            </span>
          )}
        </div>

        {/* Manual StudentID Entry */}
        <form onSubmit={handleManualSubmit} style={{ display: 'flex', gap: '0.5rem' }}>
          <input
            className="nu-input"
            placeholder="أو أدخل الرقم الجامعي يدوياً (StudentID)..."
            value={manualId}
            onChange={(e) => setManualId(e.target.value)}
            disabled={processing}
          />
          <button type="submit" className="nu-btn nu-btn-primary" disabled={processing}>
            <Search size={16} />
            تسجيل
          </button>
        </form>

        {/* Scan Result Banner */}
        {lastResult && (
          <div
            className={`nu-alert ${lastResult.success ? 'nu-alert-success' : 'nu-alert-danger'}`}
            style={{ marginTop: '1rem', flexDirection: 'column', alignItems: 'flex-start' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 800 }}>
              {lastResult.success ? <CheckCircle2 size={20} /> : <XCircle size={20} />}
              <span>{lastResult.message}</span>
            </div>
            {lastResult.student && (
              <div style={{ fontSize: '0.84rem', marginTop: '0.35rem' }}>
                المبنى: <strong>{lastResult.student.Building}</strong> — الغرفة:{' '}
                <strong>{lastResult.student.RoomNumber}</strong> — الرقم الجامعي:{' '}
                <strong>{lastResult.student.StudentID}</strong>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Recent Gate Logs */}
      <div className="nu-card">
        <div className="nu-card-header">
          <h2 className="nu-card-title">
            <History size={20} color="#10b981" />
            أحدث حركات البوابة المسجلة
          </h2>
        </div>

        <div className="nu-table-wrap">
          <table className="nu-table">
            <thead>
              <tr>
                <th>الطالب</th>
                <th>الرقم الجامعي</th>
                <th>الحركة</th>
                <th>الوقت</th>
              </tr>
            </thead>
            <tbody>
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={4} style={{ textAlign: 'center', color: 'var(--text-muted)' }}>
                    لا توجد حركات مسجلة بعد.
                  </td>
                </tr>
              ) : (
                logs.map((l) => (
                  <tr key={l.Id}>
                    <td style={{ fontWeight: 700 }}>{l.StudentName}</td>
                    <td>{l.StudentID}</td>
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
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
