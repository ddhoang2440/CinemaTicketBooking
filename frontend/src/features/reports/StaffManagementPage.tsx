import { useCallback, useEffect, useState } from 'react';
import { ShieldAlert, UserCheck, UserX, Users } from 'lucide-react';
import { formatVietnamDateTime } from '@/lib/utils/format';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/useAuth';
import {
  fetchCinemaStaff,
  updateStaffStatus,
  type StaffMemberItem,
} from './reports.api';

export function StaffManagementPage() {
  const { user } = useAuth();
  const isManagerOrAdmin = user?.role === 'manager' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';

  const [staff, setStaff] = useState<StaffMemberItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    if (!isManagerOrAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const list = await fetchCinemaStaff(isAdmin ? undefined : (user?.cinemaId ?? undefined));
      setStaff(list);
    } catch (err) {
      const message =
        err instanceof ApiClientError ? err.message : 'Không thể tải danh sách nhân viên.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [isManagerOrAdmin, isAdmin, user?.cinemaId]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const handleToggleStatus = async (member: StaffMemberItem) => {
    const nextStatus = member.status === 'active' ? 'disabled' : 'active';
    setUpdatingId(member.id);
    try {
      await updateStaffStatus(member.id, nextStatus);
      setStaff((prev) =>
        prev.map((item) => (item.id === member.id ? { ...item, status: nextStatus } : item)),
      );
    } catch (err) {
      const message =
        err instanceof ApiClientError ? err.message : 'Không thể cập nhật trạng thái nhân viên.';
      setError(message);
    } finally {
      setUpdatingId(null);
    }
  };

  if (!isManagerOrAdmin) {
    return (
      <div className="rounded-xl border border-red-700/30 bg-red-50 p-6 text-red-950">
        <div className="flex items-start gap-3">
          <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden="true" />
          <div>
            <h1 className="text-lg font-bold">Không có quyền truy cập</h1>
            <p className="mt-1 text-sm">
              Chức năng quản lý nhân viên chỉ dành cho Quản lý rạp (Manager) hoặc Quản trị viên
              (Admin).
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#261305]">Quản lý Nhân viên rạp</h1>
        <p className="mt-1 text-sm text-[#5C4433]">
          {isAdmin
            ? 'Danh sách nhân viên và quản lý trên toàn hệ thống.'
            : 'Danh sách nhân viên thuộc phạm vi cụm rạp bạn quản lý.'}
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-700/30 bg-red-50 p-4 text-sm text-red-950">
          {error}
        </div>
      )}

      <section className="rounded-xl border border-[#E5D2BC] bg-white p-4 sm:p-6">
        <div className="flex items-center gap-2">
          <Users className="h-5 w-5 text-[#B85200]" aria-hidden="true" />
          <h2 className="text-lg font-bold text-[#261305]">
            Danh sách nhân sự ({staff.length})
          </h2>
        </div>

        <div className="mt-4 overflow-x-auto">
          {loading ? (
            <p className="py-8 text-center text-sm text-[#5C4433]">Đang tải danh sách nhân viên...</p>
          ) : staff.length === 0 ? (
            <p className="py-8 text-center text-sm text-[#5C4433]">
              Chưa có nhân viên nào trong phạm vi rạp này.
            </p>
          ) : (
            <table className="w-full min-w-[640px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-[#E5D2BC] text-xs font-semibold uppercase text-[#5C4433]">
                  <th className="py-2.5 pr-4">Họ tên</th>
                  <th className="py-2.5 pr-4">Vai trò</th>
                  <th className="py-2.5 pr-4">Cụm rạp</th>
                  <th className="py-2.5 pr-4">Trạng thái</th>
                  <th className="py-2.5 pr-4">Ngày tạo</th>
                  <th className="py-2.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5D2BC]/60">
                {staff.map((m) => (
                  <tr key={m.id} className="hover:bg-[#FFF9F3]">
                    <td className="py-3 pr-4">
                      <div className="font-semibold text-[#261305]">{m.fullName}</div>
                      <div className="text-xs text-[#5C4433]">{m.email}</div>
                    </td>
                    <td className="py-3 pr-4">
                      <span className="inline-flex rounded bg-[#F2DFCA] px-2 py-0.5 text-xs font-semibold uppercase text-[#261305]">
                        {m.role}
                      </span>
                    </td>
                    <td className="py-3 pr-4 text-[#5C4433]">{m.cinemaName ?? 'Toàn hệ thống'}</td>
                    <td className="py-3 pr-4">
                      {m.status === 'active' ? (
                        <span className="inline-flex items-center gap-1 rounded border border-emerald-700/30 bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-900">
                          <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                          Hoạt động
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded border border-red-700/30 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-900">
                          <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                          {m.status === 'disabled' ? 'Đã vô hiệu' : m.status}
                        </span>
                      )}
                    </td>
                    <td className="py-3 pr-4 text-xs text-[#5C4433]">
                      {m.createdAt ? formatVietnamDateTime(m.createdAt) : '—'}
                    </td>
                    <td className="py-3 text-right">
                      {m.id !== user?.id && (m.role === 'staff' || isAdmin) ? (
                        <button
                          type="button"
                          disabled={updatingId === m.id}
                          onClick={() => void handleToggleStatus(m)}
                          className="inline-flex h-8 items-center rounded-md border border-[#D7C4B0] px-3 text-xs font-semibold text-[#261305] hover:bg-[#F2DFCA]/60 disabled:opacity-50"
                        >
                          {m.status === 'active' ? 'Vô hiệu hóa' : 'Kích hoạt'}
                        </button>
                      ) : (
                        <span className="text-xs text-[#5C4433]">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
}
