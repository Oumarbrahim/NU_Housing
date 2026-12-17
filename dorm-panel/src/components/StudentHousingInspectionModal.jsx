import { useState, useMemo } from 'react';
import axios from 'axios';
import { 
  X, Check, AlertTriangle, ShieldCheck, ClipboardCheck, 
  BedDouble, Armchair, DoorClosed, Cpu, Sparkles, CheckCircle2,
  Building2, Hash, Key, User, FileText, ArrowRight
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const StudentHousingInspectionModal = ({ student, onClose, onComplete }) => {
  const [submitting, setSubmitting] = useState(false);
  const [confirmed, setConfirmed] = useState(true);
  const [generalNotes, setGeneralNotes] = useState('');

  // Initial inspection items (matching official university form)
  const [roomItems, setRoomItems] = useState({
    'السرير': 'جيدة',
    'الكرسي/الكنب': 'جيدة',
    'الدولاب': 'جيدة',
    'الثلاجة': 'جيدة',
    'المكتب': 'جيدة',
    'الطراحة': 'جيدة'
  });

  const [kitchenItems, setKitchenItems] = useState({
    'الغسالة': 'جيدة',
    'الثلاجة': 'جيدة',
    'برادة المياه': 'جيدة',
    'الفرن': 'جيدة',
    'غلاية المياه': 'جيدة',
    'المايكرويف': 'جيدة'
  });

  const [itemNotes, setItemNotes] = useState({});

  if (!student) return null;

  const currentSupervisor = localStorage.getItem('userName') || student.supervisor_name || 'مشرف الإسكان الطلابي';

  const roomItemsList = [
    { key: 'السرير', label: 'السرير', sub: 'هيكل السرير والألواح الخشبية' },
    { key: 'الكرسي/الكنب', label: 'الكرسي / الكنب', sub: 'المقاعد والفرش' },
    { key: 'الدولاب', label: 'الدولاب', sub: 'خزانة الملابس والأرفف والمفصلات' },
    { key: 'الثلاجة', label: 'الثلاجة (غرفة)', sub: 'التبريد والأبواب والنظافة' },
    { key: 'المكتب', label: 'المكتب', sub: 'طاولة المذاكرة والأدراج' },
    { key: 'الطراحة', label: 'الطراحة', sub: 'المرتبة الإسفنجية والغلاف' },
  ];

  const kitchenItemsList = [
    { key: 'الغسالة', label: 'الغسالة', sub: 'لوحة التحكم ودوران الحوض' },
    { key: 'الثلاجة', label: 'ثلاجة المطبخ', sub: 'التجميد والتبريد العام' },
    { key: 'برادة المياه', label: 'برادة المياه', sub: 'صنابير الماء البارد والحار' },
    { key: 'الفرن', label: 'الفرن / الموقد', sub: 'الشعلات والتشغيل الآمن' },
    { key: 'غلاية المياه', label: 'غلاية المياه', sub: 'التسخين والقاعدة الكهربائية' },
    { key: 'المايكرويف', label: 'المايكرويف', sub: 'التسخين والقرص الدوار' },
  ];

  // Set all items to good
  const handleSetAllGood = () => {
    setRoomItems({
      'السرير': 'جيدة',
      'الكرسي/الكنب': 'جيدة',
      'الدولاب': 'جيدة',
      'الثلاجة': 'جيدة',
      'المكتب': 'جيدة',
      'الطراحة': 'جيدة'
    });
    setKitchenItems({
      'الغسالة': 'جيدة',
      'الثلاجة': 'جيدة',
      'برادة المياه': 'جيدة',
      'الفرن': 'جيدة',
      'غلاية المياه': 'جيدة',
      'المايكرويف': 'جيدة'
    });
  };

  const handleRoomItemToggle = (key, status) => {
    setRoomItems(prev => ({ ...prev, [key]: status }));
  };

  const handleKitchenItemToggle = (key, status) => {
    setKitchenItems(prev => ({ ...prev, [key]: status }));
  };

  // Stats
  const totalCount = 12;
  const goodCount = useMemo(() => {
    const rGood = Object.values(roomItems).filter(v => v === 'جيدة').length;
    const kGood = Object.values(kitchenItems).filter(v => v === 'جيدة').length;
    return rGood + kGood;
  }, [roomItems, kitchenItems]);

  const buildingName = student.building_name || (student.building_id ? `مبنى ${student.building_id}` : 'مبنى الإسكان');
  const roomNumber = student.room_number ? `غرفة ${student.room_number}` : 'الغرفة المحددة';
  const aptNumber = student.apartment_number ? `شقة ${student.apartment_number}` : 'الشقة المحددة';
  const keyCopy = student.active_keys?.[0]?.key_copy_number || student.key_code || '—';

  // Submission
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!confirmed) {
      alert('يجب الإقرار والمصادقة على فحص الأثاث قبل الاعتماد.');
      return;
    }

    setSubmitting(true);
    try {
      const token = localStorage.getItem('token');
      const payload = {
        room_items: roomItems,
        kitchen_items: kitchenItems,
        item_notes: itemNotes,
        notes: generalNotes,
        supervisor_confirmed: true
      };

      const res = await axios.post(
        `${API_BASE_URL}/api/students/${student.student_id}/furniture-inspection`,
        payload,
        { headers: { Authorization: `Bearer ${token}` } }
      );

      if (res.data.success) {
        const updatedStudent = res.data.data.student || {
          ...student,
          furniture_inspection: payload
        };
        // Call callback to open the official housing documents sheet
        if (onComplete) {
          onComplete(updatedStudent);
        }
      }
    } catch (err) {
      alert('فشل حفظ استمارة فحص الأثاث: ' + (err.response?.data?.message || err.message));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div 
      className="inspection-modal-backdrop"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0, 0, 0, 0.85)',
        backdropFilter: 'blur(8px)',
        zIndex: 9998,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        direction: 'rtl'
      }}
      onClick={onClose}
    >
      <div 
        className="glass-card"
        style={{
          width: '100%',
          maxWidth: '850px',
          maxHeight: '94vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: '18px',
          overflow: 'hidden',
          boxShadow: '0 25px 60px rgba(0,0,0,0.7)'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{
          padding: '1.25rem 1.75rem',
          borderBottom: '1px solid var(--border-color)',
          background: 'rgba(0,0,0,0.25)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '1rem'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem' }}>
            <div style={{
              width: '44px',
              height: '44px',
              borderRadius: '12px',
              background: 'rgba(16, 185, 129, 0.15)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--accent-success)',
              border: '1px solid rgba(16, 185, 129, 0.3)'
            }}>
              <ClipboardCheck size={24} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.2rem', color: 'var(--text-primary)', fontWeight: 700 }}>
                استمارة فحص وسلامة الأثاث والتسكين
              </h3>
              <p style={{ margin: '0.2rem 0 0', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
                معاينة وتأكيد سلامة محتويات الغرفة والمطبخ قبل تسليم المفتاح وإصدار وثيقة العهدة
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.06)',
              border: 'none',
              borderRadius: '8px',
              width: '34px',
              height: '34px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: 'var(--text-muted)',
              cursor: 'pointer'
            }}
            title="إغلاق"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable Form Body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          
          {/* Summary Cards */}
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
            gap: '1rem'
          }}>
            {/* Student Info Card */}
            <div style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border-color)',
              borderRadius: '12px',
              padding: '1rem 1.25rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem', color: 'var(--accent-primary)', fontSize: '0.85rem', fontWeight: 600 }}>
                <User size={16} /> بيانات الطالب
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.3rem' }}>
                {student.full_name}
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <span>الرقم الجامعي: <strong style={{ color: 'var(--text-secondary)' }}>{student.university_id || '—'}</strong></span>
                <span>الهوية: <strong style={{ color: 'var(--text-secondary)' }}>{student.national_id || '—'}</strong></span>
                <span>التخصص: <strong style={{ color: 'var(--text-secondary)' }}>{student.major || '—'}</strong></span>
              </div>
            </div>

            {/* Housing Location Card */}
            <div style={{
              background: 'rgba(255,255,255,0.03)',
              border: '1px solid var(--border-color)',
              borderRadius: '12px',
              padding: '1rem 1.25rem'
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.6rem', color: 'var(--accent-warning)', fontSize: '0.85rem', fontWeight: 600 }}>
                <Building2 size={16} /> مقر التسكين والعهدة
              </div>
              <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.3rem' }}>
                {buildingName} — {roomNumber}
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)', display: 'flex', flexWrap: 'wrap', gap: '0.75rem' }}>
                <span>الشقة: <strong style={{ color: 'var(--text-secondary)' }}>{aptNumber}</strong></span>
                <span>رقم المفتاح: <strong style={{ color: 'var(--accent-warning)' }}>{keyCopy}</strong></span>
                <span>المشرف الفاحص: <strong style={{ color: 'var(--text-secondary)' }}>{currentSupervisor}</strong></span>
              </div>
            </div>
          </div>

          {/* Quick-action and Status Bar */}
          <div style={{
            background: 'linear-gradient(90deg, rgba(59, 130, 246, 0.08) 0%, rgba(16, 185, 129, 0.08) 100%)',
            border: '1px solid rgba(59, 130, 246, 0.25)',
            borderRadius: '12px',
            padding: '0.9rem 1.25rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <div style={{
                background: goodCount === totalCount ? 'rgba(16, 185, 129, 0.2)' : 'rgba(245, 158, 11, 0.2)',
                color: goodCount === totalCount ? 'var(--accent-success)' : 'var(--accent-warning)',
                padding: '0.3rem 0.75rem',
                borderRadius: '8px',
                fontSize: '0.85rem',
                fontWeight: 700
              }}>
                {goodCount} / {totalCount} عنصر سليم ومطابق
              </div>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                {goodCount === totalCount ? 'جميع الأثاث جاهز للتسليم مباشرة' : `يوجد ${totalCount - goodCount} ملاحظة مسجلة`}
              </span>
            </div>

            <button
              type="button"
              onClick={handleSetAllGood}
              className="btn btn-secondary"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.45rem',
                fontSize: '0.85rem',
                padding: '0.45rem 0.9rem',
                background: 'rgba(16, 185, 129, 0.15)',
                color: '#34d399',
                borderColor: 'rgba(16, 185, 129, 0.3)',
                cursor: 'pointer'
              }}
            >
              <Sparkles size={16} /> تحديد جميع الأثاث سليم وجاهز (12/12) ✓
            </button>
          </div>

          {/* Section 1: عهد الغرفة */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <BedDouble size={18} style={{ color: 'var(--accent-primary)' }} />
              <h4 style={{ margin: 0, fontSize: '0.98rem', color: 'var(--text-primary)', fontWeight: 700 }}>
                ١. تقييم وفحص عهد الغرفة
              </h4>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
              gap: '0.75rem'
            }}>
              {roomItemsList.map(item => {
                const isGood = roomItems[item.key] === 'جيدة';
                return (
                  <div
                    key={item.key}
                    style={{
                      background: 'rgba(255,255,255,0.02)',
                      border: `1px solid ${isGood ? 'rgba(255,255,255,0.06)' : 'rgba(239, 68, 68, 0.3)'}`,
                      borderRadius: '10px',
                      padding: '0.75rem 1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                          {item.label}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {item.sub}
                        </div>
                      </div>

                      {/* Toggle Buttons */}
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => handleRoomItemToggle(item.key, 'جيدة')}
                          style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: '6px',
                            border: '1px solid',
                            borderColor: isGood ? '#059669' : 'rgba(255,255,255,0.1)',
                            background: isGood ? 'rgba(16, 185, 129, 0.2)' : 'transparent',
                            color: isGood ? '#34d399' : 'var(--text-muted)',
                            fontSize: '0.78rem',
                            fontWeight: isGood ? 700 : 500,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                        >
                          <Check size={14} /> جيدة
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRoomItemToggle(item.key, 'غير جيدة')}
                          style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: '6px',
                            border: '1px solid',
                            borderColor: !isGood ? '#dc2626' : 'rgba(255,255,255,0.1)',
                            background: !isGood ? 'rgba(239, 68, 68, 0.2)' : 'transparent',
                            color: !isGood ? '#f87171' : 'var(--text-muted)',
                            fontSize: '0.78rem',
                            fontWeight: !isGood ? 700 : 500,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                        >
                          <X size={14} /> غير جيدة
                        </button>
                      </div>
                    </div>

                    {!isGood && (
                      <input 
                        type="text"
                        placeholder="أدخل ملاحظة على العهدة (مثل: كسر بسيط، خدش، يحتاج صيانة)..."
                        value={itemNotes[item.key] || ''}
                        onChange={(e) => setItemNotes({ ...itemNotes, [item.key]: e.target.value })}
                        style={{
                          width: '100%',
                          padding: '0.4rem 0.6rem',
                          borderRadius: '6px',
                          border: '1px solid rgba(239,68,68,0.4)',
                          background: 'rgba(0,0,0,0.3)',
                          color: 'var(--text-primary)',
                          fontSize: '0.78rem',
                          boxSizing: 'border-box'
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Section 2: عهد المطبخ */}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem' }}>
              <Cpu size={18} style={{ color: 'var(--accent-warning)' }} />
              <h4 style={{ margin: 0, fontSize: '0.98rem', color: 'var(--text-primary)', fontWeight: 700 }}>
                ٢. تقييم وفحص عهد المطبخ والشقة
              </h4>
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(340px, 1fr))',
              gap: '0.75rem'
            }}>
              {kitchenItemsList.map(item => {
                const isGood = kitchenItems[item.key] === 'جيدة';
                return (
                  <div
                    key={item.key}
                    style={{
                      background: 'rgba(255,255,255,0.02)',
                      border: `1px solid ${isGood ? 'rgba(255,255,255,0.06)' : 'rgba(239, 68, 68, 0.3)'}`,
                      borderRadius: '10px',
                      padding: '0.75rem 1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.5rem'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                          {item.label}
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {item.sub}
                        </div>
                      </div>

                      {/* Toggle Buttons */}
                      <div style={{ display: 'flex', gap: '0.35rem' }}>
                        <button
                          type="button"
                          onClick={() => handleKitchenItemToggle(item.key, 'جيدة')}
                          style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: '6px',
                            border: '1px solid',
                            borderColor: isGood ? '#059669' : 'rgba(255,255,255,0.1)',
                            background: isGood ? 'rgba(16, 185, 129, 0.2)' : 'transparent',
                            color: isGood ? '#34d399' : 'var(--text-muted)',
                            fontSize: '0.78rem',
                            fontWeight: isGood ? 700 : 500,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                        >
                          <Check size={14} /> جيدة
                        </button>
                        <button
                          type="button"
                          onClick={() => handleKitchenItemToggle(item.key, 'غير جيدة')}
                          style={{
                            padding: '0.35rem 0.75rem',
                            borderRadius: '6px',
                            border: '1px solid',
                            borderColor: !isGood ? '#dc2626' : 'rgba(255,255,255,0.1)',
                            background: !isGood ? 'rgba(239, 68, 68, 0.2)' : 'transparent',
                            color: !isGood ? '#f87171' : 'var(--text-muted)',
                            fontSize: '0.78rem',
                            fontWeight: !isGood ? 700 : 500,
                            cursor: 'pointer',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '0.3rem'
                          }}
                        >
                          <X size={14} /> غير جيدة
                        </button>
                      </div>
                    </div>

                    {!isGood && (
                      <input 
                        type="text"
                        placeholder="أدخل ملاحظة على العهدة..."
                        value={itemNotes[item.key] || ''}
                        onChange={(e) => setItemNotes({ ...itemNotes, [item.key]: e.target.value })}
                        style={{
                          width: '100%',
                          padding: '0.4rem 0.6rem',
                          borderRadius: '6px',
                          border: '1px solid rgba(239,68,68,0.4)',
                          background: 'rgba(0,0,0,0.3)',
                          color: 'var(--text-primary)',
                          fontSize: '0.78rem',
                          boxSizing: 'border-box'
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Supervisor general notes */}
          <div>
            <label style={{ display: 'block', marginBottom: '0.4rem', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              ملاحظات المشرف الإضافية (اختياري):
            </label>
            <textarea
              rows={2}
              value={generalNotes}
              onChange={(e) => setGeneralNotes(e.target.value)}
              placeholder="أي ملاحظات حول نظافة الغرفة، جدران الشقة، أو جاهزية الأبواب..."
              style={{
                width: '100%',
                padding: '0.6rem',
                borderRadius: '8px',
                border: '1px solid var(--border-color)',
                background: 'rgba(0,0,0,0.2)',
                color: 'var(--text-primary)',
                fontSize: '0.85rem',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* Supervisor Declaration Checkbox */}
          <div style={{
            background: 'rgba(16, 185, 129, 0.05)',
            border: '1px solid rgba(16, 185, 129, 0.25)',
            borderRadius: '10px',
            padding: '0.85rem 1rem',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.75rem'
          }}>
            <input
              type="checkbox"
              id="supervisor-confirm-check"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              style={{
                marginTop: '0.2rem',
                width: '18px',
                height: '18px',
                accentColor: 'var(--accent-success)',
                cursor: 'pointer'
              }}
            />
            <label 
              htmlFor="supervisor-confirm-check"
              style={{
                fontSize: '0.85rem',
                color: 'var(--text-primary)',
                lineHeight: '1.5',
                cursor: 'pointer',
                fontWeight: 500
              }}
            >
              أقر أنا المشرف (<strong style={{ color: 'var(--accent-primary)' }}>{currentSupervisor}</strong>) بأنه تمت معاينة الأثاث والعهد الموضحة أعلاه والتأكد من سلامتها ومطابقتها قبل تسليم الغرفة للطالب، وتحديث محضر استلام العهدة المعتمد.
            </label>
          </div>

        </div>

        {/* Modal Footer */}
        <div style={{
          padding: '1.1rem 1.75rem',
          borderTop: '1px solid var(--border-color)',
          background: 'rgba(0,0,0,0.25)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onClose}
            disabled={submitting}
            style={{ padding: '0.55rem 1.25rem', fontSize: '0.9rem' }}
          >
            إلغاء
          </button>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={submitting || !confirmed}
            style={{
              padding: '0.55rem 1.4rem',
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              fontSize: '0.92rem',
              fontWeight: 700,
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              borderColor: '#059669',
              boxShadow: '0 4px 15px rgba(16, 185, 129, 0.35)',
              cursor: submitting || !confirmed ? 'not-allowed' : 'pointer',
              opacity: submitting || !confirmed ? 0.6 : 1
            }}
          >
            {submitting ? (
              <>جاري الاعتماد وتوليد الورقة...</>
            ) : (
              <>
                <FileText size={18} /> اعتماد فحص الأثاث وعرض محضر استلام العهدة 📄
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default StudentHousingInspectionModal;
