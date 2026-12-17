import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Building, Plus, DoorOpen, CheckCircle, X, Edit3, Trash2, AlertTriangle, Save, FileSpreadsheet } from 'lucide-react';
import { API_BASE_URL } from '../config';
import StudentCsvImportModal from '../components/StudentCsvImportModal';

const Buildings = () => {
  const [buildings, setBuildings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editBuilding, setEditBuilding] = useState(null);   // building being edited
  const [deleteConfirm, setDeleteConfirm] = useState(null); // building pending delete
  const [csvModalBuilding, setCsvModalBuilding] = useState(null); // building for CSV import modal
  const [showGlobalCsvModal, setShowGlobalCsvModal] = useState(false);

  const [buildingNumber, setBuildingNumber] = useState('');
  const [buildingName, setBuildingName] = useState('');
  const [buildingAddress, setBuildingAddress] = useState('');
  const [buildingGender, setBuildingGender] = useState('male');
  const [genderFilter] = useState(localStorage.getItem('globalGenderFilter') || 'all');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const navigate = useNavigate();

  const role = localStorage.getItem('role') || 'Supervisor';
  const isManager = role === 'Dorm_Manager';
  const canManageBuildings = [
    'Dorm_Manager', 'General_Supervisor', 'Supervisor', 'Technical_Support',
    'Team_Leader', 'Supervisor_Team_Leader', 'Team_Member',
    'Cleanliness_Officer', 'Maintenance_Officer', 'Supervisor_Cleanliness',
    'Supervisor_Maintenance', 'Internal_System_Officer', 'Supervisor_System', 'Data_Entry'
  ].includes(role);
  const headers = { Authorization: `Bearer ${localStorage.getItem('token')}` };

  const notify = (msg, duration = 4000) => {
    setSuccessMsg(msg);
    setTimeout(() => setSuccessMsg(''), duration);
  };

  // ── Fetch buildings ───────────────────────────
  const fetchBuildings = useCallback(async () => {
    try {
      setLoading(true);
      const res = await axios.get(`${API_BASE_URL}/api/buildings?gender=${genderFilter}`, { headers });
      if (res.data.success) setBuildings(res.data.data);
    } catch (err) {
      console.error('Error fetching buildings:', err);
    } finally {
      setLoading(false);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [genderFilter]);

  useEffect(() => { fetchBuildings(); }, [fetchBuildings]);

  // ── Add building ──────────────────────────────
  const handleAddBuilding = async (e) => {
    e.preventDefault();
    if (!buildingNumber) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await axios.post(
        `${API_BASE_URL}/api/buildings`,
        { 
          building_number: parseInt(buildingNumber, 10), 
          name: buildingName || undefined, 
          address: buildingAddress || undefined,
          gender: buildingGender
        },
        { headers }
      );
      if (res.data.success) {
        setBuildings(prev => [...prev, res.data.data]);
        setShowAddModal(false);
        setBuildingNumber(''); setBuildingName(''); setBuildingAddress(''); setBuildingGender('male');
        notify(`✅ تم إضافة مبنى رقم ${res.data.data.building_number} بنجاح!`);
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'حدث خطأ أثناء إضافة المبنى السكني');
    } finally {
      setSaving(false);
    }
  };

  // ── Update building ───────────────────────────
  const handleUpdateBuilding = async (e) => {
    e.preventDefault();
    if (!editBuilding) return;
    setSaving(true);
    setErrorMsg('');
    try {
      const res = await axios.put(
        `${API_BASE_URL}/api/buildings/${editBuilding.building_id}`,
        { 
          building_number: parseInt(editBuilding.building_number, 10), 
          name: editBuilding.name, 
          address: editBuilding.address,
          gender: editBuilding.gender
        },
        { headers }
      );
      if (res.data.success) {
        setBuildings(prev => prev.map(b => b.building_id === editBuilding.building_id ? res.data.data : b));
        setEditBuilding(null);
        notify('✏️ تم تحديث بيانات المبنى بنجاح');
      }
    } catch (err) {
      setErrorMsg(err.response?.data?.message || 'فشل تحديث المبنى');
    } finally {
      setSaving(false);
    }
  };

  // ── Delete building ───────────────────────────
  const handleDeleteBuilding = async (building) => {
    setSaving(true);
    try {
      const res = await axios.delete(`${API_BASE_URL}/api/buildings/${building.building_id}`, { headers });
      if (res.data.success) {
        setBuildings(prev => prev.filter(b => b.building_id !== building.building_id));
        setDeleteConfirm(null);
        notify(`🗑️ تم حذف المبنى "${building.name}" وجميع محتوياته`);
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل حذف المبنى');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fade-in" style={{ direction: 'rtl', fontFamily: "'Tajawal', sans-serif" }}>

      {/* Success Notification */}
      {successMsg && (
        <div className="slide-up" style={{ position: 'fixed', top: '20px', right: '20px', background: 'rgba(16, 185, 129, 0.95)', color: 'white', padding: '0.9rem 1.5rem', borderRadius: '12px', display: 'flex', alignItems: 'center', gap: '0.8rem', zIndex: 999, boxShadow: '0 10px 25px rgba(0,0,0,0.3)', border: '1px solid rgba(255,255,255,0.2)' }}>
          <CheckCircle size={20} />
          <span style={{ fontWeight: 600 }}>{successMsg}</span>
        </div>
      )}

      {/* Top Header */}
      <div className="topbar">
        <div>
          <h1>مباني السكن الطلابي</h1>
          <p>إدارة وتشييد الهيكل المكاني الذكي لسكن جامعة نجران</p>
        </div>
        <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {canManageBuildings && (
            <button 
              className="btn btn-secondary" 
              onClick={() => setShowGlobalCsvModal(true)}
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
              <FileSpreadsheet size={18} /> رفع طلاب مبنى (CSV)
            </button>
          )}

          {canManageBuildings && (
            <button className="btn btn-primary" onClick={() => { setErrorMsg(''); setShowAddModal(true); setBuildingGender('male'); }}>
              <Plus size={20} /> إضافة مبنى جديد
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div style={{ display: 'flex', justifyContent: 'center', padding: '5rem' }}>
          <div className="spinner"></div>
        </div>
      ) : buildings.length === 0 ? (
        /* Empty state */
        <div className="glass-card slide-up" style={{ padding: '4rem 2rem', textAlign: 'center', borderRadius: '24px', border: '1px dashed rgba(255,255,255,0.1)', background: 'rgba(255,255,255,0.01)', marginTop: '2rem' }}>
          <div style={{ width: '80px', height: '80px', background: 'rgba(59, 130, 246, 0.05)', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1.5rem auto', color: 'var(--accent-primary)' }}>
            <Building size={40} />
          </div>
          <h2 style={{ color: 'white', marginBottom: '0.8rem' }}>لم يتم إضافة أي مباني بعد، ابدأ بتشييد الهيكل المكاني للسكن الآن</h2>
          <p style={{ color: 'var(--text-muted)', maxWidth: '500px', margin: '0 auto 2rem auto', fontSize: '1rem', lineHeight: '1.6' }}>
            ابدأ بتشييد السكن الجامعي الذكي الآن عبر تشكيل أول مستويات الهيكل المكاني وإضافة المباني وتوزيع الشقق السكنية والغرف من الصفر.
          </p>
          {isManager && (
            <button className="btn btn-primary" onClick={() => { setErrorMsg(''); setShowAddModal(true); }} style={{ padding: '0.8rem 2rem', fontSize: '1rem' }}>
              <Plus size={22} /> إضافة مبنى جديد الآن
            </button>
          )}
        </div>
      ) : (
        /* Buildings grid */
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1.25rem' }}>
          {buildings.map(building => (
            <div
              key={building.building_id}
              className="glass-card slide-up"
              style={{ display: 'flex', flexDirection: 'column', gap: '1rem', borderTop: '3px solid var(--accent-primary)', borderRadius: '16px', position: 'relative' }}
            >
              {/* Card header — clickable to navigate */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', cursor: 'pointer' }} onClick={() => navigate(`/buildings/${building.building_id}`)}>
                <div style={{ padding: '0.75rem', background: 'rgba(59, 130, 246, 0.1)', borderRadius: '12px', color: 'var(--accent-primary)', flexShrink: 0 }}>
                  <Building size={26} />
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'white', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {building.name || `مبنى رقم ${building.building_number}`}
                  </h3>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginTop: '0.2rem' }}>
                    <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>رقم: <strong>{building.building_number}</strong> | {building.address || 'حرم جامعة نجران'}</span>
                    {building.gender === 'female' ? (
                      <span style={{ padding: '0.1rem 0.4rem', borderRadius: '4px', fontSize: '0.75rem', background: 'rgba(236, 72, 153, 0.15)', color: '#f472b6', fontWeight: 'bold' }}>سكن طالبات</span>
                    ) : (
                      <span style={{ padding: '0.1rem 0.4rem', borderRadius: '4px', fontSize: '0.75rem', background: 'rgba(59, 130, 246, 0.15)', color: '#60a5fa', fontWeight: 'bold' }}>سكن طلاب</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Stats row */}
              <div style={{ display: 'flex', gap: '1rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                <span>🏠 {building.total_rooms || 0} غرفة</span>
              </div>

              {/* Action buttons */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', paddingTop: '0.75rem', borderTop: '1px solid var(--border-color)', gap: '0.5rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  <button className="btn btn-secondary" style={{ padding: '0.4rem 0.9rem', fontSize: '0.82rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }} onClick={() => navigate(`/buildings/${building.building_id}`)}>
                    <DoorOpen size={16} /> عرض وتشييد
                  </button>
                  {canManageBuildings && (
                    <button
                      className="btn btn-secondary"
                      style={{
                        padding: '0.4rem 0.8rem',
                        fontSize: '0.8rem',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        background: 'rgba(16, 185, 129, 0.1)',
                        color: '#10b981',
                        borderColor: 'rgba(16, 185, 129, 0.25)'
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        setCsvModalBuilding(building);
                      }}
                      title="رفع واستيراد طلاب هذا المبنى بملف CSV"
                    >
                      <FileSpreadsheet size={15} /> رفع طلاب
                    </button>
                  )}
                </div>
                {canManageBuildings && (
                  <div style={{ display: 'flex', gap: '0.5rem' }} onClick={e => e.stopPropagation()}>
                    <button
                      title="تعديل"
                      className="btn btn-secondary"
                      style={{ padding: '0.4rem 0.7rem' }}
                      onClick={() => { setEditBuilding({ ...building }); setErrorMsg(''); }}
                    >
                      <Edit3 size={15} />
                    </button>
                    {isManager && (
                      <button
                        title="حذف"
                        className="btn btn-danger"
                        style={{ padding: '0.4rem 0.7rem' }}
                        onClick={() => setDeleteConfirm(building)}
                      >
                        <Trash2 size={15} />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Add Building Modal ── */}
      {showAddModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(5px)' }} onClick={() => setShowAddModal(false)}>
          <div className="glass-card fade-in" style={{ width: '90%', maxWidth: '420px' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ margin: 0, color: 'white' }}>إضافة مبنى جديد</h2>
              <button style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }} onClick={() => setShowAddModal(false)}><X size={20} /></button>
            </div>
            {errorMsg && <div style={{ padding: '0.75rem', background: 'rgba(239,68,68,0.15)', border: '1px solid var(--accent-danger)', borderRadius: '8px', color: '#f87171', marginBottom: '1rem', fontSize: '0.9rem' }}>{errorMsg}</div>}
            <form onSubmit={handleAddBuilding} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">رقم المبنى (مطلوب وفريد)</label>
                <input type="number" min="1" className="input-field" required value={buildingNumber} onChange={e => setBuildingNumber(e.target.value)} placeholder="مثال: 10، 12، 14..." />
              </div>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">اسم المبنى (اختياري)</label>
                <input type="text" className="input-field" value={buildingName} onChange={e => setBuildingName(e.target.value)} placeholder="مثال: مبنى الياسمين" />
              </div>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">الموقع (اختياري)</label>
                <input type="text" className="input-field" value={buildingAddress} onChange={e => setBuildingAddress(e.target.value)} placeholder="مثال: الحرم الجامعي الشرقي" />
              </div>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">نوع السكن</label>
                <select 
                  className="input-field" 
                  value={buildingGender} 
                  onChange={e => setBuildingGender(e.target.value)}
                >
                  <option value="male">سكن الطلاب (ذكور)</option>
                  <option value="female">سكن الطالبات (إناث)</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={saving}>
                  {saving ? 'جاري الحفظ...' : <><Plus size={16} /> تشييد وحفظ المبنى</>}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAddModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Edit Building Modal ── */}
      {editBuilding && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.7)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(5px)' }} onClick={() => setEditBuilding(null)}>
          <div className="glass-card fade-in" style={{ width: '90%', maxWidth: '420px' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ margin: 0, color: 'white' }}>تعديل بيانات المبنى</h2>
              <button style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }} onClick={() => setEditBuilding(null)}><X size={20} /></button>
            </div>
            {errorMsg && <div style={{ padding: '0.75rem', background: 'rgba(239,68,68,0.15)', border: '1px solid var(--accent-danger)', borderRadius: '8px', color: '#f87171', marginBottom: '1rem', fontSize: '0.9rem' }}>{errorMsg}</div>}
            <form onSubmit={handleUpdateBuilding} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">رقم المبنى</label>
                <input type="number" min="1" className="input-field" required value={editBuilding.building_number} onChange={e => setEditBuilding({ ...editBuilding, building_number: e.target.value })} />
              </div>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">اسم المبنى</label>
                <input type="text" className="input-field" value={editBuilding.name || ''} onChange={e => setEditBuilding({ ...editBuilding, name: e.target.value })} />
              </div>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">الموقع / العنوان</label>
                <input type="text" className="input-field" value={editBuilding.address || ''} onChange={e => setEditBuilding({ ...editBuilding, address: e.target.value })} />
              </div>
              <div className="input-group" style={{ marginBottom: 0 }}>
                <label className="input-label">نوع السكن</label>
                <select 
                  className="input-field" 
                  value={editBuilding.gender || 'male'} 
                  onChange={e => setEditBuilding({ ...editBuilding, gender: e.target.value })}
                >
                  <option value="male">سكن الطلاب (ذكور)</option>
                  <option value="female">سكن الطالبات (إناث)</option>
                </select>
              </div>
              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={saving}>
                  {saving ? 'جاري الحفظ...' : <><Save size={16} /> حفظ التعديلات</>}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setEditBuilding(null)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Delete Confirmation Modal ── */}
      {deleteConfirm && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(5px)' }} onClick={() => setDeleteConfirm(null)}>
          <div className="glass-card fade-in" style={{ width: '90%', maxWidth: '420px', borderColor: 'rgba(239,68,68,0.4)' }} onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: '1rem' }}>
              <div style={{ width: '60px', height: '60px', borderRadius: '50%', background: 'rgba(239,68,68,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--accent-danger)' }}>
                <AlertTriangle size={30} />
              </div>
              <h2 style={{ color: 'var(--accent-danger)', margin: 0 }}>تأكيد الحذف الكامل</h2>
              <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
                هل أنت متأكد من حذف <strong style={{ color: 'white' }}>"{deleteConfirm.name || `مبنى ${deleteConfirm.building_number}`}"</strong>؟<br />
                <span style={{ color: 'var(--accent-danger)', fontSize: '0.9rem' }}>⚠️ سيتم حذف جميع الشقق والغرف والطلاب المرتبطين نهائياً. لا يمكن التراجع.</span>
              </p>
              <div style={{ display: 'flex', gap: '0.75rem', width: '100%' }}>
                <button className="btn btn-danger" style={{ flex: 1 }} disabled={saving} onClick={() => handleDeleteBuilding(deleteConfirm)}>
                  {saving ? 'جاري الحذف...' : <><Trash2 size={16} /> تأكيد الحذف النهائي</>}
                </button>
                <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setDeleteConfirm(null)}>إلغاء</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── Student CSV Bulk Import Modal ── */}
      {(csvModalBuilding || showGlobalCsvModal) && (
        <StudentCsvImportModal
          building={csvModalBuilding}
          buildingsList={buildings}
          onClose={() => {
            setCsvModalBuilding(null);
            setShowGlobalCsvModal(false);
          }}
          onSuccess={() => {
            fetchBuildings();
          }}
        />
      )}
    </div>
  );
};

export default Buildings;
