import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { 
  ArrowRight, Users, DoorOpen, Layers, Home, 
  Settings, Edit3, Check, X, Key, Plus, Trash2, FileSpreadsheet, UploadCloud 
} from 'lucide-react';
import { API_BASE_URL } from '../config';
import StudentCsvImportModal from '../components/StudentCsvImportModal';

const formatAptLabel = (num) => {
  if (!num) return '';
  const clean = String(num).replace(/^(شقة|الشقة)\s*/, '').trim();
  return `الشقة ${clean}`;
};

const formatRoomLabel = (num) => {
  if (!num) return '';
  const clean = String(num).replace(/^غرفة\s*/, '').trim();
  return `غرفة ${clean}`;
};

const BuildingDetails = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [building, setBuilding] = useState(null);
  const [floors, setFloors] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState('');

  // Selection states for spatial hierarchy
  const [selectedFloor, setSelectedFloor] = useState(null);
  const [selectedApartment, setSelectedApartment] = useState(null);
  
  // Dynamic Spatial Builder Form states
  const [showAptModal, setShowAptModal] = useState(false);
  const [newFloorNumber, setNewFloorNumber] = useState('1');
  const [newAptNumber, setNewAptNumber] = useState('');
  const [savingApt, setSavingApt] = useState(false);

  const [showRoomModal, setShowRoomModal] = useState(false);
  const [targetAptId, setTargetAptId] = useState(null);
  const [newRoomNumber, setNewRoomNumber] = useState('');
  const [newRoomType, setNewRoomType] = useState('double'); // double or triple
  const [newRoomKey, setNewRoomKey] = useState('');
  const [savingRoom, setSavingRoom] = useState(false);

  // Detailed Modal states
  const [activeRoom, setActiveRoom] = useState(null); // Level 4 Room Detail
  const [isEditingKey, setIsEditingKey] = useState(false);
  const [newKeyCode, setNewKeyCode] = useState('');
  const [savingKey, setSavingKey] = useState(false);

  // Edit Room Modal state
  const [showEditRoomModal, setShowEditRoomModal] = useState(false);
  const [editRoomNumber, setEditRoomNumber] = useState('');
  const [editRoomType, setEditRoomType] = useState('double');
  const [editMaxCapacity, setEditMaxCapacity] = useState(2);
  const [editRoomKeyCode, setEditRoomKeyCode] = useState('');
  const [savingEditRoom, setSavingEditRoom] = useState(false);

  // Bulk Student CSV Import Modal
  const [showCsvImportModal, setShowCsvImportModal] = useState(false);

  const handleUpdateRoom = async (e) => {
    e.preventDefault();
    if (!activeRoom) return;
    setSavingEditRoom(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.put(
        `${API_BASE_URL}/api/rooms/${activeRoom.room_id}`,
        {
          room_number: editRoomNumber.trim(),
          room_type: editRoomType,
          max_capacity: parseInt(editMaxCapacity, 10),
          key_code: editRoomKeyCode.trim()
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        setShowEditRoomModal(false);
        const updatedRoom = res.data.data;
        setActiveRoom(prev => ({
          ...prev,
          ...updatedRoom,
          room_type: editRoomType,
          max_capacity: parseInt(editMaxCapacity, 10)
        }));
        fetchHierarchy();
        alert('تم تحديث بيانات وتصنيف الغرفة بنجاح');
      }
    } catch (err) {
      console.error('Error updating room:', err);
      alert(err.response?.data?.message || 'فشل تحديث بيانات الغرفة');
    } finally {
      setSavingEditRoom(false);
    }
  };

  // Excel Report State
  const [downloadingFurnitureExcel, setDownloadingFurnitureExcel] = useState(false);

  const [activeFacility, setActiveFacility] = useState(null); // Level 3 Shared Facility Detail

  // Maintenance tickets inside facility
  const [showMaintForm, setShowMaintForm] = useState(false);
  const [selectedAssetId, setSelectedAssetId] = useState('');
  const [issueDescription, setIssueDescription] = useState('');
  const [submittingMaint, setSubmittingMaint] = useState(false);
  const [maintSuccess, setMaintSuccess] = useState('');

  const role = localStorage.getItem('role') || 'Supervisor';
  const isManager = role === 'Dorm_Manager';
  const isAuthorizedToBuild = [
    'Dorm_Manager', 'General_Supervisor', 'Supervisor', 'Technical_Support',
    'Team_Leader', 'Supervisor_Team_Leader', 'Team_Member',
    'Cleanliness_Officer', 'Maintenance_Officer', 'Supervisor_Cleanliness',
    'Supervisor_Maintenance', 'Internal_System_Officer', 'Supervisor_System', 'Data_Entry'
  ].includes(role);

  // Key tracking state variables
  const [roomKeys, setRoomKeys] = useState([]);
  const [newKeyCopyNumber, setNewKeyCopyNumber] = useState('');
  const [addingKey, setAddingKey] = useState(false);

  // Fetch the full spatial hierarchy of the building (Level 1, 2)
  const fetchHierarchy = useCallback(async () => {
    try {
      setLoading(true);
      setFetchError('');
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/buildings/${id}/hierarchy`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setBuilding(res.data.data.building);
        setFloors(res.data.data.floors);
        
        // Auto-select floor and apartment if available
        if (res.data.data.floors.length > 0) {
          const firstFloor = res.data.data.floors[0];
          setSelectedFloor(firstFloor.floor_number);
          if (firstFloor.apartments.length > 0) {
            setSelectedApartment(firstFloor.apartments[0]);
          }
        }
      }
    } catch (err) {
      console.error('Error fetching hierarchy:', err);
      const detail = err.response?.data?.message || err.message || '';
      const statusText = err.response?.status ? `(رمز الخطأ ${err.response.status})` : '';
      setFetchError(`حدث خطأ أثناء تحميل بيانات المبنى السكني ${statusText} ${detail ? ': ' + detail : ''}`);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchHierarchy();
  }, [fetchHierarchy]);

  // Spatial Builder Actions: Add Apartment (Level 2 Creation)
  const handleAddApartment = async (e) => {
    e.preventDefault();
    if (!newAptNumber) return;
    setSavingApt(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/apartments`,
        {
          building_id: parseInt(id, 10),
          floor_number: parseInt(newFloorNumber, 10),
          apartment_number: newAptNumber
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setShowAptModal(false);
        setNewAptNumber('');
        
        // Reload building hierarchy to display the newly built apartment
        const token = localStorage.getItem('token');
        const updatedRes = await axios.get(`${API_BASE_URL}/api/buildings/${id}/hierarchy`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (updatedRes.data.success) {
          setBuilding(updatedRes.data.data.building);
          setFloors(updatedRes.data.data.floors);
          
          // Select the newly added floor/apartment
          const parsedFloor = parseInt(newFloorNumber, 10);
          setSelectedFloor(parsedFloor);
          const matchedFl = updatedRes.data.data.floors.find(f => f.floor_number === parsedFloor);
          if (matchedFl && matchedFl.apartments.length > 0) {
            const matchedApt = matchedFl.apartments.find(a => a.apartment_number === newAptNumber);
            setSelectedApartment(matchedApt || matchedFl.apartments[0]);
          }
        }
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'حدث خطأ أثناء إضافة الشقة');
    } finally {
      setSavingApt(false);
    }
  };

  // Spatial Builder Actions: Add Room (Level 4 Creation)
  const handleAddRoom = async (e) => {
    e.preventDefault();
    if (!newRoomNumber) return;
    setSavingRoom(true);
    try {
      const token = localStorage.getItem('token');
      const maxCap = 
        newRoomType === 'triple' ? 3 : 
        newRoomType === 'double' ? 2 : 0;
      const res = await axios.post(
        `${API_BASE_URL}/api/rooms`,
        {
          apartment_id: targetAptId,
          room_number: newRoomNumber,
          room_type: newRoomType,
          max_capacity: maxCap,
          key_code: newRoomKey || 'NOT_SET'
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setShowRoomModal(false);
        setNewRoomNumber('');
        setNewRoomKey('');
        
        // Reload spatial tree
        const updatedRes = await axios.get(`${API_BASE_URL}/api/buildings/${id}/hierarchy`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (updatedRes.data.success) {
          setBuilding(updatedRes.data.data.building);
          setFloors(updatedRes.data.data.floors);
          
          // Update selected apartment details
          const currentAptId = selectedApartment.apartment_id;
          for (const fl of updatedRes.data.data.floors) {
            const foundApt = fl.apartments.find(a => a.apartment_id === currentAptId);
            if (foundApt) {
              setSelectedApartment(foundApt);
              break;
            }
          }
        }
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'حدث خطأ أثناء إضافة الغرفة السكنية');
    } finally {
      setSavingRoom(false);
    }
  };

  // Fetch room key copies dynamically from API
  const fetchRoomKeys = useCallback(async (roomId) => {
    try {
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/rooms/${roomId}/keys`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setRoomKeys(res.data.data);
      }
    } catch (err) {
      console.error('Error fetching room keys:', err);
    }
  }, []);

  // Add a new key copy dynamically (Dorm_Manager or Supervisor)
  const handleAddKeyCopy = async (e) => {
    e.preventDefault();
    if (!newKeyCopyNumber.trim()) return;
    setAddingKey(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/rooms/${activeRoom.room_id}/keys`,
        { key_copy_number: newKeyCopyNumber },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setRoomKeys([...roomKeys, res.data.data]);
        setNewKeyCopyNumber('');
      }
    } catch (err) {
      console.error(err);
      alert('فشل إضافة نسخة المفتاح');
    } finally {
      setAddingKey(false);
    }
  };

  // Handover a key copy to a student
  const handleHandoverKey = async (keyCopyId, studentId) => {
    if (!studentId) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/keys/handover`,
        { key_copy_id: keyCopyId, student_id: parseInt(studentId, 10), notes: 'تسليم مفتاح الغرفة للعهدة الثنائية/الثلاثية' },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        await fetchRoomKeys(activeRoom.room_id);
        alert(res.data.message);
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'فشل تسليم المفتاح');
    }
  };

  // Return a key copy back to storage
  const handleReturnKey = async (keyCopyId) => {
    if (!confirm('هل أنت متأكد من تسجيل إرجاع نسخة المفتاح للمستودع؟')) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/keys/return`,
        { key_copy_id: keyCopyId, notes: 'إرجاع نسخة المفتاح عهدة الطالب للمستودع' },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        await fetchRoomKeys(activeRoom.room_id);
        alert(res.data.message);
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'فشل إرجاع المفتاح');
    }
  };

  // Mark a key copy as lost
  const handleLostKey = async (keyCopyId) => {
    if (!confirm('هل أنت متأكد من تسجيل فقدان نسخة المفتاح؟ سيتم إلغاء العهدة فوراً.')) return;
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/keys/lost`,
        { key_copy_id: keyCopyId, notes: 'تسجيل فقدان نسخة المفتاح وتحديث العهدة' },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        await fetchRoomKeys(activeRoom.room_id);
        alert(res.data.message);
      }
    } catch (err) {
      console.error(err);
      alert(err.response?.data?.message || 'فشل تسجيل فقدان المفتاح');
    }
  };

  // Level 4: Click Room -> Open detailed Modal & Fetch occupants + furniture
  const handleRoomClick = async (roomId) => {
    try {
      setActiveRoom(null);
      setIsEditingKey(false);
      setRoomKeys([]);
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/rooms/${roomId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setActiveRoom(res.data.data);
        setNewKeyCode(res.data.data.key_code);
        await fetchRoomKeys(roomId);
      }
    } catch (err) {
      console.error('Error fetching room details:', err);
      alert('فشل تحميل تفاصيل الغرفة');
    }
  };

  // Room Furniture Checklist Manager: Add dynamic furniture items
  const handleAddFurniture = async (e) => {
    e.preventDefault();
    if (!newFurnitureName.trim()) return;
    setAddingFurniture(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/rooms/${activeRoom.room_id}/furniture`,
        { asset_name: newFurnitureName },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        // Append newly created furniture asset to active room list dynamically
        const updatedFurniture = [...activeRoom.furniture, res.data.data];
        setActiveRoom({ ...activeRoom, furniture: updatedFurniture });
        setNewFurnitureName('');
      }
    } catch (err) {
      console.error(err);
      alert('فشل إضافة قطعة الأثاث للغرفة');
    } finally {
      setAddingFurniture(false);
    }
  };

  const handleUpdateFurnitureStatus = async (furnitureId, newStatus) => {
    try {
      const token = localStorage.getItem('token');
      await axios.put(
        `${API_BASE_URL}/api/rooms/furniture/${furnitureId}`,
        { status: newStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const updatedFurniture = activeRoom.furniture.map(f => 
        f.furniture_id === furnitureId ? { ...f, status: newStatus } : f
      );
      setActiveRoom({ ...activeRoom, furniture: updatedFurniture });
    } catch (err) {
      alert(err.response?.data?.message || 'فشل تحديث حالة الأثاث');
    }
  };

  const handleAssignFurniture = async (furnitureId, studentId) => {
    try {
      const token = localStorage.getItem('token');
      await axios.put(
        `${API_BASE_URL}/api/rooms/furniture/${furnitureId}`,
        { assigned_student_id: studentId || null },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const student = activeRoom.students.find(s => s.student_id === parseInt(studentId));
      const updatedFurniture = activeRoom.furniture.map(f => 
        f.furniture_id === furnitureId 
          ? { 
              ...f, 
              assigned_student_id: studentId ? parseInt(studentId) : null, 
              assigned_student_name: student ? student.full_name : null 
            }
          : f
      );
      setActiveRoom({ ...activeRoom, furniture: updatedFurniture });
    } catch (err) {
      alert(err.response?.data?.message || 'فشل تخصيص قطعة الأثاث');
    }
  };

  // Download Room Furniture Inventory Report (Excel)
  const handleDownloadRoomFurniture = async (roomId, roomNumber) => {
    try {
      setDownloadingFurnitureExcel(true);
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/reports/furniture?format=excel&room_id=${roomId}`, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });
      const url = window.URL.createObjectURL(new Blob([res.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `furniture_report_room_${roomNumber || roomId}.xlsx`);
      document.body.appendChild(link);
      link.click();
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch (err) {
      console.error('Download error:', err);
      let errMsg = '';
      if (err.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const json = JSON.parse(text);
          errMsg = json.message || json.error || text;
        } catch (_) {}
      } else if (err.response?.data?.message) {
        errMsg = err.response.data.message;
      }
      alert(`فشل تحميل تقرير عهدة أثاث الغرفة: ${errMsg || err.message}`);
    } finally {
      setDownloadingFurnitureExcel(false);
    }
  };

  // Inline Key Code Edit Mechanism
  const handleSaveKeyCode = async (e) => {
    e.preventDefault();
    if (!newKeyCode.trim()) return;
    setSavingKey(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.patch(
        `${API_BASE_URL}/api/rooms/${activeRoom.room_id}/key`,
        { key_code: newKeyCode },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setActiveRoom({ ...activeRoom, key_code: newKeyCode });
        setIsEditingKey(false);
        fetchHierarchy();
      }
    } catch (err) {
      console.error('Error updating key code:', err);
      alert(err.response?.data?.message || 'حدث خطأ أثناء تحديث رمز المفتاح');
    } finally {
      setSavingKey(false);
    }
  };

  // Level 3: Click Facility -> Open detailed modal
  const handleFacilityClick = async (facilityId) => {
    try {
      setActiveFacility(null);
      setShowMaintForm(false);
      setSelectedAssetId('');
      setIssueDescription('');
      setMaintSuccess('');
      
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/facilities/${facilityId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setActiveFacility(res.data.data);
      }
    } catch (err) {
      console.error('Error fetching facility details:', err);
      alert('فشل تحميل تفاصيل المرفق');
    }
  };

  // Report Maintenance ticket inside Level 3
  const handleMaintSubmit = async (e) => {
    e.preventDefault();
    if (!selectedAssetId || !issueDescription.trim()) return;
    setSubmittingMaint(true);
    try {
      const token = localStorage.getItem('token');
      const transactionNum = `MR-${Date.now()}`;
      const res = await axios.post(
        `${API_BASE_URL}/api/maintenance/requests`,
        {
          transaction_number: transactionNum,
          facility_id: activeFacility.facility_id,
          facilityId: activeFacility.facility_id,
          asset_id: parseInt(selectedAssetId),
          assetId: parseInt(selectedAssetId),
          issue_description: issueDescription,
          issueDescription: issueDescription
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setMaintSuccess('تم تقديم طلب الصيانة بنجاح!');
        setIssueDescription('');
        setSelectedAssetId('');
        // Reload facility to update maintenance history
        const updatedRes = await axios.get(`${API_BASE_URL}/api/facilities/${activeFacility.facility_id}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        if (updatedRes.data.success) {
          setActiveFacility(updatedRes.data.data);
        }
        setTimeout(() => setMaintSuccess(''), 4000);
      }
    } catch (err) {
      console.error('Error submitting maintenance request:', err);
      alert('فشل إرسال طلب الصيانة');
    } finally {
      setSubmittingMaint(false);
    }
  };


  // ── Delete Apartment ─────────────────────────────
  const handleDeleteApartment = async (apt) => {
    if (!window.confirm(`⚠️ هل أنت متأكد من حذف الشقة ${apt.apartment_number} وجميع غرفها؟ لا يمكن التراجع.`)) return;
    try {
      const token = localStorage.getItem('token');
      await axios.delete(`${API_BASE_URL}/api/apartments/${apt.apartment_id}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setSelectedApartment(null);
      fetchHierarchy();
    } catch (err) {
      alert(err.response?.data?.message || 'فشل حذف الشقة');
    }
  };

  // ── Facility Asset Management ─────────────────────
  const [newAssetName, setNewAssetName] = useState('');
  const [addingAsset, setAddingAsset] = useState(false);

  const handleAddFacilityAsset = async (e) => {
    e.preventDefault();
    if (!newAssetName.trim() || !activeFacility) return;
    setAddingAsset(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(
        `${API_BASE_URL}/api/facilities/${activeFacility.facility_id}/assets`,
        { asset_name: newAssetName },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setActiveFacility({ ...activeFacility, assets: [...activeFacility.assets, res.data.data] });
        setNewAssetName('');
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل إضافة الأصل');
    } finally {
      setAddingAsset(false);
    }
  };

  const handleUpdateAssetStatus = async (assetId, newStatus) => {
    try {
      const token = localStorage.getItem('token');
      const res = await axios.put(
        `${API_BASE_URL}/api/assets/${assetId}`,
        { asset_status: newStatus },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.data.success) {
        setActiveFacility({
          ...activeFacility,
          assets: activeFacility.assets.map(a => a.asset_id === assetId ? res.data.data : a)
        });
      }
    } catch (err) {
      alert(err.response?.data?.message || 'فشل تحديث حالة الأصل');
    }
  };

  const handleDeleteAsset = async (assetId) => {
    if (!window.confirm('هل أنت متأكد من حذف هذا الأصل نهائياً؟')) return;
    try {
      const token = localStorage.getItem('token');
      await axios.delete(`${API_BASE_URL}/api/assets/${assetId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setActiveFacility({
        ...activeFacility,
        assets: activeFacility.assets.filter(a => a.asset_id !== assetId)
      });
    } catch (err) {
      alert(err.response?.data?.message || 'فشل حذف الأصل');
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: '80vh' }}>
        <div className="spinner"></div>
      </div>
    );
  }

  if (!building) {
    return (
      <div style={{ textAlign: 'center', marginTop: '5rem', padding: '2rem' }}>
        <h2 style={{ color: 'white', marginBottom: '1rem' }}>{fetchError || 'المبنى غير موجود'}</h2>
        <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center' }}>
          <button className="btn btn-primary" onClick={() => fetchHierarchy()}>إعادة المحاولة</button>
          <button className="btn btn-secondary" onClick={() => navigate('/buildings')}>العودة للمباني</button>
        </div>
      </div>
    );
  }

  return (
    <div className="fade-in" style={{ direction: 'rtl', fontFamily: "'Tajawal', sans-serif" }}>
      
      {/* Styles wrapper for dynamic builder tabs and overlays */}
      <style>{`
        .spatial-floor-tab {
          padding: 0.8rem 1.5rem;
          background: rgba(255, 255, 255, 0.02);
          border: 1px solid var(--border-color);
          color: var(--text-muted);
          font-weight: 700;
          border-radius: 12px;
          cursor: pointer;
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }
        .spatial-floor-tab.active {
          background: linear-gradient(135deg, rgba(59, 130, 246, 0.2), rgba(37, 99, 235, 0.1));
          border-color: var(--accent-primary);
          color: white;
          box-shadow: 0 0 15px rgba(59, 130, 246, 0.2);
          transform: translateY(-2px);
        }
        .spatial-apt-card {
          padding: 1.2rem;
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid var(--border-color);
          border-radius: 16px;
          cursor: pointer;
          transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);
          position: relative;
          overflow: hidden;
        }
        .spatial-apt-card::before {
          content: '';
          position: absolute;
          top: 0; left: 0; right: 0; height: 3px;
          background: transparent;
          transition: all 0.3s;
        }
        .spatial-apt-card.active {
          background: rgba(255, 255, 255, 0.07);
          border-color: #10b981;
          box-shadow: 0 4px 20px rgba(16, 185, 129, 0.1);
          transform: scale(1.02);
        }
        .spatial-apt-card.active::before {
          background: #10b981;
        }
        .spatial-room-card {
          padding: 1.5rem;
          border-radius: 16px;
          background: rgba(255,255,255,0.03);
          border: 1px solid var(--border-color);
          transition: all 0.3s ease;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          gap: 1rem;
        }
        .spatial-room-card:hover {
          background: rgba(255,255,255,0.06);
          border-color: var(--accent-primary);
          transform: translateY(-4px);
          box-shadow: var(--shadow-glow);
        }
        .spatial-facility-card {
          padding: 1.5rem;
          border-radius: 16px;
          background: rgba(255,255,255,0.03);
          border: 1px solid var(--border-color);
          transition: all 0.3s ease;
          cursor: pointer;
        }
        .spatial-facility-card:hover {
          background: rgba(255,255,255,0.06);
          border-color: #f59e0b;
          transform: translateY(-4px);
          box-shadow: 0 4px 15px rgba(245, 158, 11, 0.15);
        }
        .detail-overlay {
          position: fixed;
          top: 0; left: 0; right: 0; bottom: 0;
          background: rgba(0,0,0,0.85);
          backdrop-filter: blur(12px);
          display: flex;
          align-items: center;
          justify-content: center;
          z-index: 150;
        }
        .detail-panel {
          width: 90%;
          max-width: 600px;
          max-height: 90vh;
          overflow-y: auto;
          background: #121824;
          border: 1px solid var(--border-color);
          border-radius: 24px;
          box-shadow: 0 10px 40px rgba(0,0,0,0.5);
          animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);
        }
        @keyframes slideUp {
          from { transform: translateY(30px); opacity: 0; }
          to { transform: translateY(0); opacity: 1; }
        }
        @media (max-width: 768px) {
          .building-grid-main {
            grid-template-columns: 1fr !important;
            gap: 1.5rem !important;
          }
          .building-grid-rooms {
            grid-template-columns: 1fr !important;
            gap: 1rem !important;
          }
          .building-grid-furniture {
            grid-template-columns: 1fr !important;
            gap: 0.8rem !important;
          }
        }
      `}</style>

      {/* Top Header */}
      <div className="topbar">
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          <button className="btn btn-secondary" style={{ padding: '0.5rem' }} onClick={() => navigate('/buildings')}>
            <ArrowRight size={20} />
          </button>
          <div>
            <h1>{building.name || `مبنى رقم ${building.building_number}`}</h1>
            <p>{building.address || 'الهيكل السكني الداخلي'}</p>
          </div>
        </div>
        
        <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {isAuthorizedToBuild && (
            <button 
              className="btn btn-secondary"
              onClick={() => setShowCsvImportModal(true)}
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
              <FileSpreadsheet size={18} /> رفع طلاب المبنى (CSV)
            </button>
          )}

          {isAuthorizedToBuild && (
            <button className="btn btn-primary" onClick={() => setShowAptModal(true)}>
              <Plus size={20} /> تشييد شقة جديدة
            </button>
          )}
        </div>
      </div>

      {/* 2. INITIAL ZEROED INFRASTRUCTURE ALERT PLACEHOLDER */}
      {floors.length === 0 ? (
        <div 
          className="glass-card slide-up" 
          style={{ 
            padding: '5rem 2rem', 
            textAlign: 'center', 
            borderRadius: '24px', 
            border: '1px dashed rgba(255,255,255,0.1)',
            background: 'rgba(255,255,255,0.01)',
            marginTop: '2rem'
          }}
        >
          <div style={{ 
            width: '80px', 
            height: '80px', 
            background: 'rgba(245, 158, 11, 0.05)', 
            borderRadius: '50%', 
            display: 'flex', 
            alignItems: 'center', 
            justifyContent: 'center', 
            margin: '0 auto 1.5rem auto',
            color: '#f59e0b'
          }}>
            <Home size={40} />
          </div>
          <h2 style={{ color: 'white', marginBottom: '0.8rem' }}>المبنى لا يحتوي على أي شقق سكنية بعد</h2>
          <p style={{ color: 'var(--text-muted)', maxWidth: '520px', margin: '0 auto 2rem auto', fontSize: '1rem', lineHeight: '1.6' }}>
            لا توجد شقق مضافة في هذا المبنى بعد. ابدأ بإضافة الشقق والأدوار لتشكيل الهيكل السكني للمبنى.
          </p>
          {isAuthorizedToBuild && (
            <button className="btn btn-primary" onClick={() => setShowAptModal(true)} style={{ padding: '0.8rem 2rem', fontSize: '1rem', background: '#f59e0b', borderColor: '#d97706' }}>
              <Plus size={22} /> تشييد شقة أولى الآن
            </button>
          )}
        </div>
      ) : activeRoom ? (
        /* ============================================================ */
        /* 🌟 DEDICATED FULL INLINE PAGE VIEW FOR ROOM DETAILS */
        /* ============================================================ */
        <div className="glass-card slide-up" style={{ padding: '2rem', borderRadius: '24px', background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', marginTop: '1.5rem' }}>
          
          {/* ── Page Navigation Header ── */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', paddingBottom: '1.2rem', borderBottom: '1px solid rgba(255,255,255,0.08)', flexWrap: 'wrap', gap: '1rem' }}>
            <button 
              className="btn btn-secondary" 
              onClick={() => setActiveRoom(null)}
              style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', padding: '0.66rem 1.4rem', fontSize: '0.92rem', background: 'rgba(255,255,255,0.05)', borderRadius: '12px', borderColor: 'var(--border-color)' }}
            >
              <ArrowRight size={20} /> العودة لقائمة الشقق والغرف ({formatAptLabel(selectedApartment?.apartment_number)})
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ padding: '0.8rem', borderRadius: '16px', background: 'rgba(59,130,246,0.15)', color: 'var(--accent-primary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <DoorOpen size={28} />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                  <h2 style={{ margin: 0, fontSize: '1.5rem', color: 'white', fontWeight: '800' }}>{formatRoomLabel(activeRoom.room_number)}</h2>
                  <span className="status-badge" style={{ 
                    fontSize: '0.85rem', 
                    padding: '0.35rem 0.9rem',
                    background: (activeRoom.room_type === 'safe_deposit' || activeRoom.room_type === 'guest_storage') ? 'rgba(168, 85, 247, 0.18)' : (activeRoom.room_type === 'storage' || activeRoom.room_type === 'Guest_Storage') ? 'rgba(245, 158, 11, 0.18)' : activeRoom.room_type === 'non_habitable' ? 'rgba(239, 68, 68, 0.18)' : 'rgba(59, 130, 246, 0.18)',
                    color: (activeRoom.room_type === 'safe_deposit' || activeRoom.room_type === 'guest_storage') ? '#c084fc' : (activeRoom.room_type === 'storage' || activeRoom.room_type === 'Guest_Storage') ? '#f59e0b' : activeRoom.room_type === 'non_habitable' ? '#f87171' : '#60a5fa',
                    border: `1px solid ${(activeRoom.room_type === 'safe_deposit' || activeRoom.room_type === 'guest_storage') ? 'rgba(168, 85, 247, 0.4)' : (activeRoom.room_type === 'storage' || activeRoom.room_type === 'Guest_Storage') ? 'rgba(245, 158, 11, 0.4)' : activeRoom.room_type === 'non_habitable' ? 'rgba(239, 68, 68, 0.4)' : 'rgba(59, 130, 246, 0.4)'}`,
                    fontWeight: 'bold'
                  }}>
                    {(activeRoom.room_type === 'safe_deposit' || activeRoom.room_type === 'guest_storage') 
                      ? '🔐 غرفة الأمانات (غير قابلة للتسكين)' 
                      : (activeRoom.room_type === 'storage' || activeRoom.room_type === 'Guest_Storage') 
                      ? '📦 مستودع (غير قابل للتسكين)' 
                      : activeRoom.room_type === 'non_habitable' 
                      ? '🚫 غير قابلة للتسكين' 
                      : activeRoom.room_type === 'triple' 
                      ? 'غرفة ثلاثية' 
                      : 'غرفة ثنائية'}
                  </span>

                  {isAuthorizedToBuild && (
                    <button
                      className="btn"
                      style={{
                        fontSize: '0.82rem',
                        padding: '0.35rem 0.85rem',
                        background: 'rgba(59, 130, 246, 0.15)',
                        color: '#60a5fa',
                        border: '1px solid rgba(59, 130, 246, 0.3)',
                        borderRadius: '10px',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.4rem',
                        fontWeight: 'bold'
                      }}
                      onClick={() => {
                        let normalizedType = activeRoom.room_type || 'double';
                        if (normalizedType === 'single' || normalizedType === 'quad' || normalizedType === 'quadruple') {
                          normalizedType = 'double';
                        }
                        setEditRoomNumber(activeRoom.room_number || '');
                        setEditRoomType(normalizedType);
                        const defaultCap = normalizedType === 'triple' ? 3 : (['storage', 'safe_deposit', 'non_habitable'].includes(normalizedType) ? 0 : 2);
                        setEditMaxCapacity(defaultCap);
                        setEditRoomKeyCode(activeRoom.key_code || '');
                        setShowEditRoomModal(true);
                      }}
                    >
                      <Edit3 size={15} /> تعديل بيانات الغرفة
                    </button>
                  )}
                  <button
                    className="btn btn-secondary"
                    onClick={() => handleDownloadRoomFurniture(activeRoom.room_id, activeRoom.room_number)}
                    disabled={downloadingFurnitureExcel}
                    style={{
                      padding: '0.35rem 0.85rem',
                      fontSize: '0.8rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.45rem',
                      background: 'rgba(16, 185, 129, 0.12)',
                      borderColor: 'rgba(16, 185, 129, 0.35)',
                      color: '#34d399',
                      fontWeight: '600'
                    }}
                    title="تصدير كشف عهدة أثاث هذه الغرفة بصيغة Excel"
                  >
                    <FileSpreadsheet size={15} /> {downloadingFurnitureExcel ? 'جاري التصدير...' : 'تصدير عهدة الأثاث (Excel)'}
                  </button>
                </div>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
                  {formatAptLabel(selectedApartment?.apartment_number)} | مبنى رقم {building.building_number} ({building.name})
                </p>
              </div>
            </div>
          </div>

          {(activeRoom.room_type === 'safe_deposit' || activeRoom.room_type === 'guest_storage' || activeRoom.room_type === 'storage' || activeRoom.room_type === 'Guest_Storage' || activeRoom.room_type === 'non_habitable') && (
            <div style={{
              background: (activeRoom.room_type === 'safe_deposit' || activeRoom.room_type === 'guest_storage') ? 'linear-gradient(135deg, rgba(168, 85, 247, 0.12) 0%, rgba(126, 34, 206, 0.15) 100%)' : activeRoom.room_type === 'non_habitable' ? 'linear-gradient(135deg, rgba(239, 68, 68, 0.12) 0%, rgba(185, 28, 28, 0.15) 100%)' : 'linear-gradient(135deg, rgba(245, 158, 11, 0.12) 0%, rgba(180, 83, 9, 0.15) 100%)',
              border: `1px solid ${(activeRoom.room_type === 'safe_deposit' || activeRoom.room_type === 'guest_storage') ? 'rgba(168, 85, 247, 0.35)' : activeRoom.room_type === 'non_habitable' ? 'rgba(239, 68, 68, 0.35)' : 'rgba(245, 158, 11, 0.35)'}`,
              borderRadius: '16px',
              padding: '1rem 1.4rem',
              color: (activeRoom.room_type === 'safe_deposit' || activeRoom.room_type === 'guest_storage') ? '#e9d5ff' : activeRoom.room_type === 'non_habitable' ? '#fca5a5' : '#fbbf24',
              display: 'flex',
              alignItems: 'center',
              gap: '0.8rem',
              fontWeight: '700',
              fontSize: '0.95rem'
            }}>
              <span>{(activeRoom.room_type === 'safe_deposit' || activeRoom.room_type === 'guest_storage') ? '🔐' : activeRoom.room_type === 'non_habitable' ? '🚫' : '📦'}</span>
              <span>
                {(activeRoom.room_type === 'safe_deposit' || activeRoom.room_type === 'guest_storage')
                  ? 'تنبيه إداري: هذه الغرفة مخصصة كـ (غرفة الأمانات والعهدد) وغير قابلة لتسكين الطلاب بداخلها.'
                  : activeRoom.room_type === 'non_habitable'
                  ? 'تنبيه إداري: هذه الغرفة مصنفة كـ (غير قابلة للتسكين) ولا يمكن إدراج أو تسكين أي طالب بداخلها.'
                  : 'تنبيه إداري: هذه الغرفة مسجلة كـ (مستودع / مخزن) وغير قابلة للتسكين أو إدراج طلاب بداخلها.'}
              </span>
            </div>
          )}

          {/* ── Main Content Sections Grid ── */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '2.2rem' }}>
            
            {/* 1. ROOM STATS BAR & KEY CODE SLOT */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1.2rem' }}>
              
              {/* Stat 1: Occupancy Count */}
              <div style={{ padding: '1.4rem', borderRadius: '18px', background: 'rgba(16,185,129,0.06)', border: '1px solid rgba(16,185,129,0.2)', display: 'flex', alignItems: 'center', gap: '1.2rem' }}>
                <div style={{ padding: '0.8rem', background: 'rgba(16,185,129,0.15)', borderRadius: '14px', color: '#10b981' }}>
                  <Users size={26} />
                </div>
                <div>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>عدد الطلاب المتواجدين</span>
                  <h3 style={{ margin: '0.2rem 0 0 0', fontSize: '1.4rem', fontWeight: '800', color: activeRoom.students?.length >= activeRoom.max_capacity ? '#ef4444' : '#10b981' }}>
                    {activeRoom.students?.length || 0} / {activeRoom.max_capacity} طلاب
                  </h3>
                </div>
              </div>

              {/* Stat 2: Key Code Inline Edit */}
              <div style={{ padding: '1.4rem', borderRadius: '18px', background: 'rgba(59,130,246,0.06)', border: '1px solid rgba(59,130,246,0.2)', display: 'flex', alignItems: 'center', gap: '1.2rem' }}>
                <div style={{ padding: '0.8rem', background: 'rgba(59,130,246,0.15)', borderRadius: '14px', color: 'var(--accent-primary)' }}>
                  <Key size={26} />
                </div>
                <div style={{ flex: 1 }}>
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>رمز المفتاح الفيزيائي الرئيسية</span>
                  {!isEditingKey ? (
                    <h3 style={{ margin: '0.2rem 0 0 0', fontSize: '1.2rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      {activeRoom.key_code || 'غير محدد'}
                      {isAuthorizedToBuild && (
                        <button 
                          style={{ background: 'none', border: 'none', color: 'var(--accent-primary)', cursor: 'pointer', padding: '0.2rem' }}
                          onClick={() => setIsEditingKey(true)}
                          title="تعديل رمز المفتاح"
                        >
                          <Edit3 size={16} />
                        </button>
                      )}
                    </h3>
                  ) : (
                    <form onSubmit={handleSaveKeyCode} style={{ display: 'flex', gap: '0.5rem', marginTop: '0.3rem' }}>
                      <input
                        type="text"
                        className="input-field"
                        required
                        value={newKeyCode}
                        onChange={e => setNewKeyCode(e.target.value)}
                        style={{ margin: 0, padding: '0.3rem 0.6rem', height: '36px', fontSize: '0.9rem', flex: 1 }}
                      />
                      <button type="submit" className="btn btn-primary" style={{ padding: '0 0.8rem', height: '36px' }} disabled={savingKey}>
                        {savingKey ? '...' : <Check size={16} />}
                      </button>
                      <button type="button" className="btn btn-secondary" style={{ padding: '0 0.8rem', height: '36px' }} onClick={() => { setIsEditingKey(false); setNewKeyCode(activeRoom.key_code); }}>
                        <X size={16} />
                      </button>
                    </form>
                  )}
                </div>
              </div>

              </div>

            {/* 2. OCCUPANTS LIST (الطلاب المتواجدون بالغرفة) */}
            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '1.5rem', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.06)' }}>
              <h3 style={{ margin: '0 0 1.2rem 0', fontSize: '1.15rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Users size={22} color="var(--accent-primary)" /> الطلاب المتواجدون بالغرفة (Occupants)
              </h3>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))', gap: '1rem' }}>
                {(!activeRoom.students || activeRoom.students.length === 0) ? (
                  <div style={{ gridColumn: '1 / -1', padding: '2rem', textAlign: 'center', background: 'rgba(255,255,255,0.01)', border: '1px dashed var(--border-color)', borderRadius: '16px', color: 'var(--text-muted)', fontSize: '0.95rem' }}>
                    ⚠️ الغرفة شاغرة حالياً (لا يوجد طلاب مسجلون بداخلها)
                  </div>
                ) : (
                  activeRoom.students.map(student => (
                    <div 
                      key={student.student_id}
                      style={{ padding: '1.2rem 1.4rem', borderRadius: '18px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                        <div style={{ width: '46px', height: '46px', borderRadius: '50%', background: 'linear-gradient(135deg, #3b82f6, #6366f1)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '1.2rem', boxShadow: '0 4px 12px rgba(59,130,246,0.3)' }}>
                          {student.full_name?.charAt(0) || '🎓'}
                        </div>
                        <div>
                          <h4 style={{ margin: 0, color: 'white', fontSize: '1.05rem', fontWeight: '700' }}>{student.full_name}</h4>
                          <div style={{ display: 'flex', gap: '1.2rem', marginTop: '0.4rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                            <span>الرقم الجامعي: <strong style={{ color: 'var(--text-secondary)' }}>{student.university_id || '—'}</strong></span>
                            <span>الجنسية: <strong style={{ color: 'var(--text-secondary)' }}>{student.nationality || '—'}</strong></span>
                          </div>
                        </div>
                      </div>
                      <span className="status-badge status-active" style={{ fontSize: '0.8rem', padding: '0.35rem 0.85rem' }}>
                        ✓ مقيد بالسكن
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* 3. KEY CUSTODY SYSTEM (إدارة عهدة وتتبع المفاتيح) */}
            <div style={{ background: 'rgba(255,255,255,0.02)', padding: '1.5rem', borderRadius: '20px', border: '1px solid rgba(255,255,255,0.06)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.2rem', flexWrap: 'wrap', gap: '1rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                  <Key size={22} color="#f59e0b" /> إدارة عهدة ومفاتيح الغرفة (Key Custody System)
                </h3>
              </div>

              {/* Add Key Copy Form */}
              {isAuthorizedToBuild && (
                <form onSubmit={handleAddKeyCopy} style={{ display: 'flex', gap: '0.8rem', marginBottom: '1.5rem', maxWidth: '500px' }}>
                  <input
                    type="text"
                    className="input-field"
                    required
                    value={newKeyCopyNumber}
                    onChange={e => setNewKeyCopyNumber(e.target.value)}
                    placeholder="أدخل رقم نسخة المفتاح الجديدة (مثال: Copy #3)..."
                    style={{ margin: 0, fontSize: '0.9rem' }}
                  />
                  <button type="submit" className="btn btn-primary" style={{ padding: '0.6rem 1.4rem', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.88rem', whiteSpace: 'nowrap' }} disabled={addingKey}>
                    <Plus size={18} /> إضافة نسخة
                  </button>
                </form>
              )}

              {/* Key Copies List */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(320px, 1fr))', gap: '1rem' }}>
                {(!roomKeys || roomKeys.length === 0) ? (
                  <div style={{ gridColumn: '1 / -1', padding: '1.5rem', textAlign: 'center', color: 'var(--text-muted)', border: '1px dashed rgba(255,255,255,0.06)', borderRadius: '16px', fontSize: '0.9rem' }}>
                    لا توجد نسخ مفاتيح مسجلة للغرفة حالياً.
                  </div>
                ) : (
                  roomKeys.map(key => (
                    <div 
                      key={key.key_copy_id}
                      style={{ padding: '1.2rem', borderRadius: '16px', background: 'rgba(255,255,255,0.03)', border: '1px solid rgba(255,255,255,0.08)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                        <Key size={20} style={{ color: 'var(--text-muted)' }} />
                        <div>
                          <h4 style={{ margin: 0, color: 'white', fontSize: '1rem', fontWeight: '700' }}>{key.key_copy_number}</h4>
                          <div style={{ marginTop: '0.3rem' }}>
                            {key.current_status === 'In_Storage' && (
                              <span className="status-badge" style={{ background: 'rgba(16,185,129,0.15)', color: '#10b981', fontSize: '0.78rem', padding: '0.2rem 0.7rem', borderRadius: '6px' }}>
                                في المستودع
                              </span>
                            )}
                            {key.current_status === 'Assigned_To_Student' && (
                              <span className="status-badge" style={{ background: 'rgba(59,130,246,0.15)', color: '#3b82f6', fontSize: '0.78rem', padding: '0.2rem 0.7rem', borderRadius: '6px' }}>
                                مستلم بواسطة: {key.assigned_student_name || 'طالب مجهول'}
                              </span>
                            )}
                            {key.current_status === 'Lost' && (
                              <span className="status-badge" style={{ background: 'rgba(239,68,68,0.15)', color: '#ef4444', fontSize: '0.78rem', padding: '0.2rem 0.7rem', borderRadius: '6px' }}>
                                مفقود / Lost
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Handover & Return Actions */}
                      {isAuthorizedToBuild && (
                        <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                          {key.current_status === 'In_Storage' && (
                            <select 
                              className="input-field" 
                              style={{ margin: 0, padding: '0.2rem 0.6rem', fontSize: '0.82rem', height: '36px', width: '140px' }}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val) {
                                  handleHandoverKey(key.key_copy_id, val);
                                  e.target.value = "";
                                }
                              }}
                            >
                              <option value="">تسليم لطالب...</option>
                              {activeRoom.students?.map(s => (
                                <option key={s.student_id} value={s.student_id}>{s.full_name}</option>
                              ))}
                            </select>
                          )}

                          {key.current_status === 'Assigned_To_Student' && (
                            <>
                              <button 
                                className="btn btn-secondary" 
                                style={{ padding: '0.35rem 0.8rem', fontSize: '0.8rem', borderColor: 'var(--accent-primary)', color: 'var(--accent-primary)' }}
                                onClick={() => handleReturnKey(key.key_copy_id)}
                              >
                                تسجيل إرجاع
                              </button>
                              <button 
                                className="btn btn-secondary" 
                                style={{ padding: '0.35rem 0.8rem', fontSize: '0.8rem', borderColor: 'var(--accent-danger)', color: 'var(--accent-danger)' }}
                                onClick={() => handleLostKey(key.key_copy_id)}
                              >
                                بلاغ ضياع
                              </button>
                            </>
                          )}

                          {key.current_status === 'Lost' && (
                            <button 
                              className="btn btn-primary" 
                              style={{ padding: '0.35rem 0.8rem', fontSize: '0.8rem', background: '#10b981', borderColor: '#10b981' }}
                              onClick={() => handleReturnKey(key.key_copy_id)}
                            >
                              تم العثور عليه
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>

        </div>
      ) : (
        <>
          {/* LEVEL 1: FLOORS AND APARTMENTS DIRECTORY */}
          <div className="glass-card slide-up" style={{ padding: '1.8rem', borderRadius: '20px', marginBottom: '2rem' }}>
            <h2 style={{ fontSize: '1.2rem', marginBottom: '1rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Layers size={20} color="var(--accent-primary)" /> المستوى 1: تحديد الطابق والدور السكني بالمبنى
            </h2>
            
            <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap', marginBottom: '2rem', paddingBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
              {floors.map(fl => (
                <button
                  key={fl.floor_number}
                  className={`spatial-floor-tab ${selectedFloor === fl.floor_number ? 'active' : ''}`}
                  onClick={() => {
                    setSelectedFloor(fl.floor_number);
                    if (fl.apartments.length > 0) {
                      setSelectedApartment(fl.apartments[0]);
                    } else {
                      setSelectedApartment(null);
                    }
                  }}
                >
                  🏢 {fl.floor_number === 0 ? 'الطابق الأرضي (0)' : fl.floor_number === 1 ? 'الطابق الأول' : fl.floor_number === 2 ? 'الطابق الثاني' : `الدور ${fl.floor_number}`}
                </button>
              ))}
            </div>

            {/* Apartments Grid under selected floor */}
            {selectedFloor !== null && (
              <div>
                <h3 style={{ fontSize: '1rem', marginBottom: '1rem', color: 'var(--text-secondary)' }}>
                  الشقق السكنية في هذا الدور:
                </h3>
                
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '1.2rem' }}>
                  {floors.find(f => f.floor_number === selectedFloor)?.apartments.map(apt => (
                    <div
                      key={apt.apartment_id}
                      className={`spatial-apt-card ${selectedApartment?.apartment_id === apt.apartment_id ? 'active' : ''}`}
                      onClick={() => setSelectedApartment(apt)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <h4 style={{ margin: 0, color: 'white', fontSize: '1.1rem' }}>{formatAptLabel(apt.apartment_number)}</h4>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>الطابق {apt.floor_number}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                          <div style={{ padding: '0.4rem', borderRadius: '8px', background: 'rgba(255,255,255,0.03)', color: '#10b981' }}>
                            <Home size={18} />
                          </div>
                          {isManager && (
                            <button
                              className="btn btn-danger"
                              style={{ padding: '0.3rem 0.5rem', fontSize: '0.7rem' }}
                              title="حذف الشقة"
                              onClick={e => { e.stopPropagation(); handleDeleteApartment(apt); }}
                            >
                              <Trash2 size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem', fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                        <span>🛏️ {apt.rooms.length} غرف سكنية</span>
                      </div>
                    </div>
                  ))}
                </div>
               </div>
             )}
          </div>

          {/* LEVEL 2: SELECTED APARTMENT INTERFACES */}
          {selectedApartment && (
            <div className="slide-up">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                  <span style={{ padding: '0.5rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.1)', color: '#10b981' }}>
                    <Home size={22} />
                  </span>
                  <h2 style={{ margin: 0, fontSize: '1.3rem' }}>المستوى 2: محتويات وتوزيع {formatAptLabel(selectedApartment.apartment_number)}</h2>
                </div>
                
                {isAuthorizedToBuild && (
                  <button 
                    className="btn btn-primary" 
                    onClick={() => { setTargetAptId(selectedApartment.apartment_id); setShowRoomModal(true); }}
                    style={{ background: 'rgba(59,130,246,0.15)', border: '1px solid var(--accent-primary)', color: 'white', fontSize: '0.85rem' }}
                  >
                    <Plus size={16} /> إضافة غرفة للنهوض بالشقة
                  </button>
                )}
              </div>

              <div className="building-grid-main" style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '2rem' }}>
                
                {/* Rooms Grid Section */}
                <div>
                  <div className="glass-card" style={{ padding: '1.8rem', borderRadius: '20px', minHeight: '300px' }}>
                    <h3 style={{ margin: '0 0 1.2rem 0', fontSize: '1.1rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <DoorOpen size={18} color="var(--accent-primary)" /> الغرف السكنية بداخل الشقة
                    </h3>
                    
                    {selectedApartment.rooms.length === 0 ? (
                      <div style={{ padding: '4rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                        <DoorOpen size={36} style={{ marginBottom: '1rem', color: 'var(--text-muted)' }} />
                        <p>لا توجد غرف مضافة في هذه الشقة بعد.</p>
                        {isAuthorizedToBuild && (
                          <button className="btn btn-secondary" onClick={() => { setTargetAptId(selectedApartment.apartment_id); setShowRoomModal(true); }}>
                            + إضافة أول غرفة سكنية للتشييد
                          </button>
                        )}
                      </div>
                    ) : (
                      <div className="building-grid-rooms" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.2rem' }}>
                        {selectedApartment.rooms.map(room => {
                          const isSafeDeposit = room.room_type === 'safe_deposit' || room.room_type === 'guest_storage';
                          const isStorage = room.room_type === 'storage' || room.room_type === 'Guest_Storage' || room.status === 'Storage';
                          const isNonHabitableCustom = room.room_type === 'non_habitable';
                          const isNonHabitable = isSafeDeposit || isStorage || isNonHabitableCustom;
                          const isFull = room.current_occupancy >= room.max_capacity;
                          return (
                            <div
                              key={room.room_id}
                              className="spatial-room-card"
                              onClick={() => handleRoomClick(room.room_id)}
                              style={isSafeDeposit ? { borderRight: '4px solid #c084fc', background: 'rgba(168, 85, 247, 0.05)' } : isStorage ? { borderRight: '4px solid #f59e0b', background: 'rgba(245, 158, 11, 0.05)' } : isNonHabitableCustom ? { borderRight: '4px solid #ef4444', background: 'rgba(239, 68, 68, 0.05)' } : {}}
                            >
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                <h4 style={{ margin: 0, fontSize: '1.1rem', color: 'white' }}>{formatRoomLabel(room.room_number)}</h4>
                                <span className="status-badge" style={{ 
                                  fontSize: '0.75rem',
                                  padding: '0.25rem 0.6rem',
                                  background: isSafeDeposit ? 'rgba(168, 85, 247, 0.2)' : isStorage ? 'rgba(245, 158, 11, 0.2)' : isNonHabitableCustom ? 'rgba(239, 68, 68, 0.2)' : isFull ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
                                  color: isSafeDeposit ? '#c084fc' : isStorage ? '#f59e0b' : isNonHabitableCustom ? '#f87171' : isFull ? '#ef4444' : '#34d399',
                                  border: `1px solid ${isSafeDeposit ? 'rgba(168, 85, 247, 0.4)' : isStorage ? 'rgba(245, 158, 11, 0.4)' : isNonHabitableCustom ? 'rgba(239, 68, 68, 0.4)' : isFull ? 'rgba(239, 68, 68, 0.4)' : 'rgba(16, 185, 129, 0.4)'}`
                                }}>
                                  {isSafeDeposit ? '🔐 غرفة الأمانات (غير قابلة للتسكين)' : isStorage ? '📦 مستودع (غير قابل للتسكين)' : isNonHabitableCustom ? '🚫 غير قابلة للتسكين' : isFull ? 'ممتلئة' : 'متاحة'}
                                </span>
                              </div>

                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                                <span>نوع الغرفة: {isSafeDeposit ? 'غرفة الأمانات' : isStorage ? 'مستودع' : isNonHabitableCustom ? 'غير قابلة للتسكين' : room.room_type === 'triple' ? 'ثلاثية' : 'ثنائية'}</span>
                                <span style={{ fontWeight: 'bold', color: isSafeDeposit ? '#c084fc' : isStorage ? '#f59e0b' : isNonHabitableCustom ? '#f87171' : isFull ? '#ef4444' : '#10b981' }}>
                                  {isNonHabitable ? (isSafeDeposit ? '🔐 عهدة وأمانات' : isNonHabitableCustom ? '🚫 غير قابلة للتسكين' : '📦 غير مخصص للطلاب') : `👤 ${room.current_occupancy} / ${room.max_capacity} طلاب`}
                                </span>
                              </div>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.8rem', color: 'var(--text-muted)', borderTop: '1px solid rgba(255,255,255,0.03)', paddingTop: '0.8rem' }}>
                                <Key size={12} color="var(--accent-primary)" />
                                <span>رمز المفتاح: <strong>{room.key_code || 'NOT_SET'}</strong></span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

              </div>
            </div>
          )}
        </>
      )}

      {/* ============================================================ */}
      {/* SHIFT APARTMENT & FLOOR FORM MODAL */}
      {/* ============================================================ */}
      {showAptModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(5px)' }} onClick={() => setShowAptModal(false)}>
          <div className="glass-card fade-in" style={{ width: '90%', maxWidth: '420px', background: 'var(--bg-secondary)', border: '1px solid var(--accent-primary)' }} onClick={e => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1.5rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              🏢 تشييد شقة جديدة بداخل المبنى
            </h2>
            <form onSubmit={handleAddApartment} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div className="input-group">
                <label className="input-label">اختر الطابق / الدور</label>
                <select className="input-field" required value={newFloorNumber} onChange={e => setNewFloorNumber(e.target.value)}>
                  <option value="0">الطابق الأرضي (0)</option>
                  <option value="1">الطابق الأول (1)</option>
                  <option value="2">الطابق الثاني (2)</option>
                  <option value="3">الطابق الثالث (3)</option>
                  <option value="4">الطابق الرابع (4)</option>
                </select>
              </div>

              <div className="input-group">
                <label className="input-label">رقم الشقة السكنية</label>
                <input 
                  type="text" 
                  className="input-field" 
                  required 
                  value={newAptNumber} 
                  onChange={e => setNewAptNumber(e.target.value)} 
                  placeholder="مثال: 101، 204، 305..." 
                />
              </div>

              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={savingApt}>
                  {savingApt ? 'جاري إضافة الشقة...' : 'إضافة الشقة السكنية'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowAptModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* SHIFT ROOM CREATOR FORM MODAL */}
      {/* ============================================================ */}
      {showRoomModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(5px)' }} onClick={() => setShowRoomModal(false)}>
          <div className="glass-card fade-in" style={{ width: '90%', maxWidth: '420px', background: 'var(--bg-secondary)', border: '1px solid var(--accent-primary)' }} onClick={e => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1.5rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              🔑 إضافة وتشييد غرفة سكنية جديدة
            </h2>
            <form onSubmit={handleAddRoom} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div className="input-group">
                <label className="input-label">مُعرّف الغرفة (مثال: A، B أو رقم الغرفة)</label>
                <input 
                  type="text" 
                  className="input-field" 
                  required 
                  value={newRoomNumber} 
                  onChange={e => setNewRoomNumber(e.target.value)} 
                  placeholder="مثال: Room A، Room B" 
                />
              </div>

              <div className="input-group">
                <label className="input-label">نوع الغرفة السكنية</label>
                <select className="input-field" required value={newRoomType} onChange={e => setNewRoomType(e.target.value)}>
                  <option value="double">غرفة ثنائية (سعة 2 طلاب)</option>
                  <option value="triple">غرفة ثلاثية (سعة 3 طلاب)</option>
                  <option value="non_habitable">🚫 غرفة غير قابلة للتسكين (سعة 0 طلاب)</option>
                  <option value="storage">📦 مستودع (سعة 0 طلاب - غير قابلة للتسكين)</option>
                  <option value="safe_deposit">🔐 غرفة الأمانات (سعة 0 طلاب - غير قابلة للتسكين)</option>
                </select>
              </div>

              <div className="input-group">
                <label className="input-label">رمز المفتاح الفيزيائي الأول للغرفة (Key Code)</label>
                <input 
                  type="text" 
                  className="input-field" 
                  value={newRoomKey} 
                  onChange={e => setNewRoomKey(e.target.value)} 
                  placeholder="مثال: KEY-B1-A101-RoomA" 
                />
              </div>
              
              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={savingRoom}>
                  {savingRoom ? 'جاري إضافة الغرفة...' : 'إضافة وتشييد الغرفة السكنية'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowRoomModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================ */}
      {/* EDIT ROOM FORM MODAL */}
      {/* ============================================================ */}
      {showEditRoomModal && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.8)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, backdropFilter: 'blur(5px)' }} onClick={() => setShowEditRoomModal(false)}>
          <div className="glass-card fade-in" style={{ width: '90%', maxWidth: '440px', background: 'var(--bg-secondary)', border: '1px solid var(--accent-primary)' }} onClick={e => e.stopPropagation()}>
            <h2 style={{ marginBottom: '1.5rem', color: 'white', display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '1.2rem' }}>
              ✏️ تعديل بيانات وتصنيف الغرفة ({activeRoom?.room_number})
            </h2>
            <form onSubmit={handleUpdateRoom} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
              <div className="input-group">
                <label className="input-label">مُعرّف / رقم الغرفة</label>
                <input 
                  type="text" 
                  className="input-field" 
                  required 
                  value={editRoomNumber} 
                  onChange={e => setEditRoomNumber(e.target.value)} 
                  placeholder="مثال: Room A، 101، 204..." 
                />
              </div>

              <div className="input-group">
                <label className="input-label">نوع وتصنيف الغرفة</label>
                <select 
                  className="input-field" 
                  required 
                  value={editRoomType} 
                  onChange={e => {
                    const newType = e.target.value;
                    setEditRoomType(newType);
                    if (newType === 'double') setEditMaxCapacity(2);
                    else if (newType === 'triple') setEditMaxCapacity(3);
                    else if (['storage', 'safe_deposit', 'non_habitable'].includes(newType)) setEditMaxCapacity(0);
                  }}
                >
                  <option value="double">غرفة ثنائية (سعة 2 طلاب)</option>
                  <option value="triple">غرفة ثلاثية (سعة 3 طلاب)</option>
                  <option value="non_habitable">🚫 غرفة غير قابلة للتسكين (سعة 0 طلاب)</option>
                  <option value="storage">📦 مستودع (سعة 0 طلاب - غير قابلة للتسكين)</option>
                  <option value="safe_deposit">🔐 غرفة الأمانات (سعة 0 طلاب - غير قابلة للتسكين)</option>
                </select>
              </div>

              <div className="input-group">
                <label className="input-label">رمز المفتاح الفيزيائي الرئيسية (Key Code)</label>
                <input 
                  type="text" 
                  className="input-field" 
                  value={editRoomKeyCode} 
                  onChange={e => setEditRoomKeyCode(e.target.value)} 
                  placeholder="مثال: KEY-B1-A101-RoomA" 
                />
              </div>
              
              <div style={{ display: 'flex', gap: '1rem', marginTop: '1rem' }}>
                <button type="submit" className="btn btn-primary" style={{ flex: 1 }} disabled={savingEditRoom}>
                  {savingEditRoom ? 'جاري حفظ التعديلات...' : 'حفظ بيانات الغرفة'}
                </button>
                <button type="button" className="btn btn-secondary" onClick={() => setShowEditRoomModal(false)}>إلغاء</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Student CSV Import Modal */}
      {showCsvImportModal && (
        <StudentCsvImportModal
          building={building}
          onClose={() => setShowCsvImportModal(false)}
          onSuccess={() => fetchHierarchy()}
        />
      )}

    </div>
  );
};

export default BuildingDetails;
