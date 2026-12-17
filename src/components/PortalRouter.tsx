import * as React from 'react';
import { useEffect, useState } from 'react';
import {
  Building2,
  GraduationCap,
  Moon,
  Shield,
  ShieldCheck,
  Sun,
  UserCheck
} from 'lucide-react';
import { SharePointService } from '../services/SharePointService';
import { IUserAccessContext, UserRole } from '../types/models';
import { IDormGpsZones } from '../utils/gpsUtils';
import { AdminDashboard } from './dashboard/AdminDashboard';
import { SupervisorView } from './dashboard/SupervisorView';
import { GuardScanner } from './guard/GuardScanner';
import { StudentPortal } from './student/StudentPortal';

export interface IPortalRouterProps {
  spService: SharePointService;
  userEmail: string;
  userDisplayName: string;
  portalTitle: string;
  gpsZones: IDormGpsZones;
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'إدارة السكن (Dorm_Admins)',
  supervisor: 'مشرف سكن (Dorm_Supervisors)',
  guard: 'حارس بوابة (Dorm_Guards)',
  student: 'بوابة الطالب السكني'
};

export const PortalRouter: React.FC<IPortalRouterProps> = ({
  spService,
  userEmail,
  userDisplayName,
  portalTitle,
  gpsZones
}) => {
  const [access, setAccess] = useState<IUserAccessContext | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [supervisorMode, setSupervisorMode] = useState<'supervisor' | 'student'>('supervisor');
  const [lightTheme, setLightTheme] = useState<boolean>(false);

  useEffect(() => {
    let mounted = true;

    const loadAccess = async (): Promise<void> => {
      try {
        setLoading(true);
        const resolved = await spService.resolveCurrentUserAccess();
        if (mounted) {
          setAccess(resolved);
          setError('');
        }
      } catch (err) {
        if (mounted) {
          setError(
            err instanceof Error
              ? err.message
              : 'تعذر التحقق من صلاحيات المستخدم في SharePoint.'
          );
        }
      } finally {
        if (mounted) setLoading(false);
      }
    };

    loadAccess().catch(() => undefined);
    return () => {
      mounted = false;
    };
  }, [spService]);

  const toggleTheme = (): void => {
    const next = !lightTheme;
    setLightTheme(next);
    const rootEl = document.getElementById('nu-dorm-app');
    if (rootEl) {
      rootEl.classList.toggle('nu-light-theme', next);
    }
  };

  if (loading) {
    return (
      <div className="nu-loading-box">
        <Building2 size={38} color="#3b82f6" />
        <div style={{ fontWeight: 700, fontSize: '1rem' }}>
          جاري التحقق التلقائي من حسابك الجامعي وصلاحيات SharePoint...
        </div>
        <div style={{ fontSize: '0.85rem' }}>{userEmail}</div>
      </div>
    );
  }

  if (error || !access) {
    return (
      <div className="nu-container">
        <div className="nu-alert nu-alert-danger">
          {error || 'حدث خطأ أثناء تحميل بيانات الجلسة الجامعية.'}
        </div>
      </div>
    );
  }

  return (
    <div>
      {/* Unified Top Bar */}
      <header className="nu-topbar">
        <div className="nu-brand">
          <div className="nu-brand-badge">NU</div>
          <div>
            <h1>{portalTitle}</h1>
            <span>
              {userDisplayName} ({userEmail}) — {ROLE_LABELS[access.role]}
            </span>
          </div>
        </div>

        <div className="nu-topbar-actions">
          {/* Role Switcher exclusively for Dorm_Supervisors */}
          {access.role === 'supervisor' && (
            <div className="nu-role-switcher" role="group" aria-label="تبديل الدور">
              <button
                type="button"
                className={supervisorMode === 'supervisor' ? 'active' : ''}
                onClick={() => setSupervisorMode('supervisor')}
              >
                <UserCheck size={16} />
                وضع المشرف
              </button>
              <button
                type="button"
                className={supervisorMode === 'student' ? 'active' : ''}
                onClick={() => setSupervisorMode('student')}
              >
                <GraduationCap size={16} />
                وضع الطالب
              </button>
            </div>
          )}

          <span className="nu-badge nu-badge-info">
            {access.role === 'admin' && <ShieldCheck size={14} />}
            {access.role === 'guard' && <Shield size={14} />}
            {access.role === 'supervisor' && <UserCheck size={14} />}
            {access.role === 'student' && <GraduationCap size={14} />}
            {access.role === 'admin'
              ? 'مدير السكن'
              : access.role === 'supervisor'
              ? supervisorMode === 'supervisor'
                ? 'مشرف سكن'
                : 'طالب (مشرف)'
              : access.role === 'guard'
              ? 'حارس بوابة'
              : 'طالب سكني'}
          </span>

          <button
            type="button"
            className="nu-btn nu-btn-ghost"
            onClick={toggleTheme}
            title={lightTheme ? 'الوضع الداكن' : 'الوضع الفاتح'}
          >
            {lightTheme ? <Moon size={16} /> : <Sun size={16} />}
          </button>
        </div>
      </header>

      {/* Role-Based Portal Content */}
      <main className="nu-container">
        {access.role === 'admin' && (
          <AdminDashboard spService={spService} gpsZones={gpsZones} />
        )}

        {access.role === 'supervisor' &&
          (supervisorMode === 'supervisor' ? (
            <SupervisorView
              spService={spService}
              supervisorEmail={access.email}
              supervisorName={access.displayName}
              gpsZones={gpsZones}
            />
          ) : (
            <StudentPortal
              spService={spService}
              studentEmail={access.email}
              displayName={access.displayName}
            />
          ))}

        {access.role === 'guard' && (
          <GuardScanner spService={spService} guardEmail={access.email} />
        )}

        {access.role === 'student' && (
          <StudentPortal
            spService={spService}
            studentEmail={access.email}
            displayName={access.displayName}
          />
        )}
      </main>
    </div>
  );
};
