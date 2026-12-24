import React, { useState, useEffect, useMemo } from 'react';
import { Navbar } from './components/Navbar';
import { SummaryView } from './components/SummaryView';
import { IncidentsView } from './components/IncidentsView';
import { StaffView } from './components/StaffView';
import { QuestionsView } from './components/QuestionsView';
import { BaselineView } from './components/BaselineView';
import { ReportView } from './components/ReportView';
import { HistoryView } from './components/HistoryView';
import { GuideView } from './components/GuideView';
import { IncidentFormModal } from './components/IncidentFormModal';
import { LoginModal } from './components/LoginModal';
import { StaffRegistrationPortal } from './components/StaffRegistrationPortal';
import { ApproveRegistrationPayload } from './components/RegistrationApprovalPanel';
import { Option1Layout } from './components/option1/Option1Layout';
import { NotificationPermissionBanner } from './components/NotificationPermissionBanner';

import {
  Staff,
  Question,
  IncidentRecord,
  IncidentType,
  IncidentStatus,
  DepartmentLine,
  BaselinePoint,
  ParameterConfig,
  AuthUser,
  AppNotification,
  StaffRegistration
} from './types';

import {
  initialStaffList,
  initialLines,
  initialQuestions,
  initialIncidents,
  initialBaselinePoints,
  defaultParameters,
  initialPolicyRules
} from './data/seedData';
import {
  isFirebaseConfigured,
  subscribeToCollection,
  saveToCloud,
  fetchDocFromCloud,
  saveIncidentAtomic,
  saveIncidentImage,
  syncIncidentsToCloudAtomic,
  pushSystemAlertToCloud,
  getLastCloudError,
  submitRegistrationAtomic,
  processRegistrationAtomic,
  deleteRegistrationAtomic
} from './config/firebase';
import {
  isDeptHeadOrAboveRole,
  isSystemAdmin,
  getStaffBaselineScores,
  getCalculatedBaselinePoints,
  calculateTotalScore,
  calculateSalaryTier,
  isManagementRole,
  getIncidentTargetPillar
} from './utils/calculator';
import { getPersistedAuthUser, savePersistedAuthUser } from './utils/authCookie';
import { fetchAndParseShiftWorkbook, convertSheetStaffToStaff } from './services/shiftService';
import {
  getSavedNotifications,
  persistNotifications,
  getDismissedNotificationIds,
  addDismissedNotificationIds,
  buildIncidentNotification,
  buildReporterConfirmationNotification,
  classifyCloudErrorReason,
  buildSaveErrorNotificationForReporter,
  buildSaveErrorNotificationForAdmin,
  triggerBrowserNotification,
  playNotificationSound
} from './services/notificationService';

export function App() {
  const [activeTab, setActiveTab] = useState<string>('summary'); // Default: Trang Tổng hợp
  const [isManager, setIsManager] = useState<boolean>(true);
  const [isMobileFrame, setIsMobileFrame] = useState<boolean>(true);
  const [isRefreshingCloud, setIsRefreshingCloud] = useState<boolean>(false);
  const [showGlobalIncidentModal, setShowGlobalIncidentModal] = useState<boolean>(false);
  const [incidentModalTargetId, setIncidentModalTargetId] = useState<string | undefined>(undefined);
  const [incidentModalType, setIncidentModalType] = useState<IncidentType | undefined>(undefined);
  const [showLoginModal, setShowLoginModal] = useState<boolean>(false);
  const [prefillLoginId, setPrefillLoginId] = useState<string>('');
  const [registrationInitialTab, setRegistrationInitialTab] = useState<'register' | 'lookup'>(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      if (sp.get('tab') === 'lookup' || sp.get('mode') === 'lookup') return 'lookup';
    } catch (e) { }
    return 'register';
  });
  const [showRegistrationPortal, setShowRegistrationPortal] = useState<boolean>(() => {
    try {
      const path = (window.location.pathname || '').toLowerCase();
      const sp = new URLSearchParams(window.location.search);
      return (
        path.includes('/dang-ky') ||
        path.includes('/register') ||
        sp.get('register') === '1' ||
        sp.get('mode') === 'register' ||
        sp.get('mode') === 'lookup'
      );
    } catch (e) {
      return false;
    }
  });
  const [registrations, setRegistrations] = useState<StaffRegistration[]>(() => {
    try {
      const saved = localStorage.getItem('ncttx_staff_registrations');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) { }
    return [];
  });
  const isInitialRegSnapshotRef = React.useRef<boolean>(true);
  const knownRegIdsRef = React.useRef<Set<string>>(new Set());
  const [incidentsFilterType, setIncidentsFilterType] = useState<string>('all');
  const [notifications, setNotifications] = useState<AppNotification[]>(() => getSavedNotifications());
  const [toastNotification, setToastNotification] = useState<AppNotification | null>(null);

  const [uiOption, setUiOption] = useState<'default' | 'option1'>(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const queryUi = urlParams.get('ui');
      if (queryUi === 'option1' || queryUi === 'default') {
        localStorage.setItem('ncttx_ui_option', queryUi);
        return queryUi;
      }
    } catch (e) { }

    const saved = localStorage.getItem('ncttx_ui_option');
    return (saved === 'default' || saved === 'option1') ? saved : 'option1';
  });

  const handleOpenIncidentModal = (targetId?: string, type?: IncidentType) => {
    setIncidentModalTargetId(targetId);
    setIncidentModalType(type);
    setShowGlobalIncidentModal(true);
  };

  // Authentication State with Lifetime Cookie & LocalStorage Persistence (100 năm)
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(() => {
    return getPersistedAuthUser();
  });

  const [userPasswords, setUserPasswords] = useState<Record<string, string>>(() => {
    const saved = localStorage.getItem('ncttx_user_passwords');
    return saved ? JSON.parse(saved) : {};
  });

  const notificationsRef = React.useRef<AppNotification[]>(notifications);
  useEffect(() => {
    notificationsRef.current = notifications;
  }, [notifications]);

  const currentUserRef = React.useRef<AuthUser | null>(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const isInitialIncidentsSnapshotRef = React.useRef<boolean>(true);
  const knownIncidentIdsRef = React.useRef<Set<string>>(new Set());
  const dispatchNotifRef = React.useRef<(notif: AppNotification, silent?: boolean) => void>(() => { });
  const syncMissedNotifsRef = React.useRef<(incList: IncidentRecord[], user: AuthUser | null) => void>(() => { });

  // Blacklist các mã nhân sự đã bị xóa để tránh tự động phục hồi khi đồng bộ Google Sheet hay nạp seed
  const [deletedStaffIds, setDeletedStaffIds] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('ncttx_deleted_staff_ids');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // State with LocalStorage Persistence
  const [staffList, setStaffList] = useState<Staff[]>(() => {
    let deletedIds: string[] = [];
    try {
      const savedDeleted = localStorage.getItem('ncttx_deleted_staff_ids');
      if (savedDeleted) deletedIds = JSON.parse(savedDeleted);
    } catch (e) { }

    const saved = localStorage.getItem('ncttx_staff_list');
    const rawList: Staff[] = saved ? JSON.parse(saved) : [...initialStaffList];

    // Lọc bỏ các nhân sự đã từng bị xóa
    const filteredList = rawList.filter(s => !deletedIds.includes(s.id));

    // Tự động bổ sung các nhân sự mới từ danh sách seedData nếu chưa có trong LocalStorage VÀ chưa từng bị xóa
    initialStaffList.forEach(seedStaff => {
      if (!filteredList.some(s => s.id === seedStaff.id) && !deletedIds.includes(seedStaff.id)) {
        filteredList.push(seedStaff);
      }
    });
    const savedParamsRaw = localStorage.getItem('ncttx_params');
    const initialParams = savedParamsRaw ? { ...defaultParameters, ...JSON.parse(savedParamsRaw) } : defaultParameters;
    return filteredList.map(st => {
      const baselines = getStaffBaselineScores(st, initialParams);
      return {
        ...st,
        generalScore: baselines.generalScore,
        techScore: baselines.techScore,
        mgmtScore: baselines.mgmtScore,
        totalScore: baselines.totalScore,
        salaryTier: baselines.salaryTier,
        hasCustomTechScore: false,
        hasCustomMgmtScore: false,
      };
    });
  });

  const [lines, setLines] = useState<DepartmentLine[]>(() => {
    const saved = localStorage.getItem('ncttx_lines');
    return saved ? JSON.parse(saved) : initialLines;
  });

  const [questions, setQuestions] = useState<Question[]>(() => {
    const saved = localStorage.getItem('ncttx_questions');
    return saved ? JSON.parse(saved) : initialQuestions;
  });

  const [incidents, setIncidents] = useState<IncidentRecord[]>(() => {
    try {
      const saved = localStorage.getItem('ncttx_incidents');
      if (saved) {
        const parsed: IncidentRecord[] = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter(i => i && !i.isPurged && !['INC-2026-001', 'INC-2026-002', 'INC-2026-003', 'INC-2026-004'].includes(i.id));
        }
      }
    } catch (e) { }
    return initialIncidents;
  });

  const [params, setParams] = useState<ParameterConfig>(() => {
    const saved = localStorage.getItem('ncttx_params');
    const parsed = saved ? JSON.parse(saved) : {};
    return {
      ...defaultParameters,
      weightGeneralNoMgmt: 0.65,
      weightTechNoMgmt: 0.35,
      weightGeneralWithMgmt: 0.50,
      weightMgmtWithMgmt: 0.30,
      weightTechWithMgmt: 0.20,
      ...parsed,
      baselineScoreCommon: (typeof parsed.baselineScoreCommon === 'number' && parsed.baselineScoreCommon > 0)
        ? parsed.baselineScoreCommon
        : defaultParameters.baselineScoreCommon,
      baselineScoreTmdvStaff: (typeof parsed.baselineScoreTmdvStaff === 'number' && parsed.baselineScoreTmdvStaff > 0)
        ? parsed.baselineScoreTmdvStaff
        : defaultParameters.baselineScoreTmdvStaff,
      baselineScoreTmdvMgmt: (typeof parsed.baselineScoreTmdvMgmt === 'number' && parsed.baselineScoreTmdvMgmt > 0)
        ? parsed.baselineScoreTmdvMgmt
        : defaultParameters.baselineScoreTmdvMgmt,
      baselineScoreNshcStaff: (typeof parsed.baselineScoreNshcStaff === 'number' && parsed.baselineScoreNshcStaff > 0)
        ? parsed.baselineScoreNshcStaff
        : defaultParameters.baselineScoreNshcStaff,
      baselineScoreNshcMgmt: (typeof parsed.baselineScoreNshcMgmt === 'number' && parsed.baselineScoreNshcMgmt > 0)
        ? parsed.baselineScoreNshcMgmt
        : defaultParameters.baselineScoreNshcMgmt,
      policyVersion: '2026_v5',
      policyRules: (parsed.policyRules && Array.isArray(parsed.policyRules) && parsed.policyVersion === '2026_v5' && parsed.policyRules.length >= 9)
        ? parsed.policyRules
        : initialPolicyRules,
      shiftSheetUrl: parsed.shiftSheetUrl || defaultParameters.shiftSheetUrl,
      shiftScanIntervalSeconds: parsed.shiftScanIntervalSeconds || defaultParameters.shiftScanIntervalSeconds,
      defaultShiftPenaltyPoints: (typeof parsed.defaultShiftPenaltyPoints === 'number') ? parsed.defaultShiftPenaltyPoints : -0.5,
      defaultShiftRewardPoints: (typeof parsed.defaultShiftRewardPoints === 'number') ? parsed.defaultShiftRewardPoints : 0.5,
      shiftStaffSheetName: parsed.shiftStaffSheetName || defaultParameters.shiftStaffSheetName,
      staffSyncIntervalHours: (typeof parsed.staffSyncIntervalHours === 'number') ? parsed.staffSyncIntervalHours : 1,
      enableWebNotifications: parsed.enableWebNotifications ?? true,
      vioMinorPoints: (typeof parsed.vioMinorPoints === 'number') ? parsed.vioMinorPoints : -0.5,
    };
  });

  const paramsRef = React.useRef<ParameterConfig>(params);
  useEffect(() => {
    paramsRef.current = params;
  }, [params]);

  const baselinePoints = useMemo(() => getCalculatedBaselinePoints(params), [params]);

  // Track which collections have completed initial Cloud load
  const isCloudLoadedRef = React.useRef<Record<string, boolean>>({});

  // FIREBASE REALTIME CLOUD SYNC
  useEffect(() => {
    if (!isFirebaseConfigured()) return;

    const unsubDeletedStaff = subscribeToCollection('deleted_staff_ids', (cloudData) => {
      if (Array.isArray(cloudData)) {
        setDeletedStaffIds(prev => {
          const merged = Array.from(new Set([...prev, ...cloudData]));
          localStorage.setItem('ncttx_deleted_staff_ids', JSON.stringify(merged));
          return merged;
        });
        setStaffList(prev => {
          const filtered = prev.filter(s => !cloudData.includes(s.id));
          if (filtered.length !== prev.length) {
            localStorage.setItem('ncttx_staff_list', JSON.stringify(filtered));
            return filtered;
          }
          return prev;
        });
      }
    }, []);

    const unsubStaff = subscribeToCollection('staff_list', (cloudData) => {
      isCloudLoadedRef.current['staff_list'] = true;
      if (Array.isArray(cloudData) && cloudData.length > 0) {
        let currentDeletedIds: string[] = [];
        try {
          const savedDeleted = localStorage.getItem('ncttx_deleted_staff_ids');
          if (savedDeleted) currentDeletedIds = JSON.parse(savedDeleted);
        } catch (e) { }

        const activeCloud = cloudData.filter((st: Staff) => !currentDeletedIds.includes(st.id));
        const sanitized = activeCloud.map((st: Staff) => {
          const baselines = getStaffBaselineScores(st, params);
          return {
            ...st,
            generalScore: baselines.generalScore,
            techScore: baselines.techScore,
            mgmtScore: baselines.mgmtScore,
            totalScore: baselines.totalScore,
            salaryTier: baselines.salaryTier,
            hasCustomTechScore: false,
            hasCustomMgmtScore: false,
          };
        });
        setStaffList(sanitized);
        localStorage.setItem('ncttx_staff_list', JSON.stringify(sanitized));
      }
    }, initialStaffList);

    const unsubIncidents = subscribeToCollection('incidents', (cloudData) => {
      isCloudLoadedRef.current['incidents'] = true;
      if (Array.isArray(cloudData)) {
        // Phục hồi và dọn dẹp trên lần nạp snapshot đầu tiên
        if (isInitialIncidentsSnapshotRef.current) {
          isInitialIncidentsSnapshotRef.current = false;
          knownIncidentIdsRef.current = new Set(cloudData.map((i: IncidentRecord) => i.id));

          // Dọn sạch các thông báo rác (ghost notifications) mà mã phiếu không hề tồn tại trong database Cloud
          const validCloudIds = new Set(cloudData.filter((i: IncidentRecord) => !i.isPurged && !i.isDeleted).map((i: IncidentRecord) => i.id));
          setNotifications(prev => {
            const cleaned = prev.filter(n => n.type === 'system' || !n.incidentId || validCloudIds.has(n.incidentId));
            if (cleaned.length !== prev.length) {
              persistNotifications(cleaned);
              notificationsRef.current = cleaned;
            }
            return cleaned;
          });

          // Đồng bộ bù các thông báo từ phiếu Cloud 14 ngày gần nhất mà người dùng chưa nhận (khi đóng app/đổi máy/xóa cache)
          syncMissedNotifsRef.current(cloudData, currentUserRef.current);
        } else {
          // Các snapshot tiếp theo: Phát hiện phiếu mới được ghi nhận thành công từ thiết bị khác
          cloudData.forEach((item: IncidentRecord) => {
            if (item && item.id && !knownIncidentIdsRef.current.has(item.id)) {
              knownIncidentIdsRef.current.add(item.id);
              if (!item.isPurged && !item.isDeleted) {
                const curUser = currentUserRef.current;
                const isUpperViewer = Boolean(
                  curUser && (isSystemAdmin(curUser) || curUser.jobLevel === 'Founder' || curUser.jobLevel === 'Trưởng phòng')
                );
                // Báo cho người bị lập
                if (curUser?.id === item.targetId) {
                  const targetNotif = buildIncidentNotification(item, true);
                  dispatchNotifRef.current(targetNotif, false);
                }
                // Báo xác nhận cho người lập
                if (curUser?.id === item.reporterId) {
                  const reporterNotif = buildReporterConfirmationNotification(item);
                  dispatchNotifRef.current(reporterNotif, false);
                }
                // Admin / Founder / Trưởng phòng nhận thông báo theo dõi toàn hệ thống
                if (isUpperViewer && curUser?.id !== item.targetId && curUser?.id !== item.reporterId) {
                  const adminNotif = buildIncidentNotification(item, false);
                  dispatchNotifRef.current(adminNotif, false);
                }
              }
            }
          });
        }

        setIncidents(prevIncidents => {
          const map = new Map<string, IncidentRecord>();
          // Put cloud items
          cloudData.forEach((item: IncidentRecord) => {
            if (item && item.id) map.set(item.id, item);
          });
          // Preserve local items created during runtime if not in cloudData yet
          let hasMissingInCloud = false;
          prevIncidents.forEach((item: IncidentRecord) => {
            if (item && item.id && !map.has(item.id) && !item.isPurged && !item.isDeleted) {
              if (['INC-2026-001', 'INC-2026-002', 'INC-2026-003', 'INC-2026-004'].includes(item.id)) {
                return;
              }
              // Bảo toàn mọi phiếu hợp lệ đã lập tại local và đẩy đồng bộ lên Cloud
              map.set(item.id, item);
              hasMissingInCloud = true;
            }
          });
          const merged = Array.from(map.values()).sort((a, b) => {
            const dateA = a.createdAt || a.date || a.id || '';
            const dateB = b.createdAt || b.date || b.id || '';
            return dateB.localeCompare(dateA);
          });
          localStorage.setItem('ncttx_incidents', JSON.stringify(merged));
          if (hasMissingInCloud) {
            syncIncidentsToCloudAtomic(merged);
          }
          return merged;
        });
      }
    }, []);

    const unsubQuestions = subscribeToCollection('questions', (cloudData) => {
      isCloudLoadedRef.current['questions'] = true;
      if (Array.isArray(cloudData) && cloudData.length > 0) {
        setQuestions(cloudData);
        localStorage.setItem('ncttx_questions', JSON.stringify(cloudData));
      }
    }, initialQuestions);

    const unsubParams = subscribeToCollection('params', (data) => {
      isCloudLoadedRef.current['params'] = true;
      if (data && typeof data === 'object') {
        setParams(prev => {
          const isOldPolicy = !data.policyVersion || data.policyVersion !== '2026_v5' || !data.policyRules || data.policyRules.length < 9;
          const updated = {
            ...prev,
            ...data,
            policyVersion: '2026_v5',
            policyRules: isOldPolicy ? initialPolicyRules : data.policyRules,
          };
          localStorage.setItem('ncttx_params', JSON.stringify(updated));
          return updated;
        });
      }
    }, defaultParameters);

    const unsubPasswords = subscribeToCollection('user_passwords', (data) => {
      isCloudLoadedRef.current['user_passwords'] = true;
      if (data && typeof data === 'object') {
        setUserPasswords(prev => {
          const updated = { ...prev, ...data };
          localStorage.setItem('ncttx_user_passwords', JSON.stringify(updated));
          return updated;
        });
      }
    }, userPasswords);

    // Lắng nghe cảnh báo lỗi hệ thống (tràn dung lượng, lỗi lưu phiếu...) realtime cho Admin & Người lập
    let isFirstAlertSnap = true;
    const seenAlertIds = new Set<string>();
    const unsubSystemAlerts = subscribeToCollection('system_alerts', (alertsData) => {
      if (!Array.isArray(alertsData)) return;
      const curUser = currentUserRef.current;
      const nowMs = Date.now();
      const dismissedIds = getDismissedNotificationIds();
      alertsData.forEach((al: AppNotification) => {
        if (!al || !al.id || dismissedIds.has(al.id)) return;
        const isUpperViewer = Boolean(
          curUser && (isSystemAdmin(curUser) || curUser.jobLevel === 'Founder' || curUser.jobLevel === 'Trưởng phòng')
        );
        const isForMe = Boolean(
          curUser && (isUpperViewer || al.recipientId === curUser.id || al.recipientId === 'ALL')
        );
        if (isFirstAlertSnap) {
          seenAlertIds.add(al.id);
          // Đưa cảnh báo trong vòng 7 ngày gần nhất vào chuông thông báo (không làm phiền bằng popup nếu cũ hơn 5 phút)
          const createdMs = al.createdAt ? new Date(al.createdAt).getTime() : 0;
          const isWithin7Days = createdMs > 0 && (nowMs - createdMs) < 7 * 24 * 60 * 60 * 1000;
          const isBrandNew = createdMs > 0 && (nowMs - createdMs) < 5 * 60 * 1000;
          if (isWithin7Days && isForMe) {
            dispatchNotifRef.current(al, !isBrandNew);
          }
          return;
        }
        if (!seenAlertIds.has(al.id)) {
          seenAlertIds.add(al.id);
          if (isForMe) {
            dispatchNotifRef.current(al, false);
          }
        }
      });
      isFirstAlertSnap = false;
    });

    // Lắng nghe hồ sơ đăng ký nhân sự mới realtime
    const unsubRegistrations = subscribeToCollection('staff_registrations', (regData) => {
      isCloudLoadedRef.current['staff_registrations'] = true;
      if (Array.isArray(regData)) {
        const sorted = [...regData].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        if (isInitialRegSnapshotRef.current) {
          isInitialRegSnapshotRef.current = false;
          knownRegIdsRef.current = new Set(sorted.map((r: StaffRegistration) => r.id));
        } else {
          const curUser = currentUserRef.current;
          sorted.forEach((reg: StaffRegistration) => {
            if (reg && reg.id && !knownRegIdsRef.current.has(reg.id)) {
              knownRegIdsRef.current.add(reg.id);
              if (reg.status === 'pending' && isSystemAdmin(curUser)) {
                dispatchNotifRef.current({
                  id: `NOTIF-REG-${reg.id}`,
                  recipientId: 'ADMIN',
                  title: `📝 Hồ sơ nhân sự mới: ${reg.name}`,
                  body: `[${reg.requestCode}] ${reg.name} (${reg.phone}) vừa đăng ký vào phòng ${reg.department} • ${reg.location}. Mở tab Nhân Sự → Duyệt đăng ký mới để xử lý.`,
                  type: 'system',
                  createdAt: reg.createdAt || new Date().toISOString(),
                  isRead: false,
                  senderName: reg.name,
                }, false);
              }
            }
          });
        }
        setRegistrations(sorted);
        localStorage.setItem('ncttx_staff_registrations', JSON.stringify(sorted));
      }
    }, []);

    return () => {
      unsubStaff();
      unsubDeletedStaff();
      unsubIncidents();
      unsubQuestions();
      unsubParams();
      unsubPasswords();
      unsubSystemAlerts();
      unsubRegistrations();
    };
  }, []);

  // Sync params to local storage
  useEffect(() => {
    localStorage.setItem('ncttx_params', JSON.stringify(params));
  }, [params]);

  // Sync isManager and isAdmin state when currentUser changes
  useEffect(() => {
    if (currentUser) {
      const isSysAdmin = isSystemAdmin(currentUser);
      setIsManager(currentUser.isManager || isSysAdmin || isDeptHeadOrAboveRole(currentUser));
      localStorage.setItem('ncttx_current_user', JSON.stringify({
        ...currentUser,
        isAdmin: isSysAdmin,
      }));
    } else {
      setIsManager(false);
      localStorage.removeItem('ncttx_current_user');
    }
  }, [currentUser]);

  // Auto-sync currentUser's admin privileges with staffList (e.g. when promoted to Co-Admin)
  useEffect(() => {
    if (currentUser && currentUser.id !== 'ADMIN') {
      const staffMember = staffList.find(s => s.id.trim().toUpperCase() === currentUser.id.trim().toUpperCase());
      if (staffMember) {
        const shouldBeAdmin = isSystemAdmin(staffMember);
        if (currentUser.isAdmin !== shouldBeAdmin) {
          setCurrentUser(prev => prev ? { ...prev, isAdmin: shouldBeAdmin } : null);
        }
      }
    }
  }, [staffList, currentUser]);

  // Ensure Kế Toán line exists and TTX005 is set to Trưởng phòng Kế toán
  useEffect(() => {
    setLines(prev => {
      if (!prev.some(l => l.name === 'Kế Toán' || l.id === 'KE_TOAN')) {
        const keToanLine: DepartmentLine = {
          id: 'KE_TOAN',
          name: 'Kế Toán',
          status: '✅ đủ nội dung',
          applyTrack: 'chuyên môn + quản lý',
          scopeDescription: 'Quản lý tài chính, hạch toán kế toán, bảng lương và cơ cấu thu nhập tổ chức.',
          criteriaType: '20 nhóm tiêu chí quản lý & kế toán',
          levels: 'CM Nhân viên tới Chuyên gia · QL Trưởng phòng Kế toán',
          hasSalesPoint: false,
          matrixSheetName: '📐 Kế Toán',
          questionCount: 15,
        };
        return [keToanLine, ...prev];
      }
      return prev;
    });

    setStaffList(prev => prev.map(s => {
      let item = { ...s };
      if (item.department === 'Kế toán chức năng & Thuế' || item.department === 'Kế toán chức năng' || item.department === 'KẾ TOÁN CHỨC NĂNG & THUẾ') {
        item.department = 'Kế Toán';
      }
      if (item.id === 'TTX005') {
        item = {
          ...item,
          role: 'Trưởng phòng Kế toán',
          positionCategory: 'Head of Accounting',
          department: 'Kế Toán',
          line: 'Kế Toán',
          jobLevel: 'Trưởng phòng',
          isManager: true,
        };
      }
      return item;
    }));
  }, []);

  useEffect(() => {
    localStorage.setItem('ncttx_user_passwords', JSON.stringify(userPasswords));
  }, [userPasswords]);

  // Reference for BroadcastChannel cross-tab realtime synchronization
  const syncChannelRef = React.useRef<BroadcastChannel | null>(null);

  // Initialize BroadcastChannel & Storage Event Listener for Cross-Tab / Cross-Account Realtime Sync
  useEffect(() => {
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      const channel = new BroadcastChannel('ncttx_realtime_sync_channel');
      syncChannelRef.current = channel;

      channel.onmessage = (event) => {
        const { type, payload } = event.data || {};
        if (!payload) return;

        if (type === 'INCIDENTS_UPDATED' && Array.isArray(payload)) {
          setIncidents(payload);
        } else if (type === 'STAFF_UPDATED' && Array.isArray(payload)) {
          setStaffList(payload);
        } else if (type === 'DELETED_STAFF_UPDATED' && Array.isArray(payload)) {
          setDeletedStaffIds(payload);
          setStaffList(prev => prev.filter(s => !payload.includes(s.id)));
        } else if (type === 'QUESTIONS_UPDATED' && Array.isArray(payload)) {
          setQuestions(payload);
        } else if (type === 'LINES_UPDATED' && Array.isArray(payload)) {
          setLines(payload);
        } else if (type === 'PARAMS_UPDATED') {
          setParams(payload);
        }
      };
    }

    const handleStorageChange = (e: StorageEvent) => {
      if (!e.newValue) return;
      try {
        if (e.key === 'ncttx_incidents') {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setIncidents(parsed);
        } else if (e.key === 'ncttx_staff_list') {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setStaffList(parsed);
        } else if (e.key === 'ncttx_deleted_staff_ids') {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setDeletedStaffIds(parsed);
            setStaffList(prev => prev.filter(s => !parsed.includes(s.id)));
          }
        } else if (e.key === 'ncttx_questions') {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setQuestions(parsed);
        } else if (e.key === 'ncttx_lines') {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) setLines(parsed);
        } else if (e.key === 'ncttx_params') {
          const parsed = JSON.parse(e.newValue);
          if (parsed) setParams(parsed);
        }
      } catch (err) { }
    };

    window.addEventListener('storage', handleStorageChange);

    return () => {
      if (syncChannelRef.current) {
        syncChannelRef.current.close();
      }
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  // Helper: Persist and broadcast realtime data sync across all tabs/users & Cloud
  const notifySync = (key: string, payload: any) => {
    const storageKey = `ncttx_${key}`;
    localStorage.setItem(storageKey, JSON.stringify(payload));

    if (syncChannelRef.current) {
      const typeMap: Record<string, string> = {
        incidents: 'INCIDENTS_UPDATED',
        staff_list: 'STAFF_UPDATED',
        deleted_staff_ids: 'DELETED_STAFF_UPDATED',
        questions: 'QUESTIONS_UPDATED',
        lines: 'LINES_UPDATED',
        params: 'PARAMS_UPDATED',
      };
      if (typeMap[key]) {
        syncChannelRef.current.postMessage({
          type: typeMap[key],
          payload,
        });
      }
    }

    if (key === 'incidents' && Array.isArray(payload)) {
      syncIncidentsToCloudAtomic(payload);
    } else {
      saveToCloud(key, payload);
    }
  };

  // Sync state to local storage
  useEffect(() => {
    localStorage.setItem('ncttx_staff_list', JSON.stringify(staffList));
  }, [staffList]);

  useEffect(() => {
    localStorage.setItem('ncttx_lines', JSON.stringify(lines));
  }, [lines]);

  useEffect(() => {
    localStorage.setItem('ncttx_questions', JSON.stringify(questions));
  }, [questions]);

  useEffect(() => {
    localStorage.setItem('ncttx_incidents', JSON.stringify(incidents));
  }, [incidents]);

  // Synchronize authentication session to lifetime cookie and localStorage
  useEffect(() => {
    savePersistedAuthUser(currentUser);
  }, [currentUser]);

  // Handler: Explicit Logout
  const handleLogout = () => {
    savePersistedAuthUser(null);
    setCurrentUser(null);
    setShowLoginModal(false);
  };

  // Handler: Password update
  const handleUpdatePassword = (userId: string, newPass: string) => {
    const cleanId = userId.trim().toUpperCase();
    setUserPasswords(prev => {
      const updated = { ...prev, [cleanId]: newPass };
      localStorage.setItem('ncttx_user_passwords', JSON.stringify(updated));
      saveToCloud('user_passwords', updated);
      if (syncChannelRef.current) {
        syncChannelRef.current.postMessage({
          type: 'PASSWORDS_UPDATED',
          payload: updated,
        });
      }
      return updated;
    });
  };

  // Handler: Reset all staff passwords to default '123456' and force first-login change
  const handleResetAllPasswords = () => {
    setUserPasswords(prev => {
      const updated: Record<string, string> = {};
      staffList.forEach(s => {
        if (s && s.id) {
          updated[s.id.trim().toUpperCase()] = '123456';
        }
      });
      // Keep Admin password intact if already customized, or default to '123456A!'
      updated['ADMIN'] = prev['ADMIN'] || '123456A!';

      localStorage.setItem('ncttx_user_passwords', JSON.stringify(updated));
      saveToCloud('user_passwords', updated);
      if (syncChannelRef.current) {
        syncChannelRef.current.postMessage({
          type: 'PASSWORDS_UPDATED',
          payload: updated,
        });
      }
      return updated;
    });
  };

  // Handler: Manual Refresh All Cloud Data directly from Firestore
  const handleRefreshCloudData = async () => {
    setIsRefreshingCloud(true);
    try {
      const [staffData, incidentData, questionData, paramData, passwordData, deletedData, regData] = await Promise.all([
        fetchDocFromCloud('staff_list'),
        fetchDocFromCloud('incidents'),
        fetchDocFromCloud('questions'),
        fetchDocFromCloud('params'),
        fetchDocFromCloud('user_passwords'),
        fetchDocFromCloud('deleted_staff_ids'),
        fetchDocFromCloud('staff_registrations'),
      ]);

      if (Array.isArray(regData)) {
        const sortedRegs = [...regData].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
        setRegistrations(sortedRegs);
        localStorage.setItem('ncttx_staff_registrations', JSON.stringify(sortedRegs));
      }

      let activeDeletedIds: string[] = deletedStaffIds;
      if (Array.isArray(deletedData)) {
        activeDeletedIds = Array.from(new Set([...deletedStaffIds, ...deletedData]));
        setDeletedStaffIds(activeDeletedIds);
        localStorage.setItem('ncttx_deleted_staff_ids', JSON.stringify(activeDeletedIds));
      }

      if (Array.isArray(staffData) && staffData.length > 0) {
        const activeStaff = staffData.filter((st: Staff) => !activeDeletedIds.includes(st.id));
        const sanitized = activeStaff.map((st: Staff) => {
          const baselines = getStaffBaselineScores(st, params);
          return {
            ...st,
            generalScore: baselines.generalScore,
            techScore: baselines.techScore,
            mgmtScore: baselines.mgmtScore,
            totalScore: baselines.totalScore,
            salaryTier: baselines.salaryTier,
            hasCustomTechScore: false,
            hasCustomMgmtScore: false,
          };
        });
        setStaffList(sanitized);
        localStorage.setItem('ncttx_staff_list', JSON.stringify(sanitized));
      }

      setIncidents(prevIncidents => {
        const map = new Map<string, IncidentRecord>();
        if (Array.isArray(incidentData)) {
          incidentData.forEach((item: IncidentRecord) => {
            if (item && item.id) map.set(item.id, item);
          });
        }
        let hasMissingInCloud = false;
        const now = Date.now();
        prevIncidents.forEach((item: IncidentRecord) => {
          if (item && item.id && !map.has(item.id) && !item.isPurged) {
            if (['INC-2026-001', 'INC-2026-002', 'INC-2026-003', 'INC-2026-004'].includes(item.id)) {
              return;
            }
            const createdTs = item.createdAt ? new Date(item.createdAt).getTime() : 0;
            if (now - createdTs < 15 * 60 * 1000) {
              map.set(item.id, item);
              hasMissingInCloud = true;
            }
          }
        });
        const sorted = Array.from(map.values()).sort((a, b) => {
          const dateA = a.createdAt || a.date || a.id || '';
          const dateB = b.createdAt || b.date || b.id || '';
          return dateB.localeCompare(dateA);
        });
        localStorage.setItem('ncttx_incidents', JSON.stringify(sorted));
        if (hasMissingInCloud) {
          syncIncidentsToCloudAtomic(sorted);
        }
        return sorted;
      });

      if (Array.isArray(questionData) && questionData.length > 0) {
        setQuestions(questionData);
        localStorage.setItem('ncttx_questions', JSON.stringify(questionData));
      }

      if (paramData && typeof paramData === 'object') {
        setParams(prev => ({ ...prev, ...paramData }));
        localStorage.setItem('ncttx_params', JSON.stringify(paramData));
      }

      if (passwordData && typeof passwordData === 'object') {
        setUserPasswords(prev => ({ ...prev, ...passwordData }));
        localStorage.setItem('ncttx_user_passwords', JSON.stringify(passwordData));
      }
    } catch (err) {
      console.error('Lỗi khi tải dữ liệu Cloud:', err);
    } finally {
      setIsRefreshingCloud(false);
    }
  };

  // Notification Dispatcher (hỗ trợ silent=true khi đồng bộ bù lịch sử vào Chuông mà không làm phiền bằng popup hàng loạt)
  const handleDispatchNotification = (notif: AppNotification, silent: boolean = false) => {
    // 1. Deduplication check against in-memory ref
    const isDuplicate = notificationsRef.current.some(n =>
      n.id === notif.id ||
      (notif.incidentId && n.incidentId === notif.incidentId && n.recipientId === notif.recipientId && n.type === notif.type)
    );
    if (isDuplicate) return;

    // 2. Add to state & persist (sorted newest first)
    setNotifications(prev => {
      if (prev.some(n => n.id === notif.id || (notif.incidentId && n.incidentId === notif.incidentId && n.recipientId === notif.recipientId && n.type === notif.type))) {
        return prev;
      }
      const updated = [notif, ...prev]
        .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''))
        .slice(0, 50);
      persistNotifications(updated);
      notificationsRef.current = updated;
      return updated;
    });

    if (silent) return;

    const curUser = currentUserRef.current;
    const isTarget = !curUser || notif.recipientId === curUser.id || notif.recipientId === 'ALL';
    const isUpperViewer = Boolean(
      curUser && (isSystemAdmin(curUser) || curUser.jobLevel === 'Founder' || curUser.jobLevel === 'Trưởng phòng')
    );

    if (isTarget || isUpperViewer) {
      setToastNotification(notif);
      playNotificationSound();
      if (paramsRef.current?.enableWebNotifications !== false) {
        triggerBrowserNotification(notif.title, notif.body);
      }
    }
  };

  // Đồng bộ bù các thông báo từ danh sách phiếu trên Cloud (trong 14 ngày gần nhất)
  // giúp nhân sự / Admin không bao giờ bị trống Chuông thông báo khi mở app sau lúc lập phiếu hoặc sau khi xóa cache
  const syncMissedNotificationsFromCloud = (incList: IncidentRecord[], user: AuthUser | null) => {
    if (!user || !Array.isArray(incList) || incList.length === 0) return;
    const nowMs = Date.now();
    const FOURTEEN_DAYS_MS = 14 * 24 * 60 * 60 * 1000;
    const TWO_MINS_MS = 2 * 60 * 1000;
    const dismissedIds = getDismissedNotificationIds();
    const isUpperViewer = isSystemAdmin(user) || user.jobLevel === 'Founder' || user.jobLevel === 'Trưởng phòng';

    const recentActive = incList
      .filter(inc => {
        if (!inc || !inc.id || inc.isDeleted || inc.isPurged) return false;
        const ts = inc.createdAt ? new Date(inc.createdAt).getTime() : 0;
        if (ts > 0 && (nowMs - ts) > FOURTEEN_DAYS_MS) return false;
        return true;
      })
      .slice(0, 30);

    recentActive.forEach(inc => {
      const ts = inc.createdAt ? new Date(inc.createdAt).getTime() : 0;
      const isJustCreated = ts > 0 && (nowMs - ts) < TWO_MINS_MS;

      if (user.id === inc.targetId) {
        const n = buildIncidentNotification(inc, true);
        if (!dismissedIds.has(n.id)) handleDispatchNotification(n, !isJustCreated);
      } else if (user.id === inc.reporterId) {
        const n = buildReporterConfirmationNotification(inc);
        if (!dismissedIds.has(n.id)) handleDispatchNotification(n, !isJustCreated);
      } else if (isUpperViewer) {
        const n = buildIncidentNotification(inc, false);
        if (!dismissedIds.has(n.id)) handleDispatchNotification(n, !isJustCreated);
      }
    });
  };

  // Keep refs updated
  dispatchNotifRef.current = handleDispatchNotification;
  syncMissedNotifsRef.current = syncMissedNotificationsFromCloud;

  // Khi người dùng đăng nhập (hoặc tải xong danh sách incidents) -> đồng bộ ngay thông báo còn thiếu vào Chuông 🔔
  useEffect(() => {
    if (currentUser && incidents.length > 0) {
      syncMissedNotificationsFromCloud(incidents, currentUser);
    }
  }, [currentUser?.id, incidents.length]);

  const handleMarkNotificationAsRead = (id: string) => {
    setNotifications(prev => {
      const updated = prev.map(n => n.id === id ? { ...n, isRead: true } : n);
      persistNotifications(updated);
      notificationsRef.current = updated;
      return updated;
    });
  };

  const handleMarkAllNotificationsAsRead = () => {
    setNotifications(prev => {
      const updated = prev.map(n => ({ ...n, isRead: true }));
      persistNotifications(updated);
      notificationsRef.current = updated;
      return updated;
    });
  };

  const handleClearAllNotifications = () => {
    const idsToDismiss = notificationsRef.current.map(n => n.id);
    addDismissedNotificationIds(idsToDismiss);
    setNotifications([]);
    persistNotifications([]);
    notificationsRef.current = [];
  };

  // Handler: Add new incident record (accessible to any account)
  // Chỉ gửi thông báo cho Người Lập & Người Bị Lập khi và chỉ khi phiếu đã được ghi nhận thành công vào Database Cloud
  const handleAddIncident = async (newIncident: IncidentRecord): Promise<boolean> => {
    try {
      // 0. Nếu có ảnh minh chứng base64 thô -> tách ra document ảnh riêng trên Cloud ngay
      let incidentToSave = newIncident;
      if (typeof newIncident.imageUrl === 'string' && newIncident.imageUrl.startsWith('data:image/')) {
        const imageRef = await saveIncidentImage(newIncident.imageUrl, newIncident.ticketCode || newIncident.id);
        incidentToSave = { ...newIncident, imageUrl: imageRef };
      }

      // 1. Ghi nhận trực tiếp vào Firestore Database bằng Atomic Transaction
      const isSaved = await saveIncidentAtomic(incidentToSave);

      if (!isSaved) {
        console.warn('saveIncidentAtomic failed, retrying with syncIncidentsToCloudAtomic...');
        const currentList = JSON.parse(localStorage.getItem('ncttx_incidents') || '[]');
        const retryResult = await syncIncidentsToCloudAtomic([incidentToSave, ...currentList]);
        const confirmedInCloud = Array.isArray(retryResult) && retryResult.some(i => i && i.id === incidentToSave.id);
        if (!confirmedInCloud) {
          throw new Error('Trường dữ liệu Cloud không xác nhận lưu phiếu (vui lòng kiểm tra dung lượng/mạng).');
        }
      }

      // Đánh dấu mã phiếu đã được xử lý để tránh snapshot Cloud dội về gửi lặp thông báo
      knownIncidentIdsRef.current.add(incidentToSave.id);

      // 2. KHI VÀ CHỈ KHI DATABASE ĐÃ GHI NHẬN THÀNH CÔNG:
      // Cập nhật State local & LocalStorage
      setIncidents(prev => {
        const updated = [incidentToSave, ...prev.filter(i => i.id !== incidentToSave.id)];
        localStorage.setItem('ncttx_incidents', JSON.stringify(updated));
        return updated;
      });

      // Áp dụng điểm số
      if (incidentToSave.status === 'Đã duyệt' || incidentToSave.status === 'Đã ghi nhận' || incidentToSave.type === 'vi_pham') {
        applyIncidentScoreImpact(incidentToSave);
      }

      // Broadcast qua syncChannel cho các tab cùng trình duyệt
      if (syncChannelRef.current) {
        syncChannelRef.current.postMessage({
          type: 'INCIDENTS_UPDATED',
          payload: [incidentToSave],
        });
      }

      // 3. PHÁT THÔNG BÁO CHO CẢ 2 BÊN (NGƯỜI BỊ LẬP VÀ NGƯỜI LẬP):
      // A. Thông báo cho Người Bị Lập (Target Staff)
      const targetNotif = buildIncidentNotification(incidentToSave, currentUserRef.current?.id === incidentToSave.targetId);
      handleDispatchNotification(targetNotif);

      // B. Thông báo xác nhận cho Người Lập (Reporter Staff)
      if (incidentToSave.reporterId) {
        const reporterNotif = buildReporterConfirmationNotification(incidentToSave);
        handleDispatchNotification(reporterNotif);
      }

      return true;
    } catch (err: any) {
      console.error('Lỗi khi ghi nhận phiếu vào trường dữ liệu:', err);
      const rawErr = err?.message || getLastCloudError() || '';
      const errorReason = classifyCloudErrorReason(rawErr);

      // 1. Gửi thông báo lỗi ngay lập tức cho NGƯỜI LẬP / NGƯỜI CHỤP (hiển thị Toast + Chuông + Push ngay cả khi mất mạng)
      const reporterErrNotif = buildSaveErrorNotificationForReporter(newIncident, errorReason);
      handleDispatchNotification(reporterErrNotif);
      pushSystemAlertToCloud(reporterErrNotif).catch(() => { });

      // 2. Gửi thông báo cảnh báo khẩn cho ADMIN & CO-ADMIN lên kênh system_alerts riêng biệt trên Cloud
      const adminErrNotif = buildSaveErrorNotificationForAdmin(newIncident, errorReason);
      if (isSystemAdmin(currentUserRef.current)) {
        handleDispatchNotification(adminErrNotif);
      }
      pushSystemAlertToCloud(adminErrNotif).catch(() => { });

      alert(`⚠️ KHÔNG THỂ LƯU PHIẾU LÊN HỆ THỐNG!\n\nNguyên nhân: ${errorReason}.\n\n• Phiếu CHƯA được cập nhật lên Trường dữ liệu.\n• Hệ thống đã tự động gửi thông báo lỗi tới bạn và Quản trị viên (Admin).`);
      return false;
    }
  };

  // Handler: Admin & Co-Admin soft-deletes an incident record (moves to Trash Bin)
  const handleDeleteIncident = (incidentId: string) => {
    if (!isSystemAdmin(currentUser)) {
      alert("⚠️ Thao tác bị từ chối: Chỉ quản trị viên (Admin / Co-Admin) mới có quyền xóa phiếu ghi nhận / biên bản!");
      return;
    }
    setIncidents(prev => {
      const targetInc = prev.find(i => i.id === incidentId);
      if (targetInc && !targetInc.isDeleted && (targetInc.status === 'Đã duyệt' || targetInc.type === 'vi_pham')) {
        refundIncidentScoreImpact(targetInc);
      }
      const updated = prev.map(i => {
        if (i.id === incidentId) {
          return {
            ...i,
            isDeleted: true,
            deletedAt: new Date().toISOString(),
            deletedBy: currentUser?.name || 'Admin',
          };
        }
        return i;
      });
      notifySync('incidents', updated);
      return updated;
    });
  };

  // Handler: Admin & Co-Admin restores an incident record from Trash Bin
  const handleRestoreIncident = (incidentId: string) => {
    if (!isSystemAdmin(currentUser)) {
      alert("⚠️ Thao tác bị từ chối: Chỉ quản trị viên (Admin / Co-Admin) mới có quyền khôi phục phiếu!");
      return;
    }
    setIncidents(prev => {
      const targetInc = prev.find(i => i.id === incidentId);
      if (targetInc && targetInc.isDeleted && (targetInc.status === 'Đã duyệt' || targetInc.type === 'vi_pham')) {
        applyIncidentScoreImpact(targetInc);
      }
      const updated = prev.map(i => {
        if (i.id === incidentId) {
          const copy = { ...i };
          delete copy.isDeleted;
          delete copy.deletedAt;
          delete copy.deletedBy;
          copy.restoredAt = new Date().toISOString();
          copy.restoredBy = currentUser?.name || 'Admin';
          return copy;
        }
        return i;
      });
      notifySync('incidents', updated);
      return updated;
    });
  };

  // Handler: Admin & Co-Admin permanently purges an incident record from Trash Bin
  const handlePermanentDeleteIncident = (incidentId: string) => {
    if (!isSystemAdmin(currentUser)) {
      alert("⚠️ Thao tác bị từ chối: Chỉ quản trị viên (Admin / Co-Admin) mới có quyền xóa vĩnh viễn phiếu!");
      return;
    }
    setIncidents(prev => {
      const targetInc = prev.find(i => i.id === incidentId);
      if (targetInc && !targetInc.isDeleted && !targetInc.isPurged && (targetInc.status === 'Đã duyệt' || targetInc.type === 'vi_pham')) {
        refundIncidentScoreImpact(targetInc);
      }
      const updated = prev.map(i => {
        if (i.id === incidentId) {
          return {
            ...i,
            isDeleted: true,
            isPurged: true,
            deletedAt: new Date().toISOString(),
          };
        }
        return i;
      });
      notifySync('incidents', updated);
      return updated;
    });
  };

  // Handler: Staff sends 48h appeal for a violation
  const handleAppealIncident = (incidentId: string, reason: string) => {
    setIncidents(prev => {
      const updated = prev.map(inc => {
        if (inc.id === incidentId) {
          return {
            ...inc,
            status: 'Đang kháng nghị' as const,
            appealReason: reason,
            appealDate: new Date().toISOString().split('T')[0],
            appealStatus: 'pending' as const,
          };
        }
        return inc;
      });
      notifySync('incidents', updated);
      return updated;
    });

    const targetInc = incidents.find(i => i.id === incidentId);
    if (targetInc) {
      handleDispatchNotification({
        id: `NOTIF-APPEAL-${Date.now()}`,
        recipientId: 'ADMIN',
        title: `⚖️ Có kháng nghị biên bản mới`,
        body: `[${currentUser?.name || targetInc.targetName}] đã gửi kháng nghị đối với biên bản "${targetInc.title}": ${reason}`,
        type: 'khang_nghi',
        incidentId,
        createdAt: new Date().toISOString(),
        isRead: false,
        senderName: currentUser?.name || targetInc.targetName,
      });
    }
  };

  // Handler: HR Head / Admin resolves 48h appeal
  const handleResolveAppeal = (incidentId: string, approved: boolean) => {
    setIncidents(prev => {
      const updated = prev.map(inc => {
        if (inc.id === incidentId) {
          const newStatus = approved ? 'Kháng nghị được chấp nhận' as const : 'Kháng nghị bị từ chối' as const;
          if (approved && inc.type === 'vi_pham') {
            refundIncidentScoreImpact(inc);
          }
          return {
            ...inc,
            status: newStatus,
            appealStatus: approved ? ('approved' as const) : ('rejected' as const),
          };
        }
        return inc;
      });
      notifySync('incidents', updated);
      return updated;
    });

    const targetInc = incidents.find(i => i.id === incidentId);
    if (targetInc) {
      handleDispatchNotification({
        id: `NOTIF-RESOLVE-${Date.now()}`,
        recipientId: targetInc.targetId,
        title: approved ? `✅ Kháng nghị được chấp nhận` : `❌ Kháng nghị bị từ chối`,
        body: `Kháng nghị cho biên bản "${targetInc.title}" đã được ban quản lý xem xét và ${approved ? 'chấp thuận (hoàn trả điểm)' : 'từ chối'}.`,
        type: 'khang_nghi',
        incidentId,
        createdAt: new Date().toISOString(),
        isRead: false,
        senderName: currentUser?.name || 'Ban Quản Lý',
      });
    }
  };

  // Helper: Safe number parser
  const safeNum = (val: any, fallback = 5.0): number => {
    const num = Number(val);
    return isNaN(num) ? fallback : num;
  };

  // Helper: Refund points upon approved appeal
  // Helper: Refund score impact when ticket is rejected/deleted
  const refundIncidentScoreImpact = (incident: IncidentRecord) => {
    if (!incident || typeof incident.impactPoints !== 'number' || incident.impactPoints === 0) return;
    const impact = safeNum(incident.impactPoints, 0);
    const pillar = getIncidentTargetPillar(incident);

    setStaffList(prev => {
      const updated = prev.map(staff => {
        if (staff.id === incident.targetId) {
          const baselines = getStaffBaselineScores(staff, params);
          const isMgmt = isManagementRole(staff);
          let curGen = safeNum(staff.generalScore, baselines.generalScore);
          let curTech = safeNum(staff.techScore, baselines.techScore);
          let curMgmt = isMgmt ? safeNum(staff.mgmtScore, baselines.mgmtScore ?? 0) : undefined;

          // Reversing impact: subtract impactPoints!
          if (pillar === 'mgmt' && isMgmt && curMgmt !== undefined) {
            curMgmt = Math.max(0, Math.min(5, Number((curMgmt - impact).toFixed(2))));
          } else if (pillar === 'tech') {
            curTech = Math.max(0, Math.min(5, Number((curTech - impact).toFixed(2))));
          } else {
            curGen = Math.max(0, Math.min(5, Number((curGen - impact).toFixed(2))));
          }

          const newTotalScore = calculateTotalScore(curGen, curTech, curMgmt, params, isMgmt);
          const salaryTier = calculateSalaryTier(newTotalScore, params);

          return {
            ...staff,
            generalScore: curGen,
            techScore: curTech,
            mgmtScore: curMgmt,
            totalScore: newTotalScore,
            salaryTier,
          };
        }
        return staff;
      });
      notifySync('staff_list', updated);
      return updated;
    });
  };

  // Handler: HR / Manager updates incident approval status
  const handleUpdateIncidentStatus = (id: string, status: IncidentStatus) => {
    setIncidents(prev => {
      const targetInc = prev.find(i => i.id === id);
      const updatedList = prev.map(inc => {
        if (inc.id === id) {
          const updated = { ...inc, status };
          if (status === 'Đã duyệt' || status === 'Đã ghi nhận') {
            applyIncidentScoreImpact(updated);
          } else if (status === 'Từ chối' && (targetInc?.status === 'Đã duyệt' || targetInc?.status === 'Đã ghi nhận')) {
            refundIncidentScoreImpact(targetInc);
          }
          return updated;
        }
        return inc;
      });
      notifySync('incidents', updatedList);
      return updatedList;
    });
  };

  // Helper: Apply score impact to target staff
  const applyIncidentScoreImpact = (incident: IncidentRecord) => {
    if (!incident || typeof incident.impactPoints !== 'number' || incident.impactPoints === 0) return;
    const impact = safeNum(incident.impactPoints, 0);
    const pillar = getIncidentTargetPillar(incident);

    setStaffList(prev => {
      const updated = prev.map(staff => {
        if (staff.id === incident.targetId) {
          const baselines = getStaffBaselineScores(staff, params);
          const isMgmt = isManagementRole(staff);
          let curGen = safeNum(staff.generalScore, baselines.generalScore);
          let curTech = safeNum(staff.techScore, baselines.techScore);
          let curMgmt = isMgmt ? safeNum(staff.mgmtScore, baselines.mgmtScore ?? 0) : undefined;

          if (pillar === 'mgmt' && isMgmt && curMgmt !== undefined) {
            curMgmt = Math.max(0, Math.min(5, Number((curMgmt + impact).toFixed(2))));
          } else if (pillar === 'tech') {
            curTech = Math.max(0, Math.min(5, Number((curTech + impact).toFixed(2))));
          } else {
            curGen = Math.max(0, Math.min(5, Number((curGen + impact).toFixed(2))));
          }

          const newTotalScore = calculateTotalScore(curGen, curTech, curMgmt, params, isMgmt);
          const salaryTier = calculateSalaryTier(newTotalScore, params);

          return {
            ...staff,
            generalScore: curGen,
            techScore: curTech,
            mgmtScore: curMgmt,
            totalScore: newTotalScore,
            salaryTier,
          };
        }
        return staff;
      });
      notifySync('staff_list', updated);
      return updated;
    });
  };

  // Handler: Add new staff member
  const handleAddStaff = (newStaff: Staff) => {
    // Nếu nhân sự này từng nằm trong danh sách đã xóa, gỡ khỏi blacklist để kích hoạt lại
    setDeletedStaffIds(prev => {
      if (prev.includes(newStaff.id)) {
        const updated = prev.filter(id => id !== newStaff.id);
        notifySync('deleted_staff_ids', updated);
        return updated;
      }
      return prev;
    });

    setStaffList(prev => {
      const updated = [newStaff, ...prev];
      notifySync('staff_list', updated);
      return updated;
    });
  };

  // Handler: Update existing staff member / toggle co-admin role
  const handleUpdateStaff = (updatedStaff: Staff) => {
    setStaffList(prev => {
      const updated = prev.map(s => s.id === updatedStaff.id ? updatedStaff : s);
      localStorage.setItem('ncttx_staff_list', JSON.stringify(updated));
      saveToCloud('staff_list', updated);
      return updated;
    });

    // If updating the currently logged-in user, immediately update currentUser session state
    if (currentUser && currentUser.id === updatedStaff.id) {
      const isSysAdmin = isSystemAdmin(updatedStaff);
      setCurrentUser(prev => prev ? {
        ...prev,
        name: updatedStaff.name,
        role: updatedStaff.role,
        department: updatedStaff.department,
        jobLevel: updatedStaff.jobLevel,
        isManager: !!updatedStaff.isManager || isSysAdmin || ['Trưởng phòng', 'Founder', 'C-Level', 'Manager'].includes(updatedStaff.jobLevel),
        isAdmin: isSysAdmin,
      } : null);
    }
  };

  // Handler: Delete staff member (protect master ADMIN from deletion)
  const handleDeleteStaff = (staffId: string) => {
    if (staffId.trim().toUpperCase() === 'ADMIN') {
      alert("⚠️ Không thể xóa tài khoản Quản Trị Viên gốc (ADMIN)!");
      return;
    }

    // 1. Ghi nhận vào danh sách blacklist nhân sự đã xóa (không tự động phục hồi khi đồng bộ Google Sheet hay nạp seed)
    setDeletedStaffIds(prev => {
      const updated = Array.from(new Set([...prev, staffId]));
      notifySync('deleted_staff_ids', updated);
      return updated;
    });

    // 2. Loại bỏ khỏi danh sách nhân sự hiện hành
    setStaffList(prev => {
      const updated = prev.filter(s => s.id !== staffId);
      notifySync('staff_list', updated);
      return updated;
    });
  };

  // Handlers: Staff Registration Portal & Admin/Co-Admin Approval Workflow
  const handleOpenRegistrationPortal = (tab: 'register' | 'lookup' = 'register') => {
    setRegistrationInitialTab(tab);
    setShowRegistrationPortal(true);
    try {
      const nextUrl = tab === 'lookup' ? '/dang-ky?tab=lookup' : '/dang-ky';
      window.history.replaceState({}, '', nextUrl);
    } catch (e) { }
  };

  const handleCloseRegistrationPortal = (prefillStaffId?: string) => {
    if (prefillStaffId) setPrefillLoginId(prefillStaffId);
    setShowRegistrationPortal(false);
    try {
      window.history.replaceState({}, '', '/');
    } catch (e) { }
  };

  const handleSubmitRegistration = async (
    registration: StaffRegistration
  ): Promise<{ ok: boolean; reason?: string }> => {
    const res = await submitRegistrationAtomic(registration);
    if (!res.ok) {
      return { ok: false, reason: res.reason };
    }

    knownRegIdsRef.current.add(registration.id);
    if (Array.isArray(res.list)) {
      const sorted = [...res.list].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setRegistrations(sorted);
      localStorage.setItem('ncttx_staff_registrations', JSON.stringify(sorted));
    }

    // Đẩy cảnh báo realtime tới Admin & Co-Admin qua kênh system_alerts
    const alertNotif: AppNotification = {
      id: `NOTIF-REG-${registration.id}`,
      recipientId: 'ADMIN',
      title: `📝 Hồ sơ nhân sự mới: ${registration.name}`,
      body: `[${registration.requestCode}] ${registration.name} (${registration.phone}) vừa đăng ký vào phòng ${registration.department} • ${registration.location}. Mở tab Nhân Sự → Duyệt đăng ký mới để xử lý.`,
      type: 'system',
      createdAt: registration.createdAt || new Date().toISOString(),
      isRead: false,
      senderName: registration.name,
    };
    pushSystemAlertToCloud(alertNotif).catch(() => { });

    return { ok: true };
  };

  const handleApproveRegistration = async (
    registration: StaffRegistration,
    payload: ApproveRegistrationPayload
  ): Promise<{ ok: boolean; reason?: string; usedDefaultPassword?: boolean }> => {
    if (!isSystemAdmin(currentUser)) {
      return { ok: false, reason: 'Chỉ Admin hoặc Co-Admin mới có quyền duyệt nhân sự mới!' };
    }

    const cleanId = payload.staffId.trim().toUpperCase();
    if (!cleanId || !/^[A-Z0-9_-]{3,20}$/.test(cleanId)) {
      return { ok: false, reason: 'Mã nhân viên phải gồm 3–20 ký tự chữ in hoa, số, dấu gạch ngang hoặc gạch dưới!' };
    }
    if (cleanId === 'ADMIN') {
      return { ok: false, reason: 'Không thể dùng mã hệ thống "ADMIN"!' };
    }
    const existingStaff = staffList.find(s => s.id.trim().toUpperCase() === cleanId);
    if (existingStaff) {
      return { ok: false, reason: `Mã nhân viên "${cleanId}" đã thuộc về ${existingStaff.name}!` };
    }

    const nowIso = new Date().toISOString();
    const res = await processRegistrationAtomic(
      registration.id,
      (cur) => ({
        ...cur,
        status: 'approved',
        assignedStaffId: cleanId,
        department: payload.department,
        line: payload.line,
        role: payload.role,
        location: payload.location,
        speechCapability: payload.speechCapability,
        reviewedBy: currentUser?.id || 'ADMIN',
        reviewedByName: currentUser?.name || 'Admin',
        reviewedAt: nowIso,
        reviewNote: payload.reviewNote,
      }),
      { assignStaffId: cleanId }
    );

    if (!res.ok) {
      return { ok: false, reason: res.reason };
    }

    if (Array.isArray(res.list)) {
      const sorted = [...res.list].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setRegistrations(sorted);
      localStorage.setItem('ncttx_staff_registrations', JSON.stringify(sorted));
    }

    // Tạo hồ sơ nhân sự chính thức với điểm nền chuẩn
    const baseTarget: Staff = {
      id: cleanId,
      name: payload.name,
      role: payload.role,
      positionCategory: payload.jobLevel,
      department: payload.department,
      line: payload.line,
      assignedLines: payload.assignedLines.length > 0 ? payload.assignedLines : undefined,
      speechCapability: payload.speechCapability,
      location: payload.location,
      joinDate: registration.startDate || nowIso.split('T')[0],
      status: payload.status,
      evaluationCount: 0,
      generalScore: 4.08,
      techScore: 4.08,
      totalScore: 4.08,
      salaryTier: 4,
      jobLevel: payload.jobLevel,
      isManager: payload.isManager,
      isAdmin: false,
      policyScore: params.defaultPolicyScore ?? 100,
    };
    const baselines = getStaffBaselineScores(baseTarget, params);
    const newStaffObj: Staff = {
      ...baseTarget,
      generalScore: baselines.generalScore,
      techScore: baselines.techScore,
      mgmtScore: baselines.mgmtScore,
      totalScore: baselines.totalScore,
      salaryTier: baselines.salaryTier,
      hasCustomTechScore: false,
      hasCustomMgmtScore: false,
    };

    handleAddStaff(newStaffObj);

    const chosenPass = typeof res.previous?.pendingPassword === 'string'
      ? res.previous.pendingPassword.trim()
      : '';
    const usedDefaultPassword = !chosenPass;
    handleUpdatePassword(cleanId, chosenPass || '123456');

    return { ok: true, usedDefaultPassword };
  };

  const handleRejectRegistration = async (
    registration: StaffRegistration,
    reason: string
  ): Promise<{ ok: boolean; reason?: string }> => {
    if (!isSystemAdmin(currentUser)) {
      return { ok: false, reason: 'Chỉ Admin hoặc Co-Admin mới có quyền từ chối hồ sơ!' };
    }

    const res = await processRegistrationAtomic(registration.id, (cur) => ({
      ...cur,
      status: 'rejected',
      reviewedBy: currentUser?.id || 'ADMIN',
      reviewedByName: currentUser?.name || 'Admin',
      reviewedAt: new Date().toISOString(),
      reviewNote: reason,
    }));

    if (!res.ok) {
      return { ok: false, reason: res.reason };
    }

    if (Array.isArray(res.list)) {
      const sorted = [...res.list].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setRegistrations(sorted);
      localStorage.setItem('ncttx_staff_registrations', JSON.stringify(sorted));
    }

    return { ok: true };
  };

  const handleDeleteRegistration = async (
    registrationId: string
  ): Promise<{ ok: boolean; reason?: string }> => {
    if (!isSystemAdmin(currentUser)) {
      return { ok: false, reason: 'Chỉ Admin hoặc Co-Admin mới có quyền xóa hồ sơ!' };
    }

    const res = await deleteRegistrationAtomic(registrationId);
    if (!res.ok) {
      return { ok: false, reason: res.reason };
    }

    if (Array.isArray(res.list)) {
      const sorted = [...res.list].sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
      setRegistrations(sorted);
      localStorage.setItem('ncttx_staff_registrations', JSON.stringify(sorted));
    }

    return { ok: true };
  };

  // Handler: Sync staff roster directly from Google Sheet (Sheet "👥 Nhân sự điểm bán")
  const handleSyncStaffFromSheet = async (isSilent = false) => {
    try {
      const sheetUrl = params.shiftSheetUrl || undefined;
      const data = await fetchAndParseShiftWorkbook(sheetUrl);
      let addedCount = 0;
      let updatedCount = 0;
      let skippedDeletedCount = 0;

      // Đọc danh sách ID nhân sự đã bị xóa để không nạp lại
      let currentDeletedIds: string[] = [];
      try {
        const savedDeleted = localStorage.getItem('ncttx_deleted_staff_ids');
        if (savedDeleted) currentDeletedIds = JSON.parse(savedDeleted);
      } catch (e) { }

      setStaffList(prev => {
        const list = [...prev];
        data.staffList.forEach(sheetRec => {
          // Bỏ qua nếu nhân sự đã bị Quản lý / Admin xóa khỏi hệ thống
          if (currentDeletedIds.includes(sheetRec.id)) {
            skippedDeletedCount++;
            return;
          }

          const existingIdx = list.findIndex(s => s.id === sheetRec.id);
          if (existingIdx >= 0) {
            const existing = list[existingIdx];
            if (sheetRec.isWorking && existing.status === 'Đã khoá') {
              list[existingIdx] = { ...existing, status: sheetRec.status };
              updatedCount++;
            }
          } else {
            const newStaff = convertSheetStaffToStaff(sheetRec);
            const baselines = getStaffBaselineScores(newStaff, params);
            list.push({
              ...newStaff,
              generalScore: baselines.generalScore,
              techScore: baselines.techScore,
              mgmtScore: baselines.mgmtScore,
              totalScore: baselines.totalScore,
              salaryTier: baselines.salaryTier,
            });
            addedCount++;
          }
        });

        localStorage.setItem('ncttx_staff_list', JSON.stringify(list));
        notifySync('staff_list', list);
        return list;
      });

      localStorage.setItem('ncttx_last_staff_sync_time', Date.now().toString());

      if (addedCount > 0) {
        handleDispatchNotification({
          id: `NOTIF-STAFF-SYNC-${Date.now()}`,
          recipientId: 'ADMIN',
          title: `👥 Tự động cập nhật nhân sự`,
          body: `Hệ thống vừa đồng bộ bổ sung ${addedCount} nhân sự mới từ Google Sheet vào danh sách điểm bán.`,
          type: 'system',
          createdAt: new Date().toISOString(),
          isRead: false,
        });
      }

      if (!isSilent) {
        let msg = `✅ Đồng bộ Google Sheet thành công!\n• Bổ sung mới: ${addedCount} nhân sự\n• Cập nhật trạng thái: ${updatedCount} nhân sự`;
        if (skippedDeletedCount > 0) {
          msg += `\n• Bỏ qua (đã xóa trên hệ thống): ${skippedDeletedCount} nhân sự`;
        }
        msg += `\n• Điểm bán: Cửa hàng số 9 Triệu Việt Vương`;
        alert(msg);
      }
    } catch (err: any) {
      if (!isSilent) {
        alert(`⚠️ Không thể đồng bộ từ Google Sheet:\n${err.message || err}`);
      }
    }
  };

  // Background Auto-Sync Staff: Quét định kỳ 1 tiếng / lần (hoặc theo cấu hình)
  useEffect(() => {
    const syncHours = params.staffSyncIntervalHours ?? 1;
    if (syncHours <= 0) return;
    const syncIntervalMs = syncHours * 60 * 60 * 1000;

    const lastSync = Number(localStorage.getItem('ncttx_last_staff_sync_time') || 0);
    if (!lastSync || Date.now() - lastSync >= syncIntervalMs) {
      handleSyncStaffFromSheet(true);
    }

    const timer = setInterval(() => {
      const last = Number(localStorage.getItem('ncttx_last_staff_sync_time') || 0);
      if (Date.now() - last >= syncIntervalMs) {
        handleSyncStaffFromSheet(true);
      }
    }, 60 * 1000); // Check every minute

    return () => clearInterval(timer);
  }, [params.staffSyncIntervalHours, params.shiftSheetUrl]);

  // Handler: Add new question
  const handleAddQuestion = (newQuestion: Question) => {
    setQuestions(prev => {
      const updated = [newQuestion, ...prev];
      localStorage.setItem('ncttx_questions', JSON.stringify(updated));
      saveToCloud('questions', updated);
      return updated;
    });
    if (newQuestion.category === 'Phòng ban' && newQuestion.lineId) {
      setLines(prev => {
        const updatedLines = prev.map(line => {
          if (line.id === newQuestion.lineId) {
            return {
              ...line,
              status: '✅ đủ nội dung' as const,
              questionCount: (line.questionCount || 0) + 1,
            };
          }
          return line;
        });
        localStorage.setItem('ncttx_lines', JSON.stringify(updatedLines));
        saveToCloud('lines', updatedLines);
        return updatedLines;
      });
    }
  };

  // Handler: Delete question
  const handleDeleteQuestion = (questionId: string) => {
    setQuestions(prev => {
      const updated = prev.filter(q => q.id !== questionId);
      localStorage.setItem('ncttx_questions', JSON.stringify(updated));
      saveToCloud('questions', updated);
      return updated;
    });
  };

  // Handler: Update existing question
  const handleUpdateQuestion = (updatedQuestion: Question) => {
    setQuestions(prev => {
      const updated = prev.map(q => q.id === updatedQuestion.id ? updatedQuestion : q);
      localStorage.setItem('ncttx_questions', JSON.stringify(updated));
      saveToCloud('questions', updated);
      return updated;
    });
  };

  // Handler: Update system parameters (baseline points & weights)
  const handleUpdateParams = (newParams: ParameterConfig) => {
    setParams(newParams);
    localStorage.setItem('ncttx_params', JSON.stringify(newParams));
    saveToCloud('params', newParams);

    // Immediately recalculate all staff baselines and totals with newParams
    setStaffList(prev => {
      const updated = prev.map(st => {
        const baselines = getStaffBaselineScores(st, newParams);
        const approvedIncidents = incidents.filter(
          i => i.targetId === st.id &&
            !i.isDeleted &&
            (i.status === 'Đã duyệt' || i.status === 'Đã ghi nhận')
        );
        let curGen = baselines.generalScore;
        let curTech = baselines.techScore;
        const isMgmt = isManagementRole(st);
        let curMgmt = isMgmt ? (baselines.mgmtScore ?? 0) : undefined;

        approvedIncidents.forEach(inc => {
          if (typeof inc.impactPoints === 'number' && !isNaN(inc.impactPoints) && inc.impactPoints !== 0) {
            const pillar = getIncidentTargetPillar(inc);
            if (pillar === 'mgmt' && isMgmt && curMgmt !== undefined) {
              curMgmt += inc.impactPoints;
            } else if (pillar === 'tech') {
              curTech += inc.impactPoints;
            } else {
              curGen += inc.impactPoints;
            }
          }
        });

        curGen = Math.max(0, Math.min(5, Number(curGen.toFixed(2))));
        curTech = Math.max(0, Math.min(5, Number(curTech.toFixed(2))));
        if (curMgmt !== undefined) {
          curMgmt = Math.max(0, Math.min(5, Number(curMgmt.toFixed(2))));
        }

        const totalScore = calculateTotalScore(curGen, curTech, curMgmt, newParams, isMgmt);
        const salaryTier = calculateSalaryTier(totalScore, newParams);

        return {
          ...st,
          generalScore: curGen,
          techScore: curTech,
          mgmtScore: curMgmt,
          totalScore,
          salaryTier,
          hasCustomTechScore: false,
          hasCustomMgmtScore: false,
        };
      });
      localStorage.setItem('ncttx_staff_list', JSON.stringify(updated));
      saveToCloud('staff_list', updated);
      return updated;
    });
  };

  // IF NOT LOGGED IN: DISPLAY REGISTRATION PORTAL OR STANDALONE LOGIN GATE!
  if (!currentUser) {
    if (showRegistrationPortal) {
      return (
        <StaffRegistrationPortal
          lines={lines}
          existingDepartments={staffList.map(s => s.department).filter(Boolean)}
          registrations={registrations}
          initialTab={registrationInitialTab}
          onSubmitRegistration={handleSubmitRegistration}
          onBackToLogin={handleCloseRegistrationPortal}
        />
      );
    }

    return (
      <LoginModal
        isOpen={true}
        isStandalone={true}
        onClose={() => { }}
        staffList={staffList}
        currentUser={currentUser}
        onLogin={(user) => setCurrentUser(user)}
        onLogout={() => setCurrentUser(null)}
        userPasswords={userPasswords}
        onUpdatePassword={handleUpdatePassword}
        onOpenRegistration={handleOpenRegistrationPortal}
        prefillUserId={prefillLoginId}
      />
    );
  }

  // OFFICIALLY APPLY OPTION 1 AS THE PRIMARY MAIN INTERFACE!
  return (
    <>
      <Option1Layout
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        staffList={staffList}
        incidents={incidents}
        questions={questions}
        lines={lines}
        params={params}
        baselinePoints={baselinePoints}
        onUpdateParams={handleUpdateParams}
        currentUser={currentUser}
        isManager={isManager}
        userPasswords={userPasswords}
        onOpenIncidentModal={handleOpenIncidentModal}
        onOpenLoginModal={() => setShowLoginModal(true)}
        onLogout={handleLogout}
        onAddStaff={handleAddStaff}
        onUpdateStaff={handleUpdateStaff}
        onDeleteStaff={handleDeleteStaff}
        onUpdatePassword={handleUpdatePassword}
        onResetAllPasswords={handleResetAllPasswords}
        onAddQuestion={handleAddQuestion}
        onUpdateQuestion={handleUpdateQuestion}
        onDeleteQuestion={handleDeleteQuestion}
        onAddIncident={handleAddIncident}
        onDeleteIncident={handleDeleteIncident}
        onRestoreIncident={handleRestoreIncident}
        onPermanentDeleteIncident={handlePermanentDeleteIncident}
        onUpdateStatus={handleUpdateIncidentStatus}
        onAppealIncident={handleAppealIncident}
        onResolveAppeal={handleResolveAppeal}
        onRefreshCloud={handleRefreshCloudData}
        isRefreshingCloud={isRefreshingCloud}
        onSyncStaffFromSheet={handleSyncStaffFromSheet}
        registrations={registrations}
        deletedStaffIds={deletedStaffIds}
        onApproveRegistration={handleApproveRegistration}
        onRejectRegistration={handleRejectRegistration}
        onDeleteRegistration={handleDeleteRegistration}
        notifications={notifications}
        onMarkNotificationAsRead={handleMarkNotificationAsRead}
        onMarkAllNotificationsAsRead={handleMarkAllNotificationsAsRead}
        onClearAllNotifications={handleClearAllNotifications}
        toastNotification={toastNotification}
        onCloseToastNotification={() => setToastNotification(null)}
      />

      <IncidentFormModal
        show={showGlobalIncidentModal}
        onClose={() => {
          setShowGlobalIncidentModal(false);
          setIncidentModalTargetId(undefined);
          setIncidentModalType(undefined);
        }}
        staffList={staffList}
        questions={questions}
        lines={lines}
        onAddIncident={handleAddIncident}
        isManager={isManager}
        initialTargetId={incidentModalTargetId}
        initialType={incidentModalType}
        params={params}
        currentUser={currentUser}
        onViewSubmittedList={() => {
          setActiveTab('incidents');
          setIncidentsFilterType('my_submitted');
        }}
        existingIncidents={incidents}
      />

      <LoginModal
        isOpen={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        staffList={staffList}
        currentUser={currentUser}
        onLogin={(user) => setCurrentUser(user)}
        onLogout={handleLogout}
        userPasswords={userPasswords}
        onUpdatePassword={handleUpdatePassword}
      />

      <NotificationPermissionBanner />
    </>
  );
}

