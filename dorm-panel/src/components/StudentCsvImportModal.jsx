import { useState, useRef, useEffect } from 'react';
import axios from 'axios';
import { 
  X, UploadCloud, FileSpreadsheet, Download, AlertTriangle, 
  CheckCircle2, Users, Building2, RefreshCw, AlertCircle, FileText, Check, DoorOpen 
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const StudentCsvImportModal = ({ 
  building = null, 
  buildingsList = [], 
  onClose, 
  onSuccess 
}) => {
  const [selectedBuildingId, setSelectedBuildingId] = useState(
    building?.building_id ? String(building.building_id) : (buildingsList[0]?.building_id ? String(buildingsList[0].building_id) : '')
  );
  const [selectedBuilding, setSelectedBuilding] = useState(building || buildingsList[0] || null);

  const [dragActive, setDragActive] = useState(false);
  const [file, setFile] = useState(null);
  const [fileName, setFileName] = useState('');
  const [parsedRows, setParsedRows] = useState([]);
  const [previewFilter, setPreviewFilter] = useState('all'); // 'all' | 'valid' | 'issues'
  
  const [uploading, setUploading] = useState(false);
  const [resultSummary, setResultSummary] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  const fileInputRef = useRef(null);

  // Sync selected building object when buildingId changes
  useEffect(() => {
    if (building) {
      setSelectedBuilding(building);
      setSelectedBuildingId(String(building.building_id));
    } else if (selectedBuildingId && buildingsList.length > 0) {
      const found = buildingsList.find(b => String(b.building_id) === String(selectedBuildingId));
      setSelectedBuilding(found || null);
    }
  }, [building, selectedBuildingId, buildingsList]);

  // ── CSV Parsing Logic (In-Browser) ──
  const parseCsvContent = (text) => {
    if (!text || typeof text !== 'string') return [];
    const clean = text.replace(/^\uFEFF/, '').trim();
    if (!clean) return [];

    const lines = clean.split(/\r?\n/).filter(line => line.trim().length > 0);
    if (lines.length < 2) return [];

    const firstLine = lines[0];
    let delimiter = ',';
    if ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length) {
      delimiter = ';';
    } else if ((firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length) {
      delimiter = '\t';
    }

    const parseLine = (line) => {
      const values = [];
      let current = '';
      let inQuotes = false;
      for (let i = 0; i < line.length; i++) {
        const char = line[i];
        if (char === '"') {
          if (inQuotes && line[i + 1] === '"') {
            current += '"';
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (char === delimiter && !inQuotes) {
          values.push(current.trim());
          current = '';
        } else {
          current += char;
        }
      }
      values.push(current.trim());
      return values;
    };

    const rawHeaders = parseLine(lines[0]);

    const headerMap = {
      full_name: ['اسم الطالب', 'الاسم', 'اسم_الطالب', 'name', 'full_name', 'student_name'],
      national_id: ['رقم الهوية', 'الهوية', 'السجل المدني', 'الإقامة', 'رقم_الهوية', 'national_id', 'id_number'],
      university_id: ['الرقم الجامعي', 'رقم القيد', 'الرقم_الجامعي', 'university_id', 'student_id', 'academic_id'],
      apartment_number: ['رقم الشقة', 'الشقة', 'رقم_الشقة', 'apartment', 'apartment_number', 'apt'],
      room_number: ['رقم الغرفة', 'الغرفة', 'رقم_الغرفة', 'room', 'room_number'],
      major: ['التخصص', 'القسم', 'major', 'department'],
      level: ['المستوى', 'المستوى الدراسي', 'السنة', 'level', 'academic_level'],
      phone: ['رقم الجوال', 'الجوال', 'الهاتف', 'رقم_الجوال', 'phone', 'mobile'],
      nationality: ['الجنسية', 'nationality'],
      student_category: ['فئة الطالب', 'الفئة', 'فئة_الطالب', 'category', 'student_category'],
      gender: ['الجنس', 'النوع', 'gender']
    };

    const cleanHeader = (h) => h.replace(/["']/g, '').trim().toLowerCase();

    const columnIndices = {};
    rawHeaders.forEach((rh, idx) => {
      const norm = cleanHeader(rh);
      for (const [key, synonyms] of Object.entries(headerMap)) {
        if (synonyms.some(s => norm === s.toLowerCase() || norm.includes(s.toLowerCase()))) {
          if (columnIndices[key] === undefined) {
            columnIndices[key] = idx;
          }
          break;
        }
      }
    });

    const rows = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseLine(lines[i]);
      if (cols.every(c => !c)) continue;

      const obj = { _rowNum: i };
      for (const [key, colIdx] of Object.entries(columnIndices)) {
        obj[key] = cols[colIdx] || '';
      }

      // Quick client-side validation flags
      const issues = [];
      if (!obj.full_name?.trim()) {
        issues.push('اسم الطالب مفقود');
      }
      const cleanNatId = String(obj.national_id || '').trim();
      if (!cleanNatId) {
        issues.push('رقم الهوية مفقود');
      } else if (!/^\d{10}$/.test(cleanNatId)) {
        issues.push('رقم الهوية يجب أن يكون 10 أرقام');
      }
      const cleanUnivId = String(obj.university_id || '').trim();
      if (!cleanUnivId) {
        issues.push('الرقم الجامعي مفقود');
      } else if (!/^\d{9}$/.test(cleanUnivId)) {
        issues.push('الرقم الجامعي يجب أن يكون 9 أرقام');
      }

      obj._issues = issues;
      obj._isValid = issues.length === 0;

      rows.push(obj);
    }

    return rows;
  };

  const handleFileProcess = (fileObj) => {
    if (!fileObj) return;
    setErrorMessage('');
    setResultSummary(null);
    setFileName(fileObj.name);
    setFile(fileObj);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target.result;
        const rows = parseCsvContent(text);
        if (rows.length === 0) {
          setErrorMessage('الملف فارغ أو لا يحتوي على أعمدة متوافقة');
          setParsedRows([]);
        } else {
          setParsedRows(rows);
        }
      } catch (err) {
        console.error('Error parsing CSV:', err);
        setErrorMessage('تعذر قراءة ملف CSV. تأكد من سلامة ترميز الملف (UTF-8).');
        setParsedRows([]);
      }
    };
    reader.onerror = () => {
      setErrorMessage('حدث خطأ أثناء قراءة الملف من الجهاز.');
    };
    reader.readAsText(fileObj, 'UTF-8');
  };

  const handleFileChange = (e) => {
    const f = e.target.files?.[0];
    if (f) handleFileProcess(f);
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === 'dragenter' || e.type === 'dragover') {
      setDragActive(true);
    } else if (e.type === 'dragleave') {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileProcess(e.dataTransfer.files[0]);
    }
  };

  // ── Download Pre-formatted CSV Template ──
  const handleDownloadTemplate = () => {
    const bLabel = selectedBuilding?.name || 'المبنى';
    const headers = 'اسم الطالب,رقم الهوية,الرقم الجامعي,رقم الشقة,رقم الغرفة,التخصص,المستوى الدراسي,رقم الجوال,الجنسية,فئة الطالب,الجنس';
    const sampleRows = [
      'أحمد محمد علي,1023456789,443200101,1,1,علوم الحاسب,الرابع,0501234567,سعودي,سعودي,ذكر',
      'سعيد خالد العتيبي,1034567890,443200102,1,1,هندسة برمجيات,الخامس,0551234568,سعودي,سعودي,ذكر',
      'محمد عمر فاروق,2123456789,443200103,1,2,نظم المعلومات,الثالث,0561234569,موريتانيا,منحة خارجية,ذكر'
    ];

    const csvContent = '\uFEFF' + [headers, ...sampleRows].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `نموذج_استيراد_طلاب_${bLabel.replace(/\s+/g, '_')}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // ── Submit Import to Server ──
  const handleImportSubmit = async () => {
    if (!selectedBuildingId) {
      alert('الرجاء اختيار المبنى المستهدف أولاً');
      return;
    }
    if (parsedRows.length === 0) {
      alert('الرجاء اختيار ملف CSV يحتوي على بيانات الطلاب أولاً');
      return;
    }

    setUploading(true);
    setErrorMessage('');
    setResultSummary(null);

    try {
      const token = localStorage.getItem('token');
      // Prepare clean data payload (excluding internal _issues)
      const cleanStudents = parsedRows.map(r => ({
        full_name: r.full_name,
        national_id: r.national_id,
        university_id: r.university_id,
        apartment_number: r.apartment_number,
        room_number: r.room_number,
        major: r.major,
        level: r.level,
        phone: r.phone,
        nationality: r.nationality,
        student_category: r.student_category,
        gender: r.gender
      }));

      const res = await axios.post(
        `${API_BASE_URL}/api/buildings/${selectedBuildingId}/import-students`,
        {
          building_id: parseInt(selectedBuildingId, 10),
          students: cleanStudents
        },
        {
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      if (res.data.success) {
        setResultSummary(res.data.summary);
      }
    } catch (err) {
      console.error('Import error:', err);
      const serverMsg = err.response?.data?.message || err.message;
      const serverSummary = err.response?.data?.summary;
      if (serverSummary) {
        setResultSummary(serverSummary);
      }
      setErrorMessage(serverMsg || 'فشل استيراد الطلاب، يرجى مراجعة البيانات والمحاولة مجدداً');
    } finally {
      setUploading(false);
    }
  };

  const validCount = parsedRows.filter(r => r._isValid).length;
  const issueCount = parsedRows.filter(r => !r._isValid).length;

  const displayedRows = parsedRows.filter(r => {
    if (previewFilter === 'valid') return r._isValid;
    if (previewFilter === 'issues') return !r._isValid;
    return true;
  });

  return (
    <div className="detail-overlay" style={{ zIndex: 1200, padding: '1rem' }} onClick={onClose}>
      <div 
        className="glass-card slide-up" 
        style={{
          width: '95%',
          maxWidth: '960px',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          background: '#0f172a',
          border: '1px solid rgba(255, 255, 255, 0.12)',
          borderRadius: '24px',
          overflow: 'hidden',
          boxShadow: '0 25px 60px rgba(0,0,0,0.7)',
          direction: 'rtl',
          fontFamily: "'Tajawal', sans-serif"
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{
          padding: '1.5rem 2rem',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.6), rgba(15, 23, 42, 0.8))'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: '14px',
              background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.2), rgba(5, 150, 105, 0.1))',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#10b981'
            }}>
              <FileSpreadsheet size={26} />
            </div>
            <div>
              <h2 style={{ color: 'white', margin: 0, fontSize: '1.3rem', fontWeight: 800 }}>
                استيراد وتسكين طلاب المبنى دفعة واحدة (CSV)
              </h2>
              <p style={{ color: 'var(--text-muted)', margin: '0.2rem 0 0 0', fontSize: '0.86rem' }}>
                رفع ملف بيانات طلاب المبنى وتسكينهم آلياً في الغرف وتوليد نماذج القبول والعهدة
              </p>
            </div>
          </div>

          <button 
            onClick={onClose}
            className="btn btn-secondary"
            style={{ padding: '0.5rem', borderRadius: '12px', border: 'none', background: 'rgba(255,255,255,0.05)', color: 'white' }}
          >
            <X size={20} />
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '1.5rem 2rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.4rem' }}>
          
          {/* Target Building Selector / Indicator */}
          <div style={{
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(255,255,255,0.08)',
            borderRadius: '16px',
            padding: '1.1rem 1.4rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '1rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
              <Building2 size={22} style={{ color: 'var(--accent-primary)' }} />
              <div>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)', display: 'block' }}>المبنى المستهدف:</span>
                {building ? (
                  <strong style={{ fontSize: '1.1rem', color: 'white' }}>
                    {building.name || `مبنى رقم ${building.building_number}`}
                  </strong>
                ) : (
                  <select 
                    className="input-field"
                    style={{ minWidth: '220px', padding: '0.5rem 0.8rem', marginTop: '0.2rem', fontSize: '0.95rem' }}
                    value={selectedBuildingId}
                    onChange={e => setSelectedBuildingId(e.target.value)}
                  >
                    {buildingsList.map(b => (
                      <option key={b.building_id} value={b.building_id}>
                        {b.name || `مبنى رقم ${b.building_number}`}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>

            {selectedBuilding && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <span className="status-badge" style={{
                  background: selectedBuilding.gender === 'female' ? 'rgba(236, 72, 153, 0.15)' : 'rgba(59, 130, 246, 0.15)',
                  color: selectedBuilding.gender === 'female' ? '#f472b6' : '#60a5fa',
                  border: `1px solid ${selectedBuilding.gender === 'female' ? 'rgba(236, 72, 153, 0.3)' : 'rgba(59, 130, 246, 0.3)'}`
                }}>
                  {selectedBuilding.gender === 'female' ? 'سكن طالبات' : 'سكن طلاب'}
                </span>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  (يتم مطابقة الغرف والشقق الخاصة بهذا المبنى حصراً)
                </span>
              </div>
            )}
          </div>

          {/* Result Summary Report View (if import completed) */}
          {resultSummary && (
            <div className="slide-up" style={{
              background: 'rgba(16, 185, 129, 0.05)',
              border: '1px solid rgba(16, 185, 129, 0.3)',
              borderRadius: '18px',
              padding: '1.5rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '1.2rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                <CheckCircle2 size={28} style={{ color: '#10b981' }} />
                <div>
                  <h3 style={{ margin: 0, color: 'white', fontSize: '1.2rem' }}>
                    تمت معالجة ملف استيراد الطلاب بنجاح
                  </h3>
                  <p style={{ margin: '0.2rem 0 0 0', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
                    تم حفظ بيانات الطلاب في قاعدة البيانات وتحديث إشغال الغرف وإنشاء نماذج التسكين والعهدة
                  </p>
                </div>
              </div>

              {/* Stats Cards */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.8rem' }}>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)', textAlign: 'center' }}>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#10b981' }}>{resultSummary.importedCount || 0}</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>طالب تم استيرادهم بنجاح</div>
                </div>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)', textAlign: 'center' }}>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#3b82f6' }}>{resultSummary.housedCount || 0}</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>تم تسكينهم في الغرف</div>
                </div>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)', textAlign: 'center' }}>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#f59e0b' }}>{resultSummary.unhousedCount || 0}</div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>بدون تسكين غرفة</div>
                </div>
                <div style={{ background: 'rgba(255,255,255,0.03)', padding: '1rem', borderRadius: '12px', border: '1px solid rgba(255,255,255,0.06)', textAlign: 'center' }}>
                  <div style={{ fontSize: '1.8rem', fontWeight: 800, color: resultSummary.errorsCount > 0 ? '#ef4444' : 'var(--text-muted)' }}>
                    {resultSummary.errorsCount || 0}
                  </div>
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>صفوف واجهت أخطاء/تخطي</div>
                </div>
              </div>

              {/* Errors List (if any) */}
              {resultSummary.errors && resultSummary.errors.length > 0 && (
                <div style={{ marginTop: '0.5rem' }}>
                  <h4 style={{ color: '#f87171', fontSize: '0.92rem', marginBottom: '0.6rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <AlertTriangle size={16} /> قائمة الملاحظات والصفوف التي تم تخطيها:
                  </h4>
                  <div style={{ maxHeight: '180px', overflowY: 'auto', background: 'rgba(0,0,0,0.3)', borderRadius: '10px', border: '1px solid rgba(239, 68, 68, 0.2)' }}>
                    <table style={{ width: '100%', fontSize: '0.82rem', textAlign: 'right', borderCollapse: 'collapse' }}>
                      <thead>
                        <tr style={{ background: 'rgba(255,255,255,0.04)', color: 'var(--text-muted)' }}>
                          <th style={{ padding: '0.5rem 0.8rem' }}>الصف</th>
                          <th style={{ padding: '0.5rem 0.8rem' }}>اسم الطالب</th>
                          <th style={{ padding: '0.5rem 0.8rem' }}>السبب</th>
                        </tr>
                      </thead>
                      <tbody>
                        {resultSummary.errors.map((err, idx) => (
                          <tr key={idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                            <td style={{ padding: '0.5rem 0.8rem', color: 'var(--text-muted)' }}>#{err.row}</td>
                            <td style={{ padding: '0.5rem 0.8rem', color: 'white', fontWeight: 600 }}>{err.name || '—'}</td>
                            <td style={{ padding: '0.5rem 0.8rem', color: '#fca5a5' }}>{err.reason}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Done Action */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.8rem', marginTop: '0.5rem' }}>
                <button 
                  className="btn btn-primary"
                  style={{ background: '#10b981', borderColor: '#059669', padding: '0.65rem 2rem' }}
                  onClick={() => {
                    if (onSuccess) onSuccess();
                    onClose();
                  }}
                >
                  <Check size={18} /> إتمام وإغلاق النافذة
                </button>
              </div>
            </div>
          )}

          {/* Upload Area (hidden when report is shown) */}
          {!resultSummary && (
            <>
              {/* Dropzone & Actions */}
              <div 
                onDragEnter={handleDrag}
                onDragLeave={handleDrag}
                onDragOver={handleDrag}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                style={{
                  border: `2px dashed ${dragActive ? 'var(--accent-primary)' : 'rgba(255,255,255,0.15)'}`,
                  background: dragActive ? 'rgba(59, 130, 246, 0.08)' : 'rgba(255,255,255,0.02)',
                  borderRadius: '20px',
                  padding: '2.5rem 1.5rem',
                  textAlign: 'center',
                  cursor: 'pointer',
                  transition: 'all 0.3s ease'
                }}
              >
                <input 
                  ref={fileInputRef}
                  type="file" 
                  accept=".csv, text/csv, text/plain" 
                  style={{ display: 'none' }} 
                  onChange={handleFileChange}
                />
                
                <div style={{
                  width: '64px',
                  height: '64px',
                  borderRadius: '50%',
                  background: 'rgba(59, 130, 246, 0.1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  margin: '0 auto 1rem auto',
                  color: 'var(--accent-primary)'
                }}>
                  <UploadCloud size={32} />
                </div>

                <h3 style={{ color: 'white', marginBottom: '0.4rem', fontSize: '1.15rem' }}>
                  {fileName ? `الملف المحدد: ${fileName}` : 'اسحب وأفلت ملف CSV هنا، أو انقر للاختيار من جهازك'}
                </h3>
                <p style={{ color: 'var(--text-muted)', fontSize: '0.86rem', margin: 0, maxWidth: '520px', marginInline: 'auto' }}>
                  يدعم الملفات بصيغة CSV المشفرة بترميز UTF-8. يتعرف النظام تلقائياً على أعمدة الأسماء، الهوية، الأرقام الجامعية، والغرف.
                </p>

                {fileName && (
                  <div style={{ marginTop: '1rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem', background: 'rgba(16, 185, 129, 0.15)', color: '#10b981', padding: '0.4rem 1rem', borderRadius: '10px', fontSize: '0.85rem' }}>
                    <CheckCircle2 size={16} /> تم التعرف على {parsedRows.length} سجل طالب
                  </div>
                )}
              </div>

              {/* Template Download Bar */}
              <div style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: 'rgba(59, 130, 246, 0.06)',
                border: '1px solid rgba(59, 130, 246, 0.2)',
                borderRadius: '14px',
                padding: '0.9rem 1.2rem',
                flexWrap: 'wrap',
                gap: '0.8rem'
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                  <FileText size={20} style={{ color: '#60a5fa' }} />
                  <div>
                    <span style={{ color: 'white', fontSize: '0.9rem', fontWeight: 600, display: 'block' }}>
                      نموذج ملف CSV القياسي والمخصص لهذا المبنى
                    </span>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                      يحتوي على ترويسة الأعمدة الصحيحة مع أمثلة جاهزة لملء البيانات
                    </span>
                  </div>
                </div>

                <button 
                  className="btn btn-secondary"
                  onClick={handleDownloadTemplate}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    fontSize: '0.84rem',
                    padding: '0.5rem 1rem',
                    background: 'rgba(59, 130, 246, 0.15)',
                    color: '#93c5fd',
                    borderColor: 'rgba(59, 130, 246, 0.3)'
                  }}
                >
                  <Download size={16} /> تحميل نموذج CSV الجاهز
                </button>
              </div>

              {/* Error Alert (if any) */}
              {errorMessage && (
                <div className="slide-up" style={{
                  padding: '1rem 1.2rem',
                  background: 'rgba(239, 68, 68, 0.12)',
                  border: '1px solid rgba(239, 68, 68, 0.3)',
                  borderRadius: '12px',
                  color: '#fca5a5',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.8rem',
                  fontSize: '0.9rem'
                }}>
                  <AlertCircle size={20} style={{ flexShrink: 0 }} />
                  <div>{errorMessage}</div>
                </div>
              )}

              {/* Preview Table & Filter */}
              {parsedRows.length > 0 && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.8rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.8rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                      <span style={{ color: 'white', fontWeight: 700, fontSize: '0.96rem' }}>معاينة بيانات الطلاب:</span>
                      <span className="status-badge" style={{ background: 'rgba(255,255,255,0.06)', color: 'white' }}>
                        إجمالي {parsedRows.length} طالب
                      </span>
                    </div>

                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button 
                        className={`btn ${previewFilter === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ padding: '0.35rem 0.8rem', fontSize: '0.8rem' }}
                        onClick={() => setPreviewFilter('all')}
                      >
                        الكل ({parsedRows.length})
                      </button>
                      <button 
                        className={`btn ${previewFilter === 'valid' ? 'btn-primary' : 'btn-secondary'}`}
                        style={{ padding: '0.35rem 0.8rem', fontSize: '0.8rem', color: '#10b981' }}
                        onClick={() => setPreviewFilter('valid')}
                      >
                        سليم ({validCount})
                      </button>
                      {issueCount > 0 && (
                        <button 
                          className={`btn ${previewFilter === 'issues' ? 'btn-primary' : 'btn-secondary'}`}
                          style={{ padding: '0.35rem 0.8rem', fontSize: '0.8rem', color: '#f87171' }}
                          onClick={() => setPreviewFilter('issues')}
                        >
                          تنبيهات ({issueCount})
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Scrollable Preview Table */}
                  <div style={{
                    maxHeight: '260px',
                    overflowY: 'auto',
                    border: '1px solid rgba(255,255,255,0.08)',
                    borderRadius: '14px',
                    background: 'rgba(0,0,0,0.2)'
                  }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem', textAlign: 'right' }}>
                      <thead style={{ position: 'sticky', top: 0, background: '#1e293b', zIndex: 2 }}>
                        <tr style={{ color: 'var(--text-muted)', borderBottom: '1px solid rgba(255,255,255,0.08)' }}>
                          <th style={{ padding: '0.6rem 0.8rem' }}>#</th>
                          <th style={{ padding: '0.6rem 0.8rem' }}>اسم الطالب</th>
                          <th style={{ padding: '0.6rem 0.8rem' }}>رقم الهوية</th>
                          <th style={{ padding: '0.6rem 0.8rem' }}>الرقم الجامعي</th>
                          <th style={{ padding: '0.6rem 0.8rem' }}>الشقة / الغرفة</th>
                          <th style={{ padding: '0.6rem 0.8rem' }}>التخصص</th>
                          <th style={{ padding: '0.6rem 0.8rem' }}>الفئة</th>
                          <th style={{ padding: '0.6rem 0.8rem' }}>الحالة</th>
                        </tr>
                      </thead>
                      <tbody>
                        {displayedRows.map((r, i) => (
                          <tr key={i} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)', background: !r._isValid ? 'rgba(239, 68, 68, 0.04)' : 'transparent' }}>
                            <td style={{ padding: '0.55rem 0.8rem', color: 'var(--text-muted)' }}>{r._rowNum}</td>
                            <td style={{ padding: '0.55rem 0.8rem', color: 'white', fontWeight: 600 }}>{r.full_name || '—'}</td>
                            <td style={{ padding: '0.55rem 0.8rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.national_id || '—'}</td>
                            <td style={{ padding: '0.55rem 0.8rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>{r.university_id || '—'}</td>
                            <td style={{ padding: '0.55rem 0.8rem', color: '#93c5fd' }}>
                              {r.room_number ? (
                                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem' }}>
                                  <DoorOpen size={14} /> غ {r.room_number} {r.apartment_number ? `(ش ${r.apartment_number})` : ''}
                                </span>
                              ) : 'غير محدد'}
                            </td>
                            <td style={{ padding: '0.55rem 0.8rem', color: 'var(--text-muted)' }}>{r.major || '—'}</td>
                            <td style={{ padding: '0.55rem 0.8rem' }}>
                              <span style={{ fontSize: '0.78rem', color: r.student_category?.includes('خارجي') ? '#c084fc' : '#10b981' }}>
                                {r.student_category || 'سعودي'}
                              </span>
                            </td>
                            <td style={{ padding: '0.55rem 0.8rem' }}>
                              {r._isValid ? (
                                <span style={{ color: '#10b981', display: 'flex', alignItems: 'center', gap: '0.2rem', fontSize: '0.78rem' }}>
                                  <Check size={14} /> سليم
                                </span>
                              ) : (
                                <span style={{ color: '#f87171', display: 'flex', alignItems: 'center', gap: '0.2rem', fontSize: '0.78rem' }} title={r._issues.join('، ')}>
                                  <AlertCircle size={14} /> {r._issues[0]}
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}

        </div>

        {/* Footer Actions */}
        {!resultSummary && (
          <div style={{
            padding: '1.2rem 2rem',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: 'rgba(0, 0, 0, 0.3)'
          }}>
            <button 
              className="btn btn-secondary" 
              onClick={onClose}
              disabled={uploading}
              style={{ padding: '0.65rem 1.4rem' }}
            >
              إلغاء
            </button>

            <button 
              className="btn btn-primary"
              onClick={handleImportSubmit}
              disabled={uploading || parsedRows.length === 0}
              style={{
                padding: '0.65rem 2rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                fontSize: '0.98rem',
                background: '#10b981',
                borderColor: '#059669',
                cursor: uploading || parsedRows.length === 0 ? 'not-allowed' : 'pointer',
                opacity: uploading || parsedRows.length === 0 ? 0.6 : 1
              }}
            >
              {uploading ? (
                <>
                  <RefreshCw size={18} className="spinner" /> جاري حفظ وتسكين الطلاب...
                </>
              ) : (
                <>
                  <Users size={18} /> بدء استيراد {parsedRows.length > 0 ? `(${parsedRows.length} طالب)` : ''}
                </>
              )}
            </button>
          </div>
        )}

      </div>
    </div>
  );
};

export default StudentCsvImportModal;
