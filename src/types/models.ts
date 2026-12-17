export type UserRole = 'admin' | 'supervisor' | 'guard' | 'student';

export type StudentHousingStatus = 'داخل السكن' | 'خارج السكن';
export type ExitActionType = 'خروج' | 'عودة';
export type MaintenanceStatus = 'جديد' | 'قيد المعالجة' | 'مكتمل';

export interface IStudentItem {
  Id: number;
  Title: string;          // اسم الطالب
  StudentID: string;      // الرقم الجامعي
  StudentEmail: string;   // البريد الجامعي
  Building: string;       // المبنى (مثال: مبنى الطلاب 1 / مبنى الطالبات 2)
  RoomNumber: string;     // رقم الغرفة
  Status: StudentHousingStatus;
}

export interface IExitLogItem {
  Id: number;
  Title: string;
  StudentID: string;
  StudentName: string;
  ActionType: ExitActionType;
  ActionTime: string;     // ISO datetime string
  GuardEmail: string;
}

export interface IShiftItem {
  Id: number;
  Title: string;
  SupervisorEmail: string;
  ShiftDay: string;       // مثال: الأحد / الاثنين / Sunday / يومياً
  StartTime: string;      // مثال: "16:00"
  EndTime: string;        // مثال: "23:00"
}

export interface ISupervisorAttendanceItem {
  Id: number;
  Title: string;
  SupervisorEmail: string;
  CheckInTime: string;    // ISO datetime string
  Latitude: number;
  Longitude: number;
  IsVerified: boolean;
}

export interface IMaintenanceAttachment {
  FileName: string;
  ServerRelativeUrl: string;
}

export interface IMaintenanceRequestItem {
  Id: number;
  Title: string;
  StudentEmail: string;
  StudentName: string;
  BuildingAndRoom: string;
  Description: string;
  Status: MaintenanceStatus;
  CreatedDate: string;
  AttachmentFiles?: IMaintenanceAttachment[];
}

export interface IUserAccessContext {
  email: string;
  displayName: string;
  role: UserRole;
  groups: string[];
}
