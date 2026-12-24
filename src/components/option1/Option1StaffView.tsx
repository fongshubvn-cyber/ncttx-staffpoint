import React, { useState, useMemo, useEffect } from 'react';
import { Staff, DepartmentLine, ParameterConfig, AuthUser, SpeechType, StaffRegistration } from '../../types';
import { getSalaryTierBadge, calculateTotalScoreForStaff, calculateSalaryTier, calculateTotalScore, getVisibleStaffListForUser, isManagementRole, getStaffBaselineScores, getDepartmentTrackName, isSystemAdmin } from '../../utils/calculator';
import { RegistrationApprovalPanel, ApproveRegistrationPayload } from '../RegistrationApprovalPanel';
import { 
  Users, 
  Search, 
  Plus, 
  VolumeX, 
  X,
  ShieldCheck,
  Lock,
  Building2,
  Layers,
  Grid,
  ListFilter,
  Key,
  ClipboardCheck,
  BookOpen,
  RefreshCw,
  UserPlus,
  BellRing
} from 'lucide-react';

interface Option1StaffViewProps {
  staffList: Staff[];
  lines: DepartmentLine[];
  onAddStaff: (staff: Staff) => void;
  onUpdateStaff?: (staff: Staff) => void;
  onDeleteStaff?: (staffId: string) => void;
  onUpdatePassword?: (userId: string, newPass: string) => void;
  isManager: boolean;
  params: ParameterConfig;
  currentUser: AuthUser | null;
  onOpenIncidentModal?: (targetId?: string, type?: 'ghi_nhan' | 'vi_pham') => void;
  onOpenAdminPasswordModal?: (targetId?: string) => void;
  onSyncStaffFromSheet?: () => Promise<void>;
  registrations?: StaffRegistration[];
  deletedStaffIds?: string[];
  onApproveRegistration?: (
    registration: StaffRegistration,
    payload: ApproveRegistrationPayload
  ) => Promise<{ ok: boolean; reason?: string; usedDefaultPassword?: boolean }>;
  onRejectRegistration?: (
    registration: StaffRegistration,
    reason: string
  ) => Promise<{ ok: boolean; reason?: string }>;
  onDeleteRegistration?: (registrationId: string) => Promise<{ ok: boolean; reason?: string }>;
  initialSection?: 'roster' | 'approvals';
  onSectionChange?: (section: 'roster' | 'approvals') => void;
}

export const Option1StaffView: React.FC<Option1StaffViewProps> = ({
  staffList,
  lines,
  onAddStaff,
  onUpdateStaff,
  onDeleteStaff,
  onUpdatePassword,
  isManager,
  params,
  currentUser,
  onOpenIncidentModal,
  onOpenAdminPasswordModal,
  onSyncStaffFromSheet,
  registrations = [],
  deletedStaffIds = [],
  onApproveRegistration,
  onRejectRegistration,
  onDeleteRegistration,
  initialSection = 'roster',
  onSectionChange,
}) => {
  const [activeSection, setActiveSection] = useState<'roster' | 'approvals'>(initialSection);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const handleChangeSection = (section: 'roster' | 'approvals') => {
    setActiveSection(section);
    if (onSectionChange) onSectionChange(section);
  };

  const pendingRegistrationsCount = useMemo(
    () => registrations.filter((r) => r.status === 'pending').length,
    [registrations]
  );

  const canManageApprovals = Boolean(isSystemAdmin(currentUser) && onApproveRegistration && onRejectRegistration && onDeleteRegistration);
  const [showAddModal, setShowAddModal] = useState(false);
  const [isSyncingSheet, setIsSyncingSheet] = useState(false);
  const [selectedDepartment, setSelectedDepartment] = useState<string>('all');
  const [selectedLine, setSelectedLine] = useState<string>('all');
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [viewMode, setViewMode] = useState<'by_dept' | 'all'>('by_dept');

  const [selectedStaff, setSelectedStaff] = useState<Staff | null>(null);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingStaff, setEditingStaff] = useState<Staff | null>(null);
  const [editNewPass, setEditNewPass] = useState('');

  // New staff form state
  const [newId, setNewId] = useState('');
  const [newName, setNewName] = useState('');
  const [newLine, setNewLine] = useState(lines[0]?.name || '');
  const [newDepartment, setNewDepartment] = useState('Kế Toán');
  const [newRole, setNewRole] = useState('Thành viên');
  const [speechCap, setSpeechCap] = useState<SpeechType>('Người nói');

  const visibleStaff = getVisibleStaffListForUser(currentUser, staffList);

  const departmentOptions = useMemo(() => {
    const defaultDepts = [
      'Kế Toán',
      'Thương mại & Dịch vụ',
      'Sản xuất',
      'Pha chế',
      'Bếp Bánh',
      'Kho & Đóng gói',
      'Bảo vệ',
      'C Suite Level (C-Level)',
      'Founder'
    ];
    const currentDepts = staffList.map(s => s.department).filter(Boolean);
    const lineDepts = lines.map(l => l.name);
    const set = new Set([...defaultDepts, ...lineDepts, ...currentDepts]);
    return Array.from(set).sort();
  }, [staffList, lines]);

  // Extract unique departments
  const departmentsList = Array.from(new Set(visibleStaff.map(s => s.department || 'Phòng ban khác'))).filter(Boolean);

  const filteredStaff = visibleStaff.filter((s) => {
    const deptName = s.department || 'Phòng ban khác';
    const matchesSearch = s.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                          s.id.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesLine = selectedLine === 'all' || s.line === selectedLine;
    const matchesDept = selectedDepartment === 'all' || deptName === selectedDepartment;
    return matchesSearch && matchesLine && matchesDept;
  });

  // Group staff by department
  const departmentGroups = departmentsList.map(dept => {
    const members = filteredStaff.filter(s => (s.department || 'Phòng ban khác') === dept);
    return {
      department: dept,
      members,
    };
  }).filter(g => g.members.length > 0);

  const handleCreateStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newId || !newName) return;

    const targetObj: Staff = {
      id: newId,
      name: newName,
      line: newLine,
      department: newDepartment,
      role: newRole,
      positionCategory: 'Nhân viên',
      speechCapability: speechCap,
      location: 'Đà Lạt',
      status: 'Đang làm việc',
      evaluationCount: 0,
      totalScore: 4.08,
      generalScore: 4.08,
      techScore: 4.08,
      salaryTier: 4,
      jobLevel: 'Nhân viên',
    };
    const baselines = getStaffBaselineScores(targetObj, params);
    const newStaffObj: Staff = {
      ...targetObj,
      generalScore: baselines.generalScore,
      techScore: baselines.techScore,
      mgmtScore: baselines.mgmtScore,
      totalScore: baselines.totalScore,
      salaryTier: baselines.salaryTier,
      hasCustomTechScore: false,
      hasCustomMgmtScore: false,
    };

    onAddStaff(newStaffObj);
    setShowAddModal(false);
    setNewId('');
    setNewName('');
  };

  const handleSaveEditStaff = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingStaff) return;

    const isMgr = !!editingStaff.isManager || isSystemAdmin(editingStaff) || ['Trưởng phòng', 'Founder', 'C-Level', 'Manager', 'Quản lý'].includes(editingStaff.jobLevel);
    const updatedTarget = {
      ...editingStaff,
      isManager: isMgr,
    };
    const baselines = getStaffBaselineScores(updatedTarget, params);

    const updatedToSave: Staff = {
      ...updatedTarget,
      generalScore: baselines.generalScore,
      techScore: baselines.techScore,
      hasCustomTechScore: false,
      mgmtScore: baselines.mgmtScore,
      hasCustomMgmtScore: false,
      totalScore: baselines.totalScore,
      salaryTier: baselines.salaryTier,
    };

    if (onUpdateStaff) {
      onUpdateStaff(updatedToSave);
    }
    if (editNewPass.trim() && onUpdatePassword) {
      onUpdatePassword(editingStaff.id, editNewPass.trim());
      alert(`Đã cập nhật mật khẩu mới cho ${editingStaff.name} thành công!`);
    }

    setShowEditModal(false);
    setEditingStaff(null);
    setEditNewPass('');
  };

  const renderRoleBadge = (staff: Staff, isModal = false) => {
    const roleLower = (staff.role || '').toLowerCase();
    const levelLower = (staff.jobLevel || '').toLowerCase();
    const posLower = (staff.positionCategory || '').toLowerCase();

    const badgeStyle = isModal 
      ? "text-xs px-2 py-0.5 rounded-md font-black shadow-xs flex items-center gap-1 border shrink-0" 
      : "px-2 py-0.5 rounded-md text-[10px] font-black shadow-xs flex items-center gap-1 border shrink-0";

    const isHead = levelLower === 'trưởng phòng' || roleLower.includes('trưởng phòng') || posLower.includes('head');
    if (isHead) {
      return (
        <span className={`${badgeStyle} bg-gradient-to-r from-orange-500 to-amber-500 text-white border-orange-600`}>
          👑 Trưởng Phòng
        </span>
      );
    }

    const isLead = levelLower === 'lead' || roleLower.includes('lead') || posLower.includes('lead');
    if (isLead) {
      return (
        <span className={`${badgeStyle} bg-gradient-to-r from-blue-600 to-indigo-600 text-white border-blue-700`}>
          🎯 Lead
        </span>
      );
    }

    const isManagerRole = levelLower === 'quản lý' || levelLower === 'manager' || roleLower.includes('quản lý') || posLower.includes('manager');
    if (isManagerRole) {
      return (
        <span className={`${badgeStyle} bg-gradient-to-r from-pink-500 to-rose-500 text-white border-pink-600`}>
          👔 Quản Lý
        </span>
      );
    }

    return null;
  };

  const renderStaffCard = (staff: Staff) => {
    const overallScore = calculateTotalScoreForStaff(staff, params);
    const salaryTierNum = calculateSalaryTier(overallScore, params);
    const tier = getSalaryTierBadge(salaryTierNum);
    const isDeaf = staff.speechCapability === 'Người điếc/ khiếm thính';

    return (
      <div
        key={staff.id}
        onClick={() => setSelectedStaff(staff)}
        className="bg-white rounded-3xl p-5 shadow-sm border border-slate-200/80 hover:shadow-md hover:border-emerald-300 transition-all cursor-pointer space-y-4 relative group"
      >
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-600 to-teal-700 text-white flex items-center justify-center text-lg font-bold shadow-md shadow-emerald-600/10 shrink-0">
              {staff.name.substring(0, 1)}
            </div>
            <div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-[10px] font-bold">
                  {staff.id}
                </span>
                {renderRoleBadge(staff)}
                {isSystemAdmin(staff) && staff.id !== 'ADMIN' && (
                  <span className="px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-900 text-[10px] font-black border border-amber-300 flex items-center gap-1">
                    <ShieldCheck className="w-3 h-3 text-amber-700 inline" /> Co-Admin
                  </span>
                )}
                {staff.status === 'Đã khoá' && (
                  <span className="px-1.5 py-0.5 rounded-md bg-rose-50 text-rose-800 text-[10px] font-black border border-rose-300 flex items-center gap-1">
                    <Lock className="w-3 h-3 text-rose-700 inline" /> Đã khoá
                  </span>
                )}
                {isDeaf && (
                  <span className="px-1.5 py-0.5 rounded-md bg-purple-50 text-purple-700 text-[10px] font-bold border border-purple-200 flex items-center gap-1">
                    <VolumeX className="w-3 h-3 inline" /> Khiếm thính
                  </span>
                )}
              </div>
              <h3 className="text-base font-bold text-slate-900 mt-0.5 group-hover:text-emerald-700 transition-colors">
                {staff.name}
              </h3>
            </div>
          </div>

          <span className={`text-[11px] font-bold px-2.5 py-1 rounded-xl border ${tier.bgClass} ${tier.textClass} shrink-0`}>
            {tier.label}
          </span>
        </div>

        <div className="text-xs text-slate-500 space-y-1.5">
          <div className="flex justify-between items-center gap-2">
            <span className="shrink-0 text-slate-400">Phòng ban:</span>
            <span className="font-bold text-slate-800 text-right truncate">{staff.department || 'Chưa xếp'}</span>
          </div>
          <div className="flex justify-between items-center gap-2">
            <span className="shrink-0 text-slate-400">Ngạch / Vị trí:</span>
            <span className="font-semibold text-slate-700 text-right truncate" title={`${staff.line} • ${staff.role}`}>{staff.line} • {staff.role}</span>
          </div>
          <div className="flex justify-between items-center gap-2">
            <span className="shrink-0 text-slate-400">Điểm tổng hợp:</span>
            <span className="font-bold text-emerald-700 text-right font-mono">{overallScore}</span>
          </div>
        </div>

        <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
          <div
            className="bg-emerald-500 h-full rounded-full"
            style={{ width: `${(overallScore / 5) * 100}%` }}
          ></div>
        </div>

        {onOpenIncidentModal && (
          <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2" onClick={(e) => e.stopPropagation()}>
            <button
              onClick={() => onOpenIncidentModal(staff.id, 'ghi_nhan')}
              className="flex-1 py-1.5 px-2 rounded-xl bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-bold transition-all border border-emerald-200/60 flex items-center justify-center gap-1 cursor-pointer"
            >
              <ClipboardCheck className="w-3.5 h-3.5 text-emerald-600" />
              <span>Ghi nhận đóng góp</span>
            </button>
            <button
              onClick={() => onOpenIncidentModal(staff.id, 'vi_pham')}
              className="flex-1 py-1.5 px-2 rounded-xl bg-rose-50 text-rose-700 hover:bg-rose-100 text-[11px] font-bold transition-all border border-rose-200/60 flex items-center justify-center gap-1 cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5 text-rose-600" />
              <span>Nội quy - chấp hành</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="space-y-6 pb-12">
      {/* Admin / Co-Admin Section Switcher: Danh Sách Nhân Sự vs Duyệt Đăng Ký Mới */}
      {canManageApprovals && (
        <div className="space-y-3">
          <div className="inline-flex items-center gap-1.5 bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-xs w-full sm:w-auto">
            <button
              type="button"
              onClick={() => handleChangeSection('roster')}
              className={`flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap ${
                activeSection === 'roster'
                  ? 'bg-[#1B4332] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Danh sách nhân sự ({staffList.length})</span>
            </button>
            <button
              type="button"
              onClick={() => handleChangeSection('approvals')}
              className={`flex-1 sm:flex-none px-4 py-2 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer whitespace-nowrap relative ${
                activeSection === 'approvals'
                  ? 'bg-amber-500 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900 hover:bg-amber-50'
              }`}
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Duyệt đăng ký mới</span>
              {pendingRegistrationsCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black leading-none ${
                    activeSection === 'approvals'
                      ? 'bg-white text-amber-700'
                      : 'bg-amber-500 text-white animate-pulse'
                  }`}
                >
                  {pendingRegistrationsCount}
                </span>
              )}
            </button>
          </div>

          {activeSection === 'roster' && pendingRegistrationsCount > 0 && (
            <button
              type="button"
              onClick={() => handleChangeSection('approvals')}
              className="w-full p-3.5 bg-amber-50 hover:bg-amber-100/90 border border-amber-300 rounded-2xl flex items-center justify-between gap-3 text-left transition-all cursor-pointer shadow-2xs"
            >
              <div className="flex items-center gap-2.5 text-xs text-amber-950 font-bold">
                <span className="w-8 h-8 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                  <BellRing className="w-4 h-4" />
                </span>
                <span>
                  Có <strong>{pendingRegistrationsCount}</strong> hồ sơ nhân sự mới đang chờ Admin / Co-Admin phê duyệt!
                </span>
              </div>
              <span className="text-xs font-black text-amber-800 shrink-0 underline">
                Xem & Duyệt →
              </span>
            </button>
          )}
        </div>
      )}

      {canManageApprovals && activeSection === 'approvals' ? (
        <RegistrationApprovalPanel
          registrations={registrations}
          staffList={staffList}
          deletedStaffIds={deletedStaffIds}
          lines={lines}
          params={params}
          currentUser={currentUser}
          onApprove={onApproveRegistration!}
          onReject={onRejectRegistration!}
          onDelete={onDeleteRegistration!}
        />
      ) : (
      <>
      {/* Header Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white p-5 rounded-3xl shadow-sm border border-slate-200/80">
        <div>
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-600" />
            <h2 className="text-xl font-bold text-slate-900">Danh Sách Nhân Sự ({staffList.length})</h2>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Quản lý phân chia nhân sự theo phòng ban, bậc lương P2 & đánh giá tiêu chí
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto">
          {/* View Mode Toggle Buttons */}
          <div className="bg-slate-100 p-1 rounded-2xl border border-slate-200 flex items-center justify-center shrink-0">
            <button
              onClick={() => setViewMode('by_dept')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                viewMode === 'by_dept'
                  ? 'bg-[#1B4332] text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Sắp xếp & Phân chia nhân sự theo từng Phòng ban"
            >
              <Building2 className="w-3.5 h-3.5" />
              <span>Phòng Ban</span>
            </button>
            <button
              onClick={() => setViewMode('all')}
              className={`flex-1 sm:flex-none px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer ${
                viewMode === 'all'
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
              title="Hiển thị tất cả nhân sự dạng lưới phẳng"
            >
              <Grid className="w-3.5 h-3.5" />
              <span>Tất Cả</span>
            </button>
          </div>

          <div className="flex items-center gap-2 w-full sm:w-auto">
            {onSyncStaffFromSheet && (
              <button
                type="button"
                onClick={async () => {
                  setIsSyncingSheet(true);
                  try {
                    await onSyncStaffFromSheet();
                  } finally {
                    setIsSyncingSheet(false);
                  }
                }}
                disabled={isSyncingSheet}
                className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-r from-teal-600 to-emerald-600 hover:from-teal-700 hover:to-emerald-700 text-white font-extrabold text-xs shadow-sm transition-all whitespace-nowrap active:scale-95 disabled:opacity-50 cursor-pointer"
                title="Đồng bộ danh sách nhân sự từ Google Sheet (Sheet 'Nhân sự điểm bán')"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncingSheet ? 'animate-spin' : ''}`} />
                <span>{isSyncingSheet ? 'Đang đồng bộ...' : 'Đồng bộ Sheet'}</span>
              </button>
            )}

            {isSystemAdmin(currentUser) && (
              <>
                {onOpenAdminPasswordModal && (
                  <button
                    onClick={() => onOpenAdminPasswordModal()}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-extrabold text-xs shadow-sm transition-all whitespace-nowrap active:scale-95 cursor-pointer"
                    title="Quản lý & Đổi mật khẩu thành viên"
                  >
                    <Key className="w-3.5 h-3.5" />
                    <span>Đổi Mật Khẩu</span>
                  </button>
                )}
                <button
                  onClick={() => setShowAddModal(true)}
                  className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-sm transition-all whitespace-nowrap active:scale-95 cursor-pointer"
                  title="Thêm nhân sự mới vào hệ thống"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>+ Thêm Nhân Sự</span>
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="space-y-3">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Tìm theo tên hoặc mã nhân sự (ví dụ: TTX001)..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-3 bg-white rounded-2xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 transition-all shadow-sm"
          />
        </div>

        {/* Scrollable Department Filter Badges */}
        <div className="space-y-2">
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
            <span className="text-[10px] font-extrabold text-slate-400 uppercase shrink-0">Phòng ban:</span>
            <button
              onClick={() => setSelectedDepartment('all')}
              className={`flex-shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all border whitespace-nowrap ${
                selectedDepartment === 'all'
                  ? 'bg-[#1B4332] text-white border-[#1B4332] shadow-sm'
                  : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
              }`}
            >
              🏢 Tất cả phòng ban ({visibleStaff.length})
            </button>

            {departmentsList.map((dept) => {
              const count = visibleStaff.filter(s => (s.department || 'Phòng ban khác') === dept).length;
              return (
                <button
                  key={dept}
                  onClick={() => setSelectedDepartment(dept)}
                  className={`flex-shrink-0 px-3 py-1.5 rounded-xl text-xs font-extrabold transition-all border whitespace-nowrap ${
                    selectedDepartment === dept
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                      : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  🏢 {dept} ({count})
                </button>
              );
            })}
          </div>

          {/* Scrollable Line Badges */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none text-xs">
            <span className="text-[10px] font-extrabold text-slate-400 uppercase shrink-0">Ngạch làm việc:</span>
            <button
              onClick={() => setSelectedLine('all')}
              className={`flex-shrink-0 px-3 py-1 rounded-xl text-[11px] font-bold transition-all border whitespace-nowrap ${
                selectedLine === 'all'
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Tất cả ngạch
            </button>

            {lines.map((line) => {
              const count = visibleStaff.filter(s => s.line === line.name).length;
              return (
                <button
                  key={line.id}
                  onClick={() => setSelectedLine(line.name)}
                  className={`flex-shrink-0 px-3 py-1 rounded-xl text-[11px] font-bold transition-all border whitespace-nowrap ${
                    selectedLine === line.name
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {line.name} ({count})
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Main Staff View Rendering */}
      {viewMode === 'by_dept' ? (
        <div className="space-y-8">
          {departmentGroups.length === 0 ? (
            <div className="text-center py-12 bg-white rounded-3xl border border-slate-200">
              <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-600">Không tìm thấy nhân sự trùng khớp</p>
            </div>
          ) : (
            departmentGroups.map((group) => {
              const deptStaffCount = group.members.length;
              const avgDeptScore = (
                group.members.reduce((sum, s) => sum + calculateTotalScoreForStaff(s, params), 0) / (deptStaffCount || 1)
              ).toFixed(2);

              return (
                <div key={group.department} className="space-y-3">
                  {/* Department Section Header Banner */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-gradient-to-r from-slate-900 via-slate-800 to-[#1B4332] text-white p-3.5 sm:p-4 rounded-xl shadow-sm border border-slate-700/80">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg bg-emerald-500/20 backdrop-blur-md flex items-center justify-center text-emerald-300 font-bold border border-emerald-400/30 shrink-0">
                        <Building2 className="w-5 h-5" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="font-black text-sm sm:text-base tracking-tight text-white">
                            🏢 PHÒNG BAN: {group.department.toUpperCase()}
                          </h3>
                          <span className="bg-emerald-500 text-slate-950 text-[10px] sm:text-xs font-black px-2 sm:px-2.5 py-0.5 rounded-md shadow-xs shrink-0">
                            {deptStaffCount} Nhân sự
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 font-medium mt-0.5">
                          Tập thể nhân sự trực thuộc phòng {group.department}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2 text-xs bg-white/10 backdrop-blur-md px-3 py-1.5 rounded-lg border border-white/10 shrink-0">
                      <span className="text-emerald-200 font-bold">Điểm Trung Bình Phòng:</span>
                      <strong className="text-emerald-400 font-mono font-black text-sm">
                        {avgDeptScore}
                      </strong>
                    </div>
                  </div>

                  {/* Staff Grid inside Department */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {group.members.map((staff) => renderStaffCard(staff))}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        /* Flat Grid View */
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredStaff.length === 0 ? (
            <div className="col-span-full text-center py-12 bg-white rounded-3xl border border-slate-200">
              <Users className="w-10 h-10 text-slate-300 mx-auto mb-2" />
              <p className="text-sm font-bold text-slate-600">Không tìm thấy nhân sự trùng khớp</p>
            </div>
          ) : (
            filteredStaff.map((staff) => renderStaffCard(staff))
          )}
        </div>
      )}

      {/* STAFF DETAIL MODAL */}
      {selectedStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-200 space-y-4 overflow-y-auto max-h-[92vh] my-auto overscroll-contain">
            <div className="flex items-start justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-600 text-white font-black text-xl flex items-center justify-center shadow-md">
                  {selectedStaff.name.substring(0, 1)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-md">
                      Mã: {selectedStaff.id}
                    </span>
                    {renderRoleBadge(selectedStaff, true)}
                    {(() => {
                      const tierNum = calculateSalaryTier(calculateTotalScoreForStaff(selectedStaff, params), params);
                      const tBadge = getSalaryTierBadge(tierNum);
                      return (
                        <span className={`text-xs font-bold px-2 py-0.5 rounded-md border ${tBadge.bgClass} ${tBadge.textClass} ${tBadge.borderClass}`} title={tBadge.meaning}>
                          {tBadge.name} (HS: {tBadge.coefficientStr})
                        </span>
                      );
                    })()}
                  </div>
                  <h3 className="text-lg font-black text-slate-900 mt-1">{selectedStaff.name}</h3>
                </div>
              </div>

              <button onClick={() => setSelectedStaff(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 space-y-2">
                <div className="flex justify-between">
                  <span className="text-slate-500">Phòng Ban Trực Thuộc:</span>
                  <strong className="text-slate-900">{selectedStaff.department || 'Chưa phân chia'}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Ngạch Chuyên Môn:</span>
                  <strong className="text-slate-900">{selectedStaff.line}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Vị Trí / Chức Danh:</span>
                  <strong className="text-slate-900">{selectedStaff.role}</strong>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Khả Năng Giao Tiếp:</span>
                  <strong className="text-slate-900">{selectedStaff.speechCapability}</strong>
                </div>
              </div>

              {(() => {
                const baselines = getStaffBaselineScores(selectedStaff, params);
                const trackInfo = getDepartmentTrackName(selectedStaff.line);
                const isMgmt = baselines.isManager;
                const wGen = baselines.weights.general;
                const wTech = baselines.weights.tech;
                const wMgmt = baselines.weights.mgmt;
                const totalScore = baselines.totalScore;

                return (
                  <div className="p-4 bg-emerald-50/80 rounded-2xl border border-emerald-200 space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="font-extrabold text-emerald-900">Điểm Đánh Giá Công Việc:</span>
                      <strong className="text-base font-black text-emerald-700 font-mono">
                        {totalScore.toFixed(2)}
                      </strong>
                    </div>
                    <div className="flex justify-between text-[#2D6A4F]">
                      <span>• Văn Hóa & Thái Độ ({Math.round(wGen * 100)}%):</span>
                      <strong className="font-mono">{selectedStaff.generalScore?.toFixed(2) ?? '4.08'}</strong>
                    </div>
                    <div className="flex justify-between text-[#2D6A4F]">
                      <span>• {baselines.isTechAssigned ? `${trackInfo.fullName} (${Math.round(wTech * 100)}%):` : `Chưa xếp ngạch (${Math.round(wTech * 100)}%):`}</span>
                      <strong className={`font-mono ${baselines.isTechAssigned ? '' : 'text-slate-400'}`}>{baselines.techScore.toFixed(2)}</strong>
                    </div>
                    <div className="flex justify-between text-[#2D6A4F]">
                      <span>• Ngạch Quản Lý ({isMgmt ? Math.round(wMgmt * 100) : 0}%):</span>
                      <strong className={`font-mono ${isMgmt && baselines.isMgmtAssigned ? '' : 'text-slate-400'}`}>
                        {isMgmt && baselines.isMgmtAssigned
                          ? (selectedStaff.mgmtScore?.toFixed(2) ?? baselines.mgmtScore?.toFixed(2) ?? '0.00')
                          : '0.00 (Chưa xếp ngạch)'}
                      </strong>
                    </div>
                    <div className="pt-1 text-[10px] text-slate-500 font-medium">
                      💡 Tiêu chí: {baselines.formulaStr}
                    </div>
                    <div className="flex flex-col gap-1 text-[#2D6A4F] pt-1 border-t border-emerald-200/60">
                      <div className="flex justify-between items-center">
                        <span>• Ngạch Chuyên Môn đảm nhận:</span>
                        <span className="font-bold text-[11px] font-mono">
                          {(selectedStaff.assignedLines || [selectedStaff.line]).filter(Boolean).length} Ngạch
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1 justify-end">
                        {(selectedStaff.assignedLines && selectedStaff.assignedLines.length > 0
                          ? selectedStaff.assignedLines
                          : [selectedStaff.line]
                        ).map((lName) => (
                          <span key={lName} className="text-[10px] bg-emerald-100 text-emerald-900 font-bold px-2 py-0.5 rounded-md border border-emerald-200">
                            {lName}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Action buttons for admin */}
              {isSystemAdmin(currentUser) && (
                <div className="pt-2 flex flex-col sm:flex-row gap-2">
                  <button
                    onClick={() => {
                      setEditingStaff(selectedStaff);
                      setShowEditModal(true);
                      setSelectedStaff(null);
                    }}
                    className="flex-1 py-2.5 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 transition-all text-center"
                  >
                    ✏️ Chỉnh Sửa
                  </button>
                  {onOpenAdminPasswordModal && (
                    <button
                      onClick={() => {
                        const targetId = selectedStaff.id;
                        setSelectedStaff(null);
                        onOpenAdminPasswordModal(targetId);
                      }}
                      className="px-3.5 py-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-900 font-bold border border-amber-300 transition-all text-center flex items-center justify-center gap-1"
                      title="Đổi mật khẩu cho nhân sự này"
                    >
                      <Key className="w-4 h-4 text-amber-600" />
                      <span>Đổi MK</span>
                    </button>
                  )}
                  {onDeleteStaff && (
                    <button
                      onClick={() => {
                        if (window.confirm(`⚠️ Bạn có chắc muốn xóa nhân sự ${selectedStaff.name} (${selectedStaff.id}) khỏi hệ thống?\n\nNhân sự này sẽ bị xóa và hệ thống sẽ đưa vào danh sách loại trừ (không tự động phục hồi lại từ Google Sheet).`)) {
                          onDeleteStaff(selectedStaff.id);
                          setSelectedStaff(null);
                        }
                      }}
                      className="px-4 py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold border border-rose-200"
                    >
                      Xóa
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ADD STAFF MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] my-auto flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">Thêm Nhân Sự Mới</h3>
                <p className="text-[11px] text-slate-500 font-medium">Tạo hồ sơ và thiết lập ngạch làm việc</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateStaff} className="p-4 sm:p-6 overflow-y-auto space-y-3.5 text-xs flex-1 overscroll-contain">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Mã Nhân Sự (VD: TTX031)</label>
                <input
                  type="text"
                  required
                  placeholder="TTX031"
                  value={newId}
                  onChange={(e) => setNewId(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Họ và Tên</label>
                <input
                  type="text"
                  required
                  placeholder="Nguyễn Văn A"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Phòng Ban Trực Thuộc</label>
                <select
                  value={newDepartment}
                  onChange={(e) => setNewDepartment(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                >
                  {departmentOptions.map((dept) => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Ngạch Làm Việc</label>
                <select
                  value={newLine}
                  onChange={(e) => setNewLine(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                >
                  <option value="Chưa xếp ngạch">Chưa xếp ngạch (Điểm = 0.00)</option>
                  {lines.filter(l => l.name !== 'Chưa xếp ngạch').map((l) => (
                    <option key={l.id} value={l.name}>{l.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Vị Trí / Chức Danh</label>
                <input
                  type="text"
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Khả năng giao tiếp</label>
                <select
                  value={speechCap}
                  onChange={(e) => setSpeechCap(e.target.value as SpeechType)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                >
                  <option value="Người nói">Người nói</option>
                  <option value="Người điếc/ khiếm thính">Người điếc/ khiếm thính</option>
                </select>
              </div>

              <div className="pt-3 flex gap-2 sticky bottom-0 bg-white/95 backdrop-blur-xs py-2 border-t border-slate-100 -mx-1 px-1">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="flex-1 py-3 rounded-2xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 transition-all cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold font-heading text-xs shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                >
                  Tạo Nhân Sự ✨
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* EDIT STAFF MODAL */}
      {showEditModal && editingStaff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-900/60 backdrop-blur-sm overflow-y-auto animate-fade-in">
          <div className="bg-white rounded-3xl max-w-lg w-full max-h-[92vh] my-auto flex flex-col shadow-2xl border border-slate-200 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between shrink-0 bg-white">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">Chỉnh Sửa Nhân Sự: {editingStaff.name}</h3>
                <p className="text-[11px] text-slate-500 font-medium">Toàn quyền Admin: cập nhật chức danh, ngạch và quyền hạn</p>
              </div>
              <button
                type="button"
                onClick={() => setShowEditModal(false)}
                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEditStaff} className="p-4 sm:p-6 overflow-y-auto space-y-3.5 text-xs flex-1 overscroll-contain">
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Họ và Tên</label>
                <input
                  type="text"
                  required
                  value={editingStaff.name}
                  onChange={(e) => setEditingStaff({ ...editingStaff, name: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Phòng Ban Trực Thuộc</label>
                <select
                  value={editingStaff.department || departmentOptions[0] || 'Kế Toán'}
                  onChange={(e) => setEditingStaff({ ...editingStaff, department: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                >
                  {departmentOptions.map((dept) => (
                    <option key={dept} value={dept}>{dept}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Ngạch Làm Việc</label>
                <select
                  value={editingStaff.line || 'Chưa xếp ngạch'}
                  onChange={(e) => setEditingStaff({ ...editingStaff, line: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                >
                  <option value="Chưa xếp ngạch">Chưa xếp ngạch (Điểm = 0.00)</option>
                  {lines.filter(l => l.name !== 'Chưa xếp ngạch').map((l) => (
                    <option key={l.id} value={l.name}>{l.name}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Vị Trí / Chức Danh</label>
                <input
                  type="text"
                  value={editingStaff.role}
                  onChange={(e) => setEditingStaff({ ...editingStaff, role: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                />
              </div>

              {(editingStaff.isManager || ['Trưởng phòng', 'Founder', 'C-Level', 'Manager', 'Quản lý', 'Lead'].includes(editingStaff.jobLevel)) && (
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Ngạch Quản Lý</label>
                  <select
                    value={editingStaff.managementTrack || (editingStaff.line && editingStaff.line !== 'Chưa xếp ngạch' ? `Quản lý ${editingStaff.line}` : 'Chưa xếp ngạch')}
                    onChange={(e) => setEditingStaff({ ...editingStaff, managementTrack: e.target.value })}
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-bold"
                  >
                    <option value="Chưa xếp ngạch">Chưa xếp ngạch (Điểm = 0.00)</option>
                    <option value="Quản lý Thương Mại & Dịch Vụ">Quản lý Thương Mại & Dịch Vụ</option>
                    <option value="Quản lý Nhân Sự - HC - PC">Quản lý Nhân Sự - HC - PC</option>
                    <option value="Quản lý Kế Toán">Quản lý Kế Toán</option>
                    <option value="Quản lý Sản Xuất">Quản lý Sản Xuất</option>
                    <option value="Quản lý Pha Chế & Bếp">Quản lý Pha Chế & Bếp</option>
                    <option value="Quản lý Chung">Quản lý Chung / Tuyến khác</option>
                  </select>
                </div>
              )}

              {/* Điểm Nền Tự Động Từ Hệ Thống (Đã tắt tùy chỉnh riêng lẻ) */}
              {(() => {
                const isMgr = !!editingStaff.isManager || isSystemAdmin(editingStaff) || ['Trưởng phòng', 'Founder', 'C-Level', 'Manager', 'Quản lý'].includes(editingStaff.jobLevel);
                const baselines = getStaffBaselineScores({ ...editingStaff, isManager: isMgr }, params);
                const tBadge = getSalaryTierBadge(baselines.salaryTier);
                return (
                  <div className="p-3.5 bg-slate-50 border border-slate-200/90 rounded-2xl space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-800">
                      <span className="flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        <span>Điểm Nền Áp Dụng Từ Hệ Thống:</span>
                      </span>
                      <span className="text-[10px] bg-emerald-50 text-emerald-800 font-bold px-2 py-0.5 rounded-md border border-emerald-200">
                        Chuẩn Toàn Hệ Thống
                      </span>
                    </div>

                    <p className="text-[11px] text-slate-500 leading-relaxed">
                      Nhân sự chịu tác động trực tiếp và tự động theo <strong>Bảng Điểm Nền Chung của hệ thống</strong> (cấu hình tại tab <em>Điểm Nền & Tham Số</em>). Tính năng tự cài đặt điểm nền riêng lẻ cho nhân sự đã được tắt.
                    </p>

                    <div className="flex items-center justify-between bg-white p-2.5 rounded-xl border border-slate-200 text-xs">
                      <span className="font-semibold text-slate-700">Điểm nền chuẩn ({isMgr ? 'Quản lý' : 'Nhân viên'}):</span>
                      <div className="flex items-center gap-2">
                        <strong className="text-emerald-800 font-mono font-black text-sm">{baselines.totalScore.toFixed(2)}</strong>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${tBadge.bgClass} ${tBadge.textClass}`}>
                          {tBadge.name} • HS: {tBadge.coefficientStr}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* 2. Tích chọn Ngạch Chuyên Môn (Các tuyến / bộ phận làm việc) */}
              <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
                <div className="flex items-center justify-between">
                  <label className="block text-slate-800 font-bold text-xs">
                    Tích chọn Ngạch Chuyên Môn (Phòng ban / Tuyến làm việc):
                  </label>
                  <span className="text-[10px] bg-slate-200 text-slate-700 px-2 py-0.5 rounded-full font-bold">
                    {(editingStaff.assignedLines || [editingStaff.line]).filter(Boolean).length} Ngạch
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto p-2 bg-white rounded-lg border border-slate-200">
                  {lines.map((l) => {
                    const currentAssigned = editingStaff.assignedLines || (editingStaff.line ? [editingStaff.line] : []);
                    const isChecked = currentAssigned.includes(l.name);
                    return (
                      <label
                        key={l.id}
                        className={`flex items-center gap-2 p-2 rounded-lg border text-xs font-semibold cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-emerald-50 border-emerald-300 text-emerald-900 shadow-2xs font-bold'
                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            let updated: string[];
                            if (e.target.checked) {
                              updated = Array.from(new Set([...currentAssigned, l.name]));
                            } else {
                              updated = currentAssigned.filter((n) => n !== l.name);
                            }
                            const mainLine = updated[0] || 'Chưa xếp ngạch';
                            setEditingStaff({
                              ...editingStaff,
                              assignedLines: updated,
                              line: mainLine,
                              hasCustomTechScore: false,
                            });
                          }}
                          className="w-4 h-4 text-emerald-600 rounded cursor-pointer shrink-0"
                        />
                        <span className="truncate">{l.name}</span>
                      </label>
                    );
                  })}
                </div>

                {/* Display selected ngạch tags */}
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[11px] text-slate-500 font-semibold">Ngạch đang chịu tác động:</span>
                  {(editingStaff.assignedLines && editingStaff.assignedLines.length > 0
                    ? editingStaff.assignedLines
                    : [editingStaff.line]
                  ).map((lName) => (
                    <span key={lName} className="text-[10px] bg-emerald-100 text-emerald-800 font-bold px-2 py-0.5 rounded-md border border-emerald-200">
                      {lName}
                    </span>
                  ))}
                </div>
              </div>

              {/* 3. Tích chọn Ngạch Quản Lý */}
              <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-xl space-y-2">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-emerald-950 text-xs">
                  <input
                    type="checkbox"
                    checked={!!editingStaff.isManager}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setEditingStaff({
                        ...editingStaff,
                        isManager: checked,
                        hasCustomMgmtScore: false,
                      });
                    }}
                    className="w-4 h-4 text-emerald-600 rounded cursor-pointer"
                  />
                  <span>Áp dụng Ngạch Quản Lý (Vị trí Quản lý / Team Lead / C-Level)</span>
                </label>
                <p className="text-[11px] text-emerald-800/80 leading-tight">
                  {editingStaff.isManager
                    ? '✓ Nhân sự đang giữ vị trí Quản lý: Chịu tác động bởi các tiêu chí Quản lý & Lãnh đạo.'
                    : '• Không giữ vị trí Quản lý: Không tính trọng số ngạch Quản lý.'}
                </p>
              </div>

              <div>
                <label className="block text-slate-700 font-semibold mb-1">Đặt lại mật khẩu đăng nhập (để trống nếu giữ nguyên)</label>
                <input
                  type="text"
                  placeholder="Mật khẩu mới (vd: 123456)..."
                  value={editNewPass}
                  onChange={(e) => setEditNewPass(e.target.value)}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                />
              </div>

              <div className="p-3 bg-amber-50 rounded-2xl border border-amber-200">
                <label className="flex items-center gap-2 cursor-pointer font-bold text-amber-950">
                  <input
                    type="checkbox"
                    checked={!!editingStaff.isAdmin}
                    onChange={(e) => setEditingStaff({ ...editingStaff, isAdmin: e.target.checked })}
                    className="w-4 h-4 text-amber-600 rounded cursor-pointer"
                  />
                  <span className="flex items-center gap-1">
                    <ShieldCheck className="w-4 h-4 text-amber-700" />
                    <span>Cấp Quyền Admin Hệ Thống (Co-Admin)</span>
                  </span>
                </label>
              </div>

              <div className="pt-3 flex gap-2 sticky bottom-0 bg-white/95 backdrop-blur-xs py-2 border-t border-slate-100 -mx-1 px-1">
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  className="flex-1 py-3 rounded-2xl border border-slate-200 text-slate-600 font-bold hover:bg-slate-50 transition-all cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="flex-1 py-3 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold font-heading text-xs shadow-md shadow-emerald-600/20 transition-all cursor-pointer"
                >
                  Lưu Thay Đổi ✨
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
};
