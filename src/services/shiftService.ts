import { read, utils, WorkBook } from 'xlsx';
import { Staff, SpeechType } from '../types';
import { initialShifts, initialSheetStaffList } from '../data/initialShifts';

export const DEFAULT_SHIFT_SHEET_URL = 'https://docs.google.com/spreadsheets/d/1Mae0rgz6ozO5_PdnJgdsWPRUjw6ddxeHnJp23IcKUUQ/edit';
export const VERCEL_SHIFT_PROXY_BASE = 'https://ncttx-staffpoint.vercel.app/api/shifts';

export interface ShiftMember {
  id: string; // Mã NV (TTX009, TTX010...)
  name: string;
  role?: string;
  inTime?: string;
  outTime?: string;
  ot?: string;
  isSelected?: boolean;
  isManualAdded?: boolean; // Đánh dấu nhân sự do người đánh giá thêm tay (không ghi đè Google Sheet)
}

export interface ShiftGroup {
  date: string; // YYYY-MM-DD
  dayOfWeek: string; // Thứ
  location: string; // Điểm bán
  department: string; // Bộ phận (Pha chế, Bếp Bánh, Thương mại & Dịch vụ...)
  shiftName: string; // 06:30-14:30, 14:00-22:00...
  members: ShiftMember[];
}

export interface SheetStaffRecord {
  id: string;
  name: string;
  department: string;
  status: string; // 'Chính thức' | 'Thử việc'
  isWorking: boolean;
  role: string;
  location: string;
}

export interface ParsedShiftData {
  shifts: ShiftGroup[];
  staffList: SheetStaffRecord[];
  lastUpdated: string;
  sheetCount: number;
}

// Convert Google Sheet URL to Export XLSX URL
export function getExportUrl(sheetUrl: string): string {
  const match = sheetUrl.match(/\/d\/([a-zA-Z0-9-_]+)/);
  if (match && match[1]) {
    return `https://docs.google.com/spreadsheets/d/${match[1]}/export?format=xlsx`;
  }
  return sheetUrl;
}

// Format Date object to YYYY-MM-DD
export function formatDateKey(raw: any): string {
  if (!raw) return '';
  if (raw instanceof Date) {
    // Round up by 60 seconds to resolve Google Sheets 23:59:56 timezone offset
    const d = new Date(raw.getTime() + 60 * 1000);
    const y = d.getFullYear();
    const m = (d.getMonth() + 1).toString().padStart(2, '0');
    const day = d.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
  const str = String(raw).trim().split(' ')[0];
  if (str.includes('/')) {
    const parts = str.split('/');
    if (parts.length === 3) {
      const d = parts[0].padStart(2, '0');
      const m = parts[1].padStart(2, '0');
      const y = parts[2].length === 2 ? `20${parts[2]}` : parts[2];
      return `${y}-${m}-${d}`;
    }
  }
  return str;
}

/**
 * Fetch and Parse the Google Sheet Workbook
 */
export async function fetchAndParseShiftWorkbook(sheetUrl: string = DEFAULT_SHIFT_SHEET_URL): Promise<ParsedShiftData> {
  const exportUrl = getExportUrl(sheetUrl);
  let arrayBuffer: ArrayBuffer | null = null;

  // 1. Ưu tiên gọi Serverless Proxy nội bộ trên Vercel (/api/shifts) — không bị chặn CORS, luôn lấy dữ liệu mới nhất mọi tab tháng
  const isOnVercel = typeof window !== 'undefined' && window.location.hostname.includes('vercel.app');
  const proxyCandidates = [
    ...(isOnVercel ? [`/api/shifts?url=${encodeURIComponent(sheetUrl)}&_t=${Date.now()}`] : []),
    `${VERCEL_SHIFT_PROXY_BASE}?url=${encodeURIComponent(sheetUrl)}&_t=${Date.now()}`,
  ];

  for (const apiUrl of proxyCandidates) {
    try {
      const response = await fetch(apiUrl, { cache: 'no-store' });
      if (response.ok) {
        const ct = (response.headers.get('content-type') || '').toLowerCase();
        // Đảm bảo không phải HTML fallback trang chủ
        if (!ct.includes('text/html')) {
          const buf = await response.arrayBuffer();
          if (buf && buf.byteLength > 1000) {
            arrayBuffer = buf;
            break;
          }
        }
      }
    } catch (err) {
      console.warn(`Vercel shift proxy failed (${apiUrl}):`, err);
    }
  }

  // 2. Dự phòng: gọi trực tiếp Google Sheet
  if (!arrayBuffer) {
    try {
      const response = await fetch(exportUrl, {
        headers: {
          'Cache-Control': 'no-cache',
        },
      });
      if (response.ok) {
        arrayBuffer = await response.arrayBuffer();
      }
    } catch (err) {
      console.warn('Direct Google Sheet fetch failed (likely browser CORS), trying CORS proxies...', err);
    }
  }

  // 3. Dự phòng cuối cùng: public CORS proxies
  if (!arrayBuffer) {
    const proxies = [
      `https://api.allorigins.win/raw?url=${encodeURIComponent(exportUrl)}`,
      `https://corsproxy.io/?url=${encodeURIComponent(exportUrl)}`,
    ];
    for (const pUrl of proxies) {
      try {
        const pRes = await fetch(pUrl);
        if (pRes.ok) {
          arrayBuffer = await pRes.arrayBuffer();
          break;
        }
      } catch (pe) {
        console.warn(`Proxy ${pUrl} failed:`, pe);
      }
    }
  }

  // 3. Fallback to pre-bundled initial shifts if all network fetches fail
  if (!arrayBuffer) {
    console.info('Using pre-bundled initial shift data.');
    return {
      shifts: initialShifts,
      staffList: initialSheetStaffList,
      lastUpdated: new Date().toISOString(),
      sheetCount: 10,
    };
  }

  const wb: WorkBook = read(arrayBuffer, { type: 'array', cellDates: true });

  const shiftsMap: Record<string, ShiftGroup> = {};
  const sheetStaffList: SheetStaffRecord[] = [];

  // 1. PARSE SHEET: "Nhân sự điểm bán"
  const nsSheetName = wb.SheetNames.find(n => n.toLowerCase().includes('nhân sự') || n.toLowerCase().includes('nhan su'));
  if (nsSheetName && wb.Sheets[nsSheetName]) {
    const ws = wb.Sheets[nsSheetName];
    const rows: any[][] = utils.sheet_to_json(ws, { header: 1, defval: '' });
    
    // Header is usually at row 4 (index 3)
    for (let r = 4; r < rows.length; r++) {
      const row = rows[r];
      if (!row || !row[0]) continue;
      const id = String(row[0]).trim();
      const name = String(row[1] || '').trim();
      if (!id || id === 'None' || id.toLowerCase().includes('mã nv')) continue;

      const dept = String(row[2] || 'Thương mại & Dịch vụ').trim();
      const status = String(row[3] || 'Chính thức').trim();
      const isWorking = String(row[6] || '').trim().toLowerCase() === 'có';

      sheetStaffList.push({
        id,
        name,
        department: dept,
        status: status.includes('Thử việc') ? 'Thử việc' : 'Chính thức',
        isWorking,
        role: dept.includes('Pha chế') ? 'Nhân viên Pha chế' : dept.includes('Bếp') ? 'Nhân viên Bếp Bánh' : dept.includes('Phục vụ') ? 'Nhân viên Phục vụ' : 'Nhân viên Thương mại & Dịch vụ',
        location: 'Cửa hàng số 9 Triệu Việt Vương',
      });
    }
  }

  // 2. PARSE MONTHLY SHIFT SHEETS
  for (const sname of wb.SheetNames) {
    if (sname.toLowerCase().includes('hướng dẫn') || sname.toLowerCase().includes('nhân sự') || sname.toLowerCase().includes('ca làm việc') || sname.toLowerCase().includes('phiếu ký')) {
      continue;
    }

    const ws = wb.Sheets[sname];
    if (!ws) continue;
    const rows: any[][] = utils.sheet_to_json(ws, { header: 1, defval: '' });
    if (rows.length < 5) continue;

    // Detect Department and Location from Title (Cell A1)
    // Title format: "TTX - ĐĂNG KÝ CA - Cửa hàng số 9 Triệu Việt Vương - [Bộ Phận] - [YYYY-MM]"
    const titleCell = String(rows[0]?.[0] || '');
    let location = 'Cửa hàng số 9 Triệu Việt Vương';
    let dept = sname;
    if (titleCell.includes(' - ')) {
      const parts = titleCell.split(' - ').map(p => p.trim());
      if (parts.length >= 4) {
        location = parts[2] || location;
        dept = parts[3] || sname;
      } else if (parts.length === 3) {
        location = parts[1] || location;
        dept = parts[2] || sname;
      }
    }

    // Normalize department names (Pha chế, Thương mại & Dịch vụ, Phục vụ, Bếp Bánh)
    const deptUpper = (dept + ' ' + sname + ' ' + titleCell).toUpperCase();
    if (deptUpper.includes('PHA CHẾ') || deptUpper.includes('BARISTA')) {
      dept = 'Pha chế';
    } else if (deptUpper.includes('BẾP BÁNH') || deptUpper.includes('BẾP') || deptUpper.includes('BAKERY')) {
      dept = 'Bếp Bánh';
    } else if (deptUpper.includes('PHỤC VỤ') || deptUpper.includes('SERVICE')) {
      dept = 'Phục vụ';
    } else if (deptUpper.includes('THƯƠNG MẠI') || deptUpper.includes('OFFLINE') || deptUpper.includes('DỊCH VỤ') || sname.toLowerCase().includes('trang tính')) {
      dept = 'Thương mại & Dịch vụ';
    }

    // Row 3 (index 2) contains Staff IDs, Row 4 (index 3) contains Staff Names
    const staffCols: Record<number, { id: string; name: string }> = {};
    const row3 = rows[2] || [];
    const row4 = rows[3] || [];

    for (let c = 3; c < row3.length; c += 4) {
      const id = String(row3[c] || '').trim();
      const name = String(row4[c] || '').split('\n')[0].trim();
      if (id && id !== 'None' && !id.toLowerCase().includes('mã nv')) {
        staffCols[c] = { id, name };
      }
    }

    // Rows 4 onwards (index 4) contain daily shifts starting from Day 1 of the month
    for (let r = 4; r < rows.length; r++) {
      const row = rows[r];
      if (!row || !row[0]) continue;
      const dateKey = formatDateKey(row[0]);
      if (!dateKey || dateKey.length < 8) continue;
      const dayOfWeek = String(row[1] || '').trim();

      for (const [colIdxStr, staff] of Object.entries(staffCols)) {
        const c = parseInt(colIdxStr, 10);
        const shiftVal = String(row[c] || '').trim();
        const inVal = String(row[c + 1] || '').trim();
        const outVal = String(row[c + 2] || '').trim();
        const otVal = String(row[c + 3] || '').trim();

        // Skip non-working statuses
        if (
          !shiftVal ||
          shiftVal === 'None' ||
          shiftVal.includes('Nghỉ tuần') ||
          shiftVal.includes('Nghỉ phép') ||
          shiftVal.includes('Phép năm') ||
          shiftVal.includes('Nghỉ không lương') ||
          shiftVal.includes('Nghỉ ốm') ||
          shiftVal.includes('Nghỉ lễ')
        ) {
          continue;
        }

        const groupKey = `${dateKey}_${dept}_${shiftVal}`;
        if (!shiftsMap[groupKey]) {
          shiftsMap[groupKey] = {
            date: dateKey,
            dayOfWeek,
            location,
            department: dept,
            shiftName: shiftVal,
            members: [],
          };
        }

        // Add member if not already in list
        if (!shiftsMap[groupKey].members.some(m => m.id === staff.id)) {
          shiftsMap[groupKey].members.push({
            id: staff.id,
            name: staff.name,
            inTime: inVal,
            outTime: outVal,
            ot: otVal,
            isSelected: true,
          });
        }
      }
    }
  }

  const result: ParsedShiftData = {
    shifts: Object.values(shiftsMap),
    staffList: sheetStaffList,
    lastUpdated: new Date().toISOString(),
    sheetCount: wb.SheetNames.length,
  };

  // Cache to localStorage
  try {
    localStorage.setItem('ncttx_shift_cache_v2', JSON.stringify(result));
    localStorage.setItem('ncttx_shift_cache_time', Date.now().toString());
  } catch (e) {
    console.warn('Cannot cache shift data to localStorage', e);
  }

  return result;
}

/**
 * Get Cached Shift Data from LocalStorage
 */
export function getCachedShiftData(): ParsedShiftData {
  try {
    const raw = localStorage.getItem('ncttx_shift_cache_v2');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.shifts) && parsed.shifts.length > 0) {
        return parsed;
      }
    }
  } catch (e) {}

  return {
    shifts: initialShifts,
    staffList: initialSheetStaffList,
    lastUpdated: new Date().toISOString(),
    sheetCount: 10,
  };
}

/**
 * Convert SheetStaffRecord to full Staff object
 */
export function convertSheetStaffToStaff(rec: SheetStaffRecord): Staff {
  const isDeaf = ['TTX009', 'TTX010', 'TTX011', 'TTX012', 'TTX013', 'TTX014', 'TV14'].includes(rec.id);
  const isChuyenVien = rec.id === 'TTX031';
  
  return {
    id: rec.id,
    name: rec.name,
    role: isChuyenVien ? 'Chuyên viên Thương mại & Dịch vụ' : rec.role,
    positionCategory: isChuyenVien ? 'Commercial & Services Specialist' : 'Commercial & Services Executive',
    department: rec.department.includes('Pha chế') ? 'Pha chế' : rec.department.includes('Bếp') ? 'Bếp Bánh' : 'Thương mại & Dịch vụ',
    line: rec.department.includes('Pha chế') ? 'Pha chế' : rec.department.includes('Bếp') ? 'Pha chế' : 'Thương mại & Dịch vụ',
    speechCapability: isDeaf ? 'Người điếc/ khiếm thính' : 'Người nói',
    location: rec.location || 'Cửa hàng số 9 Triệu Việt Vương',
    status: rec.status || 'Chính thức',
    evaluationCount: 0,
    generalScore: 4.0,
    techScore: 4.0,
    totalScore: 4.0,
    salaryTier: isChuyenVien ? 3 : 1,
    jobLevel: isChuyenVien ? 'Chuyên viên' : rec.status === 'Thử việc' ? 'Tập sự' : 'Nhân viên',
    policyScore: 100,
  };
}

/**
 * Phân tích khung giờ bắt đầu & kết thúc (tính theo phút từ 00:00) từ tên ca làm việc
 * Hỗ trợ các định dạng: "06:30-14:30", "14:00 - 22:00", "7h30-15h30", "Ca sáng", "Ca chiều", "Ca tối"
 */
export function parseShiftTimeRange(shiftName: string): { startMinutes: number; endMinutes: number } | null {
  if (!shiftName) return null;
  const cleaned = shiftName.trim();

  // Khớp định dạng HH:MM-HH:MM hoặc HHhMM-HHhMM
  const match = cleaned.match(/(\d{1,2})\s*[:hH]\s*(\d{2})\s*[-–—~]\s*(\d{1,2})\s*[:hH]\s*(\d{2})/);
  if (match) {
    const startH = parseInt(match[1], 10);
    const startM = parseInt(match[2], 10);
    const endH = parseInt(match[3], 10);
    const endM = parseInt(match[4], 10);
    if (startH >= 0 && startH <= 24 && endH >= 0 && endH <= 24) {
      const startMinutes = startH * 60 + startM;
      let endMinutes = endH * 60 + endM;
      if (endMinutes <= startMinutes) {
        endMinutes += 24 * 60; // Ca qua đêm
      }
      return { startMinutes, endMinutes };
    }
  }

  // Fallback theo tên ca chữ nếu không ghi rõ giờ
  const lower = cleaned.toLowerCase();
  if (lower.includes('sáng')) return { startMinutes: 6 * 60, endMinutes: 14 * 60 };
  if (lower.includes('trưa')) return { startMinutes: 10 * 60, endMinutes: 18 * 60 };
  if (lower.includes('chiều')) return { startMinutes: 14 * 60, endMinutes: 22 * 60 };
  if (lower.includes('tối')) return { startMinutes: 17 * 60, endMinutes: 23 * 60 };

  return null;
}

/**
 * Kiểm tra ca làm việc có đang diễn ra tại thời điểm hiện tại (now) hay không
 */
export function isShiftActiveAtTime(shiftName: string, now: Date = new Date()): boolean {
  const range = parseShiftTimeRange(shiftName);
  if (!range) return false;
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  if (range.endMinutes > 24 * 60) {
    // Ca qua đêm: kiểm tra khung buổi tối hoặc rạng sáng hôm sau
    return nowMinutes >= range.startMinutes || (nowMinutes + 24 * 60) <= range.endMinutes;
  }
  return nowMinutes >= range.startMinutes && nowMinutes <= range.endMinutes;
}

/**
 * Đọc mốc giờ (tính bằng phút từ 00:00) từ ô Vào/Kết trên Google Sheet
 * Hỗ trợ chuỗi "08:00", "22:00", hoặc chuỗi Date do xlsx parse: "Sat Dec 30 1899 22:00:00 GMT+0642..."
 */
export function parseClockMinutes(raw?: string): number | null {
  if (!raw) return null;
  const s = String(raw).trim();
  if (!s) return null;

  // 1. Định dạng trực tiếp HH:MM hoặc HHhMM
  const direct = s.match(/^(\d{1,2})\s*[:hH]\s*(\d{2})/);
  if (direct) {
    const h = parseInt(direct[1], 10);
    const m = parseInt(direct[2], 10);
    if (h >= 0 && h <= 24 && m >= 0 && m < 60) return h * 60 + m;
  }

  // 2. Định dạng chuỗi Date của xlsx ("Sat Dec 30 1899 22:00:00 GMT+0642...")
  const inDateStr = s.match(/\b(\d{2}):(\d{2}):\d{2}\b/);
  if (inDateStr) {
    const h = parseInt(inDateStr[1], 10);
    const m = parseInt(inDateStr[2], 10);
    if (h >= 0 && h <= 23 && m >= 0 && m < 60) return h * 60 + m;
  }

  return null;
}

/**
 * Trả về khung giờ hoạt động thực tế của ca (mở rộng theo giờ Vào/Kết OT của thành viên trong ca nếu có)
 */
export function getEffectiveShiftRange(shift: ShiftGroup): { startMinutes: number; endMinutes: number; hasOtExtension: boolean; displayRange: string } | null {
  const base = parseShiftTimeRange(shift.shiftName);
  let startMin = base ? base.startMinutes : null;
  let endMin = base ? base.endMinutes : null;
  let hasOtExtension = false;

  if (Array.isArray(shift.members)) {
    for (const m of shift.members) {
      const mIn = parseClockMinutes(m.inTime);
      const mOut = parseClockMinutes(m.outTime);
      if (mIn !== null) {
        if (startMin === null || mIn < startMin) {
          if (startMin !== null && mIn < startMin) hasOtExtension = true;
          startMin = mIn;
        }
      }
      if (mOut !== null) {
        let adjustedOut = mOut;
        if (startMin !== null && adjustedOut <= startMin) adjustedOut += 24 * 60;
        if (endMin === null || adjustedOut > endMin) {
          if (endMin !== null && adjustedOut > endMin) hasOtExtension = true;
          endMin = adjustedOut;
        }
      }
    }
  }

  if (startMin === null || endMin === null) return null;
  const fmt = (mins: number) => {
    const norm = mins % (24 * 60);
    return `${Math.floor(norm / 60).toString().padStart(2, '0')}:${(norm % 60).toString().padStart(2, '0')}`;
  };
  return {
    startMinutes: startMin,
    endMinutes: endMin,
    hasOtExtension,
    displayRange: `${fmt(startMin)}-${fmt(endMin)}`,
  };
}

/**
 * Kiểm tra ca làm việc có đang diễn ra tại thời điểm hiện tại (now) hay không (tính cả giờ OT thực tế)
 */
export function isShiftGroupActiveAtTime(shift: ShiftGroup, now: Date = new Date()): boolean {
  const range = getEffectiveShiftRange(shift);
  if (!range) return isShiftActiveAtTime(shift.shiftName, now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();
  if (range.endMinutes > 24 * 60) {
    return nowMinutes >= range.startMinutes || (nowMinutes + 24 * 60) <= range.endMinutes;
  }
  return nowMinutes >= range.startMinutes && nowMinutes <= range.endMinutes;
}

/**
 * Tìm ca làm việc đang hoạt động theo thời gian thực trong danh sách ca của ngày hôm nay (tính cả giờ OT)
 */
export function findActiveRealtimeShift(shiftsForToday: ShiftGroup[], now: Date = new Date()): ShiftGroup | null {
  if (!shiftsForToday || shiftsForToday.length === 0) return null;
  const active = shiftsForToday.find(s => isShiftGroupActiveAtTime(s, now));
  return active || null;
}

/**
 * Định dạng ngày YYYY-MM-DD -> DD/MM/YYYY
 */
export function formatDateDisplayVN(dateStr: string): string {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
}
