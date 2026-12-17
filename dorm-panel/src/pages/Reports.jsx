import { useState } from 'react';
import axios from 'axios';
import { 
  FileText, 
  FileSpreadsheet, 
  DollarSign, 
  Users, 
  Wrench, 
  ShieldAlert, 
  Box, 
  Droplet, 
  Zap, 
  Wind,
  CheckCircle,
  Sparkles,
  Download
} from 'lucide-react';
import { API_BASE_URL } from '../config';

const Reports = () => {
  const [downloading, setDownloading] = useState(false);
  const [activeDownload, setActiveDownload] = useState(null);

  const handleDownload = async (endpoint, format, filename, category = null) => {
    const downloadKey = `${endpoint}-${category || 'all'}-${format}`;
    try {
      setDownloading(true);
      setActiveDownload(downloadKey);
      const token = localStorage.getItem('token');
      
      let url = `${API_BASE_URL}/api/reports/${endpoint}?format=${format}`;
      if (category) {
        url += `&category=${category}`;
      }
      
      const res = await axios.get(url, {
        headers: { Authorization: `Bearer ${token}` },
        responseType: 'blob'
      });

      const mimeType = format === 'excel' 
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' 
        : 'application/pdf';

      const blob = new Blob([res.data], { type: mimeType });
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.setAttribute('download', `${filename}.${format === 'excel' ? 'xlsx' : 'pdf'}`);
      document.body.appendChild(link);
      link.click();
      
      link.parentNode.removeChild(link);
      window.URL.revokeObjectURL(blobUrl);

    } catch (err) {
      console.error('Download error:', err);
      alert('حدث خطأ أثناء تحميل التقرير. تأكد من صلاحياتك واتصالك بالشبكة.');
    } finally {
      setDownloading(false);
      setActiveDownload(null);
    }
  };

  // Specialized Maintenance Reports (The 3 distinct files requested + Comprehensive)
  const maintenanceReports = [
    {
      id: 'maintenance-plumbing',
      endpoint: 'maintenance',
      category: 'Plumbing',
      title: 'ملف صيانة السباكة',
      subtitle: 'شبكات المياه والصرف الصحي',
      description: 'كشف تفصيلي بجميع بلاغات وأعطال السباكة، تسربات المياه، السخانات، والأدوات الصحية وحالات معالجتها.',
      icon: <Droplet size={28} color="#0d9488" />,
      color: 'rgba(13, 148, 136, 0.15)',
      badgeColor: '#0d9488',
      borderColor: 'rgba(13, 148, 136, 0.3)',
      filename: 'maintenance_plumbing_report'
    },
    {
      id: 'maintenance-electrical',
      endpoint: 'maintenance',
      category: 'Electrical',
      title: 'ملف صيانة الكهرباء',
      subtitle: 'الإنارة وقواطع التغذية',
      description: 'حصر شامل لتذاكر أعطال الكهرباء، الأفياش، لوحات التوزيع، وحدات الإنارة، والتمديدات الكهربائية.',
      icon: <Zap size={28} color="#d97706" />,
      color: 'rgba(217, 119, 6, 0.15)',
      badgeColor: '#d97706',
      borderColor: 'rgba(217, 119, 6, 0.3)',
      filename: 'maintenance_electrical_report'
    },
    {
      id: 'maintenance-ac',
      endpoint: 'maintenance',
      category: 'AC',
      title: 'ملف صيانة التكييف',
      subtitle: 'أجهزة ومكيفات التبريد',
      description: 'تقرير أعطال مكيفات الغرف والشقق، فحص شحنات الفريون، صيانة الفلاتر، وتبريد مباني الإسكان.',
      icon: <Wind size={28} color="#0284c7" />,
      color: 'rgba(2, 132, 199, 0.15)',
      badgeColor: '#0284c7',
      borderColor: 'rgba(2, 132, 199, 0.3)',
      filename: 'maintenance_ac_report'
    },
    {
      id: 'maintenance-all',
      endpoint: 'maintenance',
      category: 'ALL',
      title: 'تقرير الصيانة الشامل',
      subtitle: 'كافة التخصصات والمرافق',
      description: 'تقرير مجمع يضم كافة بلاغات الصيانة (السباكة والكهرباء والتكييف) مع مؤشرات الأداء الإحصائية.',
      icon: <Wrench size={28} color="#8b5cf6" />,
      color: 'rgba(139, 92, 246, 0.15)',
      badgeColor: '#8b5cf6',
      borderColor: 'rgba(139, 92, 246, 0.3)',
      filename: 'maintenance_comprehensive_report'
    }
  ];

  // General Institutional Reports
  const generalReports = [
    {
      id: 'financial',
      endpoint: 'financial',
      title: 'التقرير المالي للإيرادات',
      description: 'إحصائيات إيرادات السكن والمبالغ المحصلة والمتأخرة عن الدفع حسب الفصول الدراسية.',
      icon: <DollarSign size={28} color="#fbbf24" />,
      color: 'rgba(245, 158, 11, 0.15)',
      filename: 'financial_report'
    },
    {
      id: 'students',
      endpoint: 'students',
      title: 'كشف وسجل الطلاب',
      description: 'كشف بأسماء الطلاب المسجلين بالمنظومة، أرقام غرفهم، التخصص، والبيانات الأكاديمية.',
      icon: <Users size={28} color="#60a5fa" />,
      color: 'rgba(59, 130, 246, 0.15)',
      filename: 'students_roster'
    },
    {
      id: 'furniture',
      endpoint: 'furniture',
      title: 'عهدة الأثاث وجرد الغرف',
      description: 'كشف تفصيلي بمحتويات وعهدة الأثاث مقسمة حسب كل غرفة ومبنى، ملخص الجرد، وحالات العهدة.',
      icon: <Box size={28} color="#ec4899" />,
      color: 'rgba(236, 72, 153, 0.15)',
      filename: 'furniture_inventory_report'
    },
    {
      id: 'behavioral',
      endpoint: 'behavioral',
      title: 'المخالفات السلوكية والانضباطية',
      description: 'إحصائيات المخالفات المسلكية المسجلة، تحليل المواقع الأكثر تكراراً، وتصدير المحاضر الرسمية.',
      icon: <ShieldAlert size={28} color="#f87171" />,
      color: 'rgba(239, 68, 68, 0.15)',
      filename: 'disciplinary_report'
    }
  ];

  return (
    <div className="fade-in" style={{ direction: 'rtl', fontFamily: "'Tajawal', sans-serif" }}>
      {/* Top Banner */}
      <div className="topbar" style={{ marginBottom: '1.5rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.3rem' }}>
            <h1 style={{ margin: 0, fontSize: '1.8rem' }}>التقارير وسجلات النظام</h1>
            <span style={{ 
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)', 
              color: '#ffffff', 
              padding: '3px 10px', 
              borderRadius: '20px', 
              fontSize: '0.75rem', 
              fontWeight: 'bold',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px'
            }}>
              <Sparkles size={12} /> خط تجوال العصري
            </span>
          </div>
          <p style={{ color: 'var(--text-secondary)', margin: 0 }}>
            تصدير وتحميل التقارير الرسمية للإسكان الطلابي بصيغتي PDF و Excel مع تصميم حديث وخط تجوال العصري
          </p>
        </div>
      </div>

      {/* SECTION 1: Specialized Maintenance Reports */}
      <div style={{ marginBottom: '2.5rem' }}>
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'space-between',
          marginBottom: '1.2rem',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: '0.8rem'
        }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.3rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Wrench size={22} color="#34d399" />
              تقارير الصيانة المتخصصة (الملفات الثلاثة)
            </h2>
            <p style={{ margin: '0.3rem 0 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              ملفات مستقلة لكل تخصص صيانة معتمدة لفرق الصيانة الميدانية والفنيين
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.2rem' }}>
          {maintenanceReports.map((report, idx) => (
            <div 
              key={report.id} 
              className="glass-card slide-up" 
              style={{ 
                padding: '1.5rem', 
                borderRadius: '16px', 
                display: 'flex', 
                flexDirection: 'column', 
                animationDelay: `${0.08 * (idx + 1)}s`,
                border: `1px solid ${report.borderColor || 'var(--border-color)'}`,
                position: 'relative',
                overflow: 'hidden'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                  <div style={{ padding: '0.8rem', borderRadius: '12px', background: report.color }}>
                    {report.icon}
                  </div>
                  <div>
                    <h3 style={{ margin: 0, fontSize: '1.15rem', color: 'var(--text-primary)' }}>{report.title}</h3>
                    {report.subtitle && (
                      <span style={{ fontSize: '0.78rem', color: report.badgeColor, fontWeight: 'bold' }}>
                        {report.subtitle}
                      </span>
                    )}
                  </div>
                </div>
              </div>
              
              <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', flex: 1, lineHeight: '1.6', fontSize: '0.88rem' }}>
                {report.description}
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', marginTop: 'auto' }}>
                <button 
                  className="btn"
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    gap: '0.4rem', 
                    background: 'rgba(225, 29, 72, 0.12)', 
                    color: '#f43f5e', 
                    border: '1px solid rgba(225, 29, 72, 0.3)',
                    borderRadius: '8px',
                    padding: '0.6rem 0.8rem',
                    fontSize: '0.85rem',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  onClick={() => handleDownload(report.endpoint, 'pdf', report.filename, report.category)}
                  disabled={downloading}
                >
                  <FileText size={16} />
                  تحميل PDF
                </button>

                <button 
                  className="btn"
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    gap: '0.4rem', 
                    background: 'rgba(16, 124, 65, 0.12)', 
                    color: '#107c41', 
                    border: '1px solid rgba(16, 124, 65, 0.3)',
                    borderRadius: '8px',
                    padding: '0.6rem 0.8rem',
                    fontSize: '0.85rem',
                    fontWeight: 'bold',
                    cursor: 'pointer',
                    transition: 'all 0.2s'
                  }}
                  onClick={() => handleDownload(report.endpoint, 'excel', report.filename, report.category)}
                  disabled={downloading}
                >
                  <FileSpreadsheet size={16} />
                  تحميل Excel
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* SECTION 2: General Institutional Reports */}
      <div>
        <div style={{ 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'space-between',
          marginBottom: '1.2rem',
          borderBottom: '1px solid var(--border-color)',
          paddingBottom: '0.8rem'
        }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.3rem', color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <FileSpreadsheet size={22} color="#60a5fa" />
              التقارير الإدارية والأكاديمية
            </h2>
            <p style={{ margin: '0.3rem 0 0 0', fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
              تقارير كشوفات الطلاب، السجلات المالية، المخالفات، والأثاث
            </p>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.2rem' }}>
          {generalReports.map((report, idx) => (
            <div 
              key={report.id} 
              className="glass-card slide-up" 
              style={{ 
                padding: '1.5rem', 
                borderRadius: '16px', 
                display: 'flex', 
                flexDirection: 'column', 
                animationDelay: `${0.08 * (idx + 1)}s` 
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem', marginBottom: '1rem' }}>
                <div style={{ padding: '0.8rem', borderRadius: '12px', background: report.color }}>
                  {report.icon}
                </div>
                <h3 style={{ margin: 0, fontSize: '1.15rem' }}>{report.title}</h3>
              </div>
              
              <p style={{ color: 'var(--text-secondary)', marginBottom: '1.5rem', flex: 1, lineHeight: '1.6', fontSize: '0.88rem' }}>
                {report.description}
              </p>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.6rem', marginTop: 'auto' }}>
                <button 
                  className="btn"
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    gap: '0.4rem', 
                    background: 'rgba(225, 29, 72, 0.12)', 
                    color: '#f43f5e', 
                    border: '1px solid rgba(225, 29, 72, 0.3)',
                    borderRadius: '8px',
                    padding: '0.6rem 0.8rem',
                    fontSize: '0.85rem',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                  onClick={() => handleDownload(report.endpoint, 'pdf', report.filename)}
                  disabled={downloading}
                >
                  <FileText size={16} />
                  تحميل PDF
                </button>

                <button 
                  className="btn"
                  style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    justifyContent: 'center', 
                    gap: '0.4rem', 
                    background: 'rgba(16, 124, 65, 0.12)', 
                    color: '#107c41', 
                    border: '1px solid rgba(16, 124, 65, 0.3)',
                    borderRadius: '8px',
                    padding: '0.6rem 0.8rem',
                    fontSize: '0.85rem',
                    fontWeight: 'bold',
                    cursor: 'pointer'
                  }}
                  onClick={() => handleDownload(report.endpoint, 'excel', report.filename)}
                  disabled={downloading}
                >
                  <FileSpreadsheet size={16} />
                  تحميل Excel
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
      
      {downloading && (
        <div style={{ 
          marginTop: '2.5rem', 
          textAlign: 'center', 
          color: 'var(--text-primary)', 
          display: 'flex', 
          alignItems: 'center', 
          justifyContent: 'center', 
          gap: '0.8rem',
          padding: '1rem',
          background: 'rgba(30, 41, 59, 0.5)',
          borderRadius: '12px',
          border: '1px solid var(--border-color)'
        }}>
          <div className="spinner" style={{ width: '22px', height: '22px' }}></div>
          <span>جاري تجهيز المستند وتحميل الملف بالخط العصري... يرجى الانتظار</span>
        </div>
      )}
    </div>
  );
};

export default Reports;
