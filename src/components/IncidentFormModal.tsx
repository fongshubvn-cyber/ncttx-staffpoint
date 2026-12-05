import React, { useState, useEffect, useMemo } from 'react';
import { Staff, Question, DepartmentLine, IncidentRecord, IncidentType, SeverityLevel, ParameterConfig, AuthUser, EvaluationCategory } from '../types';
import { isManagementRole, isSystemAdmin, generateTicketCode, getIncidentDisplayCode } from '../utils/calculator';
import { saveIncidentImage, pushSystemAlertToCloud } from '../config/firebase';
import {
  classifyCloudErrorReason,
  buildSaveErrorNotificationForReporter,
  buildSaveErrorNotificationForAdmin
} from '../services/notificationService';
import { initialPolicyRules, initialEvaluationCategories } from '../data/seedData';
import {
  Trophy, Megaphone, Gift, Info, CheckCircle2, ShieldCheck, UserCheck, Search, Check, X,
  ShieldAlert, ClipboardCheck, BookOpen, AlertTriangle, Award, Copy,
  User, Users, Calendar, Clock, MapPin, RefreshCw, Building2, ChevronDown, ChevronUp, Tag, UserPlus
} from 'lucide-react';
import { initialShifts } from '../data/initialShifts';
import {
  ShiftGroup,
  ShiftMember,
  fetchAndParseShiftWorkbook,
  DEFAULT_SHIFT_SHEET_URL,
  isShiftGroupActiveAtTime,
  getEffectiveShiftRange,
  findActiveRealtimeShift,
  formatDateDisplayVN
} from '../services/shiftService';

const NO_REALTIME_SHIFT_KEY = '__NO_REALTIME_SHIFT__';

export interface KeywordCategory {
  id: string;
  name: string;
  icon: string;
  description: string;
  matchWords: string[];
}

export const INCIDENT_KEYWORDS: KeywordCategory[] = [
  {
    id: 'all',
    name: 'Tất cả',
    icon: '✨',
    description: 'Hiển thị tất cả tiêu chí và quy định',
    matchWords: [],
  },
  {
    id: 'khong_gian',
    name: 'Không gian',
    icon: '🌿',
    description: 'Âm thanh tĩnh lặng, mùi hương Sả Java, giữ trật tự không gian chung',
    matchWords: ['không gian', 'mùi', 'hương', 'âm thanh', 'tĩnh lặng', 'ồn', 'nhạc', 'khuôn viên', 'bầu không khí', 'âm lượng'],
  },
  {
    id: 'cay_coi',
    name: 'Cây cối',
    icon: '🌱',
    description: 'Chăm sóc cây xanh, bảo tồn cây cổ thụ, gìn giữ mầm cây Nhà',
    matchWords: ['cây', 'hoa', 'sân vườn', 'tưới', 'lá', 'cảnh quan', 'héo', 'mầm', 'cây xanh'],
  },
  {
    id: 'rac_thai',
    name: 'Rác thải & Vệ sinh',
    icon: '🗑️',
    description: 'Đổ rác đúng 4 dấu hiệu, phân loại rác, dọn dẹp vệ sinh quầy/xưởng/bàn ghế',
    matchWords: ['rác', 'vệ sinh', 'sạch', 'dọn', 'dọn dẹp', 'thùng rác', 'khăn lau', 'lau', 'khử trùng', 'bẩn', 'vết bẩn', 'đổ rác'],
  },
  {
    id: 'hut_thuoc',
    name: 'Hút thuốc & PCCC',
    icon: '🚭',
    description: 'Nghiêm cấm hút thuốc sai nơi, an toàn điện nước, phòng cháy chữa cháy',
    matchWords: ['thuốc', 'cháy', 'pccc', 'lửa', 'thoát hiểm', 'an toàn', 'chập', 'hút thuốc'],
  },
  {
    id: 'noi_tuc',
    name: 'Nói tục & Ứng xử',
    icon: '🗣️',
    description: 'Không nói tục chửi thề, tôn trọng đồng đội khiếm thính, một tiếng nói thống nhất',
    matchWords: ['nói tục', 'chửi', 'giao tiếp', 'khiếm thính', 'điếc', 'xúc phạm', 'thái độ', 'ngôn ngữ', 'ký hiệu', 'tử tế', 'sứ mệnh', 'lời nói', 'phát ngôn'],
  },
  {
    id: 'gio_giac',
    name: 'Giờ giấc',
    icon: '⏰',
    description: 'Đi làm đúng giờ, chấm công, không bỏ vị trí trong ca, giao nhận ca đầy đủ',
    matchWords: ['giờ', 'trễ', 'muộn', 'chấm công', 'bỏ vị trí', 'về sớm', 'vào ca', 'deadline', 'tiến độ'],
  },
  {
    id: 'tai_san',
    name: 'Tài sản & Thiết bị',
    icon: '🛠️',
    description: 'Bảo quản máy móc pha chế/xưởng, tránh hao hụt nguyên vật liệu, không dùng điện thoại riêng',
    matchWords: ['tài sản', 'thiết bị', 'điện thoại', 'máy móc', 'nguyên liệu', 'hỏng', 'thất thoát', 'bảo quản', 'công cụ'],
  },
];

/**
 * So khớp từ khóa với ranh giới từ Unicode tiếng Việt
 * Ngăn chặn triệt để lỗi chuỗi con (vd: từ 'rác' vô tình khớp vào chữ 'trách' trong 'người phụ trách' / 'trách nhiệm')
 */
export function matchesKeywordWordBoundary(text: string, words: string[]): boolean {
  if (!text || !words || words.length === 0) return false;
  return words.some(w => {
    if (!w) return false;
    const escaped = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(?<!\\p{L})${escaped}(?!\\p{L})`, 'iu');
    return regex.test(text);
  });
}

interface IncidentFormModalProps {
  show: boolean;
  onClose: () => void;
  staffList: Staff[];
  questions: Question[];
  lines: DepartmentLine[];
  onAddIncident: (incident: IncidentRecord) => Promise<boolean | void> | void;
  isManager: boolean;
  initialTargetId?: string;
  initialType?: IncidentType;
  params?: ParameterConfig;
  currentUser?: AuthUser | null;
  onViewSubmittedList?: () => void;
  existingIncidents?: IncidentRecord[];
}

export const IncidentFormModal: React.FC<IncidentFormModalProps> = ({
  show,
  onClose,
  staffList,
  questions,
  lines,
  onAddIncident,
  isManager,
  initialTargetId,
  initialType,
  params,
  currentUser,
  onViewSubmittedList,
  existingIncidents,
}) => {
  if (!show) return null;

  const policyRulesList = (params?.policyRules && params.policyRules.length > 0)
    ? params.policyRules
    : initialPolicyRules;

  const categoriesList: EvaluationCategory[] = useMemo(() => {
    const raw = (params?.evaluationCategories && params.evaluationCategories.length > 0)
      ? params.evaluationCategories
      : initialEvaluationCategories;
    return raw.filter(c => c.active !== false);
  }, [params?.evaluationCategories]);

  // Form State: 3 phân hệ độc lập: 'ghi_nhan' | 'vi_pham' | 'noi_quy'
  const isInitialPolicy = initialType === 'noi_quy';
  const isInitialGhiNhan = initialType === 'ghi_nhan';
  const [formCategory, setFormCategory] = useState<'policy' | 'work'>(isInitialPolicy ? 'policy' : 'work');
  const [workEvalMode, setWorkEvalMode] = useState<'plus' | 'minus'>(isInitialGhiNhan ? 'plus' : 'minus');
  const [type, setType] = useState<IncidentType>(initialType || 'vi_pham');
  const [reporterId, setReporterId] = useState<string>(currentUser?.id || staffList[0]?.id || '');
  const [targetId, setTargetId] = useState<string>(initialTargetId || staffList[1]?.id || staffList[0]?.id || '');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('');
  const [showSubCriteriaRef, setShowSubCriteriaRef] = useState<boolean>(false);
  const [policyRuleId, setPolicyRuleId] = useState<string>(() => (policyRulesList[0]?.id || 'NQ01'));
  const [submittedSuccess, setSubmittedSuccess] = useState<IncidentRecord | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const getTodayStr = () => {
    const d = new Date();
    const y = d.getFullYear();
    const m = (d.getMonth() + 1).toString().padStart(2, '0');
    const day = d.getDate().toString().padStart(2, '0');
    return `${y}-${m}-${day}`;
  };

  // Target Selection Mode: 'individual' (1 nhân sự) hoặc 'shift' (cả ca làm việc)
  const [targetMode, setTargetMode] = useState<'individual' | 'shift'>('individual');
  const [shifts, setShifts] = useState<ShiftGroup[]>(initialShifts);
  const [liveNow, setLiveNow] = useState<Date>(() => new Date());
  const [isSyncingShifts, setIsSyncingShifts] = useState<boolean>(false);
  const [lastShiftSyncTime, setLastShiftSyncTime] = useState<string>('');
  const [selectedDate, setSelectedDate] = useState<string>(getTodayStr);
  const [selectedDept, setSelectedDept] = useState<string>('all');
  const [selectedShiftKey, setSelectedShiftKey] = useState<string>('');
  const [hasManualShiftPick, setHasManualShiftPick] = useState<boolean>(false);
  const [selectedMemberIds, setSelectedMemberIds] = useState<Record<string, boolean>>({});
  const [addedShiftMembers, setAddedShiftMembers] = useState<ShiftMember[]>([]);
  const [showAddStaffPicker, setShowAddStaffPicker] = useState<boolean>(false);
  const [addStaffSearch, setAddStaffSearch] = useState<string>('');
  const [submittedBatchInfo, setSubmittedBatchInfo] = useState<{ count: number; names: string[]; ticketCode: string; shiftLabel?: string } | null>(null);

  const todayStr = `${liveNow.getFullYear()}-${(liveNow.getMonth() + 1).toString().padStart(2, '0')}-${liveNow.getDate().toString().padStart(2, '0')}`;
  const liveClockHHMM = `${liveNow.getHours().toString().padStart(2, '0')}:${liveNow.getMinutes().toString().padStart(2, '0')}`;
  const isViewingToday = selectedDate === todayStr;

  // Đồng hồ thời gian thực cập nhật mỗi 15 giây khi modal đang mở
  useEffect(() => {
    if (!show) return;
    setLiveNow(new Date());
    const timer = setInterval(() => {
      setLiveNow(new Date());
    }, 15000);
    return () => clearInterval(timer);
  }, [show]);

  // Hàm đồng bộ trực tiếp lịch ca từ Google Sheet (chỉ đọc, không bao giờ ghi đè Sheet)
  const handleRefreshShiftsNow = async (silent = false) => {
    if (!silent) setIsSyncingShifts(true);
    try {
      const sheetUrl = params?.shiftSheetUrl || DEFAULT_SHIFT_SHEET_URL;
      const data = await fetchAndParseShiftWorkbook(sheetUrl);
      if (data && data.shifts && data.shifts.length > 0) {
        setShifts(data.shifts);
        const nowSync = new Date();
        setLastShiftSyncTime(`${nowSync.getHours().toString().padStart(2, '0')}:${nowSync.getMinutes().toString().padStart(2, '0')}:${nowSync.getSeconds().toString().padStart(2, '0')}`);
      }
    } catch {
      // Fallback giữ dữ liệu hiện có
    } finally {
      if (!silent) setIsSyncingShifts(false);
    }
  };

  // Tự động đồng bộ Google Sheet khi mở modal và định kỳ theo cấu hình khi ở chế độ Theo Ca
  useEffect(() => {
    if (!show) return;
    handleRefreshShiftsNow(true);
    if (targetMode !== 'shift') return;
    const intervalMs = Math.max(30, params?.shiftScanIntervalSeconds || 60) * 1000;
    const timer = setInterval(() => {
      handleRefreshShiftsNow(true);
    }, intervalMs);
    return () => clearInterval(timer);
  }, [show, targetMode, params?.shiftSheetUrl, params?.shiftScanIntervalSeconds]);

  // Shift department options
  const departmentOptions = useMemo(() => {
    const standardDepts = [
      { id: 'Pha chế', label: '☕ Pha chế' },
      { id: 'Thương mại & Dịch vụ', label: '🛍️ Phục vụ & TM' },
      { id: 'Bếp Bánh', label: '🥖 Bếp Bánh' }
    ];
    const existing = new Set(standardDepts.map(d => d.id.toLowerCase()));
    const extras: { id: string; label: string }[] = [];
    shifts.forEach(s => {
      if (s.department && !existing.has(s.department.toLowerCase())) {
        extras.push({ id: s.department, label: `🏢 ${s.department}` });
        existing.add(s.department.toLowerCase());
      }
    });
    return [...standardDepts, ...extras];
  }, [shifts]);

  const availableDatesForDept = useMemo(() => {
    const datesSet = new Set<string>();
    shifts.forEach(s => {
      let matches = false;
      if (selectedDept === 'all') matches = true;
      else if (s.department === selectedDept) matches = true;
      else if ((selectedDept === 'Phục vụ' || selectedDept === 'Thương mại & Dịch vụ') && (s.department.includes('Thương mại') || s.department.includes('Dịch vụ') || s.department === 'Phục vụ')) matches = true;

      if (matches && s.members && s.members.length > 0) {
        datesSet.add(s.date);
      }
    });
    return Array.from(datesSet).sort();
  }, [shifts, selectedDept]);

  const closestDateForDept = useMemo(() => {
    if (availableDatesForDept.length === 0) return null;
    if (availableDatesForDept.includes(selectedDate)) return selectedDate;
    const past = availableDatesForDept.filter(d => d <= selectedDate);
    if (past.length > 0) return past[past.length - 1];
    return availableDatesForDept[availableDatesForDept.length - 1];
  }, [availableDatesForDept, selectedDate]);

  const matchingShifts = useMemo(() => {
    return shifts.filter(s => {
      if (s.date !== selectedDate) return false;
      if (selectedDept === 'all') return true;
      if (s.department === selectedDept) return true;
      if (selectedDept === 'Phục vụ' || selectedDept === 'Thương mại & Dịch vụ') {
        if (s.department === 'Phục vụ' || s.department.includes('Thương mại') || s.department.includes('Dịch vụ')) return true;
      }
      return false;
    });
  }, [shifts, selectedDate, selectedDept]);

  // Ca đang diễn ra theo đúng thời gian thực (khi đang xem ngày hôm nay)
  const activeRealtimeShift = useMemo(() => {
    if (!isViewingToday) return null;
    return findActiveRealtimeShift(matchingShifts, liveNow);
  }, [isViewingToday, matchingShifts, liveNow]);

  // Tự động chọn ca theo thời gian thực khi người dùng chưa tự chọn tay
  useEffect(() => {
    if (hasManualShiftPick) return;
    if (isViewingToday) {
      if (activeRealtimeShift) {
        setSelectedShiftKey(`${activeRealtimeShift.department}_${activeRealtimeShift.shiftName}`);
      } else {
        setSelectedShiftKey(NO_REALTIME_SHIFT_KEY);
      }
    } else {
      if (matchingShifts.length > 0) {
        setSelectedShiftKey(`${matchingShifts[0].department}_${matchingShifts[0].shiftName}`);
      } else {
        setSelectedShiftKey(NO_REALTIME_SHIFT_KEY);
      }
    }
  }, [isViewingToday, activeRealtimeShift, matchingShifts, hasManualShiftPick]);

  const currentShift = useMemo(() => {
    if (selectedShiftKey === NO_REALTIME_SHIFT_KEY) return null;
    if (!selectedShiftKey) {
      if (isViewingToday) return activeRealtimeShift;
      return matchingShifts[0] || null;
    }
    return matchingShifts.find(s => `${s.department}_${s.shiftName}` === selectedShiftKey) || null;
  }, [matchingShifts, selectedShiftKey, isViewingToday, activeRealtimeShift]);

  // Trạng thái thiếu dữ liệu ca làm theo thời gian thực
  const hasNoShiftDataForRealtime = !currentShift;

  // Danh sách thành viên ca tổng hợp = Nhân sự từ Sheet (nếu có) + Nhân sự thêm tay (không ảnh hưởng Sheet)
  const effectiveShiftMembers: ShiftMember[] = useMemo(() => {
    const sheetMembers = currentShift ? currentShift.members : [];
    const sheetIds = new Set(sheetMembers.map(m => m.id));
    const extras = addedShiftMembers.filter(m => !sheetIds.has(m.id));
    return [...sheetMembers, ...extras];
  }, [currentShift, addedShiftMembers]);

  // Danh sách nhân sự có thể thêm vào ca (chưa nằm trong danh sách ca hiện tại)
  const availableStaffToAdd = useMemo(() => {
    const existingIds = new Set(effectiveShiftMembers.map(m => m.id));
    const term = addStaffSearch.toLowerCase().trim();
    return staffList.filter(s => {
      if (existingIds.has(s.id)) return false;
      if (!term) return true;
      return (
        s.name.toLowerCase().includes(term) ||
        s.id.toLowerCase().includes(term) ||
        (s.role && s.role.toLowerCase().includes(term)) ||
        (s.department && s.department.toLowerCase().includes(term))
      );
    });
  }, [staffList, effectiveShiftMembers, addStaffSearch]);

  useEffect(() => {
    const nextMap: Record<string, boolean> = {};
    if (currentShift) {
      currentShift.members.forEach(m => {
        nextMap[m.id] = true;
      });
    }
    addedShiftMembers.forEach(m => {
      nextMap[m.id] = true;
    });
    setSelectedMemberIds(nextMap);
  }, [currentShift]);

  const handleAddManualStaff = (staff: Staff) => {
    const newMember: ShiftMember = {
      id: staff.id,
      name: staff.name,
      role: staff.role,
      isSelected: true,
      isManualAdded: true,
    };
    setAddedShiftMembers(prev => (prev.some(m => m.id === staff.id) ? prev : [...prev, newMember]));
    setSelectedMemberIds(prev => ({ ...prev, [staff.id]: true }));
    setAddStaffSearch('');
  };

  const handleRemoveManualStaff = (staffId: string) => {
    setAddedShiftMembers(prev => prev.filter(m => m.id !== staffId));
    setSelectedMemberIds(prev => {
      const next = { ...prev };
      delete next[staffId];
      return next;
    });
  };

  const handleToggleMember = (id: string) => {
    setSelectedMemberIds(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const handleSelectAllMembers = (select: boolean) => {
    const nextMap: Record<string, boolean> = {};
    effectiveShiftMembers.forEach(m => {
      nextMap[m.id] = select;
    });
    setSelectedMemberIds(nextMap);
  };

  const selectedMembersCount = useMemo(() => {
    return effectiveShiftMembers.filter(m => selectedMemberIds[m.id]).length;
  }, [effectiveShiftMembers, selectedMemberIds]);

  useEffect(() => {
    if (show) {
      if (currentUser?.id) setReporterId(currentUser.id);
      if (initialTargetId) {
        setTargetId(initialTargetId);
        setTargetMode('individual');
      } else {
        setTargetMode('individual');
      }
      setSubmittedBatchInfo(null);
      setLiveNow(new Date());
      setSelectedDate(getTodayStr());
      setHasManualShiftPick(false);
      setAddedShiftMembers([]);
      setShowAddStaffPicker(false);
      setAddStaffSearch('');

      if (initialType === 'noi_quy') {
        setFormCategory('policy');
        setType('noi_quy');
        const firstRule = policyRulesList.find(r => r.active !== false) || policyRulesList[0];
        if (firstRule) {
          setPolicyRuleId(firstRule.id);
          setTitle(`[${firstRule.code}] ${firstRule.title}`);
        }
        setDescription('');
      } else if (initialType === 'ghi_nhan') {
        setFormCategory('work');
        setWorkEvalMode('plus');
        setType('ghi_nhan');
        setTitle('');
        setDescription('');
      } else {
        // Mặc định hoặc 'vi_pham' (Vi phạm công việc)
        setFormCategory('work');
        setWorkEvalMode('minus');
        setType('vi_pham');
        setTitle('');
        setDescription('');
      }

      setSelectedCategoryId('');
      setQuestionId('');
      setShowSubCriteriaRef(false);
      setSearchCriteriaTerm('');
      setSubmittedSuccess(null);
    }
  }, [show, initialTargetId, initialType, currentUser]);
  const [questionId, setQuestionId] = useState<string>('');
  const [title, setTitle] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [severity, setSeverity] = useState<SeverityLevel>('Vừa');
  const [imagePreview, setImagePreview] = useState<string | null>(null);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 10 * 1024 * 1024) {
      alert('Kích thước hình ảnh phải dưới 10MB! Vui lòng chọn tệp nhỏ hơn 10MB.');
      e.target.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_WIDTH = 800;
        const MAX_HEIGHT = 800;
        let width = img.width;
        let height = img.height;

        if (width > height) {
          if (width > MAX_WIDTH) {
            height *= MAX_WIDTH / width;
            width = MAX_WIDTH;
          }
        } else {
          if (height > MAX_HEIGHT) {
            width *= MAX_HEIGHT / height;
            height = MAX_HEIGHT;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, width, height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.6);
          setImagePreview(dataUrl);
        } else {
          setImagePreview(event.target?.result as string);
        }
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
  };

  const removeImage = () => {
    setImagePreview(null);
  };

  const targetStaff = staffList.find(s => s.id === targetId) || staffList[0];
  const isTargetManager = targetStaff ? isManagementRole(targetStaff) : false;

  // Xác định chính xác người dùng đang lập phiếu: 'ghi_nhan' | 'vi_pham' | 'noi_quy'
  const currentEvalType: IncidentType = formCategory === 'policy'
    ? 'noi_quy'
    : workEvalMode === 'minus'
      ? 'vi_pham'
      : 'ghi_nhan';

  // Danh sách Category hiển thị phù hợp theo Thể loại (Ghi nhận / Vi phạm) & Đối tượng
  const visibleCategories = useMemo(() => {
    return categoriesList.filter(cat => {
      if (currentEvalType === 'ghi_nhan') {
        if (cat.isBoundary) return false;
        if (cat.applicableTypes && !cat.applicableTypes.includes('ghi_nhan')) return false;
      } else if (currentEvalType === 'vi_pham') {
        if (cat.applicableTypes && !cat.applicableTypes.includes('vi_pham')) return false;
      }
      // Ngạch Quản lý chỉ hiện khi đối tượng là Quản lý hoặc đang đánh giá Theo Ca
      if (cat.pillar === 'mgmt' && targetMode === 'individual' && !isTargetManager) {
        return false;
      }
      return true;
    });
  }, [categoriesList, currentEvalType, targetMode, isTargetManager]);

  const selectedCategory = useMemo(
    () => visibleCategories.find(c => c.id === selectedCategoryId) || null,
    [visibleCategories, selectedCategoryId]
  );

  // Tự động bỏ chọn nếu Category đang chọn không còn hợp lệ khi đổi đối tượng / thể loại
  useEffect(() => {
    if (selectedCategoryId && !visibleCategories.some(c => c.id === selectedCategoryId)) {
      setSelectedCategoryId('');
      setQuestionId('');
    }
  }, [visibleCategories, selectedCategoryId]);

  const [searchCriteriaTerm, setSearchCriteriaTerm] = useState<string>('');

  // Các tiêu chí chi tiết tham khảo thuộc Category đang chọn (KHÔNG bắt buộc chọn)
  const categoryReferenceQuestions = useMemo(() => {
    if (!selectedCategory) return [];
    const codesSet = new Set((selectedCategory.groupCodes || []).map(g => g.toUpperCase()));
    return questions.filter(q => {
      const qGroup = (q.groupCode || '').toUpperCase();
      if (!codesSet.has(qGroup)) return false;
      if (searchCriteriaTerm.trim()) {
        const term = searchCriteriaTerm.toLowerCase().trim();
        return (
          q.id.toLowerCase().includes(term) ||
          q.groupCode.toLowerCase().includes(term) ||
          (q.groupName && q.groupName.toLowerCase().includes(term)) ||
          q.text.toLowerCase().includes(term)
        );
      }
      return true;
    });
  }, [selectedCategory, questions, searchCriteriaTerm]);

  const activePolicyRules = useMemo(
    () => policyRulesList.filter(rule => rule.active !== false),
    [policyRulesList]
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!reporterId) {
      alert('Vui lòng chọn người đánh giá!');
      return;
    }

    if (targetMode === 'individual' && !targetId) {
      alert('Vui lòng chọn nhân sự được đánh giá!');
      return;
    }

    if (targetMode === 'shift') {
      const selectedMembers = effectiveShiftMembers.filter(m => selectedMemberIds[m.id]);
      if (selectedMembers.length === 0) {
        alert('⚠️ Vui lòng chọn hoặc bấm "➕ Thêm nhân sự vào ca" để chọn ít nhất một nhân sự cần đánh giá!');
        return;
      }
    }

    const isPolicy = formCategory === 'policy';
    const isMinusWork = formCategory === 'work' && workEvalMode === 'minus';

    // Bắt buộc bước 4: Phải chọn Category đánh giá (với Đánh giá công việc) hoặc Category Nội quy (với Nội quy)
    if (!isPolicy && !selectedCategory) {
      alert('⚠️ Bước 4 là bắt buộc: Vui lòng bấm chọn 1 Category đánh giá!');
      return;
    }
    if (isPolicy && !policyRuleId) {
      alert('⚠️ Bước 4 là bắt buộc: Vui lòng chọn 1 mục Nội quy vi phạm!');
      return;
    }

    // Bắt buộc bước 5: Phải nhập ghi chú chi tiết (Note)
    if (!description.trim()) {
      alert('⚠️ Bước 5 là bắt buộc: Vui lòng nhập ghi chú chi tiết (Note) về diễn biến sự việc!');
      return;
    }

    const reporter = staffList.find(s => s.id === reporterId);
    const target = staffList.find(s => s.id === targetId);
    const selectedQ = questionId ? questions.find(q => q.id === questionId) : undefined;
    const selectedPolicyRule = policyRulesList.find(r => r.id === policyRuleId);

    const isBoundaryRecord = !isPolicy && Boolean(selectedCategory?.isBoundary || (selectedQ && selectedQ.groupCode.startsWith('RG')));

    // Configured Points from Parameters
    const recMin = params?.recMinorPoints ?? 0.5;
    const recMod = params?.recModeratePoints ?? 1.0;
    const recMaj = params?.recMajorPoints ?? 1.5;

    const vioMin = params?.vioMinorPoints ?? -0.5;
    const vioMod = params?.vioModeratePoints ?? -0.5;
    const vioMaj = params?.vioMajorPoints ?? -1.0;
    const vioBou = params?.vioBoundaryPoints ?? -1.5;

    const impactPoints = isPolicy
      ? 0
      : isMinusWork
        ? (isBoundaryRecord ? vioBou : severity === 'Nghiêm trọng' ? vioMaj : severity === 'Vừa' ? vioMod : vioMin)
        : (isBoundaryRecord ? recMaj : severity === 'Nghiêm trọng' ? recMaj : severity === 'Vừa' ? recMod : recMin);

    const recordType: IncidentType = isPolicy ? 'noi_quy' : (isMinusWork ? 'vi_pham' : 'ghi_nhan');

    const cleanNote = description.trim();
    const shortNote = cleanNote.length > 68 ? `${cleanNote.substring(0, 68)}...` : cleanNote;
    let formattedTitle = title;
    if (isPolicy) {
      formattedTitle = selectedPolicyRule
        ? `[${selectedPolicyRule.code}] ${selectedPolicyRule.title}`
        : (title || 'Vi phạm nội quy');
    } else if (selectedCategory) {
      const detailLabel = selectedQ ? selectedQ.text : shortNote;
      if (isBoundaryRecord) {
        formattedTitle = `[RANH GIỚI ĐỎ ⚠️] ${selectedCategory.name}: ${detailLabel}`;
      } else {
        formattedTitle = `[${selectedCategory.icon} ${selectedCategory.name}] ${detailLabel}`;
      }
    } else {
      formattedTitle = shortNote;
    }

    const resolvedGroupCode = isPolicy
      ? (selectedPolicyRule?.code || 'NQ')
      : (selectedQ ? selectedQ.groupCode : (selectedCategory?.groupCodes?.[0] || selectedCategory?.id || undefined));

    const resolvedCategoryId = isPolicy ? selectedPolicyRule?.id : selectedCategory?.id;
    const resolvedCategoryName = isPolicy ? selectedPolicyRule?.category : selectedCategory?.name;
    const resolvedPillar = isPolicy ? undefined : (selectedCategory?.pillar || 'general');

    const now = new Date();
    const realtimeStr = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')} ${now.getDate().toString().padStart(2, '0')}/${(now.getMonth() + 1).toString().padStart(2, '0')}/${now.getFullYear()}`;

    const mappedSeverity: SeverityLevel = isPolicy
      ? (selectedPolicyRule?.severity === 'Rất nghiêm trọng' ? 'Nghiêm trọng' : (selectedPolicyRule?.severity as SeverityLevel) || severity)
      : severity;

    setIsSubmitting(true);
    try {
      if (targetMode === 'shift') {
        const selectedMembers = effectiveShiftMembers.filter(m => selectedMemberIds[m.id]);
        const allMemberNames = selectedMembers.map(m => m.name);
        const manualAddedIds = new Set(addedShiftMembers.map(m => m.id));
        const manualAddedSelectedNames = selectedMembers.filter(m => manualAddedIds.has(m.id)).map(m => m.name);
        const generatedShift = generateTicketCode('ca', selectedDate, existingIncidents || []);

        const isNoShiftData = !currentShift;
        const shiftLabel = currentShift ? currentShift.shiftName : 'Chưa có dữ liệu ca làm';
        const deptLabel = currentShift
          ? currentShift.department
          : (selectedDept === 'all' ? 'Chưa cập nhật bộ phận' : selectedDept);
        const nowHHMM = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

        const shiftContextNote = isNoShiftData
          ? `[Đánh giá tập thể ca]: Chưa có dữ liệu ca làm (${deptLabel} - ngày ${formatDateDisplayVN(selectedDate)}, thời điểm ${nowHHMM}).\nNhân sự được đánh giá (thêm tay, không thay đổi Google Sheet): ${allMemberNames.join(', ')}.`
          : `[Đánh giá tập thể ca]: ${currentShift.department} - ${currentShift.shiftName} ngày ${formatDateDisplayVN(selectedDate)} (${currentShift.location}).\nCác thành viên cùng ca: ${allMemberNames.join(', ')}.${manualAddedSelectedNames.length > 0
            ? `\nNhân sự thêm vào ca để đánh giá (không thay đổi Sheet): ${manualAddedSelectedNames.join(', ')}.`
            : ''
          }`;

        // Nếu có ảnh minh chứng: chỉ upload 1 lần duy nhất ra document ảnh riêng trên Cloud, dùng chung cho toàn bộ nhân sự ca
        let sharedImageRef: string | undefined = undefined;
        if (imagePreview) {
          sharedImageRef = await saveIncidentImage(imagePreview, generatedShift.ticketCode);
        }

        const recordsToSubmit: IncidentRecord[] = selectedMembers.map((member, idx) => {
          const fullStaff = staffList.find(s => s.id === member.id) || {
            id: member.id,
            name: member.name,
            role: member.role || 'Nhân sự',
            department: deptLabel,
            line: deptLabel,
          };
          return {
            id: `${generatedShift.ticketCode}-${idx + 1}-${member.id}`,
            ticketCode: generatedShift.ticketCode,
            type: recordType,
            reporterId: currentUser?.id || reporterId,
            reporterName: currentUser?.name || (reporter ? reporter.name : reporterId),
            targetId: member.id,
            targetName: member.name,
            targetRole: (fullStaff as any).role || member.role || 'Nhân sự ca làm',
            title: `[CA: ${shiftLabel}] ${formattedTitle}`,
            description: `${description}\n\n${shiftContextNote}`,
            severity: mappedSeverity,
            date: realtimeStr,
            createdAt: now.toISOString(),
            status: recordType === 'ghi_nhan' ? 'Đang xem xét' : 'Đã ghi nhận',
            impactPoints,
            policyPenaltyPoints: isPolicy ? (selectedPolicyRule ? selectedPolicyRule.penaltyPoints : 5) : undefined,
            questionId: !isPolicy ? (questionId || undefined) : undefined,
            policyRuleId: isPolicy ? (policyRuleId || undefined) : undefined,
            categoryId: resolvedCategoryId,
            categoryName: resolvedCategoryName,
            targetPillar: resolvedPillar,
            groupCode: resolvedGroupCode,
            imageUrl: sharedImageRef || undefined,
          };
        });

        const savedRecords: IncidentRecord[] = [];
        for (const record of recordsToSubmit) {
          const ok = await Promise.resolve(onAddIncident(record));
          if (ok !== false) {
            savedRecords.push(record);
          }
        }

        if (savedRecords.length === 0) {
          // Tất cả đều thất bại ghi Cloud -> tuyệt đối KHÔNG hiện màn hình "Lập Phiếu Thành Công!"
          return;
        }

        setSubmittedSuccess(savedRecords[0]);
        setSubmittedBatchInfo({
          count: savedRecords.length,
          names: savedRecords.map(r => r.targetName),
          ticketCode: generatedShift.ticketCode,
          shiftLabel,
        });
        setTitle('');
        setDescription('');
        setSelectedCategoryId('');
        setQuestionId('');
        setAddedShiftMembers([]);
        setShowAddStaffPicker(false);
        setImagePreview(null);
      } else {
        const generated = generateTicketCode(recordType, now, existingIncidents || []);

        const newRecord: IncidentRecord = {
          id: generated.id,
          ticketCode: generated.ticketCode,
          type: recordType,
          reporterId,
          reporterName: reporter ? reporter.name : reporterId,
          targetId,
          targetName: target ? target.name : targetId,
          targetRole: target ? target.role : 'Nhân sự',
          questionId: !isPolicy ? (questionId || undefined) : undefined,
          policyRuleId: isPolicy ? (policyRuleId || undefined) : undefined,
          categoryId: resolvedCategoryId,
          categoryName: resolvedCategoryName,
          targetPillar: resolvedPillar,
          groupCode: resolvedGroupCode,
          title: formattedTitle,
          description,
          severity: mappedSeverity,
          date: realtimeStr,
          createdAt: now.toISOString(),
          status: recordType === 'ghi_nhan' ? 'Đang xem xét' : 'Đã ghi nhận',
          impactPoints,
          policyPenaltyPoints: isPolicy
            ? (selectedPolicyRule ? selectedPolicyRule.penaltyPoints : 5)
            : undefined,
          imageUrl: imagePreview || undefined,
        };

        const res = await Promise.resolve(onAddIncident(newRecord));
        if (res === false) {
          return;
        }
        setSubmittedSuccess(newRecord);
        setSubmittedBatchInfo(null);
        setTitle('');
        setDescription('');
        setSelectedCategoryId('');
        setQuestionId('');
        setImagePreview(null);
      }
    } catch (err: any) {
      console.error('Lỗi khi lập phiếu:', err);
      const errorReason = classifyCloudErrorReason(err);
      const fallbackIncident = {
        id: `ERR-${Date.now()}`,
        ticketCode: targetMode === 'shift' ? 'CA-ERR' : 'ERR',
        reporterId: currentUser?.id || reporterId,
        reporterName: currentUser?.name || (reporter ? reporter.name : reporterId),
        targetName: targetMode === 'shift' ? `Tập thể ca (${selectedMembersCount} nhân sự)` : (target ? target.name : targetId),
        title: formattedTitle || 'Phiếu đánh giá',
      };
      const reporterErrNotif = buildSaveErrorNotificationForReporter(fallbackIncident, errorReason);
      const adminErrNotif = buildSaveErrorNotificationForAdmin(fallbackIncident, errorReason);
      pushSystemAlertToCloud(reporterErrNotif).catch(() => { });
      pushSystemAlertToCloud(adminErrNotif).catch(() => { });
      alert(`⚠️ KHÔNG THỂ LƯU PHIẾU / ẢNH MINH CHỨNG LÊN HỆ THỐNG!\n\nNguyên nhân: ${errorReason}.\n\nHệ thống đã tự động gửi thông báo cảnh báo về cho bạn và Admin. Phiếu CHƯA được ghi nhận.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSelectQuestion = (qId: string) => {
    setQuestionId(qId);
    const q = questions.find(item => item.id === qId);
    if (q) {
      setTitle(q.text.length > 55 ? `${q.text.substring(0, 55)}...` : q.text);
      // Giữ trống ô nội dung chi tiết bước 6 theo yêu cầu, không tự điền
    }
  };

  return (
    <div className="bottom-sheet animate-fadeIn">
      <div className="bottom-sheet-content space-y-4 max-h-[92vh] overflow-y-auto">

        {/* Render Success Screen if ticket submitted */}
        {submittedSuccess ? (
          <div className="space-y-4 text-center py-4">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-[#2D6A4F] mx-auto flex items-center justify-center text-3xl shadow-sm border border-emerald-300">
              🎉
            </div>

            <div className="space-y-1">
              <h2 className="text-lg font-black font-heading text-[#1B4332]">
                Lập Phiếu Thành Công!
              </h2>
              <p className="text-xs text-slate-600 font-medium px-4">
                Phiếu của bạn đã được ghi nhận thành công vào hệ thống.
              </p>
            </div>

            {/* Incident Summary Card */}
            {(() => {
              const isSubPolicy = submittedSuccess.type === 'noi_quy' || Boolean(submittedSuccess.policyRuleId);
              const isSubVio = submittedSuccess.type === 'vi_pham';
              const displayCode = submittedBatchInfo ? submittedBatchInfo.ticketCode : getIncidentDisplayCode(submittedSuccess);
              return (
                <div className="bg-[#EDEAE3]/60 p-4 rounded-2xl border border-emerald-900/10 text-left space-y-2 text-xs">
                  <div className="flex items-center justify-between border-b border-emerald-900/10 pb-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[10px] font-black uppercase text-slate-500">Mã Số:</span>
                      <span className="font-mono font-black text-xs text-[#1B4332] bg-white px-2.5 py-0.5 rounded-lg border border-emerald-300 shadow-2xs tracking-wide">
                        {displayCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(displayCode);
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 2000);
                        }}
                        className="p-1 rounded-md hover:bg-white text-slate-500 hover:text-emerald-700 transition-colors cursor-pointer border border-transparent hover:border-slate-200"
                        title="Sao chép mã phiếu"
                      >
                        {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${isSubPolicy
                      ? 'bg-amber-100 text-amber-950 border border-amber-300'
                      : isSubVio
                        ? 'bg-rose-100 text-rose-900 border border-rose-300'
                        : 'bg-emerald-100 text-emerald-950 border border-emerald-300'
                      }`}>
                      {submittedBatchInfo ? `👥 CA LÀM VIỆC (${submittedBatchInfo.count} NHÂN SỰ)` : (
                        isSubPolicy
                          ? '📖 BIÊN BẢN NỘI QUY'
                          : isSubVio
                            ? '⚠️ VI PHẠM CÔNG VIỆC'
                            : '🌟 PHIẾU KHEN THƯỞNG'
                      )}
                    </span>
                  </div>

                  <div>
                    <p className="text-[10px] text-slate-500 font-bold uppercase">
                      {submittedBatchInfo ? `Tập thể nhân sự nhận phản hồi (${submittedBatchInfo.count} người):` : 'Người nhận phản hồi:'}
                    </p>
                    {submittedBatchInfo ? (
                      <div className="flex flex-wrap gap-1 mt-1">
                        {submittedBatchInfo.names.map((name, i) => (
                          <span key={i} className="px-2 py-0.5 bg-white border border-emerald-200 rounded-lg text-[11px] font-black text-[#1B4332]">
                            {name}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="font-extrabold text-[#1B4332] text-sm">
                        {submittedSuccess.targetName} ({submittedSuccess.targetRole})
                      </p>
                    )}
                  </div>

                  <div>
                    <p className="text-[10px] text-slate-500 font-bold uppercase">Nội dung ghi nhận:</p>
                    <p className="font-bold text-[#2D3748]">{submittedSuccess.title}</p>
                  </div>

                  <div className="pt-1 flex items-center justify-between text-[11px]">
                    <span className="text-slate-500">Mức tác động mỗi nhân sự:</span>
                    <span className={`font-black text-sm ${isSubPolicy
                      ? 'text-amber-800'
                      : isSubVio
                        ? 'text-rose-600'
                        : 'text-emerald-700'
                      }`}>
                      {isSubPolicy
                        ? `-${submittedSuccess.policyPenaltyPoints || 10}đ (Quỹ 100đ)`
                        : isSubVio
                          ? `${submittedSuccess.impactPoints}đ (Thang 5.0đ)`
                          : `+${submittedSuccess.impactPoints}đ (Thang 5.0đ)`}
                    </span>
                  </div>
                </div>
              );
            })()}

            {/* Notification Alert Info */}
            <div className="bg-emerald-50 p-3 rounded-xl border border-emerald-200 text-left text-xs text-emerald-900 space-y-1">
              <p className="font-bold flex items-center space-x-1">
                <span>🔔 Thông báo người nhận:</span>
              </p>
              <p className="text-[11px] leading-relaxed text-emerald-800">
                {submittedBatchInfo ? (
                  <>Hệ thống đã tự động gửi thông báo đồng loạt đến <strong>{submittedBatchInfo.count} nhân sự</strong> trong ca làm việc và lưu đầy đủ biên bản vào Trường dữ liệu.</>
                ) : (
                  <>
                    Hệ thống đã tự động gửi thông báo đến nhân sự <strong>{submittedSuccess.targetName}</strong>.
                    {submittedSuccess.type === 'noi_quy'
                      ? ' Bạn ấy đã nhận thông báo vi phạm quy định nội quy và có 48 giờ để xem và gửi ý kiến/kháng nghị.'
                      : submittedSuccess.type === 'vi_pham'
                        ? ' Bạn ấy đã nhận thông báo vi phạm tiêu chuẩn công việc và có 48 giờ để xem và gửi ý kiến/kháng nghị.'
                        : ' Phiếu khen thưởng đã được gửi thành công đến nhân sự.'}
                  </>
                )}
              </p>
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  setSubmittedSuccess(null);
                  if (onViewSubmittedList) onViewSubmittedList();
                }}
                className="w-full py-3 px-4 rounded-xl bg-[#2D6A4F] text-white font-extrabold text-xs shadow-md hover:bg-[#1B4332] transition-all flex items-center justify-center space-x-2"
              >
                <span>📝 Xem Danh Sách Phiếu Tôi Đã Lập</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setSubmittedSuccess(null)}
                  className="py-2.5 px-3 rounded-xl bg-emerald-100 text-[#1B4332] font-bold text-xs hover:bg-emerald-200 transition-all"
                >
                  ➕ Lập phiếu khác
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    setSubmittedSuccess(null);
                  }}
                  className="py-2.5 px-3 rounded-xl bg-slate-100 text-slate-700 font-bold text-xs hover:bg-slate-200 transition-all"
                >
                  ✕ Đóng
                </button>
              </div>
            </div>
          </div>
        ) : (
          <>
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center space-x-2">
                <h2 className="text-base font-extrabold font-heading text-[#1B4332] flex items-center gap-2">
                  {formCategory === 'policy' ? (
                    <>
                      <BookOpen className="w-5 h-5 text-amber-700" />
                      <span>Phiếu Ghi Nhận Nội Quy Lao Động (Quỹ 100đ)</span>
                    </>
                  ) : workEvalMode === 'minus' ? (
                    <>
                      <ShieldAlert className="w-5 h-5 text-rose-600" />
                      <span>Biên Bản Vi Phạm Công Việc (Thang 5.0đ)</span>
                    </>
                  ) : (
                    <>
                      <Award className="w-5 h-5 text-emerald-600" />
                      <span>Phiếu Ghi Nhận & Tuyên Dương (Thang 5.0đ)</span>
                    </>
                  )}
                </h2>
              </div>
              <button
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-slate-100 text-slate-500 hover:text-slate-800 font-bold flex items-center justify-center text-sm cursor-pointer"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">

              {/* 1. Universal 3-way Category Switcher */}
              <div className="space-y-1.5">
                <label className="block text-slate-700 font-extrabold font-heading text-xs">
                  1. Thể Loại Phản Hồi (Chọn 1 trong 3 nhóm độc lập) <span className="text-rose-500">*</span>
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {/* Option 1: Ghi nhận */}
                  <button
                    type="button"
                    onClick={() => {
                      setFormCategory('work');
                      setWorkEvalMode('plus');
                      setType('ghi_nhan');
                      setSelectedCategoryId('');
                      setQuestionId('');
                      setShowSubCriteriaRef(false);
                      setTitle('');
                    }}
                    className={`p-2.5 sm:p-3 rounded-2xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${formCategory === 'work' && workEvalMode === 'plus'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-md ring-2 ring-emerald-500/30'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-emerald-50 hover:border-emerald-300'
                      }`}
                  >
                    <div className="flex items-center gap-1 text-xs font-black">
                      <Award className="w-4 h-4" />
                      <span>Ghi Nhận</span>
                    </div>
                    <span className={`text-[10px] font-bold ${formCategory === 'work' && workEvalMode === 'plus' ? 'text-emerald-100' : 'text-emerald-700'
                      }`}>
                      + Điểm 5.0đ
                    </span>
                  </button>

                  {/* Option 2: Vi phạm công việc */}
                  <button
                    type="button"
                    onClick={() => {
                      setFormCategory('work');
                      setWorkEvalMode('minus');
                      setType('vi_pham');
                      setSelectedCategoryId('');
                      setQuestionId('');
                      setShowSubCriteriaRef(false);
                      setTitle('');
                    }}
                    className={`p-2.5 sm:p-3 rounded-2xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${formCategory === 'work' && workEvalMode === 'minus'
                      ? 'bg-rose-600 text-white border-rose-600 shadow-md ring-2 ring-rose-500/30'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-rose-50 hover:border-rose-300'
                      }`}
                  >
                    <div className="flex items-center gap-1 text-xs font-black">
                      <ShieldAlert className="w-4 h-4" />
                      <span>Vi Phạm CV</span>
                    </div>
                    <span className={`text-[10px] font-bold ${formCategory === 'work' && workEvalMode === 'minus' ? 'text-rose-100' : 'text-rose-700'
                      }`}>
                      - Điểm 5.0đ
                    </span>
                  </button>

                  {/* Option 3: Nội quy */}
                  <button
                    type="button"
                    onClick={() => {
                      setFormCategory('policy');
                      setType('noi_quy');
                      const firstRule = policyRulesList.find(r => r.active !== false) || policyRulesList[0];
                      if (firstRule) {
                        setPolicyRuleId(firstRule.id);
                        setTitle(`[${firstRule.code}] ${firstRule.title}`);
                      }
                    }}
                    className={`p-2.5 sm:p-3 rounded-2xl border flex flex-col items-center justify-center gap-1 transition-all cursor-pointer ${formCategory === 'policy'
                      ? 'bg-amber-400 text-amber-950 border-amber-500 shadow-md ring-2 ring-amber-300 font-black'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-amber-50 hover:border-amber-300'
                      }`}
                  >
                    <div className="flex items-center gap-1 text-xs font-black">
                      <BookOpen className="w-4 h-4 text-amber-900" />
                      <span>Nội Quy</span>
                    </div>
                    <span className={`text-[10px] font-bold ${formCategory === 'policy' ? 'text-amber-950' : 'text-amber-800'
                      }`}>
                      Quỹ 100đ
                    </span>
                  </button>
                </div>
              </div>

              {/* 2. Select Reporter */}
              <div>
                <label className="block text-slate-700 font-extrabold font-heading mb-1">
                  2. Người Lập (Bạn) <span className="text-rose-500">*</span>
                </label>
                {currentUser && !isSystemAdmin(currentUser) ? (
                  <div className="w-full p-2.5 bg-emerald-50 border border-emerald-300 rounded-xl text-[#1B4332] font-black text-xs flex items-center justify-between">
                    <span>
                      <strong>[{currentUser.id}]</strong> {currentUser.name} ({currentUser.role})
                    </span>
                    <span className="bg-emerald-600 text-white text-[10px] px-2 py-0.5 rounded-full font-bold">
                      Bạn (Tài khoản đang đăng nhập)
                    </span>
                  </div>
                ) : (
                  <select
                    value={reporterId}
                    onChange={(e) => setReporterId(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[#2D3748] font-medium"
                  >
                    {staffList.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.id} - {s.name} ({s.role})
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* 3. Select Target (Any Employee or Whole Shift) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between flex-wrap gap-1">
                  <label className="block text-slate-700 font-extrabold font-heading">
                    3. Đối Tượng Được Lập <span className="text-rose-500">*</span>
                  </label>

                  {/* Mode Toggle: Chấm Cá Nhân vs Chấm Theo Ca */}
                  <div className="flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setTargetMode('individual')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer flex items-center gap-1 ${targetMode === 'individual'
                        ? 'bg-[#1B4332] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                      <User className="w-3 h-3" />
                      <span>Cá Nhân</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setTargetMode('shift')}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-extrabold transition-all cursor-pointer flex items-center gap-1 ${targetMode === 'shift'
                        ? 'bg-[#1B4332] text-white shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                        }`}
                    >
                      <Users className="w-3 h-3" />
                      <span>Theo Ca (Sheet)</span>
                    </button>
                  </div>
                </div>

                {targetMode === 'individual' ? (
                  <>
                    <select
                      value={targetId}
                      onChange={(e) => setTargetId(e.target.value)}
                      className="w-full p-2.5 bg-[#EDEAE3] border border-emerald-900/10 rounded-xl text-[#1B4332] font-black"
                    >
                      {staffList.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} — {s.role} ({s.department})
                        </option>
                      ))}
                    </select>

                    {/* Management Role Status Notice */}
                    <div className="mt-1.5 p-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-[11px]">
                      <div className="flex items-center space-x-1.5">
                        {isTargetManager ? (
                          <ShieldCheck className="w-4 h-4 text-[#2D6A4F] shrink-0" />
                        ) : (
                          <UserCheck className="w-4 h-4 text-slate-500 shrink-0" />
                        )}
                        <span className="font-semibold text-slate-700">Chức vụ của {targetStaff?.name}:</span>
                      </div>

                      <span className={`px-2 py-0.5 rounded-full font-bold text-[10px] ${isTargetManager ? 'bg-[#1B4332] text-[#52B788]' : 'bg-slate-200 text-slate-700'
                        }`}>
                        {isTargetManager ? 'Bị tác động Ngạch Quản lý (30%)' : 'KHÔNG tác động Ngạch Quản lý (0%)'}
                      </span>
                    </div>
                  </>
                ) : (
                  /* SHIFT MODE PICKER & MEMBERS CHECKLIST (REALTIME + MANUAL ADD STAFF) */
                  <div className="space-y-2.5 p-3 rounded-2xl bg-gradient-to-br from-[#1B4332]/5 to-[#2D6A4F]/10 border border-emerald-900/15">
                    {/* Realtime Status Header */}
                    <div className="flex items-center justify-between gap-2 flex-wrap pb-1.5 border-b border-emerald-900/10">
                      <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[#1B4332]">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${isViewingToday && activeRealtimeShift ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                          }`} />
                        <span>
                          Thời gian thực: <strong>{liveClockHHMM}</strong> ({formatDateDisplayVN(todayStr)})
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {lastShiftSyncTime && (
                          <span className="text-[10px] text-slate-500 font-medium hidden sm:inline">
                            Đồng bộ: {lastShiftSyncTime}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRefreshShiftsNow(false)}
                          disabled={isSyncingShifts}
                          className="px-2 py-1 rounded-lg bg-white hover:bg-emerald-50 border border-emerald-200 text-[10px] font-extrabold text-emerald-800 flex items-center gap-1 cursor-pointer disabled:opacity-50"
                          title="Đồng bộ mới nhất từ Google Sheet"
                        >
                          <RefreshCw className={`w-3 h-3 ${isSyncingShifts ? 'animate-spin' : ''}`} />
                          <span>{isSyncingShifts ? 'Đang tải...' : 'Đồng bộ Sheet'}</span>
                        </button>
                      </div>
                    </div>

                    {/* Date & Department Selectors */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1 flex items-center justify-between">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-emerald-700" />
                            <span>Ngày làm việc</span>
                          </span>
                          {!isViewingToday && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDate(todayStr);
                                setHasManualShiftPick(false);
                              }}
                              className="text-[10px] text-emerald-700 font-black underline cursor-pointer"
                            >
                              Về hôm nay
                            </button>
                          )}
                        </label>
                        <input
                          type="date"
                          value={selectedDate}
                          onChange={(e) => {
                            setSelectedDate(e.target.value);
                            setHasManualShiftPick(false);
                          }}
                          className="w-full p-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#1B4332]"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-bold text-slate-600 mb-1 flex items-center gap-1">
                          <Building2 className="w-3 h-3 text-emerald-700" />
                          <span>Bộ phận / Khối</span>
                        </label>
                        <select
                          value={selectedDept}
                          onChange={(e) => {
                            setSelectedDept(e.target.value);
                            setHasManualShiftPick(false);
                          }}
                          className="w-full p-2 rounded-xl bg-white border border-slate-200 text-xs font-bold text-[#1B4332]"
                        >
                          <option value="all">🌐 Tất cả bộ phận</option>
                          {departmentOptions.map(dept => (
                            <option key={dept.id} value={dept.id}>{dept.label}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Shift Selector (Realtime-aware) */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1 flex-wrap">
                        <label className="block text-[11px] font-bold text-slate-600 flex items-center gap-1">
                          <Clock className="w-3 h-3 text-emerald-700" />
                          <span>Ca làm việc theo thời gian thực</span>
                        </label>
                        {isViewingToday && currentShift && isShiftGroupActiveAtTime(currentShift, liveNow) ? (
                          (() => {
                            const eff = getEffectiveShiftRange(currentShift);
                            return (
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300 text-[10px] font-black">
                                🟢 Đang trong ca ({eff?.hasOtExtension ? `${currentShift.shiftName} · OT tới ${eff.displayRange.split('-')[1]}` : currentShift.shiftName})
                              </span>
                            );
                          })()
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-300 text-[10px] font-black">
                            ⚠️ {currentShift ? 'Ngoài khung giờ thực' : 'Chưa có dữ liệu ca làm'}
                          </span>
                        )}
                      </div>

                      {matchingShifts.length > 0 ? (
                        <select
                          value={currentShift ? `${currentShift.department}_${currentShift.shiftName}` : NO_REALTIME_SHIFT_KEY}
                          onChange={(e) => {
                            setHasManualShiftPick(true);
                            setSelectedShiftKey(e.target.value);
                          }}
                          className={`w-full p-2 rounded-xl bg-white border text-xs font-black ${currentShift ? 'border-emerald-300 text-[#1B4332]' : 'border-amber-300 text-amber-900'
                            }`}
                        >
                          <option value={NO_REALTIME_SHIFT_KEY}>
                            ⚠️ Chưa có dữ liệu ca làm {isViewingToday ? `(không khớp giờ thực ${liveClockHHMM})` : '(tự thêm nhân sự đánh giá)'}
                          </option>
                          {matchingShifts.map((s, idx) => {
                            const isLive = isViewingToday && isShiftGroupActiveAtTime(s, liveNow);
                            const eff = getEffectiveShiftRange(s);
                            const otTag = eff?.hasOtExtension ? ` (OT ${eff.displayRange})` : '';
                            return (
                              <option key={`${s.department}_${s.shiftName}_${idx}`} value={`${s.department}_${s.shiftName}`}>
                                {isLive ? '🟢 [ĐANG TRONG CA] ' : ''}[{s.department}] {s.shiftName}{otTag} — {s.members.length} nhân sự ({s.location})
                              </option>
                            );
                          })}
                        </select>
                      ) : (
                        <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-300 text-[11px] text-amber-950 space-y-1">
                          <div className="font-black flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            <span>Chưa có dữ liệu ca làm</span>
                          </div>
                          <p className="text-[10px] text-amber-900 leading-relaxed font-medium">
                            Ngày <strong>{formatDateDisplayVN(selectedDate)}</strong> ({isViewingToday ? `giờ thực ${liveClockHHMM}` : 'ngày đã chọn'}) chưa được cập nhật lịch ca trên Google Sheet. Phiếu đánh giá sẽ ghi chú <strong>"Chưa có dữ liệu ca làm"</strong> — bạn có thể thêm nhân sự trực tiếp bên dưới để đánh giá ngay.
                          </p>
                          {availableDatesForDept.length > 0 && closestDateForDept && (
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedDate(closestDateForDept);
                                setHasManualShiftPick(false);
                              }}
                              className="text-[10px] text-emerald-800 font-black underline cursor-pointer"
                            >
                              Hoặc xem ngày gần nhất có lịch trên Sheet ({formatDateDisplayVN(closestDateForDept)})
                            </button>
                          )}
                        </div>
                      )}

                      {matchingShifts.length > 0 && hasNoShiftDataForRealtime && (
                        <div className="p-2 rounded-xl bg-amber-50 border border-amber-200 text-[10px] text-amber-900 font-medium leading-relaxed">
                          ⚠️ <strong>Chưa có dữ liệu ca làm</strong> khớp thời điểm <strong>{liveClockHHMM}</strong> ngày <strong>{formatDateDisplayVN(selectedDate)}</strong>. Bạn có thể chọn ca khác trong danh sách trên hoặc bấm <strong>"➕ Thêm nhân sự vào ca"</strong> bên dưới để đánh giá ngay (phiếu sẽ ghi chú "Chưa có dữ liệu ca làm").
                        </div>
                      )}
                    </div>

                    {/* Members Checklist + Manual Add Staff (KHÔNG làm thay đổi Google Sheet) */}
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between gap-1.5 flex-wrap text-[11px]">
                        <span className="font-extrabold text-[#1B4332] flex items-center gap-1">
                          <Users className="w-3.5 h-3.5 text-emerald-700" />
                          <span>Nhân sự đánh giá ({selectedMembersCount}/{effectiveShiftMembers.length} đã chọn):</span>
                        </span>
                        <div className="flex items-center gap-1 flex-wrap">
                          <button
                            type="button"
                            onClick={() => setShowAddStaffPicker(prev => !prev)}
                            className="text-[10px] bg-[#1B4332] hover:bg-emerald-900 text-white font-black px-2 py-1 rounded-lg flex items-center gap-1 cursor-pointer shadow-2xs"
                          >
                            <UserPlus className="w-3 h-3" />
                            <span>{showAddStaffPicker ? 'Đóng chọn NV' : 'Thêm nhân sự vào ca'}</span>
                          </button>
                          {effectiveShiftMembers.length > 0 && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleSelectAllMembers(true)}
                                className="text-[10px] text-emerald-700 hover:text-emerald-900 font-bold px-1.5 py-0.5 rounded bg-white border border-emerald-200 cursor-pointer"
                              >
                                ✓ Hết
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSelectAllMembers(false)}
                                className="text-[10px] text-slate-500 hover:text-slate-800 font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 cursor-pointer"
                              >
                                ✕ Bỏ
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Inline Picker: Thêm nhân sự vào ca (Không làm thay đổi Google Sheet) */}
                      {showAddStaffPicker && (
                        <div className="p-2.5 rounded-xl bg-white border-2 border-emerald-300 space-y-2 shadow-sm">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-extrabold text-[#1B4332] flex items-center gap-1">
                              <UserPlus className="w-3.5 h-3.5 text-emerald-700" />
                              <span>Thêm nhân sự vào ca để đánh giá</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowAddStaffPicker(false)}
                              className="text-slate-400 hover:text-slate-700 font-bold text-xs px-1 cursor-pointer"
                            >
                              ✕
                            </button>
                          </div>

                          <div className="relative">
                            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                            <input
                              type="text"
                              placeholder="Tìm tên, mã NV (TTX...), bộ phận để thêm vào ca..."
                              value={addStaffSearch}
                              onChange={(e) => setAddStaffSearch(e.target.value)}
                              className="w-full pl-8 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-800 focus:outline-none focus:border-emerald-500"
                            />
                            {addStaffSearch && (
                              <button
                                type="button"
                                onClick={() => setAddStaffSearch('')}
                                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold"
                              >
                                ✕
                              </button>
                            )}
                          </div>

                          <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                            {availableStaffToAdd.length === 0 ? (
                              <p className="text-[10px] text-slate-500 text-center py-2">
                                Không còn nhân sự phù hợp để thêm.
                              </p>
                            ) : (
                              availableStaffToAdd.slice(0, 20).map((s) => (
                                <button
                                  key={s.id}
                                  type="button"
                                  onClick={() => handleAddManualStaff(s)}
                                  className="w-full flex items-center justify-between gap-2 p-1.5 px-2 rounded-lg bg-slate-50 hover:bg-emerald-50 border border-slate-200/80 hover:border-emerald-300 text-left transition-all cursor-pointer"
                                >
                                  <div className="min-w-0">
                                    <div className="text-[11px] font-black text-slate-800 truncate">
                                      [{s.id}] {s.name}
                                    </div>
                                    <div className="text-[10px] text-slate-500 truncate">
                                      {s.role} • {s.department}
                                    </div>
                                  </div>
                                  <span className="shrink-0 px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10px] font-bold">
                                    + Thêm
                                  </span>
                                </button>
                              ))
                            )}
                          </div>

                          <p className="text-[10px] text-emerald-800 bg-emerald-50/70 px-2 py-1 rounded-lg border border-emerald-200/80 font-medium">
                            🔒 Chỉ bổ sung cho phiếu đánh giá này — hoàn toàn <strong>không làm thay đổi</strong> dữ liệu lịch ca trên Google Sheet.
                          </p>
                        </div>
                      )}

                      {effectiveShiftMembers.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto p-1.5 bg-white/90 rounded-xl border border-emerald-900/10">
                          {effectiveShiftMembers.map((m) => {
                            const isChecked = Boolean(selectedMemberIds[m.id]);
                            const isManual = Boolean(m.isManualAdded);
                            return (
                              <div
                                key={m.id}
                                className={`flex items-center gap-2 p-2 rounded-lg border text-xs transition-all ${isChecked
                                  ? isManual
                                    ? 'bg-blue-50/80 border-blue-300 text-slate-900 font-bold'
                                    : 'bg-emerald-50/80 border-emerald-300 text-[#1B4332] font-bold'
                                  : 'bg-white border-slate-200 text-slate-500 opacity-60'
                                  }`}
                              >
                                <label className="flex items-center gap-2 min-w-0 flex-1 cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={isChecked}
                                    onChange={() => handleToggleMember(m.id)}
                                    className="w-3.5 h-3.5 text-emerald-600 rounded focus:ring-emerald-500 cursor-pointer shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="truncate text-[11px] font-black flex items-center gap-1">
                                      <span className="truncate">{m.name}</span>
                                      {isManual && (
                                        <span className="shrink-0 px-1.5 py-0.2 rounded bg-blue-100 text-blue-800 text-[9px] font-black border border-blue-200">
                                          + Ngoài Sheet
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] opacity-75 truncate">{m.role || 'Nhân sự ca'}</div>
                                  </div>
                                </label>
                                {isManual && (
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveManualStaff(m.id)}
                                    className="p-1 text-slate-400 hover:text-rose-600 rounded-md hover:bg-rose-50 cursor-pointer shrink-0"
                                    title="Bỏ nhân sự thêm ngoài Sheet"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-3 rounded-xl bg-white/80 border border-dashed border-slate-300 text-center text-[11px] text-slate-500 space-y-1.5">
                          <p className="font-semibold">Chưa có nhân sự nào trong danh sách ca hiện tại.</p>
                          <button
                            type="button"
                            onClick={() => setShowAddStaffPicker(true)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1B4332] text-white text-[11px] font-bold hover:bg-emerald-900 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>Bấm để thêm nhân sự vào ca</span>
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* 4. CHỌN CATEGORY ĐÁNH GIÁ NHANH (1 CHẠM - KHÔNG CẦN TÌM TỪNG MỤC) */}
              {formCategory === 'policy' ? (
                /* DÀNH CHO NỘI QUY: HIỂN THỊ CÁC CATEGORY NỘI QUY CHỌN NHANH */
                <div className="space-y-3 p-3.5 bg-amber-50/70 border border-amber-300 rounded-2xl">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-amber-950 font-extrabold font-heading text-xs flex items-center gap-1.5">
                      <BookOpen className="w-4 h-4 text-amber-700 shrink-0" />
                      <span>4. Chọn Category Nội Quy Vi Phạm (Quỹ 100đ) <span className="text-rose-500">*</span></span>
                    </label>
                    <span className="text-[10px] text-amber-900 font-bold bg-white px-2 py-0.5 rounded-full border border-amber-200 shrink-0">
                      {activePolicyRules.length} nhóm
                    </span>
                  </div>

                  {/* Grid các Category Nội quy 1 chạm */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {activePolicyRules.map((rule) => {
                      const isSelected = policyRuleId === rule.id;
                      return (
                        <button
                          key={rule.id}
                          type="button"
                          onClick={() => {
                            setPolicyRuleId(rule.id);
                            setTitle(`[${rule.code}] ${rule.title}`);
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1 ${isSelected
                            ? 'bg-amber-500 text-white border-amber-600 shadow-md ring-2 ring-amber-400/40'
                            : 'bg-white border-amber-200/90 text-slate-800 hover:bg-amber-100/60 hover:border-amber-400'
                            }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className={`font-mono text-[10px] font-black px-1.5 py-0.5 rounded ${isSelected ? 'bg-white/25 text-white' : 'bg-amber-100 text-amber-900'
                              }`}>
                              {rule.code}
                            </span>
                            <span className={`font-mono text-[10px] font-black px-1.5 py-0.5 rounded ${isSelected ? 'bg-rose-600 text-white' : 'bg-rose-50 text-rose-700 border border-rose-200'
                              }`}>
                              -{rule.penaltyPoints}đ
                            </span>
                          </div>
                          <div className="text-[11px] font-extrabold leading-tight line-clamp-2 mt-0.5">
                            {rule.category}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Chi tiết nội quy đang chọn để đối chiếu */}
                  {policyRulesList.find(r => r.id === policyRuleId) && (
                    <div className="p-3 bg-white rounded-xl border border-amber-200 space-y-1 text-xs">
                      {(() => {
                        const rule = policyRulesList.find(r => r.id === policyRuleId)!;
                        return (
                          <>
                            <div className="flex items-center justify-between font-extrabold text-amber-950 flex-wrap gap-1">
                              <span>📋 [{rule.code}] {rule.title}</span>
                              <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white font-mono font-black text-[10px]">
                                -{rule.penaltyPoints}đ Quỹ 100đ
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-600 leading-relaxed">{rule.description}</p>
                          </>
                        );
                      })()}
                    </div>
                  )}
                </div>
              ) : (
                /* DÀNH CHO GHI NHẬN & VI PHẠM CÔNG VIỆC: CHỌN CATEGORY TRỰC TIẾP */
                <div className="space-y-3 p-3.5 bg-[#EDEAE3]/50 border border-emerald-900/15 rounded-2xl">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="block text-slate-800 font-extrabold font-heading text-xs flex items-center gap-1.5">
                      <Tag className="w-4 h-4 text-[#1B4332] shrink-0" />
                      <span>
                        4. Chọn Category {currentEvalType === 'ghi_nhan' ? 'Ghi Nhận' : 'Vi Phạm'} <span className="text-rose-500">*</span>
                      </span>
                    </label>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${selectedCategory
                      ? 'bg-[#1B4332] text-white'
                      : 'bg-white text-slate-600 border border-slate-200'
                      }`}>
                      {selectedCategory ? `${selectedCategory.icon} ${selectedCategory.name}` : `${visibleCategories.length} Category`}
                    </span>
                  </div>

                  {/* Grid Thẻ Category Trực Quan — 1 chạm là chọn xong */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {visibleCategories.map((cat) => {
                      const isSelected = selectedCategoryId === cat.id;
                      const isBoundary = Boolean(cat.isBoundary);
                      const pillarLabel = cat.pillar === 'mgmt' ? 'Quản lý' : cat.pillar === 'tech' ? 'Chuyên môn' : 'Văn hóa';
                      return (
                        <button
                          key={cat.id}
                          type="button"
                          onClick={() => {
                            setSelectedCategoryId(cat.id);
                            setQuestionId('');
                            setSearchCriteriaTerm('');
                            setShowSubCriteriaRef(false);
                          }}
                          className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1 relative ${isSelected
                            ? isBoundary
                              ? 'bg-rose-600 text-white border-rose-700 shadow-md ring-2 ring-rose-400/40'
                              : currentEvalType === 'ghi_nhan'
                                ? 'bg-[#1B4332] text-white border-[#1B4332] shadow-md ring-2 ring-emerald-500/35'
                                : 'bg-rose-600 text-white border-rose-600 shadow-md ring-2 ring-rose-500/30'
                            : isBoundary
                              ? 'bg-rose-50/80 border-rose-200 text-rose-900 hover:bg-rose-100/80 hover:border-rose-400'
                              : 'bg-white border-slate-200 text-slate-800 hover:bg-emerald-50/70 hover:border-emerald-300'
                            }`}
                        >
                          <div className="flex items-center justify-between gap-1 w-full">
                            <span className="text-base leading-none">{cat.icon}</span>
                            <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md ${isSelected
                              ? 'bg-white/20 text-white'
                              : isBoundary
                                ? 'bg-rose-200/80 text-rose-900'
                                : cat.pillar === 'tech'
                                  ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                  : cat.pillar === 'mgmt'
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              }`}>
                              {isBoundary ? 'Ranh giới đỏ' : pillarLabel}
                            </span>
                          </div>
                          <div className="text-xs font-extrabold leading-snug mt-0.5 flex items-center justify-between gap-1">
                            <span className="line-clamp-2">{cat.name}</span>
                            {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Thông tin tóm tắt Category đang chọn + Tham khảo tiêu chí con (TÙY CHỌN) */}
                  {selectedCategory && (
                    <div className={`p-3 rounded-xl border space-y-2 ${selectedCategory.isBoundary
                      ? 'bg-rose-50 border-rose-200 text-rose-950'
                      : 'bg-white border-emerald-200 text-slate-800'
                      }`}>
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="text-xs font-black flex items-center gap-1.5">
                            <span>{selectedCategory.icon}</span>
                            <span>{selectedCategory.name}</span>
                            <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${selectedCategory.isBoundary
                              ? 'bg-rose-600 text-white'
                              : 'bg-emerald-100 text-emerald-800'
                              }`}>
                              {selectedCategory.isBoundary
                                ? 'Trừ điểm Ranh giới đỏ'
                                : selectedCategory.pillar === 'mgmt'
                                  ? 'Tác động Ngạch Quản lý'
                                  : selectedCategory.pillar === 'tech'
                                    ? 'Tác động Ngạch Chuyên môn'
                                    : 'Tác động Văn hóa chung'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600 leading-relaxed font-medium">
                            {selectedCategory.description}
                          </p>
                        </div>
                      </div>

                      {/* Nút mở rộng tùy chọn: xem/gắn thêm tiêu chí chi tiết nếu muốn (không bắt buộc) */}
                      {categoryReferenceQuestions.length > 0 && (
                        <div className="pt-1.5 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => setShowSubCriteriaRef(prev => !prev)}
                            className="w-full flex items-center justify-between text-[11px] font-bold text-emerald-800 hover:text-emerald-950 cursor-pointer py-0.5"
                          >
                            <span className="flex items-center gap-1.5">
                              <span>📋 Tiêu chí chi tiết tham khảo ({categoryReferenceQuestions.length} mục — không bắt buộc chọn)</span>
                              {questionId && (
                                <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white font-mono text-[10px]">
                                  Đã gắn: {questionId}
                                </span>
                              )}
                            </span>
                            {showSubCriteriaRef ? <ChevronUp className="w-3.5 h-3.5 shrink-0" /> : <ChevronDown className="w-3.5 h-3.5 shrink-0" />}
                          </button>

                          {showSubCriteriaRef && (
                            <div className="mt-2 space-y-1.5">
                              <div className="relative">
                                <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                                <input
                                  type="text"
                                  placeholder="Lọc nhanh mục tham khảo trong Category này..."
                                  value={searchCriteriaTerm}
                                  onChange={(e) => setSearchCriteriaTerm(e.target.value)}
                                  className="w-full pl-8 pr-7 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-800 focus:outline-none focus:border-emerald-500"
                                />
                                {searchCriteriaTerm && (
                                  <button
                                    type="button"
                                    onClick={() => setSearchCriteriaTerm('')}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 text-xs font-bold"
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>

                              <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                                {questionId && (
                                  <button
                                    type="button"
                                    onClick={() => setQuestionId('')}
                                    className="w-full text-left px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-[10px] font-bold text-slate-700 cursor-pointer"
                                  >
                                    ✕ Bỏ gắn mục chi tiết (chỉ đánh giá theo Category "{selectedCategory.name}")
                                  </button>
                                )}
                                {categoryReferenceQuestions.map((q) => (
                                  <button
                                    key={q.id}
                                    type="button"
                                    onClick={() => handleSelectQuestion(questionId === q.id ? '' : q.id)}
                                    className={`w-full text-left p-2 rounded-lg text-[11px] transition-all flex items-start justify-between gap-2 cursor-pointer border ${questionId === q.id
                                      ? 'bg-[#1B4332] text-white border-[#1B4332] font-bold'
                                      : 'bg-slate-50 hover:bg-emerald-50 text-slate-700 border-slate-200/80'
                                      }`}
                                  >
                                    <div className="min-w-0">
                                      <span className={`font-mono text-[10px] font-black px-1.5 py-0.2 rounded mr-1.5 ${questionId === q.id ? 'bg-white/20 text-white' : 'bg-emerald-100 text-[#1B4332]'
                                        }`}>
                                        {q.id}
                                      </span>
                                      <span className="leading-snug">{q.text}</span>
                                    </div>
                                    {questionId === q.id && <Check className="w-3.5 h-3.5 shrink-0 text-emerald-300 mt-0.5" />}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* 5. Detailed Note (Ghi Chú Chi Tiết) */}
              <div>
                <label className="block text-slate-700 font-extrabold font-heading mb-1">
                  5. Ghi Chú Chi Tiết (Note) <span className="text-rose-500">*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder={
                    selectedCategory
                      ? `Nhập chi tiết sự việc thuộc nhóm "${selectedCategory.name}": diễn ra ở đâu, lúc nào, cụ thể ra sao...`
                      : formCategory === 'policy'
                        ? 'Nhập chi tiết diễn biến vi phạm nội quy: thời gian, khu vực, tình huống cụ thể...'
                        : 'Bắt buộc nhập: Ghi rõ diễn biến sự việc thực tế, chi tiết lỗi vi phạm hoặc thành tích ghi nhận...'
                  }
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-[#2D3748] focus:outline-none focus:border-[#2D6A4F]"
                ></textarea>
              </div>

              {/* 6. Image Upload (Under 10MB) */}
              <div>
                <label className="block text-slate-700 font-extrabold font-heading mb-1">
                  6. Đính Kèm Hình Ảnh Minh Chứng (Tùy chọn, tối đa 10MB) 🖼️
                </label>

                {imagePreview ? (
                  <div className="relative rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 p-2 space-y-2">
                    <img
                      src={imagePreview}
                      alt="Minh chứng"
                      className="w-full max-h-48 object-cover rounded-xl border border-slate-200"
                    />
                    <button
                      type="button"
                      onClick={removeImage}
                      className="w-full py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs border border-rose-200 transition-all flex items-center justify-center space-x-1"
                    >
                      <span>🗑️ Xóa hình ảnh</span>
                    </button>
                  </div>
                ) : (
                  <label className="flex flex-col items-center justify-center p-4 border-2 border-dashed border-slate-300 hover:border-[#2D6A4F] rounded-2xl cursor-pointer bg-slate-50 hover:bg-emerald-50/40 transition-all">
                    <span className="text-xl mb-1">📷</span>
                    <span className="text-xs font-bold text-[#1B4332]">Bấm để chọn hình ảnh minh chứng</span>
                    <span className="text-[10px] text-slate-400 mt-0.5 font-medium">Hỗ trợ JPG, PNG, WEBP (Dung lượng &lt; 10MB)</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleImageChange}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              {/* Submit Action Button */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className={`w-full py-3.5 rounded-2xl text-white font-extrabold font-heading text-sm shadow-md transition-all flex items-center justify-center gap-2 ${isSubmitting
                    ? 'bg-slate-400 cursor-not-allowed opacity-90'
                    : type === 'vi_pham'
                      ? 'bg-[#DD6B20] hover:bg-[#c05621]'
                      : 'bg-[#2D6A4F] hover:bg-[#1B4332]'
                    }`}
                >
                  {isSubmitting ? (
                    <>
                      <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                      <span>Đang lưu vào Trường dữ liệu...</span>
                    </>
                  ) : (
                    <span>
                      {targetMode === 'shift'
                        ? (type === 'vi_pham'
                          ? `📢 Lập Biên Bản Vi Phạm Cho ${selectedMembersCount} Nhân Sự Ca`
                          : formCategory === 'policy'
                            ? `📖 Lập Biên Bản Nội Quy Cho ${selectedMembersCount} Nhân Sự Ca`
                            : `🌟 Lập Phiếu Ghi Nhận Cho ${selectedMembersCount} Nhân Sự Ca`)
                        : (type === 'vi_pham'
                          ? '📢 Lập Biên Bản Vi Phạm'
                          : formCategory === 'policy'
                            ? '📖 Lập Biên Bản Nội Quy'
                            : '🌟 Lập Phiếu Ghi Nhận')}
                    </span>
                  )}
                </button>
              </div>

            </form>
          </>
        )}

      </div>
    </div>
  );
};
