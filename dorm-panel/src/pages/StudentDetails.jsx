import { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import axios from 'axios';
import html2canvas from 'html2canvas';
import {
  ArrowRight, User, Building2, BedDouble, Phone, BookOpen,
  Calendar, IdCard, Globe, Hash, UserCheck, UserX, Edit3,
  Save, X, AlertTriangle, Key, Download, CreditCard, Clock,
  FileCheck, RotateCcw, ShieldCheck, FileText, Printer, ArrowRightLeft, Trash2,
  ClipboardCheck, Receipt
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import { generateBarcodeDataUrl } from '../utils/barcode128';
import HousingDocumentsModal from '../components/HousingDocumentsModal';
import StudentHousingInspectionModal from '../components/StudentHousingInspectionModal';

const API = API_BASE_URL;

const StudentDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const token = localStorage.getItem('token');
  const role  = localStorage.getItem('role');

  const [student,    setStudent]    = useState(null);
  const [roommates,  setRoommates]  = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [editMode,   setEditMode]   = useState(false);
  const [editData,   setEditData]   = useState({});
  const [saving,     setSaving]     = useState(false);
  const [buildings,  setBuildings]  = useState([]);
  const [rooms,      setRooms]      = useState([]);
  const [imageError, setImageError] = useState(false);
  const [roommateImageErrors, setRoommateImageErrors] = useState({});
  const [showBadgeModal, setShowBadgeModal] = useState(false);
  const [currentBadge, setCurrentBadge] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [showDocModal, setShowDocModal] = useState(false);
  const [showInspectionModal, setShowInspectionModal] = useState(false);
  const [selectedDocType, setSelectedDocType] = useState('admission');
  const [generatingDocs, setGeneratingDocs] = useState(false);
  const [receiptActionLoading, setReceiptActionLoading] = useState(false);

  // Transfer room state
  const [showTransferModal, setShowTransferModal] = useState(false);
  const [transferBuildingId, setTransferBuildingId] = useState('');
  const [transferRooms, setTransferRooms] = useState([]);
  const [transferRoomId, setTransferRoomId] = useState('');
  const [transferring, setTransferring] = useState(false);

  const getPhotoUrl = useCallback((url) => {
    if (!url) return '';
    if (url.startsWith('data:image/')) return url;
    return `${API}${url}`;
  }, []);

  const headers = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const handleGenerateHousingDocs = async () => {
    try {
      setGeneratingDocs(true);
      const res = await axios.post(`${API}/api/students/${id}/housing-documents/generate`, {}, { headers });
      if (res.data.success) {
        await fetchStudent();
        alert('تم إنشاء وتحديث نماذج التسكين والعهدة بنجاح!');
      }
    } catch (err) {
      alert('فشل إصدار النماذج: ' + (err.response?.data?.message || err.message));
    } finally {
      setGeneratingDocs(false);
    }
  };

  const handleConfirmRenewalReceipt = async (renewalId) => {
    if (!renewalId) return;
    const confirmed = window.confirm(
      `هل أنت متأكد من تأكيد الإيصال واعتماد تجديد السكن للطالب (${student?.full_name || ''})؟`
    );
    if (!confirmed) return;
    try {
      setReceiptActionLoading(true);
      const res = await axios.post(`${API}/api/renewals/${renewalId}/pay`, {}, { headers });
      if (res.data.success) {
        await fetchStudent();
        alert(res.data.message || 'تم تأكيد الإيصال وتجديد السكن للطالب بنجاح!');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل تأكيد الإيصال وتجديد السكن.');
    } finally {
      setReceiptActionLoading(false);
    }
  };

  const handleDeleteRenewalReceipt = async (renewalId) => {
    if (!renewalId) return;
    const confirmed = window.confirm(
      `هل أنت متأكد من حذف إيصال السداد المرفوع للطالب (${student?.full_name || ''})؟\nسيتم حذف الإيصال من ملف الطالب ليتمكن من رفع إيصال صحيح.`
    );
    if (!confirmed) return;
    try {
      setReceiptActionLoading(true);
      const res = await axios.delete(`${API}/api/renewals/${renewalId}/receipt`, { headers });
      if (res.data.success) {
        await fetchStudent();
        alert(res.data.message || 'تم حذف الإيصال بنجاح.');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل حذف الإيصال.');
    } finally {
      setReceiptActionLoading(false);
    }
  };

  // ── Fetch student ────────────────────────────────
  const fetchRoommates = useCallback(async (roomId, selfId) => {
    try {
      const res = await axios.get(`${API}/api/students?room_id=${roomId}&limit=100`, { headers });
      if (res.data.success) {
        const mates = res.data.data.filter(
          s => s.room_id === roomId && s.student_id !== selfId && s.is_active
        );
        setRoommates(mates);
      }
    } catch { /* non-critical */ }
  }, [headers]);

  const fetchStudent = useCallback(async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${API}/api/students/${id}`, { headers });
      if (res.data.success) {
        setStudent(res.data.data);
        setEditData(res.data.data);
        setImageError(false); // Reset image error on new student load
        // Fetch roommates if student has a room
        if (res.data.data.room_id) {
          fetchRoommates(res.data.data.room_id, res.data.data.student_id);
        }
      }
    } catch {
      navigate('/students');
    } finally {
      setLoading(false);
    }
  }, [id, headers, navigate, fetchRoommates]);

  const fetchBuildings = useCallback(async () => {
    const res = await axios.get(`${API}/api/buildings`, { headers });
    if (res.data.success) setBuildings(res.data.data);
  }, [headers]);

  const fetchRooms = useCallback(async (buildingId) => {
    const res = await axios.get(`${API}/api/rooms?building_id=${buildingId}`, { headers });
    if (res.data.success) setRooms(res.data.data);
  }, [headers]);

  useEffect(() => {
    let active = true;
    const load = async () => {
      await Promise.resolve();
      if (!active) return;
      fetchStudent();
      fetchBuildings();
    };
    load();
    return () => { active = false; };
  }, [id, fetchStudent, fetchBuildings]);

const normalizeArabicDigits = (str) => {
  if (!str) return '';
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return str.toString().replace(/[٠-٩]/g, (d) => arabicDigits.indexOf(d).toString());
};

  // ── Save edits ────────────────────────────────────
  const handleSave = async () => {
    const cleanNationalId = normalizeArabicDigits(editData.national_id || '').trim();
    const cleanUniversityId = normalizeArabicDigits(editData.university_id || '').trim();
    const cleanPhone = normalizeArabicDigits(editData.phone || '').trim();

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
      const dataToSave = { 
        ...editData, 
        national_id: cleanNationalId, 
        university_id: cleanUniversityId,
        phone: cleanPhone
      };
      if (dataToSave.student_category === 'Saudi') {
        dataToSave.nationality = 'سعودي';
      }
      const res = await axios.put(`${API}/api/students/${id}`, dataToSave, { headers });
      if (res.data.success) {
        setStudent(res.data.data);
        setEditData(res.data.data);
        setEditMode(false);
      }
    } catch (err) {
      alert('فشل التحديث: ' + (err.response?.data?.message || err.message));
    } finally {
      setSaving(false);
    }
  };

  // ── Transfer room ──────────────────────────────────
  const handleTransferRoom = async (e) => {
    e.preventDefault();
    if (!transferRoomId) return;
    setTransferring(true);
    try {
      const res = await axios.post(
        `${API}/api/renewals/${id}/transfer-room`,
        { new_room_id: parseInt(transferRoomId) },
        { headers }
      );
      if (res.data.success) {
        alert(res.data.message);
        setShowTransferModal(false);
        setTransferBuildingId('');
        setTransferRoomId('');
        setTransferRooms([]);
        fetchStudent();
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل نقل الطالب');
    } finally {
      setTransferring(false);
    }
  };

  const handleTransferBuildingChange = async (bId) => {
    setTransferBuildingId(bId);
    setTransferRoomId('');
    if (!bId) { setTransferRooms([]); return; }
    try {
      const res = await axios.get(`${API}/api/rooms?building_id=${bId}`, { headers });
      if (res.data.success) setTransferRooms(res.data.data);
    } catch { setTransferRooms([]); }
  };

  // ── Generate badge ────────────────────────────────
  const handleBadge = async () => {
    try {
      const res = await axios.post(`${API}/api/students/${id}/badge`, {}, { headers });
      if (res.data.success) {
        setCurrentBadge({
          pdfUrl: `${API}${res.data.data.pdfUrl}`,
          qrPreview: res.data.data.qrPreview,
          student: student
        });
        setShowBadgeModal(true);
      }
    } catch (err) {
      alert('فشل إصدار البطاقة: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleCheckout = async () => {
    if (!window.confirm(`هل أنت متأكد من تسجيل إخلاء طرف للطالب "${student.full_name}"؟`)) return;
    try {
      const res = await axios.post(`${API}/api/students/${id}/checkout`, {}, { headers });
      if (res.data.success) {
        alert(res.data.message || `تم تسجيل مغادرة الطالب ${student.full_name}`);
        fetchStudent();
      }
    } catch (err) {
      alert('فشل إخلاء الطرف: ' + (err.response?.data?.message || err.message));
    }
  };

  const handleDeleteStudent = async () => {
    if (!window.confirm(`⚠️ هل أنت متأكد من حذف الطالب "${student.full_name}" نهائياً؟ لا يمكن التراجع عن هذه العملية.`)) return;
    try {
      const res = await axios.delete(`${API}/api/students/${id}`, { headers });
      if (res.data.success) {
        alert(res.data.message || `تم حذف الطالب ${student.full_name} بنجاح`);
        navigate('/students');
      }
    } catch (err) {
      alert('فشل حذف الطالب: ' + (err.response?.data?.message || err.message));
    }
  };

  if (loading) return (
    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '60vh' }}>
      <div className="spinner" />
    </div>
  );

  if (!student) return null;

  const canManageStudentStatus = Boolean(role && !['Guard', 'Gate_Guard', 'Data_Entry'].includes(role));
  const isManager = role === 'Dorm_Manager';

  return (
    <div className="fade-in" style={{ maxWidth: '900px', margin: '0 auto' }}>

      {/* ── Top bar ── */}
      <div className="topbar" style={{ marginBottom: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button className="btn btn-secondary" style={{ padding: '0.4rem 0.8rem' }} onClick={() => navigate('/students')}>
            <ArrowRight size={18} /> رجوع
          </button>

          <div>
            <h1 style={{ margin: 0 }}>{student.full_name}</h1>
            <p style={{ margin: 0, color: 'var(--text-muted)', fontSize: '0.9rem' }}>
              {student.is_active ? '🟢 مقيم حالياً' : '🔴 مغادر'}
            </p>
          </div>
        </div>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap', alignItems: 'center' }}>
          {student.is_active && (
            <button className="btn btn-secondary" onClick={handleBadge} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <IdCard size={18} /> بطاقة QR
            </button>
          )}

          {!editMode ? (
            <button
              className="btn btn-primary"
              onClick={() => {
                setEditMode(true);
                if (student?.building_id) {
                  fetchRooms(student.building_id);
                }
              }}
              style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
            >
              <Edit3 size={18} /> تعديل
            </button>
          ) : (
            <>
              <button className="btn btn-secondary" onClick={() => { setEditMode(false); setEditData(student); }} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <X size={18} /> إلغاء
              </button>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <Save size={18} /> {saving ? 'جاري الحفظ...' : 'حفظ'}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="responsive-grid-2">

        {/* ── Personal Info ── */}
        <div className="glass-card slide-up">
          <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <User size={20} style={{ color: 'var(--accent-primary)' }} /> البيانات الشخصية
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Centered Large Student Photo for high visibility */}
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)', paddingBottom: '1.5rem' }}>
              <div style={{ position: 'relative', width: '110px', height: '110px', borderRadius: '50%', overflow: 'hidden', border: '3px solid var(--accent-primary)', background: 'rgba(255,255,255,0.05)', display: 'flex', justifyContent: 'center', alignItems: 'center', boxShadow: '0 8px 20px rgba(0,0,0,0.3)', transition: 'all 0.3s ease' }}>
                {editMode ? (
                  <>
                    {editData.photo ? (
                      <img src={editData.photo} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (student.photo_url && !imageError) ? (
                      <img src={getPhotoUrl(student.photo_url)} onError={() => setImageError(true)} alt={student.full_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <User size={48} style={{ color: 'var(--accent-primary)', opacity: 0.5 }} />
                    )}
                    <div style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', cursor: 'pointer', transition: 'background 0.3s' }}>
                      <Edit3 size={18} style={{ color: 'white', marginBottom: '4px' }} />
                      <span style={{ color: 'white', fontSize: '0.65rem' }}>تغيير الصورة</span>
                    </div>
                    <input 
                      type="file" 
                      accept="image/*" 
                      onChange={(e) => {
                        const file = e.target.files[0];
                        if (file) {
                          const reader = new FileReader();
                          reader.onloadend = () => {
                            setEditData({ ...editData, photo: reader.result });
                            setImageError(false);
                          };
                          reader.readAsDataURL(file);
                        }
                      }} 
                      style={{ position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer' }} 
                    />
                  </>
                ) : (
                  (student.photo_url && !imageError) ? (
                    <img src={getPhotoUrl(student.photo_url)} onError={() => setImageError(true)} alt={student.full_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <User size={48} style={{ color: 'var(--accent-primary)', opacity: 0.5 }} />
                  )
                )}
              </div>
              <span style={{ marginTop: '0.75rem', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                {editMode ? 'انقر فوق الصورة لتعديل الصورة الشخصية' : 'الصورة الشخصية للطالب'}
              </span>
            </div>

            <InfoRow icon={<User size={16}/>} label="الاسم الكامل"
              value={student.full_name}
              editMode={editMode}
              input={<input className="input-field" value={editData.full_name || ''} onChange={e => setEditData({...editData, full_name: e.target.value})} />}
            />
            <InfoRow icon={<Hash size={16}/>} label="الرقم الجامعي"
              value={student.university_id || '—'}
              editMode={editMode}
              input={<input className="input-field" value={editData.university_id || ''} onChange={e => setEditData({...editData, university_id: e.target.value})} />}
            />
            <InfoRow icon={<IdCard size={16}/>} label="رقم الهوية"
              value={student.national_id || '—'}
              editMode={editMode}
              input={<input className="input-field" value={editData.national_id || ''} onChange={e => setEditData({...editData, national_id: e.target.value})} />}
            />
            <InfoRow icon={<User size={16}/>} label="الجنس"
              value={student.gender === 'female' ? 'أنثى (طالبة)' : 'ذكر (طالب)'}
              editMode={editMode}
              input={
                <select className="input-field" value={editData.gender || 'male'} onChange={e => setEditData({...editData, gender: e.target.value})}>
                  <option value="male">ذكر (طالب)</option>
                  <option value="female">أنثى (طالبة)</option>
                </select>
              }
            />
            <InfoRow icon={<User size={16}/>} label="فئة الطالب"
              value={
                student.student_category === 'Saudi' ? 'سعودي' :
                student.student_category === 'Scholarship_Internal' ? 'منحة داخلية' :
                student.student_category === 'Scholarship_External' ? 'منحة خارجية' :
                student.student_category === 'Regular_Double' ? 'سكن ثنائي' :
                student.student_category === 'Regular_Triple' ? 'سكن ثلاثي' : student.student_category || '—'
              }
              editMode={editMode}
              input={
                <select className="input-field" value={editData.student_category || 'Saudi'} onChange={e => setEditData({...editData, student_category: e.target.value})}>
                  <option value="Saudi">سعودي</option>
                  <option value="Scholarship_Internal">منحة داخلية</option>
                  <option value="Scholarship_External">منحة خارجية</option>
                  <option value="Regular_Double">سكن ثنائي (سابق)</option>
                  <option value="Regular_Triple">سكن ثلاثي (سابق)</option>
                </select>
              }
            />
            {(!editMode ? student.student_category !== 'Saudi' : editData.student_category !== 'Saudi') && (
              <InfoRow icon={<Globe size={16}/>} label="الجنسية"
                value={student.nationality || '—'}
                editMode={editMode}
                input={<input className="input-field" value={editData.nationality || ''} onChange={e => setEditData({...editData, nationality: e.target.value})} />}
              />
            )}
            <InfoRow icon={<CreditCard size={16}/>} label="حالة السداد"
              value={
                student.payment_status === 'Paid' ? '🟢 مسدد' :
                student.payment_status === 'Exempted' ? '⚪ معفى' : '🔴 غير مسدد'
              }
              editMode={editMode}
              input={
                <select className="input-field" value={editData.payment_status || 'Unpaid'} onChange={e => setEditData({...editData, payment_status: e.target.value})}>
                  <option value="Paid">مسدد (Paid)</option>
                  <option value="Unpaid">غير مسدد (Unpaid)</option>
                  <option value="Exempted">معفى (Exempted)</option>
                </select>
              }
            />
            <InfoRow icon={<Phone size={16}/>} label="رقم الجوال"
              value={student.phone || '—'}
              editMode={editMode}
              input={<input className="input-field" value={editData.phone || ''} onChange={e => setEditData({...editData, phone: e.target.value})} />}
            />
          </div>
        </div>

        {/* ── Academic Info ── */}
        <div className="glass-card slide-up" style={{ animationDelay: '0.1s' }}>
          <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <BookOpen size={20} style={{ color: 'var(--accent-primary)' }} /> البيانات الأكاديمية
          </h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <InfoRow icon={<BookOpen size={16}/>} label="التخصص"
              value={student.major || '—'}
              editMode={editMode}
              input={<input className="input-field" value={editData.major || ''} onChange={e => setEditData({...editData, major: e.target.value})} />}
            />
            <InfoRow icon={<Hash size={16}/>} label="المستوى"
              value={student.level || '—'}
              editMode={editMode}
              input={<input className="input-field" value={editData.level || ''} onChange={e => setEditData({...editData, level: e.target.value})} />}
            />
            <InfoRow icon={<Calendar size={16}/>} label="تاريخ السكن"
              value={student.check_in_date ? new Date(student.check_in_date).toLocaleDateString('ar-SA') : '—'}
            />
            {student.checkout_date && (
              <InfoRow icon={<Calendar size={16}/>} label="تاريخ المغادرة"
                value={new Date(student.checkout_date).toLocaleDateString('ar-SA')}
              />
            )}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem' }}>
                {student.is_active ? <UserCheck size={16}/> : <UserX size={16}/>} الحالة
              </span>
              {editMode ? (
                <select className="input-field" style={{ width: 'auto', padding: '0.3rem 0.6rem' }}
                  value={editData.is_active ? 'true' : 'false'}
                  onChange={e => setEditData({...editData, is_active: e.target.value === 'true'})}>
                  <option value="true">نشط</option>
                  <option value="false">مغادر</option>
                </select>
              ) : (
                <span className={`status-badge ${student.is_active ? 'status-active' : 'status-inactive'}`}>
                  {student.is_active ? 'مقيم' : 'مغادر'}
                </span>
              )}
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.5rem 0', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem' }}>
                <Clock size={16}/> التواجد الفعلي بالسكن
              </span>
              <span>
                {!student.is_active ? 'مغادر نهائي' :
                 student.in_dorm ? '🟢 داخل السكن (موجود)' : '🟡 خارج السكن (غير موجود)'}
              </span>
            </div>
          </div>
        </div>

        {/* ── Room Info ── */}
        <div className="glass-card slide-up" style={{ animationDelay: '0.15s' }}>
          <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Building2 size={20} style={{ color: 'var(--accent-primary)' }} /> بيانات السكن
          </h3>

          {editMode ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">المبنى</label>
                <select className="input-field" value={editData.building_id || ''}
                  onChange={e => {
                    const newBId = e.target.value;
                    setRooms([]);
                    setEditData({
                      ...editData,
                      building_id: newBId,
                      room_id: '',
                      room_number: '',
                      apartment_number: ''
                    });
                    if (newBId) fetchRooms(newBId);
                  }}>
                  <option value="">اختر المبنى</option>
                  {buildings
                    .filter(b => b.gender === (editData.gender || student.gender))
                    .map(b => <option key={b.building_id} value={b.building_id}>{b.name}</option>)}
                </select>
              </div>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">الغرفة</label>
                <select className="input-field" value={editData.room_id || ''} disabled={!editData.building_id}
                  onChange={e => {
                    const r = rooms.find(x => x.room_id === parseInt(e.target.value));
                    setEditData({...editData, room_id: r?.room_id, room_number: r?.room_number, apartment_number: r?.apartment_number});
                  }}>
                  <option value="">اختر الغرفة</option>
                  {rooms.map(r => <option key={r.room_id} value={r.room_id}>غرفة {r.room_number} (شقة {r.apartment_number})</option>)}
                </select>
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <InfoRow icon={<Building2 size={16}/>} label="المبنى" value={student.building_name || '—'} />
              <InfoRow icon={<Hash size={16}/>}      label="الشقة"  value={student.apartment_number || '—'} />
              <InfoRow icon={<BedDouble size={16}/>} label="الغرفة" value={student.room_number || '—'} />

              {student.room_id && (
                <>
                  <Link
                    to={`/buildings/${student.building_id}`}
                    className="btn btn-secondary"
                    style={{ marginTop: '0.5rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem', textDecoration: 'none' }}
                  >
                    <Building2 size={16} /> عرض تفاصيل المبنى والغرفة
                  </Link>
                  <button
                    className="btn btn-secondary"
                    style={{ marginTop: '0.5rem', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.5rem', color: '#60a5fa', borderColor: 'rgba(59,130,246,0.4)' }}
                    onClick={() => {
                      setShowTransferModal(true);
                      setTransferBuildingId('');
                      setTransferRoomId('');
                      setTransferRooms([]);
                    }}
                  >
                    <ArrowRightLeft size={16} /> نقل إلى غرفة أخرى
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        {/* ── Custody Keys Info ── */}
        <div className="glass-card slide-up" style={{ animationDelay: '0.18s' }}>
          <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Key size={20} style={{ color: 'var(--accent-primary)' }} /> عهدة المفاتيح الفيزيائية
            {((student.active_keys && student.active_keys.length > 0) || (student.room_id || student.key_code)) && (
              <span style={{ marginRight: 'auto', background: 'var(--accent-primary)', color: '#fff', borderRadius: '999px', padding: '0.15rem 0.6rem', fontSize: '0.8rem' }}>
                {student.active_keys && student.active_keys.length > 0 ? student.active_keys.length : 1}
              </span>
            )}
          </h3>

          {(!student.active_keys || student.active_keys.length === 0) && !student.room_id && !student.key_code ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1rem 0', margin: 0 }}>
              لا توجد مفاتيح في عهدة الطالب حالياً (غير مسكّن)
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {(student.active_keys && student.active_keys.length > 0
                ? student.active_keys
                : [{
                    key_copy_id: `room-${student.room_id || student.student_id}`,
                    key_copy_number: student.key_code || `مفتاح غرفة ${student.room_number || ''}`,
                    room_number: student.room_number
                  }]
              ).map(k => (
                <div key={k.key_copy_id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.85rem 1rem', borderRadius: '10px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
                    <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'rgba(240, 192, 64, 0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#f0c040', flexShrink: 0 }}>
                      <Key size={18} />
                    </div>
                    <div>
                      <div style={{ fontWeight: 600, fontSize: '0.95rem', color: 'var(--text-primary)' }}>{k.key_copy_number || student.key_code}</div>
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: '0.15rem' }}>
                        {student.building_name ? `${student.building_name} — ` : ''}غرفة {k.room_number || student.room_number}
                        {student.apartment_number ? ` (شقة ${student.apartment_number})` : ''}
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: '0.75rem', background: 'rgba(16, 185, 129, 0.12)', color: '#10b981', border: '1px solid rgba(16, 185, 129, 0.3)', padding: '0.25rem 0.65rem', borderRadius: '6px', fontWeight: 500 }}>
                    عهدة نشطة
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* ── Roommates ── */}
        <div className="glass-card slide-up" style={{ animationDelay: '0.2s' }}>
          <h3 style={{ marginBottom: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <BedDouble size={20} style={{ color: 'var(--accent-primary)' }} />
            زملاء الغرفة
            <span style={{ marginRight: 'auto', background: 'var(--accent-primary)', color: '#fff', borderRadius: '999px', padding: '0.15rem 0.6rem', fontSize: '0.8rem' }}>
              {roommates.length}
            </span>
          </h3>

          {roommates.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', textAlign: 'center', padding: '1rem 0' }}>
              {student.room_id ? 'لا يوجد زملاء في هذه الغرفة' : 'لم يُسكَّن في غرفة بعد'}
            </p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              {roommates.map(r => (
                <Link key={r.student_id} to={`/students/${r.student_id}`}
                  style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '0.75rem',
                    padding: '0.75rem', borderRadius: '10px', background: 'rgba(255,255,255,0.04)',
                    border: '1px solid rgba(255,255,255,0.07)', transition: 'all 0.2s',
                    color: 'var(--text-primary)' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.04)'}
                >
                  <div style={{ width: '36px', height: '36px', borderRadius: '50%', overflow: 'hidden', border: '1px solid rgba(255,255,255,0.1)', background: 'var(--accent-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1rem', flexShrink: 0 }}>
                    {(r.photo_url && !roommateImageErrors[r.student_id]) ? (
                      <img src={getPhotoUrl(r.photo_url)} onError={() => setRoommateImageErrors(prev => ({ ...prev, [r.student_id]: true }))} alt={r.full_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      r.full_name?.[0] || '؟'
                    )}
                  </div>
                  <div>
                    <div style={{ fontWeight: 500 }}>{r.full_name}</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{r.major || '—'}</div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ── Official Housing Documents (نماذج القبول واستلام العهدة) ── */}
      <div className="glass-card slide-up" style={{ marginTop: '1.5rem', animationDelay: '0.22s' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.6rem', fontSize: '1.15rem' }}>
              <FileCheck size={22} style={{ color: 'var(--accent-primary)' }} /> وثائق ونماذج التسكين الرسمية (جامعة نجران)
            </h3>
            <p style={{ margin: '0.3rem 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
              يتم إنشاء هذين النموذجين تلقائياً عند تسكين الطالب ويتاح لمشرف السكن الرجوع إليها وطباعتها في أي وقت
            </p>
          </div>

          {student.room_id && (
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              <button
                className="btn btn-primary"
                onClick={() => setShowInspectionModal(true)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  fontSize: '0.85rem',
                  padding: '0.45rem 0.95rem',
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  borderColor: '#059669',
                  boxShadow: '0 2px 8px rgba(16, 185, 129, 0.25)'
                }}
              >
                <ClipboardCheck size={16} /> استمارة فحص سلامة الأثاث
              </button>
              <button 
                className="btn btn-secondary" 
                onClick={handleGenerateHousingDocs}
                disabled={generatingDocs}
                style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', padding: '0.45rem 0.9rem' }}
                title="تحديث أو إعادة إصدار ملفات PDF الخاصة بالتسكين"
              >
                <RotateCcw size={15} className={generatingDocs ? 'spin-anim' : ''} />
                {generatingDocs ? 'جاري الإصدار...' : 'تحديث النماذج'}
              </button>
            </div>
          )}
        </div>

        {!student.room_id ? (
          <div style={{ 
            background: 'rgba(245, 158, 11, 0.08)', 
            border: '1px dashed rgba(245, 158, 11, 0.3)', 
            borderRadius: '12px', 
            padding: '1.5rem', 
            textAlign: 'center' 
          }}>
            <p style={{ margin: 0, color: 'var(--accent-warning)', fontWeight: 600, fontSize: '0.95rem' }}>
              ⚠️ الطالب غير مسكّن في أي غرفة حالياً
            </p>
            <p style={{ margin: '0.4rem 0 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
              بمجرد تخصيص مبنى وغرفة للطالب عبر زر "تعديل" أعلاه، سيتم إنشاء وتفعيل (نموذج القبول والتعهد) و(نموذج استلام العهدة) تلقائياً.
            </p>
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '1.25rem' }}>
            
            {/* Document Card 1: نموذج القبول والتعهد */}
            <div style={{ 
              background: 'rgba(255, 255, 255, 0.03)', 
              border: '1px solid rgba(255, 255, 255, 0.08)', 
              borderRadius: '14px', 
              padding: '1.35rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{ position: 'absolute', top: 0, right: 0, width: '4px', height: '100%', background: 'var(--accent-primary)' }} />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <span style={{ 
                    background: 'rgba(59, 130, 246, 0.15)', 
                    color: 'var(--accent-primary)', 
                    borderRadius: '999px', 
                    padding: '0.2rem 0.65rem', 
                    fontSize: '0.75rem', 
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem'
                  }}>
                    <ShieldCheck size={13} /> نموذج القبول رقم ١
                  </span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--accent-success)', fontWeight: 600 }}>
                    🟢 معتمد ومتاح
                  </span>
                </div>

                <h4 style={{ margin: '0 0 0.4rem 0', fontSize: '1rem', color: 'var(--text-primary)' }}>
                  نموذج القبول في الإسكان الطلابي
                </h4>
                <p style={{ margin: '0 0 1rem 0', fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                  إقرار وتعهد الطالب الرسمي بالالتزام بأنظمة ولوائح الإسكان وعمادة شؤون الطلاب، والحفاظ على الأثاث، ومواعيد الإخلاء.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginBottom: '1.25rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  <div>• الفصل الدراسي: <strong style={{ color: 'var(--text-primary)' }}>الفصل الثاني ١٤٤٧هـ</strong></div>
                  <div>• تاريخ التسكين: <strong style={{ color: 'var(--text-primary)' }}>{student.check_in_date ? new Date(student.check_in_date).toLocaleDateString('ar-SA') : '—'}</strong></div>
                  <div>• حالة التعهد: <strong style={{ color: 'var(--accent-success)' }}>مسجل ومربوط بملف الطالب</strong></div>
                </div>
              </div>

              <div style={{ display: 'flex', gap: '0.6rem', marginTop: 'auto' }}>
                <button
                  className="btn btn-primary"
                  style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', padding: '0.5rem' }}
                  onClick={() => {
                    setSelectedDocType('admission');
                    setShowDocModal(true);
                  }}
                >
                  <FileText size={16} /> معاينة وطباعة
                </button>
                <a
                  href={`${API}/uploads/admission_doc_${student.student_id}.pdf`}
                  download={`admission_doc_${student.university_id || student.student_id}.pdf`}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary"
                  style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', padding: '0.5rem 0.8rem', textDecoration: 'none' }}
                  title="تحميل كملف PDF"
                >
                  <Download size={16} /> PDF
                </a>
              </div>
            </div>

            {/* Document Card 2: نموذج استلام العهدة */}
            <div style={{ 
              background: 'rgba(255, 255, 255, 0.03)', 
              border: '1px solid rgba(255, 255, 255, 0.08)', 
              borderRadius: '14px', 
              padding: '1.35rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{ position: 'absolute', top: 0, right: 0, width: '4px', height: '100%', background: 'var(--accent-warning)' }} />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <span style={{ 
                    background: 'rgba(245, 158, 11, 0.15)', 
                    color: 'var(--accent-warning)', 
                    borderRadius: '999px', 
                    padding: '0.2rem 0.65rem', 
                    fontSize: '0.75rem', 
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem'
                  }}>
                    <Key size={13} /> نموذج العهدة رقم ٢
                  </span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--accent-success)', fontWeight: 600 }}>
                    🟢 معتمد ومتاح
                  </span>
                </div>

                <h4 style={{ margin: '0 0 0.4rem 0', fontSize: '1rem', color: 'var(--text-primary)' }}>
                  نموذج استلام العهدة في الإسكان الطلابي
                </h4>
                <p style={{ margin: '0 0 1rem 0', fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                  محضر تسليم وتقييم عهد الغرفة والمطبخ ومفتاح الغرفة المستلم مع إقرار الطالب بالمسؤولية والمحافظة عليها.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginBottom: '1.25rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  <div>• الموقع: <strong style={{ color: 'var(--text-primary)' }}>{student.building_name || '—'} / غرفة {student.room_number || '—'}</strong></div>
                  <div>• رقم المفتاح: <strong style={{ color: 'var(--accent-warning)' }}>{student.active_keys?.[0]?.key_copy_number || student.key_code || '—'}</strong></div>
                  <div>• محتويات العهدة: <strong style={{ color: 'var(--text-primary)' }}>السرير، الدولاب، المكتب، الثلاجة، الغسالة والمطبخ</strong></div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: 'auto' }}>
                <button
                  className="btn btn-secondary"
                  style={{
                    width: '100%',
                    display: 'flex',
                    justifyContent: 'center',
                    alignItems: 'center',
                    gap: '0.45rem',
                    fontSize: '0.84rem',
                    padding: '0.5rem',
                    background: 'rgba(16, 185, 129, 0.12)',
                    color: '#34d399',
                    borderColor: 'rgba(16, 185, 129, 0.3)',
                    fontWeight: 600
                  }}
                  onClick={() => setShowInspectionModal(true)}
                >
                  <ClipboardCheck size={16} /> فحص سلامة الأثاث وتحديث العهدة
                </button>
                <div style={{ display: 'flex', gap: '0.6rem' }}>
                  <button
                    className="btn btn-primary"
                    style={{ flex: 1, display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', padding: '0.5rem' }}
                    onClick={() => {
                      setSelectedDocType('custody');
                      setShowDocModal(true);
                    }}
                  >
                    <FileText size={16} /> معاينة وطباعة
                  </button>
                  <a
                    href={`${API}/uploads/custody_doc_${student.student_id}.pdf`}
                    download={`custody_doc_${student.university_id || student.student_id}.pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="btn btn-secondary"
                    style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', padding: '0.5rem 0.8rem', textDecoration: 'none' }}
                    title="تحميل كملف PDF"
                  >
                    <Download size={16} /> PDF
                  </a>
                </div>
              </div>
            </div>

            {/* Document Card 3: إيصال سداد رسوم تجديد السكن */}
            <div style={{ 
              background: 'rgba(255, 255, 255, 0.03)', 
              border: student.housing_documents?.renewalReceipt?.exists 
                ? '1px solid rgba(16, 185, 129, 0.35)' 
                : '1px solid rgba(255, 255, 255, 0.08)', 
              borderRadius: '14px', 
              padding: '1.35rem',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              position: 'relative',
              overflow: 'hidden'
            }}>
              <div style={{ 
                position: 'absolute', 
                top: 0, 
                right: 0, 
                width: '4px', 
                height: '100%', 
                background: student.housing_documents?.renewalReceipt?.exists ? 'var(--accent-success)' : '#64748b' 
              }} />
              <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                  <span style={{ 
                    background: student.housing_documents?.renewalReceipt?.exists ? 'rgba(16, 185, 129, 0.15)' : 'rgba(148, 163, 184, 0.12)', 
                    color: student.housing_documents?.renewalReceipt?.exists ? '#34d399' : '#94a3b8', 
                    borderRadius: '999px', 
                    padding: '0.2rem 0.65rem', 
                    fontSize: '0.75rem', 
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.3rem'
                  }}>
                    <Receipt size={13} /> إيصال التجديد رقم ٣
                  </span>
                  <span style={{ fontSize: '0.75rem', color: student.housing_documents?.renewalReceipt?.exists ? 'var(--accent-success)' : 'var(--text-muted)', fontWeight: 600 }}>
                    {student.housing_documents?.renewalReceipt?.exists ? '🟢 مرفوع وموثق' : '⚪ لم يُرفع بعد'}
                  </span>
                </div>

                <h4 style={{ margin: '0 0 0.4rem 0', fontSize: '1rem', color: 'var(--text-primary)' }}>
                  إيصال سداد تجديد السكن (الفصل الجديد)
                </h4>
                <p style={{ margin: '0 0 1rem 0', fontSize: '0.82rem', color: 'var(--text-muted)', lineHeight: '1.5' }}>
                  إيصال السداد البنكي المرفوع من قِبل الطالب عبر بوت التيليجرام لتجديد الإقامة وتحديد رغبة نوع الغرفة.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', marginBottom: '1.25rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  <div>• نوع الغرفة المطلوب: <strong style={{ color: 'var(--accent-primary)' }}>{student.housing_documents?.renewalReceipt?.roomTypeLabel || (student.renewal_room_type === 'triple' ? 'غرفة ثلاثية' : 'غرفة ثنائية')}</strong></div>
                  <div>• مبلغ الرسوم: <strong style={{ color: 'var(--accent-success)' }}>{student.housing_documents?.renewalReceipt?.amountDue ? `${student.housing_documents.renewalReceipt.amountDue} ر.س` : (student.renewal_room_type === 'triple' ? '1,000 ر.س' : '1,200 ر.س')}</strong></div>
                  <div>• تاريخ الرفع: <strong style={{ color: 'var(--text-primary)' }}>{student.housing_documents?.renewalReceipt?.uploadedAt ? new Date(student.housing_documents.renewalReceipt.uploadedAt).toLocaleDateString('ar-SA') : '—'}</strong></div>
                  <div>• حالة الاعتماد: <strong style={{ color: student.housing_documents?.renewalReceipt?.status === 'Paid' ? 'var(--accent-success)' : 'var(--accent-warning)' }}>{student.housing_documents?.renewalReceipt?.status === 'Paid' ? 'مسدد ومعتمد في السكن' : (student.housing_documents?.renewalReceipt?.exists ? 'قيد المراجعة والتدقيق' : 'بانتظار السداد')}</strong></div>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginTop: 'auto' }}>
                {student.housing_documents?.renewalReceipt?.exists ? (
                  <>
                    <div style={{ display: 'flex', gap: '0.6rem' }}>
                      <button
                        className="btn btn-primary"
                        style={{
                          flex: 1,
                          display: 'flex',
                          justifyContent: 'center',
                          alignItems: 'center',
                          gap: '0.4rem',
                          fontSize: '0.85rem',
                          padding: '0.5rem',
                          background: 'linear-gradient(135deg, #10b981, #059669)',
                          boxShadow: '0 0 10px rgba(16, 185, 129, 0.25)'
                        }}
                        onClick={() => {
                          setSelectedDocType('receipt');
                          setShowDocModal(true);
                        }}
                      >
                        <FileCheck size={16} /> معاينة الإيصال
                      </button>
                      <a
                        href={student.housing_documents.renewalReceipt.url.startsWith('http') || student.housing_documents.renewalReceipt.url.startsWith('data:') ? student.housing_documents.renewalReceipt.url : `${API}${student.housing_documents.renewalReceipt.url}`}
                        download={`renewal_receipt_${student.university_id || student.student_id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="btn btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', padding: '0.5rem 0.8rem', textDecoration: 'none' }}
                        title="تحميل الإيصال"
                      >
                        <Download size={16} /> تحميل
                      </a>
                    </div>

                    {/* Supervisor Audit Actions: Confirm Renewal OR Delete Receipt */}
                    {student.housing_documents.renewalReceipt.status !== 'Paid' &&
                     student.housing_documents.renewalReceipt.status !== 'Exempt' &&
                     student.housing_documents.renewalReceipt.renewalId && (
                      student.housing_documents.renewalReceipt.isPeriodOpen === false ? (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                          <div style={{
                            fontSize: '0.78rem',
                            color: '#f87171',
                            background: 'rgba(239, 68, 68, 0.1)',
                            border: '1px solid rgba(239, 68, 68, 0.25)',
                            borderRadius: '8px',
                            padding: '0.45rem 0.65rem',
                            textAlign: 'center',
                            fontWeight: 600
                          }}>
                            ⛔ انتهت فترة التجديد — لا يمكن تأكيد التجديد بعد إغلاق الفترة
                          </div>
                          <button
                            className="btn btn-secondary"
                            disabled={receiptActionLoading}
                            style={{
                              width: '100%',
                              display: 'flex',
                              justifyContent: 'center',
                              alignItems: 'center',
                              gap: '0.4rem',
                              fontSize: '0.82rem',
                              padding: '0.45rem',
                              background: 'rgba(239, 68, 68, 0.12)',
                              color: '#f87171',
                              borderColor: 'rgba(239, 68, 68, 0.35)',
                              fontWeight: 600
                            }}
                            onClick={() => handleDeleteRenewalReceipt(student.housing_documents.renewalReceipt.renewalId)}
                          >
                            <Trash2 size={15} /> {receiptActionLoading ? 'جاري التنفيذ...' : 'حذف الإيصال'}
                          </button>
                        </div>
                      ) : (
                        <div style={{ display: 'flex', gap: '0.55rem' }}>
                          <button
                            className="btn btn-primary"
                            disabled={receiptActionLoading}
                            style={{
                              flex: 1,
                              display: 'flex',
                              justifyContent: 'center',
                              alignItems: 'center',
                              gap: '0.35rem',
                              fontSize: '0.82rem',
                              padding: '0.5rem',
                              background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                              fontWeight: 600
                            }}
                            onClick={() => handleConfirmRenewalReceipt(student.housing_documents.renewalReceipt.renewalId)}
                          >
                            <ShieldCheck size={15} /> {receiptActionLoading ? 'جاري التأكيد...' : 'تأكيد وتجديد السكن'}
                          </button>
                          <button
                            className="btn btn-secondary"
                            disabled={receiptActionLoading}
                            style={{
                              display: 'flex',
                              justifyContent: 'center',
                              alignItems: 'center',
                              gap: '0.35rem',
                              fontSize: '0.82rem',
                              padding: '0.5rem 0.8rem',
                              background: 'rgba(239, 68, 68, 0.12)',
                              color: '#f87171',
                              borderColor: 'rgba(239, 68, 68, 0.35)',
                              fontWeight: 600
                            }}
                            onClick={() => handleDeleteRenewalReceipt(student.housing_documents.renewalReceipt.renewalId)}
                            title="حذف الإيصال بعد التدقيق"
                          >
                            <Trash2 size={15} /> حذف الإيصال
                          </button>
                        </div>
                      )
                    )}

                    {student.housing_documents.renewalReceipt.status === 'Paid' && (
                      <div style={{
                        fontSize: '0.8rem',
                        color: '#34d399',
                        background: 'rgba(16, 185, 129, 0.1)',
                        border: '1px solid rgba(16, 185, 129, 0.25)',
                        borderRadius: '8px',
                        padding: '0.45rem 0.65rem',
                        textAlign: 'center',
                        fontWeight: 600
                      }}>
                        ✅ تم تأكيد الإيصال واعتماد تجديد السكن للطالب
                      </div>
                    )}
                  </>
                ) : (
                  <div style={{
                    width: '100%',
                    textAlign: 'center',
                    fontSize: '0.82rem',
                    color: 'var(--text-muted)',
                    padding: '0.55rem',
                    background: 'rgba(255,255,255,0.02)',
                    borderRadius: '8px',
                    border: '1px dashed rgba(255,255,255,0.1)'
                  }}>
                    يتم رفع الإيصال آلياً من الطالب عبر التيليجرام خلال فترة التجديد المفتوحة
                  </div>
                )}
              </div>
            </div>

          </div>
        )}
      </div>

      {/* ── Danger Zone ── */}
      {canManageStudentStatus && (
        <div className="glass-card slide-up" style={{ marginTop: '1.5rem', borderColor: 'rgba(239,68,68,0.3)', animationDelay: '0.25s' }}>
          <h3 style={{ color: 'var(--accent-danger)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <AlertTriangle size={20} /> منطقة الخطر
          </h3>
          <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
            {student.is_active && (
              <button className="btn btn-secondary" style={{ color: 'var(--accent-warning)', borderColor: 'var(--accent-warning)' }}
                onClick={handleCheckout}>
                <UserX size={18} /> إخلاء طرف
              </button>
            )}
            <button className="btn btn-secondary" style={{ color: 'var(--accent-danger)', borderColor: 'var(--accent-danger)' }}
              onClick={handleDeleteStudent}>
              <Trash2 size={18} /> حذف الطالب نهائياً
            </button>
          </div>
        </div>
      )}

      {/* Transfer Room Modal */}
      {showTransferModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.85)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(8px)' }}>
          <div className="glass-card fade-in" style={{ width: '100%', maxWidth: '460px', border: '1px solid rgba(59,130,246,0.5)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem', color: '#60a5fa' }}>
              <ArrowRightLeft size={28} />
              <h2 style={{ margin: 0, color: '#60a5fa' }}>نقل الطالب إلى غرفة أخرى</h2>
            </div>
            <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
              الطالب: <strong style={{ color: 'white' }}>{student.full_name}</strong>
              <br />
              <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>الغرفة الحالية: {student.building_name || '—'} / غرفة {student.room_number || '—'}</span>
            </p>
            <form onSubmit={handleTransferRoom}>
              <div className="input-group">
                <label className="input-label">المبنى الجديد</label>
                <select
                  className="input-field"
                  value={transferBuildingId}
                  onChange={e => handleTransferBuildingChange(e.target.value)}
                  required
                >
                  <option value="">اختر المبنى</option>
                  {buildings
                    .filter(b => b.gender === student.gender)
                    .map(b => <option key={b.building_id} value={b.building_id}>{b.name}</option>)}
                </select>
              </div>
              <div className="input-group">
                <label className="input-label">الغرفة الجديدة</label>
                <select
                  className="input-field"
                  value={transferRoomId}
                  onChange={e => setTransferRoomId(e.target.value)}
                  disabled={!transferBuildingId || transferRooms.length === 0}
                  required
                >
                  <option value="">اختر الغرفة</option>
                  {transferRooms.map(r => (
                    <option key={r.room_id} value={r.room_id}
                      disabled={r.room_id === student.room_id || r.current_occupancy >= r.max_capacity}
                    >
                      غرفة {r.room_number} (شقة {r.apartment_number}) — {r.current_occupancy}/{r.max_capacity}
                      {r.current_occupancy >= r.max_capacity ? ' (ممتلئة)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginBottom: '1.5rem' }}>
                💡 سيتم تحديث شغل الغرفة القديمة والجديدة تلقائياً.
              </p>
              <div style={{ display: 'flex', gap: '1rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={transferring || !transferRoomId}>
                  {transferring ? 'جاري النقل...' : <><ArrowRightLeft size={15} /> تأكيد النقل</>}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowTransferModal(false)}>إلغاء</button>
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
                  <span style={{ fontWeight: 'bold' }}>{currentBadge.student.building_name || '—'} / {currentBadge.student.room_label || currentBadge.student.room_number || '—'}</span>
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

      {/* Housing Documents (Admission & Custody) Modal */}
      {showDocModal && (
        <HousingDocumentsModal 
          student={student}
          initialDocType={selectedDocType}
          onClose={() => setShowDocModal(false)}
          onRegenerate={handleGenerateHousingDocs}
        />
      )}

      {/* Student Furniture Inspection Modal */}
      {showInspectionModal && (
        <StudentHousingInspectionModal
          student={student}
          onClose={() => setShowInspectionModal(false)}
          onComplete={(updatedStudent) => {
            setStudent(updatedStudent);
            setShowInspectionModal(false);
            setSelectedDocType('custody');
            setShowDocModal(true);
          }}
        />
      )}
    </div>
  );
};

// ── Helper component ──────────────────────────────
const InfoRow = ({ icon, label, value, editMode, input }) => (
  <div className="info-row-container">
    <span style={{ color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.9rem', minWidth: '110px' }}>
      {icon} {label}
    </span>
    {editMode && input ? (
      <div style={{ flex: 1, marginRight: '1rem' }}>{input}</div>
    ) : (
      <span style={{ fontWeight: 500, textAlign: 'left' }}>{value}</span>
    )}
  </div>
);

export default StudentDetails;
