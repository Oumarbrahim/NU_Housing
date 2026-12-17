# 🏠 Smart Dormitory Access & Management System

## 🌟 System Overview for Frontend & Mobile Developers (Claude)
This document serves as a complete guide and prompt to build the **Web Admin Dashboard** and the **Guard Mobile App**. The backend API is fully built, tested, and ready to be integrated.

### 👥 User Roles & Permissions
1. **Dorm_Manager (مدير السكن):** Has full access. Can view everything, including supervisor activities and shift tracking, manage all students, and view all audit logs.
2. **Supervisor (المشرف):** Manages students (add, edit, checkout, generate badges), views rooms, and updates complaints. When they log in, their shift start time is automatically recorded.
3. **Guard (الحارس):** Uses the mobile application exclusively to scan student QR badges at the gates.

---

## 🖥️ Web Admin Dashboard Requirements (React / Next.js / Vue)

### 1. Authentication
- **Login Page:** Clean, modern login form (Username & Password). Returns JWT token and user role.

### 2. Dashboard / Overview
- **Stats Cards:** Total students, Active students, Available Rooms, Pending Complaints, and Today's Scans. (`GET /api/dashboard/stats`)
- **Quick Links:** Quick actions like "Add New Student", "View Recent Scans", "View Complaints".

### 3. Students Management
- **List View:** Table showing students with search and filters (active/inactive, building). (`GET /api/students`)
- **Add/Edit Student:** Form to input national ID, name, building, room, major, etc. The API automatically tracks which supervisor registered them (`registered_by`). (`POST /api/students`, `PUT /api/students/:id`)
- **Student Actions:**
  - **Generate Badge:** Calls `/api/students/:id/badge` to generate a PDF badge and QR code. UI should display the QR preview and provide a download link for the PDF.
  - **Checkout:** Calls `/api/students/:id/checkout` to disable the QR code and free up the room.

### 4. Manager's Special Views (Dorm_Manager ONLY)
- **Supervisor Activity:** A view calling `GET /api/auth/supervisor-activity`, displaying a timeline or table of which supervisor did what (action, target, time).
- **Audit Logs:** Full system logs. (`GET /api/audit-logs`)

### 5. Facilities & Complaints
- **Rooms View:** A grid or list of rooms showing occupancy and status (Available, Full, Maintenance). (`GET /api/rooms`)
- **Complaints:** Table of complaints with status dropdowns (Pending, In Progress, Resolved). (`GET /api/complaints`, `PATCH /api/complaints/:id/status`)

---

## 📱 Guard Mobile App Requirements (Flutter / React Native)

### 1. Login Screen
- Guard logs in using their credentials to get a JWT token.

### 2. Scanner Screen (Home)
- Camera view using the device's camera.
- Scans the QR code present on the student's physical or digital PDF badge.

### 3. Validation Screen (Immediate Feedback)
- Makes a `POST /api/gate/scan` request with the `qr_token`.
- **Green Screen (GRANTED):** Big green checkmark. Shows "Access Granted", Student Name, Building, and Room.
- **Red Screen (DENIED):** Big red X. Shows "Access Denied" and the exact reason (e.g., STUDENT_INACTIVE, INVALID_TOKEN).
- Must have a button to quickly return to the scanner.

### 4. Scan History
- A tab showing the recent scans performed. (`GET /api/gate/scans`)

---

## 🎨 UI/UX Guidelines
- **RTL Support:** The system is in Arabic, so right-to-left layout is mandatory.
- **Design System:** Use a modern, clean interface (e.g., Tailwind CSS, Material-UI, Shadcn UI).
- **Colors:** Professional dark blue (`#1a3a5c` used in PDFs), gold/yellow for accents, green for success, red for errors.
- **Responsiveness:** Dashboard must be fully responsive for tablet/desktop usage. Mobile app must be native-feeling and fast.

---

## 📡 API Endpoints Reference

### Authentication
| Method | Endpoint                  | Role    | Description          |
|--------|---------------------------|---------|----------------------|
| POST   | `/api/auth/login`         | Public  | Login → get JWT      |
| GET    | `/api/auth/me`            | Any     | Current user info    |
| POST   | `/api/auth/change-password` | Any  | Change password      |
| GET    | `/api/auth/supervisor-activity` | Manager | Supervisor actions timeline |

### Students
| Method | Endpoint                      | Role          | Description              |
|--------|-------------------------------|---------------|--------------------------|
| GET    | `/api/students`               | Admin/Sup     | List all (with filters)  |
| GET    | `/api/students/:id`           | Admin/Sup     | Get student details      |
| POST   | `/api/students`               | Admin/Sup     | Register new student     |
| PUT    | `/api/students/:id`           | Admin/Sup     | Update student data      |
| POST   | `/api/students/:id/checkout`  | Admin/Sup     | Checkout → disable QR    |
| POST   | `/api/students/:id/badge`     | Admin/Sup     | Generate QR badge (PDF)  |

### Gate (Guard App)
| Method | Endpoint          | Role   | Description               |
|--------|-------------------|--------|---------------------------|
| POST   | `/api/gate/scan`  | Any    | Validate scanned QR token |
| GET    | `/api/gate/scans` | Admin  | Scan history              |

**Scan request:**
`POST /api/gate/scan`
`{ "qr_token": "eyJhbGci..." }`

**Response — GRANTED:**
`{ "result": "GRANTED", "student": { "fullName": "...", "room": "101", "building": "..." } }`

**Response — DENIED:**
`{ "result": "DENIED", "reason": "STUDENT_INACTIVE", "message": "الطالب غير مقيم" }`

### Complaints & Other
| Method | Endpoint                        | Role      | Description        |
|--------|---------------------------------|-----------|--------------------|
| GET    | `/api/complaints`               | Admin/Sup | List complaints    |
| POST   | `/api/complaints`               | Any       | Submit complaint   |
| PATCH  | `/api/complaints/:id/status`    | Admin/Sup | Update status      |
| GET    | `/api/dashboard/stats`          | Admin/Sup | Dashboard numbers  |
| GET    | `/api/audit-logs`               | Admin     | Security logs      |
| GET    | `/api/rooms`                    | Any       | Room list          |
| GET    | `/api/buildings`                | Any       | Buildings list     |

---

## 🔐 Security Design
- **User JWT:** Expires in 8 hours, contains `{ userId, username, role }`.
- **QR Token:** Signed with a separate `QR_SECRET`. Contains a `nonce` to prevent reuse if re-issued. Stored in `tbl_students.qr_token`.
- **Revocation:** Checking out a student sets `is_active = false` which instantly invalidates their gate access. Generating a new badge replaces the old token.
