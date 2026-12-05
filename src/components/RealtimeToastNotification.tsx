import React, { useEffect } from 'react';
import { AppNotification } from '../types';
import { Sparkles, Megaphone, BookOpen, Scale, Info, X, ShieldAlert } from 'lucide-react';

interface RealtimeToastNotificationProps {
  notification: AppNotification | null;
  onClose: () => void;
  onClick?: (notif: AppNotification) => void;
}

export const RealtimeToastNotification: React.FC<RealtimeToastNotificationProps> = ({
  notification,
  onClose,
  onClick,
}) => {
  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => {
      onClose();
    }, 6000); // Auto-dismiss after 6s
    return () => clearTimeout(timer);
  }, [notification, onClose]);

  if (!notification) return null;

  const getIcon = () => {
    switch (notification.type) {
      case 'khen_thuong':
        return <Sparkles className="w-5 h-5 text-emerald-600" />;
      case 'noi_quy':
        return <BookOpen className="w-5 h-5 text-amber-900" />;
      case 'vi_pham':
        return <ShieldAlert className="w-5 h-5 text-rose-600" />;
      case 'nhac_nho':
        return <Megaphone className="w-5 h-5 text-amber-600" />;
      case 'khang_nghi':
        return <Scale className="w-5 h-5 text-indigo-600" />;
      default:
        return <Info className="w-5 h-5 text-blue-600" />;
    }
  };

  const isErrorAlert = notification.type === 'system' && (notification.title.includes('🚨') || notification.title.toLowerCase().includes('lỗi'));

  return (
    <div className="fixed top-[calc(env(safe-area-inset-top,0px)+0.75rem)] left-3 right-3 sm:left-auto sm:right-4 sm:w-96 z-[9999] animate-slide-in-right print:hidden">
      <div 
        onClick={() => {
          if (onClick) onClick(notification);
          onClose();
        }}
        className={`p-4 rounded-3xl bg-white/95 backdrop-blur-xl shadow-2xl cursor-pointer hover:scale-[1.02] transition-all flex items-start gap-3.5 border ${
          isErrorAlert
            ? 'border-rose-400 shadow-rose-950/20'
            : 'border-emerald-200/90 shadow-emerald-950/15'
        }`}
      >
        <div className={`p-2.5 rounded-2xl shrink-0 shadow-sm ${
          isErrorAlert
            ? 'bg-rose-100'
            : notification.type === 'khen_thuong' 
            ? 'bg-emerald-100' 
            : notification.type === 'noi_quy'
              ? 'bg-amber-100'
              : notification.type === 'vi_pham' 
                ? 'bg-rose-100' 
                : notification.type === 'nhac_nho' 
                  ? 'bg-amber-100' 
                  : 'bg-blue-100'
        }`}>
          {isErrorAlert ? <ShieldAlert className="w-5 h-5 text-rose-600" /> : getIcon()}
        </div>

        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-center justify-between gap-1">
            <span className={`text-[10px] font-black uppercase tracking-wider ${
              isErrorAlert ? 'text-rose-700' : 'text-emerald-800'
            }`}>
              {isErrorAlert ? 'Cảnh Báo Hệ Thống' : 'Thông Báo Mới'}
            </span>
            <span className="text-[10px] text-slate-400">Vừa xong</span>
          </div>
          <h4 className="text-xs font-black text-slate-900 truncate">
            {notification.title}
          </h4>
          <p className="text-[11px] text-slate-600 line-clamp-2 font-medium">
            {notification.body}
          </p>
          {notification.impactPoints !== undefined && notification.impactPoints !== 0 && (
            <div className="pt-0.5">
              <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-black font-mono ${
                notification.type === 'noi_quy'
                  ? 'bg-amber-100 text-amber-950 border border-amber-300'
                  : notification.impactPoints > 0
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-rose-100 text-rose-800'
              }`}>
                {notification.type === 'noi_quy'
                  ? `-${Math.abs(notification.impactPoints)}đ Quỹ Nội Quy`
                  : notification.impactPoints > 0
                  ? `+${notification.impactPoints}đ (Thang 5.0)`
                  : `${notification.impactPoints}đ (Thang 5.0)`}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="p-1 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
