import React, { useMemo, useState } from 'react';
import logoImg from '../assets/logo-paper.png';
import { DepartmentLine, SpeechType, StaffRegistration } from '../types';
import {
  ArrowLeft,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Mail,
  MapPin,
  MessageSquare,
  Phone,
  Search,
  Send,
  ShieldAlert,
  User,
  UserPlus,
  XCircle,
  Briefcase,
  Check,
} from 'lucide-react';

export const DEFAULT_DEPARTMENT_OPTIONS = [
  'Thương mại & Dịch vụ',
  'Pha chế',
  'Bếp Bánh',
  'Sản xuất',
  'Kho & Đóng gói',
  'Kế Toán',
  'Nhân sự - Hành chính - Pháp chế',
  'Bảo vệ',
  'Phát triển Phần mềm & Tự động hóa',
];

export const DEFAULT_LOCATION_OPTIONS = [
  'Cửa hàng 9 Triệu Việt Vương',
  'Văn phòng',
  'Xưởng sản xuất',
  'Kho & Đóng gói',
  'Kiot Chợ',
  'Làm từ xa',
];

export function generateRegistrationCode(existing: StaffRegistration[]): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const prefix = `DK-${yy}${mm}-`;
  let maxSeq = 0;
  existing.forEach((r) => {
    if (r?.requestCode && r.requestCode.startsWith(prefix)) {
      const seq = parseInt(r.requestCode.slice(prefix.length), 10);
      if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
    }
  });
  return `${prefix}${String(maxSeq + 1).padStart(3, '0')}`;
}

interface StaffRegistrationPortalProps {
  lines: DepartmentLine[];
  existingDepartments?: string[];
  registrations: StaffRegistration[];
  initialTab?: 'register' | 'lookup';
  onSubmitRegistration: (
    registration: StaffRegistration
  ) => Promise<{ ok: boolean; reason?: string }>;
  onBackToLogin: (prefillStaffId?: string) => void;
}

export const StaffRegistrationPortal: React.FC<StaffRegistrationPortalProps> = ({
  lines,
  existingDepartments = [],
  registrations,
  initialTab = 'register',
  onSubmitRegistration,
  onBackToLogin,
}) => {
  const [activeTab, setActiveTab] = useState<'register' | 'lookup'>(initialTab);

  // Registration Form State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [department, setDepartment] = useState(DEFAULT_DEPARTMENT_OPTIONS[0]);
  const [line, setLine] = useState(lines[0]?.name || 'Thương mại & Dịch vụ');
  const [role, setRole] = useState('Nhân viên');
  const [location, setLocation] = useState(DEFAULT_LOCATION_OPTIONS[0]);
  const [speechCapability, setSpeechCapability] = useState<SpeechType>('Người nói');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [note, setNote] = useState('');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRecord, setSubmittedRecord] = useState<StaffRegistration | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Lookup State
  const [lookupQuery, setLookupQuery] = useState('');
  const [hasSearched, setHasSearched] = useState(false);

  const departmentOptions = useMemo(() => {
    const merged = new Set([...DEFAULT_DEPARTMENT_OPTIONS, ...existingDepartments.filter(Boolean)]);
    // Ẩn các phòng ban lãnh đạo tối cao trên form tự đăng ký công khai
    merged.delete('Founder');
    merged.delete('C Suite Level (C-Level)');
    return Array.from(merged);
  }, [existingDepartments]);

  const lineOptions = useMemo(() => {
    const names = lines.map((l) => l.name).filter(Boolean);
    if (!names.includes('Chưa xếp ngạch')) {
      names.push('Chưa xếp ngạch');
    }
    return names;
  }, [lines]);

  const normalizePhone = (raw: string) => raw.replace(/\D/g, '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const trimmedName = name.trim();
    const cleanedPhone = normalizePhone(phone);

    if (trimmedName.length < 2) {
      setErrorMsg('Vui lòng nhập đầy đủ họ và tên!');
      return;
    }

    if (cleanedPhone.length < 9 || cleanedPhone.length > 11) {
      setErrorMsg('Số điện thoại không hợp lệ (cần 9–11 chữ số)!');
      return;
    }

    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setErrorMsg('Địa chỉ email không đúng định dạng!');
      return;
    }

    const trimmedPass = password.trim();
    if (trimmedPass) {
      if (trimmedPass.length < 6) {
        setErrorMsg('Mật khẩu phải có ít nhất 6 ký tự (hoặc để trống để dùng mật khẩu mặc định 123456)!');
        return;
      }
      if (trimmedPass === '123456') {
        setErrorMsg('Vui lòng chọn mật khẩu khác "123456", hoặc để trống ô mật khẩu!');
        return;
      }
      if (trimmedPass !== confirmPassword.trim()) {
        setErrorMsg('Mật khẩu xác nhận không trùng khớp!');
        return;
      }
    }

    const requestCode = generateRegistrationCode(registrations);
    const newReg: StaffRegistration = {
      id: `REG-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
      requestCode,
      name: trimmedName,
      phone: phone.trim(),
      email: email.trim() || undefined,
      dateOfBirth: dateOfBirth || undefined,
      startDate: startDate || undefined,
      department,
      line,
      role: role.trim() || 'Nhân viên',
      speechCapability,
      location,
      note: note.trim() || undefined,
      hasCustomPassword: Boolean(trimmedPass),
      pendingPassword: trimmedPass || undefined,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    setIsSubmitting(true);
    try {
      const result = await onSubmitRegistration(newReg);
      if (result.ok) {
        const safeRecord: StaffRegistration = { ...newReg };
        delete safeRecord.pendingPassword;
        setSubmittedRecord(safeRecord);
        setLookupQuery(requestCode);
      } else {
        setErrorMsg(result.reason || 'Không thể gửi hồ sơ lúc này. Vui lòng thử lại sau!');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleCopyCode = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Fallback
    }
  };

  const lookupResults = useMemo(() => {
    if (!hasSearched) return [];
    const q = lookupQuery.trim();
    if (!q) return [];
    const qUpper = q.toUpperCase();
    const qDigits = normalizePhone(q);

    return registrations.filter((reg) => {
      if (!reg) return false;
      if (reg.requestCode && reg.requestCode.toUpperCase() === qUpper) return true;
      if (qDigits.length >= 9 && normalizePhone(reg.phone) === qDigits) return true;
      return false;
    });
  }, [hasSearched, lookupQuery, registrations]);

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

  const renderStatusBadge = (status: StaffRegistration['status']) => {
    if (status === 'approved') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-xs font-extrabold">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Đã duyệt
        </span>
      );
    }
    if (status === 'rejected') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-100 text-rose-800 border border-rose-200 text-xs font-extrabold">
          <XCircle className="w-3.5 h-3.5" />
          Từ chối
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-xs font-extrabold">
        <Clock className="w-3.5 h-3.5" />
        Chờ duyệt
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-[#FAF9F5] selection:bg-[#1B4332] selection:text-white flex items-center justify-center p-4 sm:p-6 relative overflow-x-hidden">
      {/* Background Soft Organic Radial Light */}
      <div className="fixed inset-0 bg-gradient-to-b from-[#1B4332]/5 via-transparent to-[#1B4332]/10 pointer-events-none" />

      <div className="relative w-full max-w-xl bg-white rounded-3xl shadow-xl border border-emerald-900/10 p-5 sm:p-8 my-auto">
        {/* Back button */}
        <button
          type="button"
          onClick={() => onBackToLogin()}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-[#1B4332] bg-slate-100 hover:bg-emerald-50 px-3 py-1.5 rounded-full transition-all mb-4 cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Quay lại đăng nhập</span>
        </button>

        {/* Logo Header */}
        <div className="text-center mb-5">
          <img
            src={logoImg}
            alt="Logo Nhà của Thời Thanh Xuân"
            className="w-36 sm:w-40 h-auto object-cover mx-auto mb-3 rounded-2xl shadow-sm border border-amber-200/80"
          />
          <h1 className="text-lg sm:text-xl font-extrabold text-[#1B4332] tracking-tight">
            Cổng Đăng Ký Nhân Sự Mới
          </h1>
          <p className="text-xs text-slate-500 font-medium mt-0.5">
            Nhà của Thời Thanh Xuân • Hồ sơ sẽ được Admin / Co-Admin phê duyệt trước khi kích hoạt tài khoản
          </p>
        </div>

        {/* Mode Tabs */}
        <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-2xl border border-slate-200/80 mb-5">
          <button
            type="button"
            onClick={() => {
              setActiveTab('register');
              setErrorMsg('');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'register'
                ? 'bg-[#1B4332] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Gửi Đăng Ký Mới</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('lookup');
              setErrorMsg('');
            }}
            className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
              activeTab === 'lookup'
                ? 'bg-[#1B4332] text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            <span>Tra Cứu Hồ Sơ</span>
          </button>
        </div>

        {/* TAB 1: REGISTRATION FORM */}
        {activeTab === 'register' && (
          <>
            {submittedRecord ? (
              <div className="space-y-4 text-center py-2">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto shadow-inner">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <div>
                  <h2 className="text-lg font-black text-[#1B4332]">
                    Gửi Hồ Sơ Thành Công!
                  </h2>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    Cảm ơn <strong>{submittedRecord.name}</strong>! Hồ sơ của bạn đã được chuyển tới{' '}
                    <strong>Admin / Co-Admin</strong> để xem xét và cấp mã nhân sự.
                  </p>
                </div>

                <div className="p-4 bg-emerald-50/80 border border-emerald-200 rounded-2xl space-y-2.5 text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-emerald-900">Mã hồ sơ tra cứu:</span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(submittedRecord.requestCode)}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white border border-emerald-300 text-[#1B4332] font-mono font-black text-sm hover:bg-emerald-100 transition-all cursor-pointer"
                    >
                      <span>{submittedRecord.requestCode}</span>
                      {copiedCode ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-emerald-700" />
                      )}
                    </button>
                  </div>
                  <div className="text-[11px] text-slate-600 space-y-1 pt-2 border-t border-emerald-200/70">
                    <div className="flex justify-between">
                      <span>Số điện thoại:</span>
                      <strong className="text-slate-800">{submittedRecord.phone}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Phòng ban:</span>
                      <strong className="text-slate-800">{submittedRecord.department}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Địa điểm:</span>
                      <strong className="text-slate-800">{submittedRecord.location}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Trạng thái:</span>
                      <strong className="text-amber-700">Chờ Admin / Co-Admin duyệt</strong>
                    </div>
                  </div>
                </div>

                <div className="p-3 bg-amber-50 border border-amber-200 rounded-2xl text-[11px] text-amber-900 text-left leading-relaxed">
                  💡 Hãy lưu lại <strong>mã hồ sơ</strong> (chỉ dùng để tra cứu) hoặc dùng <strong>số điện thoại</strong> ở mục{' '}
                  <em>Tra Cứu Hồ Sơ</em>. Sau khi duyệt, Admin sẽ cấp <strong>Mã nhân viên (chính là ID đăng nhập</strong>, VD: <code>TTX032</code>).
                </div>

                <div className="flex flex-col sm:flex-row gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('lookup');
                      setHasSearched(true);
                    }}
                    className="flex-1 py-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-[#1B4332] border border-emerald-200 text-xs font-extrabold transition-all cursor-pointer"
                  >
                    Xem trạng thái hồ sơ
                  </button>
                  <button
                    type="button"
                    onClick={() => onBackToLogin()}
                    className="flex-1 py-3 rounded-2xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-extrabold shadow-md transition-all cursor-pointer"
                  >
                    Về trang đăng nhập
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-4">
                {errorMsg && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-rose-800 text-xs font-bold flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                    <span className="leading-snug">{errorMsg}</span>
                  </div>
                )}

                {/* Section: Personal Info */}
                <div className="space-y-3">
                  <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900/80 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-[#1B4332] text-white text-[10px] flex items-center justify-center">1</span>
                    Thông tin cá nhân
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Họ và tên <span className="text-rose-500">*</span>
                    </label>
                    <div className="relative">
                      <User className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                      <input
                        type="text"
                        required
                        placeholder="VD: Nguyễn Văn A"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Số điện thoại <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <Phone className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                        <input
                          type="tel"
                          required
                          placeholder="VD: 0912345678"
                          value={phone}
                          onChange={(e) => setPhone(e.target.value)}
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Email (tuỳ chọn)
                      </label>
                      <div className="relative">
                        <Mail className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                        <input
                          type="email"
                          placeholder="VD: ten@gmail.com"
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Ngày sinh (tuỳ chọn)
                      </label>
                      <div className="relative">
                        <Calendar className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                        <input
                          type="date"
                          value={dateOfBirth}
                          onChange={(e) => setDateOfBirth(e.target.value)}
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Khả năng giao tiếp <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={speechCapability}
                        onChange={(e) => setSpeechCapability(e.target.value as SpeechType)}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                      >
                        <option value="Người nói">Người nói</option>
                        <option value="Người điếc/ khiếm thính">Người điếc/ khiếm thính</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Section: Work Info */}
                <div className="space-y-3 pt-3 border-t border-slate-100">
                  <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900/80 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-[#1B4332] text-white text-[10px] flex items-center justify-center">2</span>
                    Thông tin công việc
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Phòng ban <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <Building2 className="w-4 h-4 absolute left-3.5 top-3 text-slate-400 pointer-events-none" />
                        <select
                          value={department}
                          onChange={(e) => setDepartment(e.target.value)}
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                        >
                          {departmentOptions.map((d) => (
                            <option key={d} value={d}>{d}</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Ngạch chuyên môn <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <Layers className="w-4 h-4 absolute left-3.5 top-3 text-slate-400 pointer-events-none" />
                        <select
                          value={line}
                          onChange={(e) => setLine(e.target.value)}
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                        >
                          {lineOptions.map((l) => (
                            <option key={l} value={l}>{l}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Vị trí / Chức danh
                      </label>
                      <div className="relative">
                        <Briefcase className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                        <input
                          type="text"
                          placeholder="VD: Nhân viên pha chế"
                          value={role}
                          onChange={(e) => setRole(e.target.value)}
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Điểm làm việc <span className="text-rose-500">*</span>
                      </label>
                      <div className="relative">
                        <MapPin className="w-4 h-4 absolute left-3.5 top-3 text-slate-400 pointer-events-none" />
                        <select
                          value={location}
                          onChange={(e) => setLocation(e.target.value)}
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                        >
                          {DEFAULT_LOCATION_OPTIONS.map((loc) => (
                            <option key={loc} value={loc}>{loc}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1">
                      Ngày bắt đầu làm việc
                    </label>
                    <div className="relative">
                      <Calendar className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                      <input
                        type="date"
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                      />
                    </div>
                  </div>
                </div>

                {/* Section: Account Password (Optional) */}
                <div className="space-y-3 pt-3 border-t border-slate-100">
                  <div className="text-[11px] font-black uppercase tracking-wider text-emerald-900/80 flex items-center gap-1.5">
                    <span className="w-5 h-5 rounded-full bg-[#1B4332] text-white text-[10px] flex items-center justify-center">3</span>
                    Mật khẩu đăng nhập (tuỳ chọn)
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Mật khẩu mong muốn
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          placeholder="Tối thiểu 6 ký tự"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          className="w-full pl-10 pr-10 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword(!showPassword)}
                          className="absolute right-3.5 top-3 text-slate-400 hover:text-slate-600 cursor-pointer"
                        >
                          {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-700 mb-1">
                        Xác nhận mật khẩu
                      </label>
                      <div className="relative">
                        <KeyRound className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                        <input
                          type={showPassword ? 'text' : 'password'}
                          placeholder="Nhập lại mật khẩu"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          disabled={!password}
                          className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all disabled:opacity-50"
                        />
                      </div>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500">
                    Nếu bỏ trống, tài khoản được cấp sẽ dùng mật khẩu mặc định <strong>123456</strong> và yêu cầu đổi mật khẩu khi đăng nhập lần đầu.
                  </p>
                </div>

                {/* Note */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Ghi chú thêm cho Admin / Co-Admin (tuỳ chọn)
                  </label>
                  <div className="relative">
                    <MessageSquare className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                    <textarea
                      rows={2}
                      placeholder="VD: Ca làm việc dự kiến, người giới thiệu..."
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-medium text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all resize-none"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full py-3.5 rounded-2xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white font-extrabold text-xs tracking-wide shadow-md flex items-center justify-center gap-2 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-60"
                >
                  <Send className="w-4 h-4 text-emerald-300" />
                  <span>{isSubmitting ? 'Đang gửi hồ sơ...' : 'Gửi Hồ Sơ Đăng Ký'}</span>
                </button>
              </form>
            )}
          </>
        )}

        {/* TAB 2: STATUS LOOKUP */}
        {activeTab === 'lookup' && (
          <div className="space-y-4">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setHasSearched(true);
              }}
              className="space-y-3"
            >
              <label className="block text-xs font-bold text-slate-700">
                Nhập mã hồ sơ hoặc số điện thoại đã đăng ký
              </label>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                  <input
                    type="text"
                    required
                    placeholder="VD: DK-2612-001 hoặc 0912345678"
                    value={lookupQuery}
                    onChange={(e) => {
                      setLookupQuery(e.target.value);
                      setHasSearched(false);
                    }}
                    className="w-full pl-10 pr-3 py-2.5 bg-slate-50 border border-slate-200 rounded-2xl text-xs font-bold text-slate-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#1B4332] transition-all"
                  />
                </div>
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-2xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-extrabold shadow-sm shrink-0 cursor-pointer active:scale-95 transition-all"
                >
                  Tra cứu
                </button>
              </div>
            </form>

            {hasSearched && (
              <div className="space-y-3 pt-1">
                {lookupResults.length === 0 ? (
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-2xl text-center space-y-1">
                    <p className="text-xs font-bold text-slate-700">Không tìm thấy hồ sơ khớp</p>
                    <p className="text-[11px] text-slate-500">
                      Vui lòng kiểm tra lại chính xác mã hồ sơ (vd: DK-2612-001) hoặc số điện thoại đã nhập.
                    </p>
                  </div>
                ) : (
                  lookupResults.map((reg) => (
                    <div
                      key={reg.id}
                      className="p-4 bg-white border border-slate-200 rounded-2xl shadow-xs space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[11px] font-mono font-black text-slate-500">
                            {reg.requestCode}
                          </div>
                          <div className="text-sm font-black text-slate-900">{reg.name}</div>
                        </div>
                        {renderStatusBadge(reg.status)}
                      </div>

                      <div className="text-xs text-slate-600 space-y-1 pt-2 border-t border-slate-100">
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Phòng ban:</span>
                          <strong className="text-slate-800 text-right">{reg.department}</strong>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Vị trí / Ngạch:</span>
                          <strong className="text-slate-800 text-right">{reg.role} • {reg.line}</strong>
                        </div>
                        <div className="flex justify-between gap-2">
                          <span className="text-slate-400">Ngày gửi:</span>
                          <strong className="text-slate-700 text-right">{formatDateTime(reg.createdAt)}</strong>
                        </div>
                      </div>

                      {reg.status === 'approved' && (
                        <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl space-y-2">
                          <div className="text-xs text-emerald-900 font-bold">
                            🎉 Chúc mừng! Hồ sơ đã được duyệt{reg.reviewedByName ? ` bởi ${reg.reviewedByName}` : ''}.
                          </div>
                          {reg.assignedStaffId && (
                            <div className="flex items-center justify-between text-xs bg-white px-3 py-2 rounded-lg border border-emerald-200">
                              <span className="text-slate-600 font-semibold">Mã NV (ID đăng nhập):</span>
                              <span className="font-mono font-black text-[#1B4332] text-sm">{reg.assignedStaffId}</span>
                            </div>
                          )}
                          {reg.reviewNote && (
                            <p className="text-[11px] text-emerald-800">
                              Ghi chú: {reg.reviewNote}
                            </p>
                          )}
                          <button
                            type="button"
                            onClick={() => onBackToLogin(reg.assignedStaffId)}
                            className="w-full py-2.5 rounded-xl bg-[#1B4332] hover:bg-[#2D6A4F] text-white text-xs font-extrabold cursor-pointer transition-all"
                          >
                            Đăng nhập ngay với mã {reg.assignedStaffId || ''}
                          </button>
                        </div>
                      )}

                      {reg.status === 'rejected' && (
                        <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl space-y-1 text-xs text-rose-900">
                          <div className="font-bold">
                            Hồ sơ chưa được duyệt{reg.reviewedByName ? ` (${reg.reviewedByName})` : ''}.
                          </div>
                          {reg.reviewNote && (
                            <p className="text-[11px] text-rose-800">
                              Lý do: <strong>{reg.reviewNote}</strong>
                            </p>
                          )}
                        </div>
                      )}

                      {reg.status === 'pending' && (
                        <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-[11px] text-amber-900 font-medium">
                          Hồ sơ đang chờ Admin hoặc Co-Admin xem xét và cấp mã nhân sự. Vui lòng quay lại kiểm tra sau.
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
