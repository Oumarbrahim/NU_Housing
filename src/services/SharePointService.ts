import { WebPartContext } from '@microsoft/sp-webpart-base';
import { spfi, SPFI, SPFx } from '@pnp/sp';
import '@pnp/sp/webs';
import '@pnp/sp/lists';
import '@pnp/sp/items';
import '@pnp/sp/site-users/web';
import '@pnp/sp/site-groups/web';
import '@pnp/sp/attachments';

import {
  IExitLogItem,
  IMaintenanceRequestItem,
  IShiftItem,
  IStudentItem,
  ISupervisorAttendanceItem,
  IUserAccessContext,
  MaintenanceStatus,
  StudentHousingStatus,
  UserRole
} from '../types/models';

export const LIST_NAMES = {
  STUDENTS: 'Students',
  EXIT_LOGS: 'ExitLogs',
  SHIFTS: 'Shifts',
  SUPERVISOR_ATTENDANCE: 'SupervisorAttendance',
  MAINTENANCE_REQUESTS: 'MaintenanceRequests'
} as const;

export const GROUP_NAMES = {
  ADMINS: 'Dorm_Admins',
  SUPERVISORS: 'Dorm_Supervisors',
  GUARDS: 'Dorm_Guards'
} as const;

function escapeODataString(val: string): string {
  return (val || '').replace(/'/g, "''");
}

export class SharePointService {
  private readonly _sp: SPFI;
  private readonly _context: WebPartContext;

  constructor(context: WebPartContext) {
    this._context = context;
    this._sp = spfi().using(SPFx(context));
  }

  public getCurrentUserEmail(): string {
    return (this._context.pageContext.user.email || this._context.pageContext.user.loginName || '').trim();
  }

  public getCurrentUserDisplayName(): string {
    return this._context.pageContext.user.displayName || this.getCurrentUserEmail();
  }

  /**
   * Resolves the signed-in user's role automatically from SharePoint Groups.
   * Priority: Dorm_Admins > Dorm_Supervisors > Dorm_Guards > student (default).
   */
  public async resolveCurrentUserAccess(): Promise<IUserAccessContext> {
    const email = this.getCurrentUserEmail();
    const displayName = this.getCurrentUserDisplayName();
    let groupTitles: string[] = [];

    try {
      const groups = await this._sp.web.currentUser.groups();
      groupTitles = groups.map((g) => g.Title);
    } catch (err) {
      console.error('[SharePointService] Failed to read currentUser groups:', err);
    }

    let role: UserRole = 'student';
    if (groupTitles.indexOf(GROUP_NAMES.ADMINS) !== -1) {
      role = 'admin';
    } else if (groupTitles.indexOf(GROUP_NAMES.SUPERVISORS) !== -1) {
      role = 'supervisor';
    } else if (groupTitles.indexOf(GROUP_NAMES.GUARDS) !== -1) {
      role = 'guard';
    }

    return {
      email,
      displayName,
      role,
      groups: groupTitles
    };
  }

  // =========================================================================
  // 1. Students List CRUD
  // =========================================================================

  public async getAllStudents(): Promise<IStudentItem[]> {
    const items = await this._sp.web.lists
      .getByTitle(LIST_NAMES.STUDENTS)
      .items.select('Id', 'Title', 'StudentID', 'StudentEmail', 'Building', 'RoomNumber', 'Status')
      .top(5000)();

    return items as IStudentItem[];
  }

  public async getStudentByEmail(email: string): Promise<IStudentItem | null> {
    const safeEmail = escapeODataString(email.trim());
    const items = await this._sp.web.lists
      .getByTitle(LIST_NAMES.STUDENTS)
      .items.select('Id', 'Title', 'StudentID', 'StudentEmail', 'Building', 'RoomNumber', 'Status')
      .filter(`StudentEmail eq '${safeEmail}'`)
      .top(1)();

    return items.length > 0 ? (items[0] as IStudentItem) : null;
  }

  public async getStudentByStudentId(studentId: string): Promise<IStudentItem | null> {
    const safeId = escapeODataString(studentId.trim());
    const items = await this._sp.web.lists
      .getByTitle(LIST_NAMES.STUDENTS)
      .items.select('Id', 'Title', 'StudentID', 'StudentEmail', 'Building', 'RoomNumber', 'Status')
      .filter(`StudentID eq '${safeId}'`)
      .top(1)();

    return items.length > 0 ? (items[0] as IStudentItem) : null;
  }

  public async addStudent(payload: Omit<IStudentItem, 'Id'>): Promise<IStudentItem> {
    const result = await this._sp.web.lists.getByTitle(LIST_NAMES.STUDENTS).items.add({
      Title: payload.Title,
      StudentID: payload.StudentID,
      StudentEmail: payload.StudentEmail,
      Building: payload.Building,
      RoomNumber: payload.RoomNumber,
      Status: payload.Status || 'داخل السكن'
    });

    return {
      Id: result.data?.Id ?? result.Id,
      ...payload
    };
  }

  public async updateStudent(id: number, payload: Partial<Omit<IStudentItem, 'Id'>>): Promise<void> {
    await this._sp.web.lists.getByTitle(LIST_NAMES.STUDENTS).items.getById(id).update(payload);
  }

  public async deleteStudent(id: number): Promise<void> {
    await this._sp.web.lists.getByTitle(LIST_NAMES.STUDENTS).items.getById(id).delete();
  }

  // =========================================================================
  // 2. ExitLogs List CRUD + Atomic Guard Scan
  // =========================================================================

  public async getExitLogs(top = 200): Promise<IExitLogItem[]> {
    const items = await this._sp.web.lists
      .getByTitle(LIST_NAMES.EXIT_LOGS)
      .items.select('Id', 'Title', 'StudentID', 'StudentName', 'ActionType', 'ActionTime', 'GuardEmail')
      .orderBy('Id', false)
      .top(top)();

    return items as IExitLogItem[];
  }

  public async recordGateScan(
    student: IStudentItem,
    guardEmail: string,
    forcedAction?: 'خروج' | 'عودة'
  ): Promise<{ newStatus: StudentHousingStatus; actionType: 'خروج' | 'عودة'; log: IExitLogItem }> {
    const actionType: 'خروج' | 'عودة' =
      forcedAction || (student.Status === 'داخل السكن' ? 'خروج' : 'عودة');
    const newStatus: StudentHousingStatus = actionType === 'خروج' ? 'خارج السكن' : 'داخل السكن';
    const actionTime = new Date().toISOString();
    const title = `${actionType} - ${student.Title} (${student.StudentID})`;

    // 1. Update student status in Students list
    await this.updateStudent(student.Id, { Status: newStatus });

    // 2. Append log to ExitLogs list
    const added = await this._sp.web.lists.getByTitle(LIST_NAMES.EXIT_LOGS).items.add({
      Title: title,
      StudentID: student.StudentID,
      StudentName: student.Title,
      ActionType: actionType,
      ActionTime: actionTime,
      GuardEmail: guardEmail
    });

    return {
      newStatus,
      actionType,
      log: {
        Id: added.data?.Id ?? added.Id ?? Date.now(),
        Title: title,
        StudentID: student.StudentID,
        StudentName: student.Title,
        ActionType: actionType,
        ActionTime: actionTime,
        GuardEmail: guardEmail
      }
    };
  }

  // =========================================================================
  // 3. Shifts List CRUD
  // =========================================================================

  public async getAllShifts(): Promise<IShiftItem[]> {
    const items = await this._sp.web.lists
      .getByTitle(LIST_NAMES.SHIFTS)
      .items.select('Id', 'Title', 'SupervisorEmail', 'ShiftDay', 'StartTime', 'EndTime')
      .orderBy('Id', false)
      .top(500)();

    return items as IShiftItem[];
  }

  public async getShiftsBySupervisor(supervisorEmail: string): Promise<IShiftItem[]> {
    const safeEmail = escapeODataString(supervisorEmail.trim());
    const items = await this._sp.web.lists
      .getByTitle(LIST_NAMES.SHIFTS)
      .items.select('Id', 'Title', 'SupervisorEmail', 'ShiftDay', 'StartTime', 'EndTime')
      .filter(`SupervisorEmail eq '${safeEmail}'`)
      .top(100)();

    return items as IShiftItem[];
  }

  public async addShift(payload: Omit<IShiftItem, 'Id'>): Promise<IShiftItem> {
    const added = await this._sp.web.lists.getByTitle(LIST_NAMES.SHIFTS).items.add({
      Title: payload.Title,
      SupervisorEmail: payload.SupervisorEmail,
      ShiftDay: payload.ShiftDay,
      StartTime: payload.StartTime,
      EndTime: payload.EndTime
    });

    return {
      Id: added.data?.Id ?? added.Id,
      ...payload
    };
  }

  public async deleteShift(id: number): Promise<void> {
    await this._sp.web.lists.getByTitle(LIST_NAMES.SHIFTS).items.getById(id).delete();
  }

  // =========================================================================
  // 4. SupervisorAttendance List CRUD (GPS Check-in & Live Location Map)
  // =========================================================================

  public async getSupervisorAttendance(top = 200): Promise<ISupervisorAttendanceItem[]> {
    const items = await this._sp.web.lists
      .getByTitle(LIST_NAMES.SUPERVISOR_ATTENDANCE)
      .items.select('Id', 'Title', 'SupervisorEmail', 'CheckInTime', 'Latitude', 'Longitude', 'IsVerified')
      .orderBy('Id', false)
      .top(top)();

    return items as ISupervisorAttendanceItem[];
  }

  public async getAttendanceBySupervisor(supervisorEmail: string, top = 30): Promise<ISupervisorAttendanceItem[]> {
    const safeEmail = escapeODataString(supervisorEmail.trim());
    const items = await this._sp.web.lists
      .getByTitle(LIST_NAMES.SUPERVISOR_ATTENDANCE)
      .items.select('Id', 'Title', 'SupervisorEmail', 'CheckInTime', 'Latitude', 'Longitude', 'IsVerified')
      .filter(`SupervisorEmail eq '${safeEmail}'`)
      .orderBy('Id', false)
      .top(top)();

    return items as ISupervisorAttendanceItem[];
  }

  public async recordSupervisorCheckIn(payload: {
    supervisorName: string;
    supervisorEmail: string;
    latitude: number;
    longitude: number;
    isVerified: boolean;
  }): Promise<ISupervisorAttendanceItem> {
    const checkInTime = new Date().toISOString();
    const title = `حضور: ${payload.supervisorName}`;

    const added = await this._sp.web.lists.getByTitle(LIST_NAMES.SUPERVISOR_ATTENDANCE).items.add({
      Title: title,
      SupervisorEmail: payload.supervisorEmail,
      CheckInTime: checkInTime,
      Latitude: payload.latitude,
      Longitude: payload.longitude,
      IsVerified: payload.isVerified
    });

    return {
      Id: added.data?.Id ?? added.Id ?? Date.now(),
      Title: title,
      SupervisorEmail: payload.supervisorEmail,
      CheckInTime: checkInTime,
      Latitude: payload.latitude,
      Longitude: payload.longitude,
      IsVerified: payload.isVerified
    };
  }

  // =========================================================================
  // 5. MaintenanceRequests List CRUD (with Photo Attachment Upload)
  // =========================================================================

  public async getAllMaintenanceRequests(top = 300): Promise<IMaintenanceRequestItem[]> {
    const items = await this._sp.web.lists
      .getByTitle(LIST_NAMES.MAINTENANCE_REQUESTS)
      .items.select(
        'Id',
        'Title',
        'StudentEmail',
        'StudentName',
        'BuildingAndRoom',
        'Description',
        'Status',
        'CreatedDate',
        'AttachmentFiles/FileName',
        'AttachmentFiles/ServerRelativeUrl'
      )
      .expand('AttachmentFiles')
      .orderBy('Id', false)
      .top(top)();

    return items as IMaintenanceRequestItem[];
  }

  public async getMaintenanceRequestsByStudent(studentEmail: string): Promise<IMaintenanceRequestItem[]> {
    const safeEmail = escapeODataString(studentEmail.trim());
    const items = await this._sp.web.lists
      .getByTitle(LIST_NAMES.MAINTENANCE_REQUESTS)
      .items.select(
        'Id',
        'Title',
        'StudentEmail',
        'StudentName',
        'BuildingAndRoom',
        'Description',
        'Status',
        'CreatedDate',
        'AttachmentFiles/FileName',
        'AttachmentFiles/ServerRelativeUrl'
      )
      .expand('AttachmentFiles')
      .filter(`StudentEmail eq '${safeEmail}'`)
      .orderBy('Id', false)
      .top(100)();

    return items as IMaintenanceRequestItem[];
  }

  public async createMaintenanceRequest(
    payload: {
      title: string;
      studentEmail: string;
      studentName: string;
      buildingAndRoom: string;
      description: string;
    },
    attachmentFile?: File | null
  ): Promise<IMaintenanceRequestItem> {
    const createdDate = new Date().toISOString();
    const list = this._sp.web.lists.getByTitle(LIST_NAMES.MAINTENANCE_REQUESTS);

    const added = await list.items.add({
      Title: payload.title,
      StudentEmail: payload.studentEmail,
      StudentName: payload.studentName,
      BuildingAndRoom: payload.buildingAndRoom,
      Description: payload.description,
      Status: 'جديد' as MaintenanceStatus,
      CreatedDate: createdDate
    });

    const newItemId: number = added.data?.Id ?? added.Id;

    if (attachmentFile && newItemId) {
      const safeFileName = `${Date.now()}_${attachmentFile.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`;
      await list.items.getById(newItemId).attachmentFiles.add(safeFileName, attachmentFile);
    }

    return {
      Id: newItemId,
      Title: payload.title,
      StudentEmail: payload.studentEmail,
      StudentName: payload.studentName,
      BuildingAndRoom: payload.buildingAndRoom,
      Description: payload.description,
      Status: 'جديد',
      CreatedDate: createdDate
    };
  }

  public async updateMaintenanceStatus(id: number, status: MaintenanceStatus): Promise<void> {
    await this._sp.web.lists
      .getByTitle(LIST_NAMES.MAINTENANCE_REQUESTS)
      .items.getById(id)
      .update({ Status: status });
  }
}
