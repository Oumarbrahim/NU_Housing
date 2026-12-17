import { IShiftItem } from '../types/models';

export interface IGpsZone {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

export interface IDormGpsZones {
  zones: IGpsZone[];
  defaultRadiusMeters: number;
}

export interface IGpsCheckResult {
  isInside: boolean;
  nearestZone: IGpsZone;
  distanceMeters: number;
}

export interface ICurrentPosition {
  latitude: number;
  longitude: number;
  accuracy: number;
}

/**
 * Calculates the distance in meters between two WGS84 coordinates using the Haversine formula.
 */
export function calculateDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371000; // Earth radius in meters
  const toRad = (deg: number): number => (deg * Math.PI) / 180;

  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

/**
 * Evaluates whether the supervisor's coordinates fall inside ANY configured dormitory zone
 * (Male Dorm or Female Dorm at Najran University).
 */
export function verifyPositionInDormZones(
  latitude: number,
  longitude: number,
  dormZones: IDormGpsZones
): IGpsCheckResult {
  let nearestZone = dormZones.zones[0];
  let minDistance = Number.MAX_SAFE_INTEGER;

  for (const zone of dormZones.zones) {
    const dist = calculateDistanceMeters(latitude, longitude, zone.latitude, zone.longitude);
    if (dist < minDistance) {
      minDistance = dist;
      nearestZone = zone;
    }
  }

  return {
    isInside: minDistance <= (nearestZone?.radiusMeters || dormZones.defaultRadiusMeters),
    nearestZone,
    distanceMeters: minDistance
  };
}

/**
 * Promisified browser Geolocation wrapper with high-accuracy GPS enabled.
 */
export function getBrowserPosition(timeoutMs = 15000): Promise<ICurrentPosition> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('المتصفح الحالي لا يدعم خدمة تحديد الموقع الجغرافي (GPS).'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0)
        });
      },
      (err) => {
        switch (err.code) {
          case err.PERMISSION_DENIED:
            reject(new Error('تم رفض صلاحية الوصول للموقع (GPS). يرجى السماح بالوصول من إعدادات المتصفح.'));
            break;
          case err.POSITION_UNAVAILABLE:
            reject(new Error('تعذر الحصول على إشارة الموقع الجغرافي حالياً.'));
            break;
          case err.TIMEOUT:
            reject(new Error('انتهت مهلة تحديد الموقع. تأكد من تفعيل الـ GPS والمحاولة مجدداً.'));
            break;
          default:
            reject(new Error('حدث خطأ غير متوقع أثناء قراءة الموقع الجغرافي.'));
        }
      },
      {
        enableHighAccuracy: true,
        timeout: timeoutMs,
        maximumAge: 0
      }
    );
  });
}

const ARABIC_DAYS = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
const ENGLISH_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

function parseTimeToMinutes(timeStr: string): number | null {
  if (!timeStr) return null;
  const clean = timeStr.trim();
  const match = clean.match(/^(\d{1,2}):(\d{2})/);
  if (!match) return null;
  const h = parseInt(match[1], 10);
  const m = parseInt(match[2], 10);
  if (isNaN(h) || isNaN(m)) return null;
  return h * 60 + m;
}

/**
 * Checks whether the current local date/time matches a supervisor's shift from the Shifts list.
 * Supports Arabic day names, English day names, "يومي" / "Daily", and overnight shifts (e.g. 22:00 - 06:00).
 */
export function isShiftActiveNow(shift: IShiftItem, now: Date = new Date()): boolean {
  const dayIndex = now.getDay();
  const todayAr = ARABIC_DAYS[dayIndex];
  const todayEn = ENGLISH_DAYS[dayIndex];
  const shiftDay = (shift.ShiftDay || '').trim().toLowerCase();

  const dayMatches =
    !shiftDay ||
    shiftDay === 'يومي' ||
    shiftDay === 'يومياً' ||
    shiftDay === 'daily' ||
    shiftDay === 'all' ||
    shiftDay.includes(todayAr) ||
    shiftDay.includes(todayEn) ||
    (shiftDay.includes('الأثنين') && dayIndex === 1);

  if (!dayMatches) return false;

  const startMins = parseTimeToMinutes(shift.StartTime);
  const endMins = parseTimeToMinutes(shift.EndTime);
  if (startMins === null || endMins === null) return true;

  const nowMins = now.getHours() * 60 + now.getMinutes();

  if (endMins >= startMins) {
    return nowMins >= startMins && nowMins <= endMins;
  }
  // Overnight shift (e.g. 22:00 to 06:00)
  return nowMins >= startMins || nowMins <= endMins;
}

export function formatSaudiDateTime(isoString: string): string {
  if (!isoString) return '—';
  try {
    const d = new Date(isoString);
    return d.toLocaleString('ar-SA', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  } catch {
    return isoString;
  }
}
