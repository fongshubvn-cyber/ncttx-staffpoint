import React, { useMemo, useState } from 'react';
import {
  AuthUser,
  DepartmentLine,
  ParameterConfig,
  RegistrationStatus,
  SpeechType,
  Staff,
  StaffRegistration,
} from '../types';
import { getSalaryTierBadge, getStaffBaselineScores } from '../utils/calculator';
import { DEFAULT_DEPARTMENT_OPTIONS, DEFAULT_LOCATION_OPTIONS } from './StaffRegistrationPortal';
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Link2,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  X,
  XCircle,
  Calendar,
  AlertTriangle,
} from 'lucide-react';

export function suggestNextStaffId(staffList: Staff[], deletedStaffIds: string[] = []): string {
  const allIds = [...staffList.map((s) => s.id), ...deletedStaffIds];
  let maxNum = 0;
  allIds.forEach((raw) => {
    const m = String(raw || '').trim().toUpperCase().match(/^TTX(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n) && n > maxNum) maxNum = n;
    }
  });
  return `TTX${String(maxNum + 1).padStart(3, '0')}`;
}

export function getStaffIdInsights(staffList: Staff[], deletedStaffIds: string[] = []) {
  const activeNums = new Set<number>();
  const deletedNums = new Set<number>();
  let maxNum = 0;

  staffList.forEach((s) => {
    const m = String(s.id || '').trim().toUpperCase().match(/^TTX(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n)) {
        activeNums.add(n);
        if (n > maxNum) maxNum = n;
      }
    }
  });

  deletedStaffIds.forEach((raw) => {
    const m = String(raw || '').trim().toUpperCase().match(/^TTX(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (!isNaN(n)) {
        deletedNums.add(n);
        if (n > maxNum) maxNum = n;
      }
    }
  });

  const sortedActive = Array.from(activeNums).sort((a, b) => a - b);
  const recentIds = sortedActive.slice(-3).map((n) => `TTX${String(n).padStart(3, '0')}`);
  const maxActiveNum = sortedActive.length > 0 ? sortedActive[sortedActive.length - 1] : 0;
  const maxActiveId = maxActiveNum > 0 ? `TTX${String(maxActiveNum).padStart(3, '0')}` : 'Chưa có';
  const nextId = `TTX${String(maxNum + 1).padStart(3, '0')}`;

  const gapIds: Array<{ id: string; wasDeleted: boolean }> = [];
  for (let i = 1; i <= maxActiveNum; i++) {
    if (!activeNums.has(i)) {
      gapIds.push({
        id: `TTX${String(i).padStart(3, '0')}`,
        wasDeleted: deletedNums.has(i),
      });
    }
  }

  return {
    nextId,
    maxActiveId,
    recentIds,
    gapIds: gapIds.slice(0, 6),
  };
}

export interface ApproveRegistrationPayload {
  staffId: string;
  name: string;
  department: string;
  line: string;
  assignedLines: string[];
  role: string;
  jobLevel: string;
  status: string;
  location: string;
  speechCapability: SpeechType;
  isManager: boolean;
  reviewNote?: string;
}

interface RegistrationApprovalPanelProps {
  registrations: StaffRegistration[];
  staffList: Staff[];
  deletedStaffIds: string[];
  lines: DepartmentLine[];
  params: ParameterConfig;
  currentUser: AuthUser | null;
  onApprove: (
    registration: StaffRegistration,
    payload: ApproveRegistrationPayload
  ) => Promise<{ ok: boolean; reason?: string; usedDefaultPassword?: boolean }>;
  onReject: (
    registration: StaffRegistration,
    reason: string
  ) => Promise<{ ok: boolean; reason?: string }>;
  onDelete: (registrationId: string) => Promise<{ ok: boolean; reason?: string }>;
}

const JOB_LEVEL_OPTIONS = [
  'Tập sự',
  'Nhân viên',
  'Chuyên viên',
  'Lead',
  'Quản lý',
  'Trưởng phòng',
];

const QUICK_REJECT_REASONS = [
  'Thông tin chưa đầy đủ / chưa chính xác',
  'Hồ sơ bị đăng ký trùng lặp',
  'Sai phòng ban hoặc điểm làm việc',
  'Chưa có xác nhận tiếp nhận từ quản lý',
];

export const RegistrationApprovalPanel: React.FC<RegistrationApprovalPanelProps> = ({
  registrations,
  staffList,
  deletedStaffIds,
  lines,
  params,
  onApprove,
  onReject,
  onDelete,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | RegistrationStatus>('pending');
  const [searchTerm, setSearchTerm] = useState('');
  const [copiedLink, setCopiedLink] = useState(false);

  // Approve modal state
  const [approvingReg, setApprovingReg] = useState<StaffRegistration | null>(null);
  const [assignedId, setAssignedId] = useState('');
  const [approveName, setApproveName] = useState('');
  const [approveDept, setApproveDept] = useState('');
  const [approveLine, setApproveLine] = useState('');
  const [approveAssignedLines, setApproveAssignedLines] = useState<string[]>([]);
  const [approveRole, setApproveRole] = useState('');
  const [approveJobLevel, setApproveJobLevel] = useState('Nhân viên');
  const [approveStatus, setApproveStatus] = useState('Thử việc');
  const [approveLocation, setApproveLocation] = useState(DEFAULT_LOCATION_OPTIONS[0]);
  const [approveSpeech, setApproveSpeech] = useState<SpeechType>('Người nói');
  const [approveIsManager, setApproveIsManager] = useState(false);
  const [approveNote, setApproveNote] = useState('');
  const [approveError, setApproveError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  // Post-approve credential copy banner
  const [approvedSuccess, setApprovedSuccess] = useState<{
    name: string;
    staffId: string;
    usedDefaultPassword: boolean;
  } | null>(null);
  const [copiedAccountMsg, setCopiedAccountMsg] = useState(false);

  // Reject modal state
  const [rejectingReg, setRejectingReg] = useState<StaffRegistration | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [rejectError, setRejectError] = useState('');

  const registerUrl = useMemo(() => {
    if (typeof window === 'undefined') return '/dang-ky';
    return `${window.location.origin}/dang-ky`;
  }, []);

  const counts = useMemo(() => {
    const pending = registrations.filter((r) => r.status === 'pending').length;
    const approved = registrations.filter((r) => r.status === 'approved').length;
    const rejected = registrations.filter((r) => r.status === 'rejected').length;
    return { pending, approved, rejected, all: registrations.length };
  }, [registrations]);

  const filteredList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return [...registrations]
      .filter((r) => (statusFilter === 'all' ? true : r.status === statusFilter))
      .filter((r) => {
        if (!q) return true;
        return (
          (r.name || '').toLowerCase().includes(q) ||
          (r.phone || '').toLowerCase().includes(q) ||
          (r.email || '').toLowerCase().includes(q) ||
          (r.requestCode || '').toLowerCase().includes(q) ||
          (r.assignedStaffId || '').toLowerCase().includes(q) ||
          (r.department || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  }, [registrations, statusFilter, searchTerm]);

  const departmentOptions = useMemo(() => {
    const existing = staffList.map((s) => s.department).filter(Boolean);
    const lineNames = lines.map((l) => l.name).filter(Boolean);
    return Array.from(new Set([...DEFAULT_DEPARTMENT_OPTIONS, ...lineNames, ...existing])).sort();
  }, [staffList, lines]);

  const locationOptions = useMemo(() => {
    return Array.from(new Set([...DEFAULT_LOCATION_OPTIONS]));
  }, []);

  const staffIdInsights = useMemo(
    () => getStaffIdInsights(staffList, deletedStaffIds),
    [staffList, deletedStaffIds]
  );

  const normalizedAssignedId = assignedId.trim().toUpperCase();

  const assignedIdStatus = useMemo(() => {
    if (!normalizedAssignedId) {
      return { kind: 'empty' as const, message: 'Bắt buộc gán mã số nhân viên trước khi duyệt.' };
    }
    if (!/^[A-Z0-9_-]{3,20}$/.test(normalizedAssignedId)) {
      return {
        kind: 'invalid' as const,
        message: 'Mã NV chỉ gồm chữ in hoa, số, gạch ngang/gạch dưới (3–20 ký tự, không dấu cách).',
      };
    }
    if (normalizedAssignedId === 'ADMIN') {
      return { kind: 'duplicate' as const, message: 'Không thể dùng mã hệ thống "ADMIN".' };
    }
    const existingStaff = staffList.find(
      (s) => s.id.trim().toUpperCase() === normalizedAssignedId
    );
    if (existingStaff) {
      return {
        kind: 'duplicate' as const,
        message: `Mã "${normalizedAssignedId}" đang thuộc về ${existingStaff.name}!`,
      };
    }
    const wasDeleted = deletedStaffIds.some(
      (id) => String(id || '').trim().toUpperCase() === normalizedAssignedId
    );
    if (wasDeleted) {
      return {
        kind: 'deleted_reuse' as const,
        message: `Lưu ý: Mã "${normalizedAssignedId}" từng bị xóa trước đó. Xác nhận duyệt sẽ kích hoạt lại mã này.`,
      };
    }
    return {
      kind: 'ok' as const,
      message: `Mã "${normalizedAssignedId}" hợp lệ và chưa được sử dụng.`,
    };
  }, [normalizedAssignedId, staffList, deletedStaffIds]);

  const canSubmitApproveId =
    assignedIdStatus.kind === 'ok' || assignedIdStatus.kind === 'deleted_reuse';

  const openApproveModal = (reg: StaffRegistration) => {
    setApprovingReg(reg);
    // Để trống bắt buộc Admin / Co-Admin chủ động nhập hoặc bấm gợi ý mã số nhân viên
    setAssignedId('');
    setApproveName(reg.name);
    setApproveDept(reg.department || DEFAULT_DEPARTMENT_OPTIONS[0]);
    const initialLine = reg.line || lines[0]?.name || 'Chưa xếp ngạch';
    setApproveLine(initialLine);
    setApproveAssignedLines(initialLine && initialLine !== 'Chưa xếp ngạch' ? [initialLine] : []);
    setApproveRole(reg.role || 'Nhân viên');
    setApproveJobLevel('Nhân viên');
    setApproveStatus('Thử việc');
    setApproveLocation(reg.location || DEFAULT_LOCATION_OPTIONS[0]);
    setApproveSpeech(reg.speechCapability || 'Người nói');
    setApproveIsManager(false);
    setApproveNote('');
    setApproveError('');
  };

  const handleConfirmApprove = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approvingReg) return;
    setApproveError('');

    if (!canSubmitApproveId) {
      setApproveError(assignedIdStatus.message);
      return;
    }

    const cleanId = normalizedAssignedId;

    setIsProcessing(true);
    try {
      const res = await onApprove(approvingReg, {
        staffId: cleanId,
        name: approveName.trim() || approvingReg.name,
        department: approveDept,
        line: approveAssignedLines[0] || approveLine || 'Chưa xếp ngạch',
        assignedLines: approveAssignedLines,
        role: approveRole.trim() || 'Nhân viên',
        jobLevel: approveJobLevel,
        status: approveStatus,
        location: approveLocation,
        speechCapability: approveSpeech,
        isManager: approveIsManager || ['Lead', 'Quản lý', 'Trưởng phòng'].includes(approveJobLevel),
        reviewNote: approveNote.trim() || undefined,
      });

      if (!res.ok) {
        setApproveError(res.reason || 'Không thể duyệt hồ sơ. Vui lòng thử lại!');
        return;
      }

      setApprovedSuccess({
        name: approveName.trim() || approvingReg.name,
        staffId: cleanId,
        usedDefaultPassword: Boolean(res.usedDefaultPassword),
      });
      setApprovingReg(null);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirmReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectingReg) return;
    setRejectError('');
    setIsProcessing(true);
    try {
      const res = await onReject(rejectingReg, rejectReason.trim() || 'Hồ sơ chưa đạt yêu cầu phê duyệt.');
      if (!res.ok) {
        setRejectError(res.reason || 'Không thể từ chối hồ sơ. Vui lòng thử lại!');
        return;
      }
      setRejectingReg(null);
      setRejectReason('');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCopyRegisterLink = async () => {
    try {
      await navigator.clipboard.writeText(registerUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      window.prompt('Sao chép đường dẫn cổng đăng ký nhân sự mới:', registerUrl);
    }
  };

  const handleCopyApprovedInfo = async () => {
    if (!approvedSuccess) return;
    const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
    const msg = [
      `🎉 Chào ${approvedSuccess.name}, tài khoản StaffPoint Nhà của Thời Thanh Xuân của bạn đã được duyệt!`,
      `• Link đăng nhập: ${appUrl}`,
      `• ID đăng nhập (Mã nhân viên): ${approvedSuccess.staffId}`,
      approvedSuccess.usedDefaultPassword
        ? '• Mật khẩu mặc định: 123456 (vui lòng đổi mật khẩu ở lần đăng nhập đầu tiên)'
        : '• Mật khẩu: dùng mật khẩu bạn đã tự đặt khi đăng ký',
    ].join('\n');
    try {
      await navigator.clipboard.writeText(msg);
      setCopiedAccountMsg(true);
      setTimeout(() => setCopiedAccountMsg(false), 2000);
    } catch {
      window.prompt('Sao chép thông tin tài khoản gửi nhân viên:', msg);
    }
  };

  const formatDateTime = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleString('vi-VN', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const previewBaseline = useMemo(() => {
    if (!approvingReg) return null;
    const mockStaff: Staff = {
      id: assignedId || 'TTXNEW',
      name: approveName || approvingReg.name,
      role: approveRole || 'Nhân viên',
      positionCategory: approveJobLevel,
      department: approveDept,
      line: approveAssignedLines[0] || approveLine || 'Chưa xếp ngạch',
      assignedLines: approveAssignedLines,
      speechCapability: approveSpeech,
      location: approveLocation,
      status: approveStatus,
      evaluationCount: 0,
      generalScore: 4.08,
      techScore: 4.08,
      totalScore: 4.08,
      salaryTier: 4,
      jobLevel: approveJobLevel,
      isManager: approveIsManager || ['Lead', 'Quản lý', 'Trưởng phòng'].includes(approveJobLevel),
    };
    return getStaffBaselineScores(mockStaff, params);
  }, [
    approvingReg,
    assignedId,
    approveName,
    approveRole,
    approveJobLevel,
    approveDept,
    approveLine,
    approveAssignedLines,
    approveSpeech,
    approveLocation,
    approveStatus,
    approveIsManager,
    params,
  ]);

  return (
    <div className="space-y-4">
      {/* Shareable Link Card */}
      <div className="bg-gradient-to-r from-[#1B4332] to-teal-800 text-white rounded-3xl p-4 sm:p-5 shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wider text-emerald-200">
            <Link2 className="w-4 h-4" />
            <span>Link Cổng Đăng Ký Cho Nhân Sự Mới</span>
          </div>
          <p className="text-xs text-emerald-50/90 leading-relaxed">
            Gửi link này cho nhân sự mới tự điền thông tin. Hồ sơ gửi lên sẽ tự động báo về chuông Admin & Co-Admin để duyệt.
          </p>
          <div className="inline-flex items-center gap-2 bg-white/10 px-3 py-1 rounded-xl text-xs font-mono text-emerald-100 border border-white/15">
            <span>{registerUrl}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={handleCopyRegisterLink}
          className="px-4 py-2.5 rounded-2xl bg-white text-[#1B4332] hover:bg-emerald-50 text-xs font-extrabold shadow-sm flex items-center justify-center gap-1.5 shrink-0 cursor-pointer active:scale-95 transition-all"
        >
          {copiedLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
          <span>{copiedLink ? 'Đã sao chép!' : 'Sao chép link'}</span>
        </button>
      </div>

      {/* Post-Approve Confirmation Banner */}
      {approvedSuccess && (
        <div className="p-4 bg-emerald-50 border border-emerald-300 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
            <div className="text-xs text-emerald-950">
              <div className="font-black">
                Đã duyệt nhân sự <strong>{approvedSuccess.name}</strong> với mã{' '}
                <span className="font-mono bg-white px-1.5 py-0.5 rounded border border-emerald-300">
                  {approvedSuccess.staffId}
                </span>
              </div>
              <div className="text-emerald-800 mt-0.5">
                {approvedSuccess.usedDefaultPassword
                  ? 'Tài khoản dùng mật khẩu mặc định 123456 (đổi ở lần đăng nhập đầu).'
                  : 'Tài khoản đã kích hoạt bằng mật khẩu nhân sự tự đặt.'}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCopyApprovedInfo}
              className="px-3 py-2 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
            >
              {copiedAccountMsg ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedAccountMsg ? 'Đã chép' : 'Chép tin nhắn gửi NV'}</span>
            </button>
            <button
              type="button"
              onClick={() => setApprovedSuccess(null)}
              className="p-2 text-emerald-700 hover:bg-emerald-100 rounded-xl cursor-pointer"
              title="Đóng thông báo"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Filter Tabs & Search */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
          {(
            [
              { id: 'pending', label: `Chờ duyệt (${counts.pending})`, activeCls: 'bg-amber-500 text-white border-amber-500' },
              { id: 'approved', label: `Đã duyệt (${counts.approved})`, activeCls: 'bg-emerald-600 text-white border-emerald-600' },
              { id: 'rejected', label: `Từ chối (${counts.rejected})`, activeCls: 'bg-rose-600 text-white border-rose-600' },
              { id: 'all', label: `Tất cả (${counts.all})`, activeCls: 'bg-slate-800 text-white border-slate-800' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-extrabold border whitespace-nowrap transition-all cursor-pointer ${
                statusFilter === tab.id
                  ? `${tab.activeCls} shadow-xs`
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Tìm tên, SĐT, mã hồ sơ..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
          />
        </div>
      </div>

      {/* Registration Cards */}
      {filteredList.length === 0 ? (
        <div className="text-center py-12 bg-white rounded-3xl border border-slate-200 space-y-2">
          <UserCheck className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-600">
            {statusFilter === 'pending'
              ? 'Hiện chưa có hồ sơ nào chờ duyệt'
              : 'Không có hồ sơ phù hợp bộ lọc'}
          </p>
          <p className="text-xs text-slate-400">
            Hãy sao chép link đăng ký ở trên để gửi cho nhân sự mới.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredList.map((reg) => (
            <div
              key={reg.id}
              className={`bg-white rounded-3xl p-5 border shadow-xs space-y-3 transition-all ${
                reg.status === 'pending'
                  ? 'border-amber-200/90 hover:border-amber-400'
                  : reg.status === 'approved'
                  ? 'border-emerald-200/80'
                  : 'border-rose-200/80'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-3 min-w-0">
                  <div
                    className={`w-11 h-11 rounded-2xl flex items-center justify-center font-black text-base shrink-0 text-white ${
                      reg.status === 'pending'
                        ? 'bg-gradient-to-br from-amber-500 to-orange-500'
                        : reg.status === 'approved'
                        ? 'bg-gradient-to-br from-emerald-600 to-teal-700'
                        : 'bg-gradient-to-br from-rose-500 to-rose-700'
                    }`}
                  >
                    {(reg.name || '?').slice(0, 1).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-mono text-[10px] font-black">
                        {reg.requestCode}
                      </span>
                      {reg.assignedStaffId && (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 font-mono text-[10px] font-black border border-emerald-200">
                          Mã NV: {reg.assignedStaffId}
                        </span>
                      )}
                      {reg.speechCapability === 'Người điếc/ khiếm thính' && (
                        <span className="px-2 py-0.5 rounded-md bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold">
                          Khiếm thính
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-black text-slate-900 truncate mt-0.5">
                      {reg.name}
                    </h3>
                  </div>
                </div>

                {reg.status === 'pending' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-black shrink-0">
                    <Clock className="w-3 h-3" />
                    Chờ duyệt
                  </span>
                )}
                {reg.status === 'approved' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-black shrink-0">
                    <CheckCircle2 className="w-3 h-3" />
                    Đã duyệt
                  </span>
                )}
                {reg.status === 'rejected' && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-[10px] font-black shrink-0">
                    <XCircle className="w-3 h-3" />
                    Từ chối
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs text-slate-600 bg-slate-50/90 p-3 rounded-2xl border border-slate-100">
                <div className="flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="font-bold text-slate-800">{reg.phone}</span>
                </div>
                {reg.email && (
                  <div className="flex items-center gap-1.5 truncate">
                    <Mail className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                    <span className="truncate">{reg.email}</span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 sm:col-span-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span className="truncate">
                    <strong>{reg.department}</strong> • {reg.line} • {reg.role}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span className="truncate">{reg.location}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                  <span>Gửi: {formatDateTime(reg.createdAt)}</span>
                </div>
                {reg.startDate && (
                  <div className="text-[11px] text-slate-500">
                    Ngày bắt đầu: <strong className="text-slate-700">{reg.startDate}</strong>
                  </div>
                )}
                {reg.dateOfBirth && (
                  <div className="text-[11px] text-slate-500">
                    Ngày sinh: <strong className="text-slate-700">{reg.dateOfBirth}</strong>
                  </div>
                )}
                <div className="text-[11px] text-slate-500 sm:col-span-2">
                  Mật khẩu:{' '}
                  <strong className={reg.hasCustomPassword ? 'text-emerald-700' : 'text-slate-700'}>
                    {reg.hasCustomPassword ? 'Nhân sự đã tự đặt mật khẩu riêng' : 'Dùng mặc định 123456'}
                  </strong>
                </div>
              </div>

              {reg.note && (
                <div className="flex items-start gap-2 text-xs text-slate-600 bg-amber-50/50 border border-amber-100 rounded-xl px-3 py-2">
                  <MessageSquare className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                  <span className="leading-snug">{reg.note}</span>
                </div>
              )}

              {reg.status !== 'pending' && (
                <div
                  className={`text-[11px] px-3 py-2 rounded-xl border ${
                    reg.status === 'approved'
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
                      : 'bg-rose-50/70 border-rose-200 text-rose-900'
                  }`}
                >
                  <div>
                    <strong>{reg.status === 'approved' ? 'Đã duyệt' : 'Từ chối'}</strong>
                    {reg.reviewedByName ? ` bởi ${reg.reviewedByName}` : ''}
                    {reg.reviewedAt ? ` lúc ${formatDateTime(reg.reviewedAt)}` : ''}
                  </div>
                  {reg.reviewNote && (
                    <div className="mt-0.5">
                      Ghi chú: <strong>{reg.reviewNote}</strong>
                    </div>
                  )}
                </div>
              )}

              {/* Actions */}
              <div className="flex items-center gap-2 pt-1">
                {reg.status === 'pending' ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openApproveModal(reg)}
                      className="flex-1 py-2.5 px-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-xs flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Duyệt & Cấp Mã</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setRejectingReg(reg);
                        setRejectReason('');
                        setRejectError('');
                      }}
                      className="py-2.5 px-4 rounded-2xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition-all"
                    >
                      <XCircle className="w-4 h-4" />
                      <span>Từ chối</span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={async () => {
                      if (window.confirm(`Xóa lịch sử hồ sơ ${reg.requestCode} (${reg.name})?`)) {
                        await onDelete(reg.id);
                      }
                    }}
                    className="ml-auto py-2 px-3 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 border border-transparent hover:border-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer transition-all"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Xóa lịch sử</span>
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* APPROVE MODAL */}
      {approvingReg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm overflow-y-auto">
          <div className="bg-white rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4 max-h-[92vh] overflow-y-auto my-auto">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div>
                <span className="text-[10px] font-mono font-black text-amber-800 bg-amber-100 px-2 py-0.5 rounded-md">
                  Hồ sơ: {approvingReg.requestCode}
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-1">
                  Duyệt & Cấp Mã Nhân Sự
                </h3>
                <p className="text-xs text-slate-500">
                  Kiểm tra lại thông tin trước khi chính thức kích hoạt tài khoản
                </p>
              </div>
              <button
                type="button"
                onClick={() => setApprovingReg(null)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {approveError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs font-bold flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <span>{approveError}</span>
              </div>
            )}

            <form onSubmit={handleConfirmApprove} className="space-y-3 text-xs">
              {/* Highlighted Mandatory Employee ID Assignment Box */}
              <div className={`p-3.5 rounded-2xl border space-y-2.5 ${
                assignedIdStatus.kind === 'ok'
                  ? 'bg-emerald-50/70 border-emerald-300'
                  : assignedIdStatus.kind === 'deleted_reuse'
                  ? 'bg-amber-50/80 border-amber-300'
                  : assignedIdStatus.kind === 'duplicate' || assignedIdStatus.kind === 'invalid'
                  ? 'bg-rose-50/70 border-rose-300'
                  : 'bg-amber-50/60 border-amber-300'
              }`}>
                <div className="flex items-center justify-between gap-2">
                  <label className="text-slate-900 font-black text-xs flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-[#1B4332] text-white text-[10px] flex items-center justify-center shrink-0">
                      1
                    </span>
                    <span>
                      Gán Mã Số Nhân Viên (ID Đăng Nhập) <span className="text-rose-500">*</span>
                    </span>
                  </label>
                  <span className="text-[10px] font-bold text-slate-600 bg-white px-2 py-0.5 rounded-md border border-slate-200">
                    Cao nhất: <strong className="font-mono text-[#1B4332]">{staffIdInsights.maxActiveId}</strong>
                  </span>
                </div>

                <input
                  type="text"
                  required
                  autoFocus
                  placeholder={`Nhập mã NV (vd: ${staffIdInsights.nextId})`}
                  value={assignedId}
                  onChange={(e) => setAssignedId(e.target.value.toUpperCase().replace(/\s+/g, ''))}
                  className={`w-full px-3.5 py-2.5 bg-white border-2 rounded-xl font-mono font-black text-sm uppercase tracking-wider focus:outline-none ${
                    assignedIdStatus.kind === 'ok'
                      ? 'border-emerald-500 text-[#1B4332]'
                      : assignedIdStatus.kind === 'deleted_reuse'
                      ? 'border-amber-500 text-amber-900'
                      : assignedIdStatus.kind === 'duplicate' || assignedIdStatus.kind === 'invalid'
                      ? 'border-rose-500 text-rose-700'
                      : 'border-amber-400 text-slate-900'
                  }`}
                />

                <p className="text-[10px] text-slate-600 leading-snug">
                  Mã số này đồng thời là <strong>ID đăng nhập</strong> của nhân sự vào hệ thống StaffPoint.
                </p>

                {/* Quick Pick Buttons */}
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setAssignedId(staffIdInsights.nextId)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-mono font-black border cursor-pointer transition-all ${
                      normalizedAssignedId === staffIdInsights.nextId
                        ? 'bg-[#1B4332] text-white border-[#1B4332]'
                        : 'bg-white text-[#1B4332] border-emerald-300 hover:bg-emerald-50'
                    }`}
                  >
                    + Gợi ý kế tiếp: {staffIdInsights.nextId}
                  </button>
                  {staffIdInsights.gapIds.map((gap) => (
                    <button
                      key={gap.id}
                      type="button"
                      onClick={() => setAssignedId(gap.id)}
                      className={`px-2 py-1 rounded-lg text-[10px] font-mono font-bold border cursor-pointer transition-all ${
                        normalizedAssignedId === gap.id
                          ? 'bg-amber-600 text-white border-amber-600'
                          : 'bg-white text-slate-600 border-slate-300 hover:border-amber-400 hover:text-amber-900'
                      }`}
                      title={gap.wasDeleted ? 'Mã từng bị xóa trước đó' : 'Mã còn trống trong dãy'}
                    >
                      Trống: {gap.id}{gap.wasDeleted ? ' (cũ)' : ''}
                    </button>
                  ))}
                </div>

                {/* Live Validation Status */}
                <div className={`text-[11px] font-bold flex items-center gap-1.5 ${
                  assignedIdStatus.kind === 'ok'
                    ? 'text-emerald-800'
                    : assignedIdStatus.kind === 'deleted_reuse'
                    ? 'text-amber-900'
                    : assignedIdStatus.kind === 'duplicate' || assignedIdStatus.kind === 'invalid'
                    ? 'text-rose-700'
                    : 'text-amber-900'
                }`}>
                  {assignedIdStatus.kind === 'ok' ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  ) : assignedIdStatus.kind === 'duplicate' || assignedIdStatus.kind === 'invalid' ? (
                    <XCircle className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                  )}
                  <span>{assignedIdStatus.message}</span>
                </div>

                {staffIdInsights.recentIds.length > 0 && (
                  <div className="text-[10px] text-slate-500">
                    Các mã gần nhất đang dùng: <span className="font-mono font-bold">{staffIdInsights.recentIds.join(', ')}</span>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  Họ và tên <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={approveName}
                  onChange={(e) => setApproveName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Phòng ban</label>
                  <select
                    value={approveDept}
                    onChange={(e) => setApproveDept(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {departmentOptions.map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Vị trí / Chức danh</label>
                  <input
                    type="text"
                    value={approveRole}
                    onChange={(e) => setApproveRole(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Cấp bậc</label>
                  <select
                    value={approveJobLevel}
                    onChange={(e) => {
                      const val = e.target.value;
                      setApproveJobLevel(val);
                      if (['Lead', 'Quản lý', 'Trưởng phòng'].includes(val)) {
                        setApproveIsManager(true);
                      }
                    }}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {JOB_LEVEL_OPTIONS.map((lvl) => (
                      <option key={lvl} value={lvl}>{lvl}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Trạng thái làm việc</label>
                  <select
                    value={approveStatus}
                    onChange={(e) => setApproveStatus(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="Thử việc">Thử việc</option>
                    <option value="Chính thức">Chính thức</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Điểm làm việc</label>
                  <select
                    value={approveLocation}
                    onChange={(e) => setApproveLocation(e.target.value)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    {locationOptions.map((loc) => (
                      <option key={loc} value={loc}>{loc}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-slate-700 font-bold mb-1">Khả năng giao tiếp</label>
                  <select
                    value={approveSpeech}
                    onChange={(e) => setApproveSpeech(e.target.value as SpeechType)}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="Người nói">Người nói</option>
                    <option value="Người điếc/ khiếm thính">Người điếc/ khiếm thính</option>
                  </select>
                </div>
              </div>

              {/* Assigned Lines Checkboxes */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-2xl space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-800">Ngạch chuyên môn áp dụng:</span>
                  <span className="text-[10px] font-bold bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full">
                    {approveAssignedLines.length} Ngạch
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 max-h-36 overflow-y-auto p-1">
                  {lines.map((l) => {
                    const checked = approveAssignedLines.includes(l.name);
                    return (
                      <label
                        key={l.id}
                        className={`flex items-center gap-2 p-2 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                          checked
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold'
                            : 'bg-white border-slate-200 text-slate-600'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setApproveAssignedLines((prev) => Array.from(new Set([...prev, l.name])));
                            } else {
                              setApproveAssignedLines((prev) => prev.filter((x) => x !== l.name));
                            }
                          }}
                          className="w-3.5 h-3.5 text-emerald-600 rounded shrink-0"
                        />
                        <span className="truncate">{l.name}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <label className="flex items-center gap-2 p-2.5 bg-emerald-50/70 border border-emerald-200 rounded-xl cursor-pointer font-bold text-emerald-950">
                <input
                  type="checkbox"
                  checked={approveIsManager}
                  onChange={(e) => setApproveIsManager(e.target.checked)}
                  className="w-4 h-4 text-emerald-600 rounded"
                />
                <span>Áp dụng Ngạch Quản Lý (Lead / Quản lý / Trưởng phòng)</span>
              </label>

              {previewBaseline && (() => {
                const tBadge = getSalaryTierBadge(previewBaseline.salaryTier);
                return (
                  <div className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl">
                    <span className="font-semibold text-slate-700">Điểm nền ban đầu tự động:</span>
                    <div className="flex items-center gap-2">
                      <strong className="font-mono font-black text-emerald-800 text-sm">
                        {previewBaseline.totalScore.toFixed(2)}
                      </strong>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${tBadge.bgClass} ${tBadge.textClass}`}>
                        {tBadge.name}
                      </span>
                    </div>
                  </div>
                );
              })()}

              <div>
                <label className="block text-slate-700 font-bold mb-1">
                  Ghi chú khi duyệt (tuỳ chọn)
                </label>
                <input
                  type="text"
                  placeholder="VD: Chào mừng bạn gia nhập cửa hàng 9 Triệu Việt Vương!"
                  value={approveNote}
                  onChange={(e) => setApproveNote(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div className="pt-2 flex gap-2 sticky bottom-0 bg-white/95 py-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setApprovingReg(null)}
                  className="flex-1 py-3 rounded-2xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isProcessing || !canSubmitApproveId}
                  className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold shadow-md flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>
                    {isProcessing
                      ? 'Đang duyệt...'
                      : canSubmitApproveId
                      ? `Duyệt & Gán Mã ${normalizedAssignedId}`
                      : 'Nhập Mã NV Để Duyệt'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* REJECT MODAL */}
      {rejectingReg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-white rounded-3xl max-w-md w-full p-5 sm:p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <span className="text-[10px] font-mono font-black text-rose-700 bg-rose-100 px-2 py-0.5 rounded-md">
                  {rejectingReg.requestCode}
                </span>
                <h3 className="text-lg font-black text-slate-900 mt-1">
                  Từ Chối Hồ Sơ: {rejectingReg.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setRejectingReg(null)}
                className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {rejectError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs font-bold">
                {rejectError}
              </div>
            )}

            <form onSubmit={handleConfirmReject} className="space-y-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-slate-500">Chọn nhanh lý do:</span>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_REJECT_REASONS.map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setRejectReason(reason)}
                      className="text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-rose-50 text-slate-700 hover:text-rose-700 border border-slate-200 hover:border-rose-200 cursor-pointer transition-all"
                    >
                      {reason}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  Lý do từ chối (hiển thị khi nhân sự tra cứu hồ sơ)
                </label>
                <textarea
                  rows={3}
                  placeholder="Nhập lý do cụ thể để nhân sự nắm được và đăng ký lại nếu cần..."
                  value={rejectReason}
                  onChange={(e) => setRejectReason(e.target.value)}
                  className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-rose-400 resize-none"
                />
              </div>

              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setRejectingReg(null)}
                  className="flex-1 py-2.5 rounded-2xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isProcessing}
                  className="flex-1 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isProcessing ? 'Đang xử lý...' : 'Xác Nhận Từ Chối'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
