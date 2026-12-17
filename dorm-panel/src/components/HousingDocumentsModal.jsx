import { useState } from 'react';
import { X, Printer, Download, ExternalLink, FileText, CheckCircle2, ShieldCheck, KeyRound, Building2, Receipt } from 'lucide-react';
import { API_BASE_URL } from '../config';

const HousingDocumentsModal = ({ student, initialDocType = 'admission', onClose, onRegenerate }) => {
  const [activeTab, setActiveTab] = useState(initialDocType); // 'admission' | 'custody'
  const [printing, setPrinting] = useState(false);

  if (!student) return null;

  const hijriYear = '١٤٤٧';
  const semesterTitle = 'للفصل الدراسي الثاني للعام الدراسي ١٤٤٧ هـ';
  
  // Format dates
  const formatDate = (d) => {
    if (!d) return '—';
    try {
      const dt = new Date(d);
      if (isNaN(dt.getTime())) return String(d);
      const str = dt.toLocaleDateString('ar-SA');
      return str.replace(/[\u200B-\u200F\u202A-\u202E\u061C\uFEFF]/g, '').trim();
    } catch {
      return String(d);
    }
  };

  const checkInDateFormatted = formatDate(student.check_in_date);

  // Floor display
  const getFloorDisplay = () => {
    const floor = student.floor || student.room_floor || student.floor_number;
    if (floor === 0 || floor === '0' || String(floor).toLowerCase().includes('ground') || String(floor).includes('أرضي')) {
      return 'الدور الأرضي';
    }
    const f = parseInt(floor, 10);
    if (f === 1) return 'الدور الأول';
    if (f === 2) return 'الدور الثاني';
    if (f === 3) return 'الدور الثالث';
    if (f === 4) return 'الدور الرابع';
    if (f === 5) return 'الدور الخامس';
    return floor ? `الدور ${floor}` : 'الدور المحدد';
  };

  const buildingDisplay = student.building_name || (student.building_id ? `مبنى ${student.building_id}` : 'مبنى الإسكان');
  const aptDisplay = student.apartment_number ? `شقة ${student.apartment_number}` : 'الشقة المحددة';
  const roomDisplay = student.room_number ? `غرفة ${student.room_number}` : 'الغرفة المحددة';
  
  // Active key
  const activeKeyNumber = student.active_keys?.[0]?.key_copy_number || student.key_code || '—';
  
  // City / Nationality
  const cityDisplay = student.student_category === 'Saudi' 
    ? 'سعودي - نجران' 
    : (student.nationality ? `${student.nationality}` : 'نجران');

  const supervisorName = student.supervisor_name || 'مشرف الإسكان الطلابي';

  const admissionPdfUrl = `${API_BASE_URL}/uploads/admission_doc_${student.student_id}.pdf`;
  const custodyPdfUrl = `${API_BASE_URL}/uploads/custody_doc_${student.student_id}.pdf`;

  const renewalReceipt = student.housing_documents?.renewalReceipt;
  let receiptUrl = '';
  if (renewalReceipt?.url) {
    if (renewalReceipt.url.startsWith('http') || renewalReceipt.url.startsWith('data:')) {
      receiptUrl = renewalReceipt.url;
    } else {
      receiptUrl = `${API_BASE_URL}${renewalReceipt.url}`;
    }
  }

  const handlePrint = () => {
    if (activeTab === 'receipt') {
      window.open(receiptUrl, '_blank');
      return;
    }
    setPrinting(true);
    setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 150);
  };

  return (
    <div 
      className="housing-modal-backdrop"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0, 0, 0, 0.82)',
        backdropFilter: 'blur(8px)',
        zIndex: 9999,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        overflowY: 'auto'
      }}
      onClick={onClose}
    >
      <div 
        className="housing-modal-container glass-card"
        style={{
          width: '100%',
          maxWidth: '920px',
          maxHeight: '94vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--bg-secondary)',
          border: '1px solid var(--border-color)',
          borderRadius: '16px',
          overflow: 'hidden',
          boxShadow: '0 20px 50px rgba(0,0,0,0.6)'
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Modal Toolbar Header */}
        <div 
          className="no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '1rem 1.5rem',
            borderBottom: '1px solid var(--border-color)',
            background: 'rgba(0, 0, 0, 0.25)',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{ 
              width: '38px', 
              height: '38px', 
              borderRadius: '10px', 
              background: 'rgba(59, 130, 246, 0.15)', 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center',
              color: 'var(--accent-primary)'
            }}>
              <FileText size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', color: 'var(--text-primary)' }}>
                نماذج التسكين المعتمدة — {student.full_name}
              </h3>
              <p style={{ margin: 0, fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                الرقم الجامعي: {student.university_id || '—'} | الغرفة: {student.room_number || '—'}
              </p>
            </div>
          </div>

          {/* Document Tab Switcher */}
          <div style={{ display: 'flex', background: 'rgba(0,0,0,0.3)', borderRadius: '10px', padding: '3px', border: '1px solid var(--border-color)' }}>
            <button
              onClick={() => setActiveTab('admission')}
              style={{
                padding: '0.45rem 0.9rem',
                border: 'none',
                borderRadius: '8px',
                background: activeTab === 'admission' ? 'var(--accent-primary)' : 'transparent',
                color: activeTab === 'admission' ? '#fff' : 'var(--text-secondary)',
                fontWeight: 600,
                fontSize: '0.85rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                transition: 'all 0.2s'
              }}
            >
              <ShieldCheck size={16} /> 1. نموذج القبول والتعهد
            </button>
            <button
              onClick={() => setActiveTab('custody')}
              style={{
                padding: '0.45rem 0.9rem',
                border: 'none',
                borderRadius: '8px',
                background: activeTab === 'custody' ? 'var(--accent-primary)' : 'transparent',
                color: activeTab === 'custody' ? '#fff' : 'var(--text-secondary)',
                fontWeight: 600,
                fontSize: '0.85rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                transition: 'all 0.2s'
              }}
            >
              <KeyRound size={16} /> 2. نموذج استلام العهدة
            </button>
            {renewalReceipt?.exists && (
              <button
                onClick={() => setActiveTab('receipt')}
                style={{
                  padding: '0.45rem 0.9rem',
                  border: 'none',
                  borderRadius: '8px',
                  background: activeTab === 'receipt' ? 'var(--accent-success)' : 'transparent',
                  color: activeTab === 'receipt' ? '#fff' : 'var(--text-secondary)',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  transition: 'all 0.2s'
                }}
              >
                <Receipt size={16} /> 3. إيصال تجديد السكن
              </button>
            )}
          </div>

          {/* Action buttons */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              className="btn btn-secondary"
              onClick={handlePrint}
              style={{ padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem' }}
              title={activeTab === 'receipt' ? 'فتح الإيصال' : 'طباعة النموذج'}
            >
              {activeTab === 'receipt' ? <ExternalLink size={16} /> : <Printer size={16} />}
              {activeTab === 'receipt' ? 'فتح بنافذة جديدة' : 'طباعة'}
            </button>
            <a
              href={activeTab === 'receipt' ? receiptUrl : (activeTab === 'admission' ? admissionPdfUrl : custodyPdfUrl)}
              download={activeTab === 'receipt' ? (renewalReceipt?.fileName || `receipt_${student.student_id}`) : `${activeTab === 'admission' ? 'admission' : 'custody'}_${student.university_id || student.student_id}.pdf`}
              target="_blank"
              rel="noreferrer"
              className="btn btn-primary"
              style={{ padding: '0.4rem 0.8rem', display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.85rem', textDecoration: 'none' }}
              title="تحميل الملف"
            >
              <Download size={16} /> {activeTab === 'receipt' ? 'تحميل الإيصال' : 'تحميل PDF'}
            </a>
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
        </div>

        {/* Scrollable Document Content Box */}
        <div 
          className="document-preview-viewport"
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '1.5rem',
            display: 'flex',
            justifyContent: 'center',
            background: 'rgba(0,0,0,0.4)'
          }}
        >
          {activeTab === 'receipt' ? (
            <div style={{ width: '100%', maxWidth: '800px', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div style={{
                background: 'rgba(255, 255, 255, 0.04)',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '12px',
                padding: '1.25rem',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem'
              }}>
                <div>
                  <h4 style={{ margin: 0, color: '#fff', fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Receipt size={20} style={{ color: 'var(--accent-success)' }} /> إيصال سداد رسوم تجديد السكن
                  </h4>
                  <p style={{ margin: '0.35rem 0 0', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    نوع الغرفة: <strong style={{ color: 'var(--accent-primary)' }}>{renewalReceipt?.roomTypeLabel || (student.renewal_room_type === 'triple' ? 'غرفة ثلاثية' : 'غرفة ثنائية')}</strong> | المبلغ: <strong style={{ color: 'var(--accent-success)' }}>{renewalReceipt?.amountDue || (student.renewal_room_type === 'triple' ? 1000 : 1200)} ر.س</strong>
                  </p>
                </div>
                <div style={{ textAlign: 'left', fontSize: '0.82rem', color: 'var(--text-secondary)' }}>
                  <div>تاريخ الرفع: <strong style={{ color: 'var(--text-primary)' }}>{renewalReceipt?.uploadedAt ? new Date(renewalReceipt.uploadedAt).toLocaleString('ar-SA') : '—'}</strong></div>
                  <div>الحالة: <strong style={{ color: renewalReceipt?.status === 'Paid' ? 'var(--accent-success)' : 'var(--accent-warning)' }}>{renewalReceipt?.status === 'Paid' ? 'مسدد ومعتمد' : 'قيد المراجعة'}</strong></div>
                </div>
              </div>

              {receiptUrl ? (
                receiptUrl.toLowerCase().includes('.pdf') || receiptUrl.startsWith('data:application/pdf') ? (
                  <iframe
                    src={receiptUrl}
                    title="معاينة إيصال التجديد"
                    style={{ width: '100%', height: '640px', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', background: '#fff' }}
                  />
                ) : (
                  <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', background: '#0a0d14', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '12px', padding: '1rem', minHeight: '400px' }}>
                    <img
                      src={receiptUrl}
                      alt="إيصال السداد"
                      style={{ maxWidth: '100%', maxHeight: '640px', objectFit: 'contain', borderRadius: '8px', boxShadow: '0 4px 20px rgba(0,0,0,0.5)' }}
                    />
                  </div>
                )
              ) : (
                <div style={{ textAlign: 'center', padding: '4rem 1rem', color: 'var(--text-muted)' }}>
                  لا يوجد إيصال مرفوع لهذا الطالب حالياً.
                </div>
              )}
            </div>
          ) : (
          /* Printable A4 White Sheet (Styled to match the physical paper document 1:1) */
          <div 
            id="printable-housing-document"
            className="printable-sheet"
            style={{
              width: '100%',
              maxWidth: '750px',
              minHeight: '1020px',
              background: '#ffffff',
              color: '#000000',
              padding: '24px 30px',
              fontFamily: "'Tajawal', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
              boxShadow: '0 8px 30px rgba(0,0,0,0.3)',
              position: 'relative',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              boxSizing: 'border-box'
            }}
          >
            {/* Header Section */}
            <div>
              <div 
                style={{ 
                  display: 'flex', 
                  justifyContent: 'space-between', 
                  alignItems: 'flex-start', 
                  marginBottom: '10px',
                  direction: 'rtl' 
                }}
              >
                {/* 1. Right Institutional text (الطرف الأيمن: المملكة العربية السعودية) */}
                <div style={{ textAlign: 'right', fontSize: '11px', fontWeight: 'bold', lineHeight: '1.6', color: '#000000', width: '190px' }}>
                  <div>المملكة العربية السعودية</div>
                  <div>وزارة التعليم</div>
                  <div>جامعة نجران</div>
                  <div>عمادة شؤون الطلاب</div>
                  <div>إدارة الإسكان الطلابي</div>
                </div>

                {/* 2. Center University Logo (الوسط: الشعار المعتمد بالأزرق الداكن والذهبي) */}
                <div style={{ textAlign: 'center', marginTop: '-4px' }}>
                  <img 
                    src="/LogoL.png" 
                    alt="شعار جامعة نجران" 
                    style={{ width: '80px', height: 'auto', display: 'block', margin: '0 auto', objectFit: 'contain' }}
                    onError={(e) => { 
                      e.target.onerror = null; 
                      e.target.src = '/logo.png'; 
                    }}
                  />
                </div>

                {/* 3. Left metadata (الطرف الأيسر: الرقم، التاريخ، المرفقات) */}
                <div 
                  style={{ 
                    fontSize: '11px', 
                    lineHeight: '1.7', 
                    width: '190px', 
                    display: 'flex', 
                    flexDirection: 'column', 
                    alignItems: 'flex-start', 
                    direction: 'ltr' 
                  }}
                >
                  <div style={{ display: 'flex', gap: '8px', direction: 'rtl' }}>
                    <span style={{ fontWeight: 'bold' }}>الرقم:</span>
                    <span style={{ direction: 'ltr' }}>ADM-{student.university_id || student.student_id}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', direction: 'rtl' }}>
                    <span style={{ fontWeight: 'bold' }}>التاريخ:</span>
                    <span>{checkInDateFormatted}</span>
                  </div>
                  <div style={{ display: 'flex', gap: '8px', direction: 'rtl' }}>
                    <span style={{ fontWeight: 'bold' }}>المرفقات:</span>
                    <span>لا يوجد</span>
                  </div>
                </div>
              </div>

              {/* Document 1: نموذج القبول في الإسكان الطلابي */}
              {activeTab === 'admission' && (
                <div style={{ border: '1.5px solid #000000', padding: '12px 16px', marginTop: '6px' }}>
                  {/* Title */}
                  <div style={{ textAlign: 'center', marginBottom: '10px' }}>
                    <h2 style={{ margin: 0, fontSize: '15px', fontWeight: 'bold', textDecoration: 'underline', textUnderlineOffset: '4px', color: '#000000' }}>
                      نموذج القبول في الإسكان الطلابي {semesterTitle}
                    </h2>
                  </div>

                  {/* Student intro */}
                  <div style={{ fontSize: '13px', fontWeight: 'bold', marginBottom: '8px' }}>
                    أتعهد أنا الطالب / <span style={{ textDecoration: 'underline', padding: '0 6px', color: '#002B49' }}>{student.full_name}</span> بالالتزام بالآتي:
                  </div>

                  {/* Clauses */}
                  <ul style={{ margin: 0, paddingRight: '16px', listStyleType: 'disc', fontSize: '11px', lineHeight: '1.5', color: '#111111' }}>
                    <li style={{ marginBottom: '4px' }}>أتعهد بالتقيد بكافة لوائح وأنظمة الإسكان الطلابي.</li>
                    <li style={{ marginBottom: '4px' }}>أتعهد بتسديد رسوم ومستحقات سكني بالإسكان الطلابي.</li>
                    <li style={{ marginBottom: '4px' }}>أتعهد بأن لدي مواد دراسية عملية يتطلب حضوري في الكلية لدراستها خلال هذا الفصل، وفي حال حذفي لها أتعهد بالخروج من الإسكان الطلابي.</li>
                    <li style={{ marginBottom: '4px' }}>أتعهد بالتعاون مع وحدة الإشراف بالإسكان الطلابي فيما يخص الامور المتعلقة بالإسكان.</li>
                    <li style={{ marginBottom: '4px' }}>أتعهد بعدم السماح لأي شخص من خارج السكن بدخول غرفتي أو المبيت فيها أو التجمع داخل الغرفة.</li>
                    <li style={{ marginBottom: '4px' }}>أتعهد بالمحافظة على أثاث الغرفة وكافة محتوياتها من (سرير- طاولات ومكاتب- دواليب- كراسي- كمدينة- ثلاجة- مراتب ... الخ).</li>
                    <li style={{ marginBottom: '4px' }}>أتعهد بالمحافظة على الهدوء في الغرفة وأروقة الإسكان الطلابي.</li>
                    <li style={{ marginBottom: '4px' }}>أتعهد على نظافة غرفتي أول بأول وعدم تراكم الأوساخ فيها.</li>
                    <li style={{ marginBottom: '4px' }}>أتعهد على عدم العبث بأجهزة ومحتويات المطبخ، والمحافظة على نظافته اول بأول في حال قيامي بالطبخ فيه.</li>
                    <li style={{ marginBottom: '4px' }}>أتعهد بعدم إدخالي أي من المواد المحظور دخولها إلى مباني الإسكان الطلابي مثل (شاشات التلفاز وملحقاتها- البلايستيشن- الشيشة والمعسل- الدخان ... الخ).</li>
                    <li style={{ marginBottom: '4px' }}>أتعهد بالقيام بإخلاء طرفي من الإسكان الطلابي وتسليم المفتاح وأخذ جميع أغراضي الشخصية فور انتهائي من الاختبارات النهائية في نهاية الفصل الحالي أو في حال اعتذاري عن فصل او حذفي للفصل أو انسحابي من الجامعة لأي سبب كان، وفي حالة تأخري يحق لإدارة الإسكان الطلابي إتلاف جميع ما بداخل الغرفة من متعلقات شخصية ونحوه وإيقاف خدماتي التعليمية في الجامعة من إيقاف للجدول الدراسي وطباعة شهادة التخرج حسب النظام المتبع للإدارة.</li>
                  </ul>

                  {/* Warning Highlight Box */}
                  <div style={{ 
                    background: '#f2f2f2', 
                    border: '1px solid #777777', 
                    padding: '8px 12px', 
                    fontSize: '10.5px', 
                    lineHeight: '1.5', 
                    fontWeight: 'bold',
                    marginTop: '8px',
                    color: '#000000'
                  }}>
                    ❖ وفي حال مخالفتي لأي لائحة أو أي بند من البنود المذكورة يحق لوحدة الإشراف بالإسكان الطلابي، أو إدارة الإسكان الطلابي، أو عمادة شؤون الطلاب باتخاذ أي اجراء أو عقاب مناسب لي، وفي حال قيامي بتلف أي من الأثاث و الأجهزة الكهربائية أو العبث بالمرافق العامة فإنني أتعهد بتصليحها وتسليمها مثل ما كان، وفي حال رفضي يحق لوحدة الإشراف إخلاء طرفي ومطالبتي بقيمة إصلاح الأضرار، وتقييم الأضرار ورفعها للمجلس التأديبي بالجامعة. وعلى ذلك أوقع.
                  </div>

                  {/* Signatures block */}
                  <div style={{ marginTop: '16px', display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 'bold' }}>
                    <div>
                      <span>الاسم / </span>
                      <span style={{ textDecoration: 'underline', padding: '0 8px' }}>{student.full_name}</span>
                    </div>
                    <div>
                      <span>الرقم الجامعي: </span>
                      <span style={{ textDecoration: 'underline', padding: '0 8px' }}>{student.university_id || '—'}</span>
                    </div>
                  </div>

                  <div style={{ marginTop: '14px', display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 'bold' }}>
                    <div>
                      <span>التوقيع / </span>
                      <span>........................................</span>
                    </div>
                    <div>
                      <span>التاريخ: </span>
                      <span>{checkInDateFormatted}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Document 2: نموذج استلام العهدة في الإسكان الطلابي */}
              {activeTab === 'custody' && (
                <div style={{ border: '1.5px solid #000000', padding: '10px 14px', marginTop: '6px' }}>
                  {/* Title */}
                  <div style={{ textAlign: 'center', marginBottom: '8px' }}>
                    <h2 style={{ margin: 0, fontSize: '14px', fontWeight: 'bold', textDecoration: 'underline', textUnderlineOffset: '4px', color: '#000000' }}>
                      نموذج استلام العهدة في الإسكان الطلابي
                    </h2>
                  </div>

                  {/* Table 1: Personal Info */}
                  <div style={{ marginBottom: '6px' }}>
                    <div style={{ background: '#e9ecef', border: '1px solid #000', padding: '3px', fontWeight: 'bold', fontSize: '11px', textAlign: 'center' }}>
                      المعلومات الشخصية
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5px' }}>
                      <tbody>
                        <tr>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', width: '22%', background: '#f8f9fa' }}>اسم الطالب</td>
                          <td colSpan="3" style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', color: '#002B49' }}>{student.full_name}</td>
                        </tr>
                        <tr>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', background: '#f8f9fa' }}>رقم الهوية</td>
                          <td style={{ border: '1px solid #000', padding: '4px', width: '28%' }}>{student.national_id || '—'}</td>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', width: '22%', background: '#f8f9fa' }}>الرقم الجامعي</td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>{student.university_id || '—'}</td>
                        </tr>
                        <tr>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', background: '#f8f9fa' }}>التخصص</td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>{student.major || '—'}</td>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', background: '#f8f9fa' }}>المستوى</td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>{student.level || '—'}</td>
                        </tr>
                        <tr>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', background: '#f8f9fa' }}>الجوال</td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>{student.phone || '—'}</td>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', background: '#f8f9fa' }}>المدينة</td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>{cityDisplay}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Table 2: Housing Assignment Info */}
                  <div style={{ marginBottom: '6px' }}>
                    <div style={{ background: '#e9ecef', border: '1px solid #000', padding: '3px', fontWeight: 'bold', fontSize: '11px', textAlign: 'center' }}>
                      بيانات التسكين
                    </div>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5px' }}>
                      <tbody>
                        <tr>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', width: '22%', background: '#f8f9fa' }}>المبنى</td>
                          <td style={{ border: '1px solid #000', padding: '4px', width: '28%', fontWeight: 'bold' }}>{buildingDisplay}</td>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', width: '22%', background: '#f8f9fa' }}>الدور</td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>{getFloorDisplay()}</td>
                        </tr>
                        <tr>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', background: '#f8f9fa' }}>الشقة</td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>{aptDisplay}</td>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', background: '#f8f9fa' }}>الغرفة</td>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold' }}>{roomDisplay}</td>
                        </tr>
                        <tr>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', background: '#f8f9fa' }}>رقم المفتاح</td>
                          <td style={{ border: '1px solid #000', padding: '4px' }}>{activeKeyNumber}</td>
                          <td style={{ border: '1px solid #000', padding: '4px', fontWeight: 'bold', fontSize: '9.5px', background: '#f8f9fa' }}>الفصل الدراسي/ تاريخ التسكين</td>
                          <td style={{ border: '1px solid #000', padding: '4px', fontSize: '9.5px' }}>الفصل الثاني ١٤٤٧هـ - {checkInDateFormatted}</td>
                        </tr>
                      </tbody>
                    </table>
                  </div>

                  {/* Table 3: Room Custody Checklist */}
                  {(() => {
                    const roomInsp = student.furniture_inspection?.room_items || {};
                    const kitchenInsp = student.furniture_inspection?.kitchen_items || {};
                    const isRoomGood = (k) => (roomInsp[k] || 'جيدة') === 'جيدة';
                    const isKitchenGood = (k) => (kitchenInsp[k] || 'جيدة') === 'جيدة';

                    return (
                      <>
                        <div style={{ marginBottom: '6px' }}>
                          <div style={{ background: '#e9ecef', border: '1px solid #000', padding: '3px', fontWeight: 'bold', fontSize: '11px', textAlign: 'center' }}>
                            تقيم عهد الغرفة
                          </div>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px', textAlign: 'center' }}>
                            <thead>
                              <tr style={{ background: '#f8f9fa' }}>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '22%' }}>العهدة</th>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '14%' }}>جيدة</th>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '14%' }}>غير جيدة</th>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '22%' }}>العهدة</th>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '14%' }}>جيدة</th>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '14%' }}>غير جيدة</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>السرير</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isRoomGood('السرير') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isRoomGood('السرير') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>الكرسي/الكنب</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isRoomGood('الكرسي/الكنب') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isRoomGood('الكرسي/الكنب') ? '✓' : ''}</td>
                              </tr>
                              <tr>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>الدولاب</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isRoomGood('الدولاب') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isRoomGood('الدولاب') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>الثلاجة</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isRoomGood('الثلاجة') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isRoomGood('الثلاجة') ? '✓' : ''}</td>
                              </tr>
                              <tr>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>المكتب</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isRoomGood('المكتب') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isRoomGood('المكتب') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>الطراحة</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isRoomGood('الطراحة') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isRoomGood('الطراحة') ? '✓' : ''}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>

                        {/* Table 4: Kitchen Custody Checklist */}
                        <div style={{ marginBottom: '6px' }}>
                          <div style={{ background: '#e9ecef', border: '1px solid #000', padding: '3px', fontWeight: 'bold', fontSize: '11px', textAlign: 'center' }}>
                            تقيم عهد المطبخ
                          </div>
                          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10px', textAlign: 'center' }}>
                            <thead>
                              <tr style={{ background: '#f8f9fa' }}>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '22%' }}>العهدة</th>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '14%' }}>جيدة</th>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '14%' }}>غير جيدة</th>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '22%' }}>العهدة</th>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '14%' }}>جيدة</th>
                                <th style={{ border: '1px solid #000', padding: '3px', width: '14%' }}>غير جيدة</th>
                              </tr>
                            </thead>
                            <tbody>
                              <tr>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>الغسالة</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isKitchenGood('الغسالة') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isKitchenGood('الغسالة') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>الثلاجة</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isKitchenGood('الثلاجة') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isKitchenGood('الثلاجة') ? '✓' : ''}</td>
                              </tr>
                              <tr>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>برادة المياه</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isKitchenGood('برادة المياه') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isKitchenGood('برادة المياه') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>الفرن</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isKitchenGood('الفرن') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isKitchenGood('الفرن') ? '✓' : ''}</td>
                              </tr>
                              <tr>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>غلاية المياه</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isKitchenGood('غلاية المياه') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isKitchenGood('غلاية المياه') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px' }}>المايكرويف</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#047857' }}>{isKitchenGood('المايكرويف') ? '✓' : ''}</td>
                                <td style={{ border: '1px solid #000', padding: '3px', fontWeight: 'bold', color: '#dc2626' }}>{!isKitchenGood('المايكرويف') ? '✓' : ''}</td>
                              </tr>
                            </tbody>
                          </table>
                        </div>
                      </>
                    );
                  })()}

                  {/* Declaration Paragraph */}
                  <div style={{ fontSize: '10px', fontWeight: 'bold', lineHeight: '1.45', margin: '6px 0', textAlign: 'justify' }}>
                    أتعهد أنا الطالب الموضح بياناتي أعلاه بأنني قد استلمت الغرفة والمطبخ في مبنى ( <span style={{ textDecoration: 'underline' }}>{buildingDisplay}</span> )، الدور ( <span style={{ textDecoration: 'underline' }}>{getFloorDisplay()}</span> )، الشقة ( <span style={{ textDecoration: 'underline' }}>{aptDisplay}</span> )، وأتعهد بأنني سأكون المسؤول عنها في تنظيفها وترتيبها والمحافظة على محتوياتها والإبلاغ عن أي مشكلة تحدث فيها، إذا وجد - في أي وقت - أن الغرفة ليست نظيفه، أو غير مرتبه، او تلف في العهد المذكورة أعلاه، أو حصل أي تقصير مني، فإن لوحدة الإشراف بالإسكان الجامعي الحق في إخلاء طرفي، وليس لي الحق بالعودة، ويقام علي أي إجراء تتخذه إدارة الإسكان بحقي، وعلى ذلك أوقع.
                    <div style={{ textAlign: 'center', marginTop: '2px' }}>والله ولي التوفيق..</div>
                  </div>

                  {/* Table 5: Signatures */}
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '10.5px' }}>
                    <tbody>
                      <tr>
                        <td style={{ border: '1px solid #000', padding: '5px', fontWeight: 'bold', width: '22%', background: '#f8f9fa' }}>اسم الطالب</td>
                        <td style={{ border: '1px solid #000', padding: '5px', width: '38%', fontWeight: 'bold' }}>{student.full_name}</td>
                        <td style={{ border: '1px solid #000', padding: '5px', fontWeight: 'bold', width: '18%', background: '#f8f9fa' }}>توقيعه</td>
                        <td style={{ border: '1px solid #000', padding: '5px' }}>................................</td>
                      </tr>
                      <tr>
                        <td style={{ border: '1px solid #000', padding: '5px', fontWeight: 'bold', background: '#f8f9fa' }}>مشرف الإسكان</td>
                        <td style={{ border: '1px solid #000', padding: '5px', fontWeight: 'bold' }}>{supervisorName}</td>
                        <td style={{ border: '1px solid #000', padding: '5px', fontWeight: 'bold', background: '#f8f9fa' }}>توقيعه</td>
                        <td style={{ border: '1px solid #000', padding: '5px' }}>................................</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Footer Section */}
            <div style={{ marginTop: '14px', paddingTop: '6px', borderTop: '1px solid #999999', textAlign: 'center' }}>
              <div style={{ fontSize: '11px', fontWeight: 'bold', color: '#111111', marginBottom: '3px' }}>
                تعليمنا يُحقق الرؤية
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '9px', color: '#555555' }}>
                <div>الفاكس: ٠١٧ - ٥٤١٧٦٦٤</div>
                <div>تويتر: @Najran_Univers</div>
                <div>الموقع الإلكتروني: www.nu.edu.sa</div>
              </div>
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default HousingDocumentsModal;
