import { AppNotification, IncidentRecord, AuthUser } from '../types';
import { isPolicyIncident, isWorkViolation, isRecognitionIncident, getIncidentDisplayCode } from '../utils/calculator';

const NOTIFICATIONS_STORAGE_KEY = 'ncttx_notifications_v1';
const DISMISSED_NOTIF_IDS_KEY = 'ncttx_dismissed_notif_ids_v1';

export function getDismissedNotificationIds(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_NOTIF_IDS_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr);
    }
  } catch (e) {}
  return new Set();
}

export function addDismissedNotificationIds(ids: string[]) {
  try {
    const existing = getDismissedNotificationIds();
    ids.forEach(id => { if (id) existing.add(id); });
    const list = Array.from(existing).slice(-300);
    localStorage.setItem(DISMISSED_NOTIF_IDS_KEY, JSON.stringify(list));
  } catch (e) {}
}

/**
 * Play a gentle harmonic chime using Web Audio API
 */
export function playNotificationSound() {
  try {
    const AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioContext) return;
    const ctx = new AudioContext();
    
    // Note 1 (E5 - 659.25Hz)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, ctx.currentTime);
    gain1.gain.setValueAtTime(0.12, ctx.currentTime);
    gain1.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(ctx.currentTime);
    osc1.stop(ctx.currentTime + 0.35);

    // Note 2 (A5 - 880Hz)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, ctx.currentTime + 0.1);
    gain2.gain.setValueAtTime(0.15, ctx.currentTime + 0.1);
    gain2.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.55);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(ctx.currentTime + 0.1);
    osc2.stop(ctx.currentTime + 0.55);
  } catch (e) {
    // AudioContext blocked or not supported
  }
}

/**
 * Request permission for Web Browser Native Notifications
 */
export async function requestBrowserNotificationPermission(): Promise<boolean> {
  if (!('Notification' in window)) {
    return false;
  }
  if (Notification.permission === 'granted') {
    return true;
  }
  if (Notification.permission !== 'denied') {
    const permission = await Notification.requestPermission();
    return permission === 'granted';
  }
  return false;
}

/**
 * Check if Browser Notifications are supported and granted
 */
export function isBrowserNotificationGranted(): boolean {
  if (!('Notification' in window)) return false;
  return Notification.permission === 'granted';
}

/**
 * Send a Browser / Mobile Native Notification (Supports ServiceWorker for Android & iOS PWA)
 */
export function triggerBrowserNotification(title: string, body: string, data?: any) {
  if (!('Notification' in window)) return;
  if (Notification.permission === 'granted') {
    try {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.ready.then((reg) => {
          reg.showNotification(title, {
            body,
            icon: './icon-192.png?v=2',
            badge: './favicon.png?v=2',
            vibrate: [200, 100, 200],
            data,
          } as any);
        }).catch(() => {
          new Notification(title, {
            body,
            icon: './icon-192.png?v=2',
            badge: './favicon.png?v=2',
            data,
          });
        });
      } else {
        new Notification(title, {
          body,
          icon: './icon-192.png?v=2',
          badge: './favicon.png?v=2',
          data,
        });
      }
    } catch (e) {
      console.warn('Native notification failed:', e);
    }
  }
}

/**
 * Get saved notifications from LocalStorage
 */
export function getSavedNotifications(): AppNotification[] {
  try {
    const raw = localStorage.getItem(NOTIFICATIONS_STORAGE_KEY);
    if (raw) {
      const list = JSON.parse(raw);
      if (Array.isArray(list)) return list;
    }
  } catch (e) {}
  return [];
}

/**
 * Save notifications to LocalStorage
 */
export function persistNotifications(list: AppNotification[]) {
  try {
    localStorage.setItem(NOTIFICATIONS_STORAGE_KEY, JSON.stringify(list.slice(0, 50)));
  } catch (e) {}
}

/**
 * Generate Notification from an Incident Record
 */
export function buildIncidentNotification(
  incident: IncidentRecord,
  isSelfRecipient: boolean = true
): AppNotification {
  const isPolicy = isPolicyIncident(incident);
  const isWorkVio = isWorkViolation(incident);
  const code = getIncidentDisplayCode(incident);
  const codeBadge = code ? `[${code}] ` : '';
  
  let type: AppNotification['type'] = isPolicy ? 'noi_quy' : (isWorkVio ? 'vi_pham' : 'khen_thuong');
  let title = '';
  let body = '';

  if (isPolicy) {
    const penalty = incident.policyPenaltyPoints || 10;
    title = isSelfRecipient 
      ? `📖 Bạn bị trừ -${penalty}đ quỹ nội quy`
      : `📖 Vi phạm nội quy (-${penalty}đ): ${incident.targetName}`;
    body = `${codeBadge}[${incident.reporterName}] đã lập biên bản vi phạm quy định: "${incident.title}". Mức trừ: -${penalty}đ quỹ chấp hành nội quy.`;
  } else if (isWorkVio) {
    const impact = incident.impactPoints || 0;
    title = isSelfRecipient
      ? `⚠️ Bạn bị trừ ${impact}đ tiêu chuẩn công việc`
      : `⚠️ Vi phạm công việc (${impact}đ): ${incident.targetName}`;
    body = `${codeBadge}[${incident.reporterName}] đã gửi biên bản vi phạm: "${incident.title}". Mức tác động: ${impact}đ (Thang 5.0).`;
  } else {
    const impact = incident.impactPoints || 0;
    title = isSelfRecipient
      ? `🌟 Bạn được cộng +${impact}đ khen thưởng!`
      : `🌟 Khen thưởng (+${impact}đ): ${incident.targetName}`;
    body = `${codeBadge}[${incident.reporterName}] đã khen thưởng: "${incident.title}". Mức tác động: +${impact}đ (Thang 5.0).`;
  }

  return {
    id: isSelfRecipient
      ? `NOTIF-TARGET-${incident.id}-${incident.targetId}`
      : `NOTIF-ADMIN-${incident.id}`,
    recipientId: isSelfRecipient ? incident.targetId : 'ADMIN',
    title,
    body,
    type,
    incidentId: incident.id,
    impactPoints: isPolicy ? -(incident.policyPenaltyPoints || 10) : incident.impactPoints,
    createdAt: incident.createdAt || new Date().toISOString(),
    isRead: false,
    senderName: incident.reporterName,
    reporterId: incident.reporterId,
  };
}

/**
 * Tạo thông báo xác nhận cho NGƯỜI LẬP PHIẾU khi phiếu đã được ghi nhận thành công vào Trường dữ liệu
 */
export function buildReporterConfirmationNotification(
  incident: IncidentRecord
): AppNotification {
  const isPolicy = isPolicyIncident(incident);
  const isWorkVio = isWorkViolation(incident);
  const code = getIncidentDisplayCode(incident);
  const codeBadge = code ? `[${code}] ` : '';

  let type: AppNotification['type'] = isPolicy ? 'noi_quy' : (isWorkVio ? 'vi_pham' : 'khen_thuong');
  let title = '';
  let body = '';

  if (isPolicy) {
    const penalty = incident.policyPenaltyPoints || 10;
    title = `✅ Đã lưu biên bản nội quy (-${penalty}đ)`;
    body = `${codeBadge}Phiếu đã được ghi nhận thành công vào trường dữ liệu cho [${incident.targetName}]: "${incident.title}" (-${penalty}đ quỹ chấp hành).`;
  } else if (isWorkVio) {
    const impact = incident.impactPoints || 0;
    title = `✅ Đã lưu phiếu vi phạm (${impact}đ)`;
    body = `${codeBadge}Phiếu đã được ghi nhận thành công vào trường dữ liệu cho [${incident.targetName}]: "${incident.title}" (${impact}đ thang 5.0).`;
  } else {
    const impact = incident.impactPoints || 0;
    title = `✅ Đã lưu phiếu khen thưởng (+${impact}đ)`;
    body = `${codeBadge}Phiếu đã được ghi nhận thành công vào trường dữ liệu cho [${incident.targetName}]: "${incident.title}" (+${impact}đ thang 5.0).`;
  }

  return {
    id: `NOTIF-REPORTER-${incident.id}-${incident.reporterId}`,
    recipientId: incident.reporterId,
    title,
    body,
    type,
    incidentId: incident.id,
    impactPoints: isPolicy ? -(incident.policyPenaltyPoints || 10) : incident.impactPoints,
    createdAt: incident.createdAt || new Date().toISOString(),
    isRead: false,
    senderName: 'Trường dữ liệu',
    reporterId: incident.reporterId,
  };
}

/**
 * Phân loại nguyên nhân lỗi khi lưu phiếu / ảnh minh chứng lên Cloud Firestore thành thông điệp dễ hiểu
 */
export function classifyCloudErrorReason(err: any): string {
  const raw = (err?.message || (typeof err === 'string' ? err : '') || '').trim();
  const lower = raw.toLowerCase();

  if (
    lower.includes('exceeds maximum allowed size') ||
    lower.includes('1048576') ||
    lower.includes('1,048,576') ||
    lower.includes('too large') ||
    lower.includes('payload') ||
    lower.includes('quota') ||
    lower.includes('resource-exhausted') ||
    lower.includes('storage')
  ) {
    return 'Không đủ dung lượng lưu trữ hoặc vượt giới hạn kích thước trên Firebase Cloud';
  }
  if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
    return 'Thiếu quyền ghi dữ liệu trên Firebase Rules';
  }
  if (
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('unavailable') ||
    lower.includes('failed to fetch') ||
    lower.includes('timeout')
  ) {
    return 'Mất kết nối mạng hoặc máy chủ Cloud tạm thời không phản hồi';
  }

  return raw || 'Lỗi đồng bộ dữ liệu lên Cloud không xác định';
}

/**
 * Thông báo lỗi lưu phiếu gửi cho NGƯỜI LẬP / NGƯỜI CHỤP
 */
export function buildSaveErrorNotificationForReporter(
  incident: Pick<IncidentRecord, 'id' | 'ticketCode' | 'reporterId' | 'reporterName' | 'targetName' | 'title'>,
  errorReason: string
): AppNotification {
  const code = incident.ticketCode || incident.id;
  return {
    id: `NOTIF-ERR-REPORTER-${code}-${Date.now()}`,
    recipientId: incident.reporterId || 'ALL',
    title: '🚨 Lỗi cập nhật phiếu — Chưa lưu lên hệ thống!',
    body: `[${code}] Phiếu lập cho [${incident.targetName}] CHƯA được lưu lên hệ thống. Lý do: ${errorReason}. Đã tự động báo lỗi về Admin — vui lòng giữ ảnh/nội dung và lập lại sau khi khắc phục.`,
    type: 'system',
    incidentId: incident.id,
    createdAt: new Date().toISOString(),
    isRead: false,
    senderName: 'Hệ thống cảnh báo',
    reporterId: incident.reporterId,
  };
}

/**
 * Thông báo lỗi lưu phiếu gửi khẩn cho ADMIN / CO-ADMIN
 */
export function buildSaveErrorNotificationForAdmin(
  incident: Pick<IncidentRecord, 'id' | 'ticketCode' | 'reporterId' | 'reporterName' | 'targetName' | 'title'>,
  errorReason: string
): AppNotification {
  const code = incident.ticketCode || incident.id;
  return {
    id: `NOTIF-ERR-ADMIN-${code}-${Date.now()}`,
    recipientId: 'ADMIN',
    title: '🚨 CẢNH BÁO ADMIN: Phiếu lỗi không lưu được lên Cloud!',
    body: `[${code}] Người lập: ${incident.reporterName} (${incident.reporterId}) → Đối tượng: ${incident.targetName}. Nguyên nhân: ${errorReason}. Vui lòng kiểm tra dung lượng / kết nối Firebase!`,
    type: 'system',
    incidentId: incident.id,
    createdAt: new Date().toISOString(),
    isRead: false,
    senderName: 'Hệ thống cảnh báo',
    reporterId: incident.reporterId,
  };
}
