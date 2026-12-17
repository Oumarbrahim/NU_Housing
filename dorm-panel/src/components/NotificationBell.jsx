import { useState, useEffect, useRef, useCallback } from 'react';
import axios from 'axios';
import { Bell, Check, Clock, Users, User, X, CheckCheck } from 'lucide-react';
import { API_BASE_URL } from '../config';

const NotificationBell = () => {
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState([]);
  const [isOpen, setIsOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const dropdownRef = useRef(null);

  const role = localStorage.getItem('role');
  const isManagerOrSupervisor = ['Dorm_Manager', 'Admin', 'SuperAdmin', 'General_Supervisor', 'Supervisor', 'Technical_Support', 'Team_Leader', 'Supervisor_Team_Leader', 'Team_Member', 'Maintenance_Officer', 'Supervisor_Maintenance', 'Cleanliness_Officer', 'Supervisor_Cleanliness'].includes(role);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    if (!isManagerOrSupervisor) return;
    try {
      const token = localStorage.getItem('token');
      if (!token) return;
      const res = await axios.get(`${API_BASE_URL}/api/notifications/unread-count`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setUnreadCount(res.data.unreadCount || 0);
      }
    } catch {
      // silent polling catch
    }
  }, [isManagerOrSupervisor]);

  const fetchNotifications = async () => {
    if (!isManagerOrSupervisor) return;
    try {
      setLoading(true);
      const token = localStorage.getItem('token');
      const res = await axios.get(`${API_BASE_URL}/api/notifications?limit=30`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.data.success) {
        setNotifications(res.data.data || []);
        setUnreadCount(res.data.unreadCount || 0);
      }
    } catch (err) {
      console.error('Failed to fetch notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  // Poll for unread count every 20 seconds
  useEffect(() => {
    if (!isManagerOrSupervisor) return;
    fetchUnreadCount();
    const interval = setInterval(fetchUnreadCount, 20000);
    return () => clearInterval(interval);
  }, [fetchUnreadCount, isManagerOrSupervisor]);

  const handleToggle = (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const nextState = !isOpen;
    setIsOpen(nextState);
    if (nextState) {
      fetchNotifications();
    }
  };

  const markAsRead = async (id, e) => {
    e?.stopPropagation();
    try {
      const token = localStorage.getItem('token');
      await axios.patch(`${API_BASE_URL}/api/notifications/${id}/read`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications(prev => prev.map(n => n.notification_id === id ? { ...n, is_read: true } : n));
      setUnreadCount(prev => Math.max(0, prev - 1));
    } catch (err) {
      console.error('Failed to mark notification as read:', err);
    }
  };

  const markAllAsRead = async (e) => {
    e?.stopPropagation();
    try {
      const token = localStorage.getItem('token');
      await axios.patch(`${API_BASE_URL}/api/notifications/read-all`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch (err) {
      console.error('Failed to mark all notifications as read:', err);
    }
  };

  if (!isManagerOrSupervisor) return null;

  return (
    <div className="notification-bell-root" ref={dropdownRef}>
      {/* Semi-transparent backdrop on mobile when open */}
      {isOpen && (
        <div
          className="notification-backdrop"
          onClick={() => setIsOpen(false)}
          onTouchEnd={(e) => {
            e.stopPropagation();
            setIsOpen(false);
          }}
          aria-hidden="true"
        />
      )}

      {/* Bell Button */}
      <button
        type="button"
        className={`notification-bell-btn ${unreadCount > 0 ? 'has-unread' : ''}`}
        onClick={handleToggle}
        aria-label="إشعارات النظام"
        aria-expanded={isOpen}
        title="إشعارات الحضور والانصراف"
      >
        <Bell size={20} className={unreadCount > 0 ? 'bell-shake' : ''} />
        {unreadCount > 0 && (
          <span className="notification-badge">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {/* Dropdown Panel */}
      {isOpen && (
        <div className="notification-dropdown fade-in">
          {/* Header */}
          <div className="notification-dropdown-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span style={{ fontWeight: 'bold', fontSize: '0.95rem', color: '#ffffff' }}>إشعارات الحضور والانصراف</span>
              {unreadCount > 0 && (
                <span className="notification-count-tag">
                  {unreadCount} جديد
                </span>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={markAllAsRead}
                  className="notification-mark-all-btn"
                  title="تحديد الكل كمقروء"
                >
                  <CheckCheck size={14} color="#60a5fa" />
                  <span>تحديد الكل</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="notification-close-btn"
                aria-label="إغلاق الإشعارات"
              >
                <X size={18} />
              </button>
            </div>
          </div>

          {/* List of Notifications */}
          <div className="notification-list-body">
            {loading ? (
              <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                <div className="spinner" style={{ margin: '0 auto 0.5rem' }}></div>
                <span style={{ fontSize: '0.85rem' }}>جاري تحميل الإشعارات...</span>
              </div>
            ) : notifications.length === 0 ? (
              <div style={{ padding: '2.5rem 1.2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                <Check size={36} color="#10b981" style={{ margin: '0 auto 0.6rem', opacity: 0.85 }} />
                <div style={{ fontSize: '0.95rem', color: '#e2e8f0', fontWeight: 'bold' }}>لا توجد إشعارات جديدة</div>
                <p style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.35rem', lineHeight: '1.4' }}>
                  عند تسجيل حضور أو انصراف أي موظف أو قائد فريق، ستظهر تفاصيله هنا فوراً.
                </p>
              </div>
            ) : (
              notifications.map((n) => {
                const isCheckIn = n.type === 'attendance_check_in' || n.type === 'team_check_in';
                const isTeam = n.type && n.type.startsWith('team_');
                return (
                  <div
                    key={n.notification_id}
                    onClick={(e) => !n.is_read && markAsRead(n.notification_id, e)}
                    className={`notification-item ${n.is_read ? 'is-read' : 'is-unread'}`}
                  >
                    {/* Status Icon */}
                    <div className={`notification-item-icon ${isCheckIn ? 'checkin-icon' : 'checkout-icon'}`}>
                      {isTeam ? <Users size={18} /> : <User size={18} />}
                    </div>

                    {/* Content */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginBottom: '0.25rem' }}>
                        <span className={`notification-pill ${isCheckIn ? 'checkin-pill' : 'checkout-pill'}`}>
                          {isCheckIn ? '🟢 حضور' : '🔴 انصراف'}
                        </span>
                        <span style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '3px' }}>
                          <Clock size={12} />
                          {n.data?.time || new Date(n.created_at).toLocaleTimeString('ar-SA', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.88rem', fontWeight: n.is_read ? '500' : '700', color: '#f8fafc', lineHeight: '1.3' }}>
                        {n.title}
                      </div>

                      <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '0.25rem', lineHeight: '1.45' }}>
                        {n.message}
                      </div>

                      {n.data?.date && (
                        <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.35rem' }}>
                          التاريخ: {n.data.date} {n.data.operatorName ? `• بواسطة: ${n.data.operatorName}` : ''}
                        </div>
                      )}
                    </div>

                    {!n.is_read && (
                      <span className="unread-dot" />
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default NotificationBell;
