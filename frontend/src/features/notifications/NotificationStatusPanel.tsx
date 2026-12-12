import { useEffect, useState } from 'react';
import { Bell, CheckCircle2, AlertTriangle } from 'lucide-react';

const NOTIFICATION_BASE_URL: string =
  import.meta.env.VITE_NOTIFICATION_HEALTH_URL ?? 'http://localhost:4003/health';

export function NotificationStatusPanel() {
  const [status, setStatus] = useState<'checking' | 'ok' | 'degraded'>('checking');

  useEffect(() => {
    let active = true;
    fetch(NOTIFICATION_BASE_URL)
      .then((res) => {
        if (!active) return;
        setStatus(res.ok ? 'ok' : 'degraded');
      })
      .catch(() => {
        if (active) setStatus('degraded');
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div
      className="inline-flex items-center gap-2 rounded-lg border border-[#E5D2BC] bg-white px-3 py-2 text-xs font-medium text-[#261305]"
      aria-live="polite"
    >
      <Bell className="h-3.5 w-3.5 text-[#B85200]" aria-hidden="true" />
      <span>Dịch vụ Email/Thông báo:</span>
      {status === 'checking' && <span className="text-[#5C4433]">Đang kiểm tra...</span>}
      {status === 'ok' && (
        <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Hoạt động
        </span>
      )}
      {status === 'degraded' && (
        <span className="inline-flex items-center gap-1 font-semibold text-amber-800">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          Không kết nối
        </span>
      )}
    </div>
  );
}
