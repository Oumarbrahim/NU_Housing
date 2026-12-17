// React components and routing
import { useState } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import StudentCardScanner from './pages/StudentCardScanner';
import Activity from './pages/Activity';
import Buildings from './pages/Buildings';
import BuildingDetails from './pages/BuildingDetails';
import GuardScanner from './pages/GuardScanner';
import Supervisors from './pages/Supervisors';
import StudentDetails from './pages/StudentDetails';
import Maintenance from './pages/Maintenance';
import Reports from './pages/Reports';
import Renewals from './pages/Renewals';
import Revenues from './pages/Revenues';
import Violations from './pages/Violations';
import TeamShiftManagement from './pages/TeamShiftManagement';
import StaffDetails from './pages/StaffDetails';
import Settings from './pages/Settings';
import GateAnalytics from './pages/GateAnalytics';
import Sidebar from './components/Sidebar';
import NotificationBell from './components/NotificationBell';
import PWAInstallPrompt from './components/PWAInstallPrompt';

const isMemberRole = (role) => ['Team_Member', 'Cleanliness_Officer', 'Maintenance_Officer', 'Supervisor_Cleanliness', 'Supervisor_Maintenance', 'Internal_System_Officer', 'Supervisor_System'].includes(role);

const ProtectedRoute = ({ children, allowedRoles }) => {
  const token = localStorage.getItem('token');
  const role = localStorage.getItem('role');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  if (!token) return <Navigate to="/login" replace />;
  
  if (allowedRoles && !allowedRoles.includes(role)) {
    // If Guard tries to access admin pages, send them to scanner
    if (role === 'Guard' || role === 'Gate_Guard') return <Navigate to="/scanner" replace />;
    // If Team Member tries to access unauthorized pages, send them to students
    if (isMemberRole(role)) return <Navigate to="/students" replace />;
    // Otherwise send to dashboard
    return <Navigate to="/" replace />;
  }

  // Guard view has no sidebar
  if (role === 'Guard' || role === 'Gate_Guard') {
    return <div className="app-layout fade-in">{children}</div>;
  }
  
  return (
    <div className={`app-layout fade-in ${sidebarOpen ? 'sidebar-open' : ''}`}>
      {/* Top Notification Bell for Managers, Supervisors, Team Leaders & Team Members */}
      {ALL_SUPERVISORS.includes(role) && (
        <div className="top-notification-bell-container">
          <NotificationBell />
        </div>
      )}

      {/* Mobile Toggle Button */}
      <button 
        onClick={() => setSidebarOpen(!sidebarOpen)}
        className="sidebar-toggle"
        aria-label="القائمة"
      >
        <span className="hamburger-line"></span>
        <span className="hamburger-line"></span>
        <span className="hamburger-line"></span>
      </button>

      {/* Overlay to close sidebar on tap */}
      {sidebarOpen && <div className="sidebar-overlay" onClick={() => setSidebarOpen(false)}></div>}

      <Sidebar onClose={() => setSidebarOpen(false)} isOpen={sidebarOpen} />
      <main className="main-content">
        {children}
      </main>
    </div>
  );
};

const ALL_SUPERVISORS = [
  'Dorm_Manager', 'Supervisor', 'Supervisor_Team_Leader', 
  'Supervisor_System', 'Supervisor_Cleanliness', 'Supervisor_Maintenance',
  'General_Supervisor', 'Team_Leader', 'Team_Member', 'Internal_System_Officer', 
  'Cleanliness_Officer', 'Maintenance_Officer', 'Technical_Support', 'Data_Entry'
];

// Supervisors, Managers, and Team Leaders only (excludes Team Members)
const SUPERVISORS_AND_LEADERS = ALL_SUPERVISORS.filter(r => !isMemberRole(r));

function App() {
  const currentRole = localStorage.getItem('role');

  return (
    <BrowserRouter>
      <PWAInstallPrompt />
      <Routes>
        <Route path="/login" element={<Login />} />
        
        {/* Guard Route */}
        <Route path="/scanner" element={<ProtectedRoute allowedRoles={['Guard', 'Gate_Guard']}><GuardScanner /></ProtectedRoute>} />

        {/* Admin & Supervisor Routes */}
        <Route path="/" element={<ProtectedRoute allowedRoles={ALL_SUPERVISORS}><Dashboard /></ProtectedRoute>} />
        <Route path="/gate-analytics" element={<ProtectedRoute allowedRoles={[...SUPERVISORS_AND_LEADERS, 'Guard', 'Gate_Guard']}><GateAnalytics /></ProtectedRoute>} />
        <Route path="/students" element={<ProtectedRoute allowedRoles={ALL_SUPERVISORS}><Students /></ProtectedRoute>} />
        <Route path="/students/:id" element={<ProtectedRoute allowedRoles={ALL_SUPERVISORS}><StudentDetails /></ProtectedRoute>} />
        <Route path="/card-scanner" element={<ProtectedRoute allowedRoles={ALL_SUPERVISORS}><StudentCardScanner /></ProtectedRoute>} />
        <Route path="/activity" element={<ProtectedRoute allowedRoles={['Dorm_Manager', 'General_Supervisor', 'Supervisor', 'Technical_Support', 'Admin', 'SuperAdmin']}><Activity /></ProtectedRoute>} />
        <Route path="/supervisors" element={<ProtectedRoute allowedRoles={ALL_SUPERVISORS}><Supervisors /></ProtectedRoute>} />
        <Route path="/buildings" element={<ProtectedRoute allowedRoles={ALL_SUPERVISORS}><Buildings /></ProtectedRoute>} />
        <Route path="/buildings/:id" element={<ProtectedRoute allowedRoles={ALL_SUPERVISORS}><BuildingDetails /></ProtectedRoute>} />
        <Route path="/maintenance" element={<ProtectedRoute allowedRoles={['Dorm_Manager', 'General_Supervisor', 'Supervisor_Maintenance', 'Maintenance_Officer', 'Technical_Support', 'Team_Leader', 'Supervisor_Team_Leader', 'Team_Member', 'Cleanliness_Officer', 'Supervisor_Cleanliness', 'Internal_System_Officer']}><Maintenance /></ProtectedRoute>} />
        <Route path="/reports" element={<ProtectedRoute allowedRoles={['Dorm_Manager', 'General_Supervisor', 'Technical_Support', 'Team_Leader', 'Supervisor_Team_Leader']}><Reports /></ProtectedRoute>} />
        <Route path="/renewals" element={<ProtectedRoute allowedRoles={SUPERVISORS_AND_LEADERS}><Renewals /></ProtectedRoute>} />
        <Route path="/revenues" element={<ProtectedRoute allowedRoles={['Dorm_Manager', 'Admin', 'SuperAdmin']}><Revenues /></ProtectedRoute>} />
        <Route path="/violations" element={<ProtectedRoute allowedRoles={ALL_SUPERVISORS}><Violations /></ProtectedRoute>} />
        <Route path="/attendance-admin" element={<ProtectedRoute allowedRoles={['Dorm_Manager', 'General_Supervisor', 'Technical_Support']}><TeamShiftManagement /></ProtectedRoute>} />
        <Route path="/staff/:id" element={<ProtectedRoute allowedRoles={ALL_SUPERVISORS}><StaffDetails /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute allowedRoles={['Dorm_Manager', 'Technical_Support']}><Settings /></ProtectedRoute>} />
        
        {/* Redirect based on role logic happens inside ProtectedRoute, but default fallback here */}
        <Route path="*" element={<Navigate to={isMemberRole(currentRole) ? '/students' : '/'} replace />} />
      </Routes>
    </BrowserRouter>
  );
}

export default App;
