import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  Search, Filter, IdCard, Plus, UserCheck, UserX, Download, Trash2, 
  ChevronLeft, Clock, Camera, User, Building2, FileSpreadsheet,
  ClipboardCheck, FileText, Users, Building, CheckCircle2, Home, RotateCcw, X, Layers, TrendingUp, Sparkles, Check
} from 'lucide-react';
import html2canvas from 'html2canvas';
import { API_BASE_URL } from '../config';
import { generateBarcodeDataUrl } from '../utils/barcode128';
import StudentCsvImportModal from '../components/StudentCsvImportModal';
import StudentHousingInspectionModal from '../components/StudentHousingInspectionModal';
import HousingDocumentsModal from '../components/HousingDocumentsModal';

const normalizeArabicDigits = (str) => {
  if (str === null || str === undefined) return '';
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(str).replace(/[٠-٩]/g, (d) => arabicDigits.indexOf(d)).trim();
};

const Students = () => {
  const navigate = useNavigate();
  const userRole = localStorage.getItem('role');
  const canManageStudentStatus = Boolean(userRole && !['Guard', 'Gate_Guard', 'Data_Entry'].includes(userRole));
  const [students, setStudents] = useState([]);
  const [buildings, setBuildings] = useState([]);
  const [availableRooms, setAvailableRooms] = useState([]);
  const [loadingRooms, setLoadingRooms] = useState(false);
  const [loading, setLoading] = useState(true);
  const [serverSearching, setServerSearching] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedBuildingId, setSelectedBuildingId] = useState('all');
  const [presenceFilter, setPresenceFilter] = useState('all');
  
  const [showAddModal, setShowAddModal] = useState(false);
  const [showBadgeModal, setShowBadgeModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [showInspectionModal, setShowInspectionModal] = useState(false);
  const [inspectionStudent, setInspectionStudent] = useState(null);
  const [showDocModal, setShowDocModal] = useState(false);
  const [selectedDocStudent, setSelectedDocStudent] = useState(null);
  const [currentBadge, setCurrentBadge] = useState(null);
  
  const [newStudent, setNewStudent] = useState({
    full_name: '', national_id: '', university_id: '', building_id: '', room_id: '', room_number: '', apartment_number: '', major: '', level: '', phone: '', nationality: '', photo: '', student_category: 'Saudi', gender: 'male'
  });
  const [genderFilter] = useState(localStorage.getItem('globalGenderFilter') || 'all');
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [photoPreview, setPhotoPreview] = useState(null);

  const handlePhotoChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoPreview(reader.result);
        setNewStudent({ ...newStudent, photo: reader.result });
      };
      reader.readAsDataURL(file);
    }
  };

  const fetchStudents = async () => {
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      // Fetch initial page with high limit
      const res = await axios.get(`${API_BASE_URL}/api/students?gender=${genderFilter}&limit=1000&page=1`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        let allStudents = Array.isArray(res.data.data) ? [...res.data.data] : [];
        const total = res.data.pagination?.total || allStudents.length;
        const limitPerPage = res.data.pagination?.limit || allStudents.length;

        // If server enforces a page size limit (e.g. 200) and more records exist, fetch remaining pages concurrently
        if (total > allStudents.length && limitPerPage > 0) {
          const totalPages = Math.ceil(total / limitPerPage);
          const pageRequests = [];
          for (let p = 2; p <= totalPages; p++) {
            pageRequests.push(
              axios.get(`${API_BASE_URL}/api/students?gender=${genderFilter}&limit=${limitPerPage}&page=${p}`, {
                headers: { Authorization: `Bearer ${token}` }
              })
            );
          }
          const pageResponses = await Promise.all(pageRequests);
          for (const pageRes of pageResponses) {
            if (pageRes.data?.success && Array.isArray(pageRes.data.data)) {
              allStudents.push(...pageRes.data.data);
            }
          }
        }

        // Deduplicate safely by student_id
        const uniqueStudents = Array.from(
          new Map(allStudents.map(s => [s.student_id, s])).values()
        );
        setStudents(uniqueStudents);
      }
    } catch (err) {
      console.error('Error fetching students:', err);
    } finally {
      setLoading(false);
    }
  };

  const fetchBuildings = async () => {
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/buildings?gender=${genderFilter}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setBuildings(res.data.data);
      }
    } catch (err) {
      console.error(err);
    }
  };

  const refreshAll = () => {
    fetchStudents();
    fetchBuildings();
  };

  const fetchAvailableRooms = async (buildingId) => {
    try {
      setLoadingRooms(true);
      const token = localStorage.getItem('token');
      const res = await axios.get(
        `${API_BASE_URL}/api/rooms?building_id=${buildingId}&available_only=true`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        // Filter out full rooms (current_occupancy >= max_capacity) and non-habitable rooms
        const openRooms = res.data.data.filter(r => {
          const maxCap = parseInt(r.max_capacity, 10);
          const curOcc = parseInt(r.current_occupancy, 10);
          const nonHabitableTypes = ['storage', 'guest_storage', 'safe_deposit', 'Guest_Storage', 'non_habitable'];
          if (nonHabitableTypes.includes(r.room_type)) return false;
          if (!maxCap || maxCap === 0) return false;
          return curOcc < maxCap;
        });
        setAvailableRooms(openRooms);
      }
    } catch (err) {
      console.error(err);
      setAvailableRooms([]);
    } finally {
      setLoadingRooms(false);
    }
  };

  const handleBuildingChange = (e) => {
    const building_id = e.target.value;
    setAvailableRooms([]); // Immediately wipe previous rooms so user cannot select rooms from previous building
    setNewStudent({ ...newStudent, building_id, room_id: '', room_number: '', apartment_number: '' });
    if (building_id) {
      fetchAvailableRooms(building_id);
    }
  };

  const handleRoomChange = (e) => {
    const roomId = parseInt(e.target.value);
    const room = availableRooms.find(r => r.room_id === roomId);
    if (room) {
      setNewStudent({ 
        ...newStudent, 
        room_id: room.room_id, 
        room_number: room.room_number, 
        apartment_number: room.apartment_number 
      });
    } else {
      setNewStudent({ ...newStudent, room_id: '', room_number: '', apartment_number: '' });
    }
  };

  const handleGlobalServerSearch = async (queryVal) => {
    try {
      setServerSearching(true);
      const cleanQ = normalizeArabicDigits(queryVal);
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/students?search=${encodeURIComponent(cleanQ)}&gender=all&limit=100`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data?.success && res.data.data?.length > 0) {
        // Merge found students into students state
        setStudents(prev => {
          const map = new Map(prev.map(s => [s.student_id, s]));
          res.data.data.forEach(s => map.set(s.student_id, s));
          return Array.from(map.values());
        });
        setSelectedBuildingId('all');
        setPresenceFilter('all');
      } else {
        alert('لم يتم العثور على أي طالب مسجل بهذا الرقم أو الاسم في قاعدة البيانات.');
      }
    } catch (err) {
      console.error(err);
      alert('حدث خطأ أثناء البحث في الخادم.');
    } finally {
      setServerSearching(false);
    }
  };

  const handleAddStudent = async (e) => {
    e.preventDefault();

    const cleanNationalId = normalizeArabicDigits(newStudent.national_id);
    const cleanUniversityId = normalizeArabicDigits(newStudent.university_id);
    const cleanPhone = normalizeArabicDigits(newStudent.phone);

    if (!/^\d{10}$/.test(cleanNationalId)) {
      alert('رقم الهوية يجب أن يتكون من 10 أرقام تماماً وبدون حروف.');
      return;
    }

    if (!/^\d{9}$/.test(cleanUniversityId)) {
      alert('الرقم الجامعي يجب أن يتكون من 9 أرقام تماماً وبدون حروف.');
      return;
    }

    setSaving(true);
    try {
      const token = localStorage.getItem('token');
      const studentData = { 
        ...newStudent, 
        national_id: cleanNationalId, 
        university_id: cleanUniversityId 
      };
      if (studentData.student_category === 'Saudi') {
        studentData.nationality = 'سعودي';
      }
      const res = await axios.post(`${API_BASE_URL}/api/students`, studentData, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setShowAddModal(false);
        const createdStudent = res.data.data;
        setNewStudent({ full_name: '', national_id: '', university_id: '', building_id: '', room_id: '', room_number: '', apartment_number: '', major: '', level: '', phone: '', nationality: '', photo: '', student_category: 'Saudi', gender: 'male' });
        setPhotoPreview(null);
        refreshAll(); // Refresh list & building stats

        // If the student was assigned a room, immediately open the furniture inspection form!
        if (studentData.room_id && createdStudent) {
          const bObj = buildings.find(b => String(b.building_id) === String(studentData.building_id));
          const rObj = availableRooms.find(r => String(r.room_id) === String(studentData.room_id));
          setInspectionStudent({
            ...createdStudent,
            building_name: bObj?.name || `مبنى ${studentData.building_id}`,
            apartment_number: rObj?.apartment_number || studentData.apartment_number,
            room_number: rObj?.room_number || studentData.room_number,
            key_code: rObj?.key_code || ''
          });
          setShowInspectionModal(true);
        }
      }
    } catch (err) {
      alert('حدث خطأ أثناء إضافة الطالب: ' + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (studentId, studentName) => {
    if (!window.confirm(`⚠️ هل أنت متأكد من حذف "${studentName}" نهائياً؟ لا يمكن التراجع.`)) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.delete(`${API_BASE_URL}/api/students/${studentId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) { refreshAll(); }
    } catch (err) {
      alert('فشل الحذف: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleCheckout = async (studentId, studentName) => {
    if (!window.confirm(`هل أنت متأكد من تسجيل إخلاء طرف للطالب "${studentName}"؟`)) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(`${API_BASE_URL}/api/students/${studentId}/checkout`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        refreshAll();
      }
    } catch (err) {
      alert('فشل إخلاء الطرف: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleGenerateBadge = async (studentId) => {
    try {
      const studentData = students.find(s => s.student_id === studentId);
      const token = localStorage.getItem('token');
      const res = await axios.post(`${API_BASE_URL}/api/students/${studentId}/badge`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setCurrentBadge({
          pdfUrl: `${API_BASE_URL}${res.data.data.pdfUrl}`,
          qrPreview: res.data.data.qrPreview,
          student: studentData
        });
        setShowBadgeModal(true);
      }
    } catch (err) {
      alert('فشل إصدار البطاقة: ' + (err.response?.data?.message || err.message));
    }
  };

  // ── Helper to accurately associate a student with a building ──
  const studentBelongsToBuilding = (s, b) => {
    if (!s || !b) return false;
    // 1. If student has a direct DB building_id, that is the single authoritative source of truth
    if (s.building_id != null && b.building_id != null) {
      return String(s.building_id) === String(b.building_id);
    }
    // 2. Fallbacks ONLY if student has NO building_id assigned in DB
    if (s.building_name && b.name && s.building_name.trim().toLowerCase() === b.name.trim().toLowerCase()) {
      return true;
    }
    if (s.building_name && b.building_number != null) {
      const bNum = String(b.building_number).trim();
      const regex = new RegExp(`(^|\\D)${bNum}(\\D|$)`);
      if (regex.test(s.building_name)) return true;
    }
    if (s.building_name && b.name && s.building_name.includes(b.name.trim())) {
      return true;
    }
    return false;
  };

  // ── Function to compute stats for a specific building ──
  const getBuildingStats = (b) => {
    const bStudents = students.filter(s => studentBelongsToBuilding(s, b) && s.is_active !== false);
    const count = bStudents.length > 0 
      ? bStudents.length 
      : (parseInt(b.student_count, 10) || 0);

    const inDorm = bStudents.length > 0
      ? bStudents.filter(s => s.in_dorm).length
      : (parseInt(b.students_in_dorm, 10) || 0);

    const outsideDorm = bStudents.length > 0
      ? bStudents.filter(s => !s.in_dorm).length
      : (parseInt(b.students_outside_dorm, 10) || 0);

    return { count, inDorm, outsideDorm };
  };

  // ── Aggregated Dormitory & Building Statistics ──
  const activeStudents = students.filter(s => s.is_active !== false);
  const totalStudents = activeStudents.length > 0
    ? activeStudents.length
    : buildings.reduce((acc, b) => acc + (parseInt(b.student_count, 10) || 0), 0);

  const totalInDorm = activeStudents.length > 0
    ? activeStudents.filter(s => s.in_dorm).length
    : buildings.reduce((acc, b) => acc + (parseInt(b.students_in_dorm, 10) || 0), 0);

  const totalOutside = activeStudents.length > 0
    ? activeStudents.filter(s => !s.in_dorm).length
    : buildings.reduce((acc, b) => acc + (parseInt(b.students_outside_dorm, 10) || 0), 0);

  const totalCapacity = buildings.reduce((acc, b) => acc + (parseInt(b.total_capacity, 10) || 0), 0);
  const totalRooms = buildings.reduce((acc, b) => acc + (parseInt(b.total_rooms, 10) || 0), 0);
  const occupancyPercentage = totalCapacity > 0 ? Math.min(100, Math.round((totalStudents / totalCapacity) * 100)) : 0;

  // Unassigned students count (students not belonging to any building)
  const unassignedStudents = students.filter(s => s.is_active !== false && !buildings.some(b => studentBelongsToBuilding(s, b)));
  const unassignedCount = unassignedStudents.length;

  // Selected building object
  const selectedBuilding = buildings.find(b => String(b.building_id) === String(selectedBuildingId));

  // Multi-dimensional filtered students list
  const filteredStudents = students.filter(s => {
    const rawQ = search.trim().toLowerCase();
    const normalizedQ = normalizeArabicDigits(rawQ).toLowerCase();

    if (!rawQ) {
      let matchesBuilding = true;
      if (selectedBuildingId === 'unassigned') {
        matchesBuilding = !buildings.some(b => studentBelongsToBuilding(s, b));
      } else if (selectedBuildingId !== 'all') {
        const targetB = buildings.find(b => String(b.building_id) === String(selectedBuildingId));
        if (targetB) {
          matchesBuilding = studentBelongsToBuilding(s, targetB);
        } else {
          matchesBuilding = String(s.building_id) === String(selectedBuildingId);
        }
      }

      let matchesPresence = true;
      if (presenceFilter === 'in_dorm') {
        matchesPresence = Boolean(s.is_active && s.in_dorm);
      } else if (presenceFilter === 'outside_dorm') {
        matchesPresence = Boolean(s.is_active && !s.in_dorm);
      } else if (presenceFilter === 'inactive') {
        matchesPresence = !s.is_active;
      }

      return matchesBuilding && matchesPresence;
    }

    // When there IS an active search query:
    const cleanNatId = normalizeArabicDigits(s.national_id);
    const cleanUnivId = normalizeArabicDigits(s.university_id);
    const cleanRoomNum = normalizeArabicDigits(s.room_number);
    const cleanAptNum = normalizeArabicDigits(s.apartment_number);

    const matchesSearch = 
      s.full_name?.toLowerCase().includes(rawQ) ||
      s.full_name?.toLowerCase().includes(normalizedQ) ||
      cleanNatId.includes(normalizedQ) ||
      cleanNatId.includes(rawQ) ||
      (s.national_id && s.national_id.includes(rawQ)) ||
      cleanUnivId.includes(normalizedQ) ||
      cleanUnivId.includes(rawQ) ||
      (s.university_id && s.university_id.includes(rawQ)) ||
      cleanRoomNum.includes(normalizedQ) ||
      cleanAptNum.includes(normalizedQ) ||
      s.major?.toLowerCase().includes(rawQ) ||
      s.building_name?.toLowerCase().includes(rawQ);

    if (!matchesSearch) return false;

    // Direct ID search (e.g. 4+ numeric digits): always display student regardless of building filter!
    const isIdSearch = /^\d{4,}$/.test(normalizedQ);
    if (isIdSearch) {
      return true;
    }

    let matchesBuilding = true;
    if (selectedBuildingId === 'unassigned') {
      matchesBuilding = !buildings.some(b => studentBelongsToBuilding(s, b));
    } else if (selectedBuildingId !== 'all') {
      const targetB = buildings.find(b => String(b.building_id) === String(selectedBuildingId));
      if (targetB) {
        matchesBuilding = studentBelongsToBuilding(s, targetB);
      } else {
        matchesBuilding = String(s.building_id) === String(selectedBuildingId);
      }
    }

    let matchesPresence = true;
    if (presenceFilter === 'in_dorm') {
      matchesPresence = Boolean(s.is_active && s.in_dorm);
    } else if (presenceFilter === 'outside_dorm') {
      matchesPresence = Boolean(s.is_active && !s.in_dorm);
    } else if (presenceFilter === 'inactive') {
      matchesPresence = !s.is_active;
    }

    return matchesBuilding && matchesPresence;
  });

  useEffect(() => {
    let active = true;
    const load = async () => {
      await Promise.resolve();
      if (!active) return;
      fetchStudents();
      fetchBuildings();
    };
    load();
    return () => { active = false; };
  }, [genderFilter]);

  return (
    <div className="fade-in">
      <div className="topbar" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1>إدارة الطلاب</h1>
          <p>إحصائيات كل مبنى وإدارة سجلات جميع الطلاب ومسح البطاقات</p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button 
            type="button"
            className="btn" 
            onClick={() => navigate('/card-scanner')}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.5rem',
              background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
              color: '#ffffff',
              border: 'none',
              fontWeight: 'bold',
              boxShadow: '0 4px 14px rgba(2, 132, 199, 0.35)',
              padding: '0.65rem 1.25rem',
              borderRadius: '12px',
              cursor: 'pointer'
            }}
          >
            <Camera size={20} /> مسح بطاقة الطالب
          </button>
          {canManageStudentStatus && (
            <button 
              className="btn btn-secondary" 
              onClick={() => setShowCsvModal(true)}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                background: 'rgba(16, 185, 129, 0.15)',
                color: '#10b981',
                borderColor: 'rgba(16, 185, 129, 0.35)',
                fontWeight: 700
              }}
            >
              <FileSpreadsheet size={18} /> استيراد ملف CSV
            </button>
          )}
          <button className="btn btn-primary" onClick={() => setShowAddModal(true)}>
            <Plus size={20} /> إضافة طالب جديد
          </button>
        </div>
      </div>

      {/* ── Overview Summary Cards ── */}
      <div 
        style={{ 
          display: 'grid', 
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', 
          gap: '1rem', 
          marginBottom: '1.5rem' 
        }}
      >
        <div 
          className="glass-card slide-up" 
          style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center', 
            padding: '1.25rem 1.5rem',
            borderTop: '3px solid #3b82f6',
            background: selectedBuildingId === 'all' ? 'rgba(59, 130, 246, 0.08)' : undefined,
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
          onClick={() => setSelectedBuildingId('all')}
          title="اضغط لعرض جميع الطلاب"
        >
          <div>
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.35rem', fontWeight: 600 }}>
              إجمالي الطلاب المسكنين
            </div>
            <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#f8fafc', letterSpacing: '-0.5px' }}>
              {totalStudents} <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-muted)' }}>طالب</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: '#38bdf8', marginTop: '0.25rem' }}>
              موزعين على {buildings.length} مبنى سكني
            </div>
          </div>
          <div style={{ padding: '0.85rem', borderRadius: '14px', background: 'rgba(59, 130, 246, 0.15)', color: '#3b82f6' }}>
            <Users size={26} />
          </div>
        </div>

        <div 
          className="glass-card slide-up" 
          style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center', 
            padding: '1.25rem 1.5rem',
            borderTop: '3px solid #10b981',
            background: presenceFilter === 'in_dorm' ? 'rgba(16, 185, 129, 0.08)' : undefined,
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
          onClick={() => setPresenceFilter(presenceFilter === 'in_dorm' ? 'all' : 'in_dorm')}
          title="اضغط لتصفية المتواجدين بالسكن حالياً"
        >
          <div>
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.35rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#10b981', display: 'inline-block', boxShadow: '0 0 8px #10b981' }}></span>
              متواجدين حالياً بالسكن
            </div>
            <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#10b981', letterSpacing: '-0.5px' }}>
              {totalInDorm} <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-muted)' }}>طالب</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              حاضرين داخل المباني الآن
            </div>
          </div>
          <div style={{ padding: '0.85rem', borderRadius: '14px', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981' }}>
            <UserCheck size={26} />
          </div>
        </div>

        <div 
          className="glass-card slide-up" 
          style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center', 
            padding: '1.25rem 1.5rem',
            borderTop: '3px solid #f59e0b',
            background: presenceFilter === 'outside_dorm' ? 'rgba(245, 158, 11, 0.08)' : undefined,
            cursor: 'pointer',
            transition: 'all 0.2s ease'
          }}
          onClick={() => setPresenceFilter(presenceFilter === 'outside_dorm' ? 'all' : 'outside_dorm')}
          title="اضغط لتصفية الخارجين من السكن"
        >
          <div>
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.35rem', fontWeight: 600 }}>
              خارج السكن حالياً
            </div>
            <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#f59e0b', letterSpacing: '-0.5px' }}>
              {totalOutside} <span style={{ fontSize: '0.9rem', fontWeight: 500, color: 'var(--text-muted)' }}>طالب</span>
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              تصاريح / خارج البوابة
            </div>
          </div>
          <div style={{ padding: '0.85rem', borderRadius: '14px', background: 'rgba(245, 158, 11, 0.15)', color: '#f59e0b' }}>
            <Clock size={26} />
          </div>
        </div>

        <div 
          className="glass-card slide-up" 
          style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center', 
            padding: '1.25rem 1.5rem',
            borderTop: '3px solid #8b5cf6'
          }}
        >
          <div>
            <div style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginBottom: '0.35rem', fontWeight: 600 }}>
              الطاقة الاستيعابية والإشغال
            </div>
            <div style={{ fontSize: '1.85rem', fontWeight: 800, color: '#a78bfa', letterSpacing: '-0.5px' }}>
              {occupancyPercentage}%
            </div>
            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '0.25rem' }}>
              {totalStudents} من {totalCapacity > 0 ? `${totalCapacity} سرير` : `${totalRooms} غرفة`}
            </div>
          </div>
          <div style={{ padding: '0.85rem', borderRadius: '14px', background: 'rgba(139, 92, 246, 0.15)', color: '#8b5cf6' }}>
            <Building2 size={26} />
          </div>
        </div>
      </div>



      {/* ── Active Building Filter Banner ── */}
      {selectedBuildingId !== 'all' && (
        <div 
          className="slide-up"
          style={{ 
            marginBottom: '1rem',
            padding: '0.85rem 1.25rem',
            borderRadius: '12px',
            background: 'linear-gradient(90deg, rgba(59, 130, 246, 0.15) 0%, rgba(30, 58, 138, 0.25) 100%)',
            border: '1px solid rgba(59, 130, 246, 0.35)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <span style={{ fontSize: '1.25rem' }}>🏢</span>
            <div>
              <span style={{ color: '#93c5fd', fontSize: '0.85rem' }}>يتم الآن تصفية الجدول حسب: </span>
              <strong style={{ color: '#ffffff', fontSize: '0.95rem' }}>
                {selectedBuildingId === 'unassigned' ? 'طلاب بدون مبنى' : `مبنى ${selectedBuilding?.building_number}${selectedBuilding?.name ? ` (${selectedBuilding.name})` : ''}`}
              </strong>
              <span style={{ marginRight: '0.5rem', color: '#60a5fa', fontSize: '0.85rem' }}>
                ({selectedBuildingId === 'unassigned' ? unassignedCount : (selectedBuilding ? getBuildingStats(selectedBuilding).count : filteredStudents.length)} طالب)
              </span>
            </div>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setSelectedBuildingId('all')}
            style={{
              padding: '0.4rem 0.85rem',
              fontSize: '0.82rem',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '0.35rem',
              background: 'rgba(255,255,255,0.08)',
              borderColor: 'rgba(255,255,255,0.2)'
            }}
          >
            <X size={15} /> إلغاء التصفية وعرض الكل
          </button>
        </div>
      )}

      {/* ── Search & Filter Controls ── */}
      <div className="glass-card" style={{ marginBottom: '1.5rem', padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Search Field */}
          <div className="input-group" style={{ flex: 2, minWidth: '240px', marginBottom: 0, position: 'relative' }}>
            <Search size={18} style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input 
              type="text" 
              className="input-field" 
              placeholder="ابحث بالاسم، الرقم الجامعي، الهوية، الغرفة، الشقة، التخصص..." 
              style={{ paddingRight: '42px', height: '42px' }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          {/* Building Selector */}
          <div style={{ minWidth: '180px', flex: 1 }}>
            <select
              className="input-field"
              value={selectedBuildingId}
              onChange={(e) => setSelectedBuildingId(e.target.value)}
              style={{ height: '42px', paddingRight: '12px', background: 'var(--bg-secondary)', cursor: 'pointer' }}
            >
              <option value="all">🏢 جميع المباني ({totalStudents} طالب)</option>
              {buildings.map(b => {
                const bStats = getBuildingStats(b);
                return (
                  <option key={b.building_id} value={b.building_id}>
                    مبنى {b.building_number} {b.name ? `- ${b.name}` : ''} ({bStats.count} طالب)
                  </option>
                );
              })}
              {unassignedCount > 0 && (
                <option value="unassigned">⚠️ بدون مبنى ({unassignedCount} طالب)</option>
              )}
            </select>
          </div>

          {/* Presence Status Selector */}
          <div style={{ minWidth: '170px', flex: 1 }}>
            <select
              className="input-field"
              value={presenceFilter}
              onChange={(e) => setPresenceFilter(e.target.value)}
              style={{ height: '42px', paddingRight: '12px', background: 'var(--bg-secondary)', cursor: 'pointer' }}
            >
              <option value="all">🟢🟡 جميع حالات التواجد</option>
              <option value="in_dorm">🟢 داخل السكن فقط ({totalInDorm})</option>
              <option value="outside_dorm">🟡 خارج السكن فقط ({totalOutside})</option>
              <option value="inactive">⚪ الطلاب المغادرين فقط</option>
            </select>
          </div>

          {/* Card Scanner shortcut button for mobile */}
          <button 
            type="button"
            className="btn hide-desktop"
            onClick={() => navigate('/card-scanner')}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.4rem',
              background: 'rgba(56, 189, 248, 0.15)',
              color: '#38bdf8',
              border: '1px solid rgba(56, 189, 248, 0.3)',
              padding: '0.6rem 0.9rem',
              borderRadius: '10px'
            }}
          >
            <Camera size={18} /> مسح بطاقة
          </button>

          {/* Reset Filters button */}
          {(search || selectedBuildingId !== 'all' || presenceFilter !== 'all') && (
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setSearch('');
                setSelectedBuildingId('all');
                setPresenceFilter('all');
              }}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                height: '42px',
                padding: '0 0.85rem'
              }}
              title="إعادة ضبط الفلاتر"
            >
              <RotateCcw size={16} /> إعادة ضبط
            </button>
          )}
        </div>

        {/* Filter status counter */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', fontSize: '0.82rem', color: 'var(--text-muted)', paddingTop: '0.5rem', borderTop: '1px solid rgba(255,255,255,0.05)' }}>
          <span>
            عرض <strong style={{ color: '#f8fafc' }}>{filteredStudents.length}</strong> طالب من إجمالي <strong style={{ color: '#f8fafc' }}>{students.length}</strong>
          </span>
          {selectedBuilding && (
            <span style={{ color: '#38bdf8' }}>
              مبنى {selectedBuilding.building_number}: {getBuildingStats(selectedBuilding).count} طالب مسكن
            </span>
          )}
        </div>
      </div>

      <div className="table-container slide-up">
        <table className="data-table">
          <thead>
            <tr>
              <th>الاسم الكامل</th>
              <th>الرقم الجامعي</th>
              <th className="hide-mobile">رقم الهوية</th>
              <th className="hide-mobile">الجنس</th>
              <th className="hide-mobile">المبنى / الشقة / الغرفة</th>
              <th className="hide-mobile">التخصص</th>
              <th className="hide-mobile">الجنسية</th>
              <th className="hide-mobile">الحالة</th>
              <th className="hide-mobile">إجراءات</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="9" style={{ textAlign: 'center', padding: '3rem' }}>
                  <div className="spinner" style={{ margin: '0 auto' }}></div>
                </td>
              </tr>
            ) : filteredStudents.length === 0 ? (
              <tr>
                <td colSpan="9" style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.8rem' }}>
                    <span>لا يوجد طلاب مطابقين للبحث الحالي</span>
                    {search.trim() && (selectedBuildingId !== 'all' || presenceFilter !== 'all') && (
                      <button 
                        type="button"
                        className="btn btn-secondary" 
                        style={{ fontSize: '0.85rem', padding: '0.4rem 1rem' }}
                        onClick={() => { setSelectedBuildingId('all'); setPresenceFilter('all'); }}
                      >
                        إلغاء فلاتر المبنى والحضور والبحث في كافة السكن
                      </button>
                    )}
                    {search.trim() && (
                      <button 
                        type="button"
                        className="btn btn-primary" 
                        style={{ fontSize: '0.85rem', padding: '0.4rem 1rem' }}
                        onClick={() => handleGlobalServerSearch(search)}
                        disabled={serverSearching}
                      >
                        {serverSearching ? 'جاري البحث في قاعدة البيانات...' : '🔍 بحث شامل في قاعدة البيانات لجميع الطلاب'}
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : (
              filteredStudents.map(student => (
                <tr key={student.student_id}
                  style={{ cursor: 'pointer' }}
                  onClick={() => navigate(`/students/${student.student_id}`)}
                >
                  <td style={{ fontWeight: '600', color: 'var(--accent-primary)' }}>
                    {student.full_name}
                  </td>
                  <td style={{ fontFamily: 'monospace' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                      <span>{student.university_id || '—'}</span>
                      <ChevronLeft size={16} className="hide-desktop" style={{ opacity: 0.5, color: 'var(--text-muted)', flexShrink: 0 }} />
                    </div>
                  </td>
                  <td className="hide-mobile" style={{ fontFamily: 'monospace' }}>{student.national_id}</td>
                  <td className="hide-mobile">
                    {student.gender === 'female' ? (
                      <span style={{ color: '#f472b6', fontWeight: 'bold' }}>طالبة</span>
                    ) : (
                      <span style={{ color: '#60a5fa', fontWeight: 'bold' }}>طالب</span>
                    )}
                  </td>
                  <td className="hide-mobile">{student.building_name || '—'} / {student.apartment_number || '—'} / {student.room_number || '—'}</td>
                  <td className="hide-mobile">{student.major || '—'}</td>
                  <td className="hide-mobile">{student.nationality || '—'}</td>
                  <td className="hide-mobile">
                    {!student.is_active ? (
                      <span className="status-badge status-inactive"><UserX size={14}/> مغادر نهائي</span>
                    ) : student.in_dorm ? (
                      <span className="status-badge status-active" style={{ background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.2)' }}><UserCheck size={14}/> داخل السكن</span>
                    ) : (
                      <span className="status-badge" style={{ background: 'rgba(245, 158, 11, 0.15)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.2)' }}><Clock size={14}/> خارج السكن</span>
                    )}
                  </td>
                  <td className="hide-mobile" style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }} onClick={e => e.stopPropagation()}>
                    <button
                      className="btn btn-primary"
                      style={{ padding: '0.3rem 0.6rem', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}
                      onClick={() => handleGenerateBadge(student.student_id)}
                      title="طباعة بطاقة الطالب"
                    >
                      <IdCard size={16} /> بطاقة
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {showAddModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(5px)' }} onClick={() => setShowAddModal(false)}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '600px', maxHeight: '90vh', overflowY: 'auto' }} onClick={e => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1.5rem' }}>إضافة طالب جديد</h2>
            <form onSubmit={handleAddStudent}>
              {/* Photo Upload Section */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1.5rem', gap: '0.5rem' }}>
                <div style={{ position: 'relative', width: '100px', height: '100px', borderRadius: '50%', border: '2px dashed var(--accent-primary)', display: 'flex', justifyContent: 'center', alignItems: 'center', cursor: 'pointer', overflow: 'hidden', background: 'rgba(255,255,255,0.05)', transition: 'all 0.3s ease' }}>
                  {photoPreview ? (
                    <img src={photoPreview} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', color: 'var(--text-muted)', fontSize: '0.8rem' }}>
                      <Plus size={24} style={{ color: 'var(--accent-primary)', marginBottom: '4px' }} />
                      <span>صورة الطالب</span>
                    </div>
                  )}
                  <input 
                    type="file" 
                    accept="image/*" 
                    onChange={handlePhotoChange} 
                    style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }} 
                  />
                </div>
                {photoPreview && (
                  <button 
                    type="button" 
                    style={{ color: 'var(--accent-danger)', fontSize: '0.8rem', background: 'none', border: 'none', cursor: 'pointer', textDecoration: 'underline' }}
                    onClick={() => {
                      setPhotoPreview(null);
                      setNewStudent({ ...newStudent, photo: '' });
                    }}
                  >
                    إزالة الصورة
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <div className="input-group" style={{ flex: 2 }}>
                  <label className="input-label">الاسم الكامل</label>
                  <input type="text" className="input-field" required value={newStudent.full_name} onChange={e => setNewStudent({...newStudent, full_name: e.target.value})} placeholder="الاسم الرباعي" />
                </div>
                <div className="input-group" style={{ flex: 1 }}>
                  <label className="input-label">الرقم الجامعي</label>
                  <input type="text" className="input-field" required value={newStudent.university_id || ''} onChange={e => setNewStudent({...newStudent, university_id: e.target.value})} />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <div className="input-group" style={{ flex: 1 }}>
                  <label className="input-label">رقم الهوية / الإقامة</label>
                  <input type="text" className="input-field" required value={newStudent.national_id} onChange={e => setNewStudent({...newStudent, national_id: e.target.value})} />
                </div>
                <div className="input-group" style={{ flex: 1 }}>
                  <label className="input-label">فئة الطالب</label>
                  <select 
                    className="input-field" 
                    required 
                    value={newStudent.student_category || 'Saudi'} 
                    onChange={e => setNewStudent({...newStudent, student_category: e.target.value})}
                  >
                    <option value="Saudi">سعودي</option>
                    <option value="Scholarship_Internal">منحة داخلية</option>
                    <option value="Scholarship_External">منحة خارجية</option>
                  </select>
                </div>
                <div className="input-group" style={{ flex: 1 }}>
                  <label className="input-label">الجنس</label>
                  <select 
                    className="input-field" 
                    required 
                    value={newStudent.gender || 'male'} 
                    onChange={e => setNewStudent({...newStudent, gender: e.target.value})}
                  >
                    <option value="male">ذكر (طالب)</option>
                    <option value="female">أنثى (طالبة)</option>
                  </select>
                </div>
                <div className="input-group" style={{ flex: 1 }}>
                  <label className="input-label">رقم الجوال</label>
                  <input type="text" className="input-field" value={newStudent.phone} onChange={e => setNewStudent({...newStudent, phone: e.target.value})} />
                </div>
              </div>

              <div style={{ display: 'flex', gap: '1rem' }}>
                <div className="input-group" style={{ flex: 1 }}>
                  <label className="input-label">التخصص</label>
                  <input type="text" className="input-field" value={newStudent.major} onChange={e => setNewStudent({...newStudent, major: e.target.value})} />
                </div>
                <div className="input-group" style={{ flex: 1 }}>
                  <label className="input-label">المستوى الدراسي</label>
                  <input type="text" className="input-field" value={newStudent.level} onChange={e => setNewStudent({...newStudent, level: e.target.value})} placeholder="مثال: السنة الثانية" />
                </div>
                {newStudent.student_category !== 'Saudi' && (
                  <div className="input-group" style={{ flex: 1 }}>
                    <label className="input-label">الجنسية</label>
                    <input type="text" className="input-field" required value={newStudent.nationality || ''} onChange={e => setNewStudent({...newStudent, nationality: e.target.value})} placeholder="الجنسية" />
                  </div>
                )}
              </div>

              <div className="input-group">
                <label>المبنى</label>
                <select 
                  className="input-field" 
                  required 
                  value={newStudent.building_id} 
                  onChange={handleBuildingChange}
                >
                  <option value="">اختر المبنى</option>
                  {buildings
                    .filter(b => b.gender === (newStudent.gender || 'male'))
                    .map(b => (
                      <option key={b.building_id} value={b.building_id}>{b.name}</option>
                    ))}
                </select>
              </div>
                
              <div className="input-group" style={{ gridColumn: '1 / -1' }}>
                <label>الغرفة المتاحة (رقم الشقة - السعة)</label>
                <select 
                  className="input-field" 
                  required 
                  value={newStudent.room_id || ''} 
                  onChange={handleRoomChange}
                  disabled={!newStudent.building_id || loadingRooms}
                >
                  <option value="">
                    {loadingRooms ? 'جاري تحميل الغرف المتاحة للمبنى...' : newStudent.building_id ? 'اختر الغرفة' : 'الرجاء اختيار المبنى أولاً'}
                  </option>
                  {availableRooms.map(r => (
                    <option key={r.room_id} value={r.room_id}>
                      غرفة {r.room_number} (شقة {r.apartment_number}) - متاح {r.max_capacity - r.current_occupancy} سرير - نوع {r.max_capacity}
                    </option>
                  ))}
                </select>
              </div>

              <div className="input-group">
                <label className="input-label">حالة السكن</label>
                <select className="input-field" required value={newStudent.is_active !== undefined ? newStudent.is_active : true} onChange={e => setNewStudent({...newStudent, is_active: e.target.value === 'true'})}>
                  <option value="true">نشط (مقيم حالياً)</option>
                  <option value="false">مغادر</option>
                </select>
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '1.5rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={saving}>
                  {saving ? 'جاري الحفظ...' : 'تسجيل الطالب'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Badge Modal */}
      {showBadgeModal && currentBadge && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(5px)' }} onClick={() => setShowBadgeModal(false)}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '400px', display: 'flex', flexDirection: 'column', gap: '1rem', padding: '2rem' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2 style={{ margin: 0 }}>بطاقة الطالب</h2>
              <button className="btn btn-secondary" style={{ padding: '0.4rem' }} onClick={() => setShowBadgeModal(false)}>إغلاق</button>
            </div>
            
            {/* Printable Badge Container */}
            <div id="printable-badge" style={{ 
              background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', 
              borderRadius: '16px', 
              padding: '1.5rem', 
              color: 'white', 
              boxShadow: '0 10px 25px rgba(0,0,0,0.5)',
              position: 'relative',
              overflow: 'hidden',
              border: '1px solid rgba(255,255,255,0.1)'
            }}>
              {/* Decorative circle */}
              <div style={{ position: 'absolute', top: '-50px', right: '-50px', width: '150px', height: '150px', background: 'rgba(59, 130, 246, 0.2)', borderRadius: '50%', filter: 'blur(20px)' }}></div>
              
              <div style={{ textAlign: 'center', borderBottom: '1px solid rgba(255,255,255,0.1)', paddingBottom: '1rem', marginBottom: '1rem', position: 'relative', zIndex: 2 }}>
                <img src="/logo.png" alt="شعار الإسكان" style={{ width: '55px', height: 'auto', marginBottom: '0.4rem' }} onError={(e) => { e.target.onerror = null; e.target.style.display = 'none'; }} />
                <h3 style={{ margin: 0, color: '#fcd34d', fontSize: '1.2rem' }}>إدارة الإسكان الطلابي</h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.75rem', color: '#94a3b8', letterSpacing: '1px' }}>STUDENT HOUSING ADMINISTRATION</p>
              </div>
              
              <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                <h2 style={{ margin: 0, color: '#fcd34d', fontSize: '1.4rem', fontWeight: 'bold' }}>{currentBadge.student.full_name}</h2>
                <p style={{ margin: '0.3rem 0 0', fontSize: '0.9rem', color: '#cbd5e1' }}>{currentBadge.student.major} - {currentBadge.student.level}</p>
              </div>
              
              <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '0.5rem', fontSize: '0.85rem', color: '#e2e8f0', background: 'rgba(0,0,0,0.2)', padding: '1rem', borderRadius: '8px', marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>الرقم الجامعي:</span>
                  <span style={{ fontFamily: 'monospace', fontWeight: 'bold' }}>{currentBadge.student.university_id || '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>المبنى / الغرفة:</span>
                  <span style={{ fontWeight: 'bold' }}>{currentBadge.student.building_name || '—'} / {currentBadge.student.room_number || '—'}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>تاريخ السكن:</span>
                  <span>{new Date(currentBadge.student.check_in_date).toLocaleDateString('ar-SA')}</span>
                </div>
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.8rem', marginTop: '0.5rem' }}>
                {/* 2D QR Code */}
                <div style={{ background: '#fff', padding: '0.5rem', borderRadius: '12px', display: 'flex', justifyContent: 'center' }}>
                  <img src={currentBadge.qrPreview} alt="QR Code" style={{ width: '120px', height: '120px' }} />
                </div>

                {/* 1D Linear Barcode for Laser Barcode Scanners */}
                {currentBadge.student.university_id && (
                  <div style={{ background: '#fff', padding: '0.4rem 0.6rem', borderRadius: '8px', display: 'flex', flexDirection: 'column', alignItems: 'center', maxWidth: '100%' }}>
                    <img 
                      src={generateBarcodeDataUrl(currentBadge.student.university_id, { height: 38, moduleWidth: 1.5, showText: true })} 
                      alt="Student Barcode" 
                      style={{ height: '52px', maxWidth: '100%' }} 
                    />
                  </div>
                )}
              </div>
            </div>

            <button 
              className="btn btn-primary" 
              style={{ width: '100%', marginTop: '0.5rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem' }}
              disabled={downloading}
              onClick={async () => {
                try {
                  setDownloading(true);
                  const badgeElement = document.getElementById('printable-badge');
                  
                  const canvas = await html2canvas(badgeElement, {
                    scale: 3, // High quality
                    useCORS: true,
                    backgroundColor: null,
                  });
                  
                  const image = canvas.toDataURL('image/jpeg', 1.0);
                  const link = document.createElement('a');
                  link.download = `badge_${currentBadge.student.student_id}.jpg`;
                  link.href = image;
                  link.click();
                } catch (err) {
                  console.error('Error generating image:', err);
                  alert('حدث خطأ أثناء تحميل الصورة');
                } finally {
                  setDownloading(false);
                }
              }}
            >
              <Download size={20} />
              {downloading ? 'جاري التحميل...' : 'تحميل كصورة JPG'}
            </button>
          </div>
        </div>
      )}

      {/* ── Student CSV Bulk Import Modal ── */}
      {showCsvModal && (
        <StudentCsvImportModal
          buildingsList={buildings}
          onClose={() => setShowCsvModal(false)}
          onSuccess={() => {
            refreshAll();
          }}
        />
      )}

      {/* ── Student Furniture Inspection Modal ── */}
      {showInspectionModal && inspectionStudent && (
        <StudentHousingInspectionModal
          student={inspectionStudent}
          onClose={() => {
            setShowInspectionModal(false);
            setInspectionStudent(null);
          }}
          onComplete={(updatedStudent) => {
            setShowInspectionModal(false);
            setInspectionStudent(null);
            setSelectedDocStudent(updatedStudent);
            setShowDocModal(true);
            refreshAll();
          }}
        />
      )}

      {/* ── Housing Documents (Custody / Admission) Modal ── */}
      {showDocModal && selectedDocStudent && (
        <HousingDocumentsModal
          student={selectedDocStudent}
          initialDocType="custody"
          onClose={() => {
            setShowDocModal(false);
            setSelectedDocStudent(null);
          }}
          onRegenerate={refreshAll}
        />
      )}
    </div>
  );
};

export default Students;
