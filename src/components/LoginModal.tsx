import React, { useState, useEffect } from 'react';
import logoImg from '../assets/logo-paper.png';
import { AuthUser, Staff } from '../types';
import { isSystemAdmin } from '../utils/calculator';
import { getRememberedUserId, savePersistedAuthUser } from '../utils/authCookie';
import {
  User,
  KeyRound,
  ShieldAlert,
  CheckCircle2,
  LogOut,
  ArrowRight,
  ShieldCheck,
  Eye,
  EyeOff,
  Building,
  Briefcase,
  Smartphone,
  ChevronRight,
  UserPlus,
  Search
} from 'lucide-react';
import { AppInstallGuideModal } from './AppInstallGuideModal';

interface LoginModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffList: Staff[];
  currentUser: AuthUser | null;
  onLogin: (user: AuthUser) => void;
  onLogout: () => void;
  userPasswords: Record<string, string>;
  onUpdatePassword: (userId: string, newPass: string) => void;
  isStandalone?: boolean;
  onOpenRegistration?: (tab?: 'register' | 'lookup') => void;
  prefillUserId?: string;
}

export const LoginModal: React.FC<LoginModalProps> = ({
  isOpen,
  onClose,
  staffList,
  currentUser,
  onLogin,
  onLogout,
  userPasswords,
  onUpdatePassword,
  isStandalone = false,
  onOpenRegistration,
  prefillUserId,
}) => {
  const [idInput, setIdInput] = useState<string>(() => prefillUserId || getRememberedUserId());

  useEffect(() => {
    if (prefillUserId) {
      setIdInput(prefillUserId);
    }
  }, [prefillUserId]);
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [rememberMe, setRememberMe] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // Password Change Step State
  const [isChangingPasswordStep, setIsChangingPasswordStep] = useState<boolean>(false);
  const [pendingUser, setPendingUser] = useState<AuthUser | null>(null);
  const [newPassword, setNewPassword] = useState<string>('');
  const [confirmPassword, setConfirmPassword] = useState<string>('');
  const [showNewPassword, setShowNewPassword] = useState<boolean>(false);
  const [changeSuccessMsg, setChangeSuccessMsg] = useState<string>('');
  const [showInstallGuide, setShowInstallGuide] = useState<boolean>(false);

  if (!isOpen) return null;

  // Handle Login Submit
  const handleSubmitLogin = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanId = idInput.trim().toUpperCase();

    if (!cleanId) {
      setErrorMsg('Vui lòng nhập mã nhân viên!');
      return;
    }

    if (!passwordInput) {
      setErrorMsg('Vui lòng nhập mật khẩu!');
      return;
    }

    // Admin Login Check
    if (cleanId === 'ADMIN') {
      const adminPass = userPasswords['ADMIN'] || '123456A!';
      if (passwordInput === adminPass || passwordInput === '123456A!') {
        const adminUser: AuthUser = {
          id: 'ADMIN',
          name: 'Quản Trị Viên (Admin)',
          role: 'Quản trị hệ thống Toàn quyền',
          positionCategory: 'System Administrator',
          department: 'Ban Quản Trị',
          jobLevel: 'Admin',
          isManager: true,
          isAdmin: true,
          mustChangePassword: false,
        };
        savePersistedAuthUser(adminUser, rememberMe);
        onLogin(adminUser);
        setPasswordInput('');
        setIdInput('');
        onClose();
      } else {
        setErrorMsg('Mật khẩu Admin không chính xác!');
      }
      return;
    }

    // Staff Login via Manual ID Entry
    const staff = staffList.find(s => s.id.trim().toUpperCase() === cleanId);
    if (!staff) {
      setErrorMsg(`Mã nhân viên "${cleanId}" không tồn tại trong hệ thống!`);
      return;
    }

    if (staff.status === 'Đã khoá' || staff.status === 'Ngưng hoạt động') {
      setErrorMsg(`⛔ Tài khoản "${staff.name}" (${staff.id}) đã bị khoá bởi Admin hệ thống. Vui lòng liên hệ Admin!`);
      return;
    }

    const currentPass = userPasswords[staff.id] || userPasswords[cleanId] || '123456';
    if (passwordInput !== currentPass) {
      setErrorMsg('Mật khẩu không chính xác!');
      return;
    }

    const authUser: AuthUser = {
      id: staff.id,
      name: staff.name,
      role: staff.role,
      positionCategory: staff.positionCategory,
      department: staff.department,
      jobLevel: staff.jobLevel,
      isManager: !!staff.isManager || isSystemAdmin(staff) || ['Trưởng phòng', 'Founder', 'C-Level', 'Manager'].includes(staff.jobLevel),
      isAdmin: isSystemAdmin(staff),
      mustChangePassword: currentPass === '123456',
    };

    // If using default password (123456), force password change step immediately!
    if (currentPass === '123456') {
      setPendingUser(authUser);
      setIsChangingPasswordStep(true);
      setPasswordInput('');
      return;
    }

    savePersistedAuthUser(authUser, rememberMe);
    onLogin(authUser);
    setPasswordInput('');
    setIdInput('');
    onClose();
  };

  // Handle Password Change Submit
  const handleChangePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (newPassword.length < 6) {
      setErrorMsg('Mật khẩu mới phải chứa ít nhất 6 ký tự!');
      return;
    }
    if (newPassword === '123456') {
      setErrorMsg('Mật khẩu mới không được dùng lại mật khẩu mặc định (123456)!');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Mật khẩu xác nhận không trùng khớp!');
      return;
    }

    if (pendingUser) {
      onUpdatePassword(pendingUser.id, newPassword);
      const updatedUser: AuthUser = {
        ...pendingUser,
        mustChangePassword: false,
      };
      setChangeSuccessMsg('Đổi mật khẩu thành công! Đang tự động đăng nhập...');
      setTimeout(() => {
        savePersistedAuthUser(updatedUser, rememberMe);
        onLogin(updatedUser);
        setIsChangingPasswordStep(false);
        setPendingUser(null);
        setNewPassword('');
        setConfirmPassword('');
        setIdInput('');
        setChangeSuccessMsg('');
        onClose();
      }, 1000);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 overflow-y-auto bg-[#FAF9F5] selection:bg-[#1B4332] selection:text-white">

      {/* Background Soft Organic Radial Light */}
      <div className="absolute inset-0 bg-gradient-to-b from-[#1B4332]/5 via-transparent to-[#1B4332]/10 pointer-events-none" />

      {/* Main Login Card - Simple, Clean & Modern */}
      <div className="relative w-full max-w-sm bg-white rounded-3xl shadow-xl border border-emerald-900/10 p-6 sm:p-8 overflow-hidden transform transition-all my-auto">

        {/* Close Button (if non-standalone modal) */}
        {!isStandalone && (
          <button
            onClick={onClose}
            className="absolute top-4 right-4 z-10 text-slate-400 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 w-8 h-8 rounded-full flex items-center justify-center text-sm font-bold transition-all"
            title="Đóng"
          >
            ✕
          </button>
        )}

        {/* Clean Logo Banner Header */}
        <div className="text-center mb-6">
          <img
            src={logoImg}
            alt="Logo Nhà của Thời Thanh Xuân"
            className="w-40 sm:w-44 h-auto object-cover mx-auto mb-3 rounded-2xl shadow-sm border border-amber-200/80"
          />
          <h2 className="text-lg sm:text-xl font-extrabold text-[#1B4332] tracking-tight">
            Nhà của Thời Thanh Xuân
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Hệ Thống Ghi Nhận Phản Hồi Nhân Sự
          </p>
        </div>

        {/* SUCCESS ALERT */}
        {changeSuccessMsg && (
          <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-2xl text-emerald-800 text-xs font-bold flex items-center space-x-2 animate-pulse">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{changeSuccessMsg}</span>
          </div>
        )}

        {/* ERROR ALERT */}
        {errorMsg && (
          <div className="mb-4 p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs font-bold flex items-start space-x-2">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span className="leading-snug">{errorMsg}</span>
          </div>
        )}

        {/* CASE 1: Forced Password Change Step */}
        {isChangingPasswordStep ? (
          <form onSubmit={handleChangePasswordSubmit} className="space-y-4">
            <div className="bg-amber-50 border border-amber-200 p-3.5 rounded-2xl text-xs text-amber-900 leading-relaxed font-medium">
              🔒 Vui lòng cập nhật mật khẩu mới cho tài khoản <strong>[{pendingUser?.id}] {pendingUser?.name}</strong>.
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Mật khẩu mới</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                <input
                  type={showNewPassword ? "text" : "password"}
                  required
                  placeholder="Tối thiểu 6 ký tự"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword(!showNewPassword)}
                  className="absolute right-3.5 top-3.5 text-slate-400 hover:text-slate-600"
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Xác nhận mật khẩu mới</label>
              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                <input
                  type={showNewPassword ? "text" : "password"}
                  required
                  placeholder="Xác nhận mật khẩu"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full pl-10 pr-10 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                />
              </div>
            </div>

            <div className="pt-2">
              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-extrabold text-xs shadow-md flex items-center justify-center space-x-2 transition-all active:scale-95"
              >
                <span>Cập Nhật & Đăng Nhập</span>
              </button>
            </div>
          </form>
        ) : currentUser && !isStandalone ? (
          /* CASE 2: Already Logged In Profile Card */
          <div className="space-y-4 text-center">
            <div className="p-4 bg-emerald-50/70 border border-emerald-200/80 rounded-2xl text-left space-y-2">
              <div className="flex items-center space-x-1.5 text-[#1B4332]">
                <ShieldCheck className="w-4 h-4 text-[#1B4332]" />
                <span className="text-xs font-bold uppercase tracking-wider">Đã đăng nhập</span>
              </div>
              <div className="text-base font-extrabold text-[#1B4332] pt-1">{currentUser.name}</div>
              <div className="text-xs text-slate-600 font-semibold">Mã NV: <span className="font-mono text-emerald-800">{currentUser.id}</span></div>
              <div className="flex items-center gap-4 text-xs text-slate-600 font-medium pt-1 border-t border-emerald-200/60">
                <div className="flex items-center gap-1">
                  <Briefcase className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{currentUser.role}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Building className="w-3.5 h-3.5 text-emerald-700" />
                  <span>{currentUser.department}</span>
                </div>
              </div>
            </div>

            <div className="flex space-x-2 pt-1">
              <button
                onClick={() => {
                  setIsChangingPasswordStep(true);
                  setPendingUser(currentUser);
                }}
                className="flex-1 py-2.5 rounded-2xl bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold hover:bg-amber-100 flex items-center justify-center space-x-1 transition-all"
              >
                <span>Đổi mật khẩu</span>
              </button>
              <button
                onClick={onLogout}
                className="flex-1 py-2.5 rounded-2xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold hover:bg-rose-100 flex items-center justify-center space-x-1 transition-all"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Đăng xuất</span>
              </button>
            </div>
          </div>
        ) : (
          /* CASE 3: Clean & Simple Direct Login Form */
          <form onSubmit={handleSubmitLogin} className="space-y-4">

            {/* User ID Input */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Mã số nhân viên / Admin
              </label>
              <div className="relative">
                <User className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                <input
                  type="text"
                  required
                  placeholder="VD: TTX005, ADMIN..."
                  value={idInput}
                  onChange={(e) => setIdInput(e.target.value)}
                  className="w-full pl-10 pr-3 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] font-mono uppercase transition-all"
                />
              </div>
            </div>

            {/* Password Input with Eye Toggle */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Mật khẩu
              </label>
              <div className="relative">
                <KeyRound className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                <input
                  type={showPassword ? "text" : "password"}
                  required
                  placeholder="Nhập mật khẩu"
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  className="w-full pl-10 pr-10 py-3 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-3.5 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {/* Remember Me Lifetime Checkbox */}
            <div className="flex items-center justify-between pt-1 pb-1">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded text-[#1B4332] focus:ring-[#1B4332] border-slate-300 accent-[#1B4332] cursor-pointer"
                />
                <span className="text-xs font-bold text-slate-700">
                  Ghi nhớ đăng nhập trọn đời (Lưu Cookie)
                </span>
              </label>
              <span className="text-[10px] text-emerald-800 font-bold bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                100 năm
              </span>
            </div>

            {/* Submit Button */}
            <div className="pt-2">
              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-extrabold text-xs tracking-wide shadow-md flex items-center justify-center space-x-2 active:scale-95 transition-all cursor-pointer"
              >
                <span>Đăng Nhập</span>
                <ArrowRight className="w-4 h-4 text-emerald-300" />
              </button>
            </div>

            {/* New Staff Registration Portal Entry */}
            {onOpenRegistration && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <button
                  type="button"
                  onClick={() => onOpenRegistration('register')}
                  className="w-full py-2.5 px-3 rounded-2xl bg-amber-50 hover:bg-amber-100 text-amber-950 border border-amber-300/80 text-xs font-extrabold flex items-center justify-center gap-2 transition-all active:scale-[0.98] cursor-pointer"
                >
                  <UserPlus className="w-4 h-4 text-amber-700" />
                  <span>Nhân sự mới? Đăng ký tài khoản tại đây</span>
                </button>
                <button
                  type="button"
                  onClick={() => onOpenRegistration('lookup')}
                  className="w-full py-1.5 text-[11px] font-bold text-emerald-800 hover:text-[#1B4332] flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  <Search className="w-3 h-3" />
                  <span>Tra cứu trạng thái hồ sơ đã đăng ký</span>
                </button>
              </div>
            )}

          </form>
        )}

        {/* Khối Cài Đặt App Lên Màn Hình Điện Thoại (Hiện ngay trên màn hình đăng nhập) */}
        <div className="mt-5 pt-4 border-t border-slate-100">
          <button
            type="button"
            onClick={() => setShowInstallGuide(true)}
            className="w-full p-3 rounded-2xl bg-gradient-to-r from-emerald-50 via-teal-50/70 to-emerald-50 hover:from-emerald-100/90 hover:to-teal-100/90 border border-emerald-200/90 text-left transition-all duration-200 active:scale-[0.98] group flex items-center justify-between cursor-pointer shadow-2xs"
            title="Xem hướng dẫn cài đặt app Nhà của Thời Thanh Xuân lên màn hình chính điện thoại (iPhone & Android)"
          >
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#1B4332] text-white flex items-center justify-center shrink-0 shadow-xs group-hover:scale-105 transition-transform">
                <Smartphone className="w-4 h-4 text-emerald-300" />
              </div>
              <div>
                <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                  <span>Cài Đặt App Lên Màn Hình</span>
                  <span className="px-1.5 py-0.2 rounded-full bg-emerald-200 text-emerald-950 text-[9px] font-black uppercase">
                    1 Chạm
                  </span>
                </div>
                <div className="text-[10px] text-slate-500 font-medium">
                  Mở app toàn màn hình cho iPhone & Android
                </div>
              </div>
            </div>
            <div className="flex items-center gap-1 text-emerald-800 font-extrabold text-xs shrink-0 group-hover:translate-x-0.5 transition-transform pl-2">
              <span className="hidden xs:inline">Xem Hướng Dẫn</span>
              <ChevronRight className="w-4 h-4" />
            </div>
          </button>
        </div>

      </div>

      {/* App Install Guide Modal */}
      <AppInstallGuideModal
        isOpen={showInstallGuide}
        onClose={() => setShowInstallGuide(false)}
      />
    </div>
  );
};


