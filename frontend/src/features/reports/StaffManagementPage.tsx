import { useCallback, useEffect, useMemo, useState } from 'react';
import { Eye, RotateCcw, Search, ShieldAlert, UserCheck, Users, UserX } from 'lucide-react';
import {
  ADMIN_BTN_COMPACT_CLASS,
  ADMIN_BTN_SECONDARY_CLASS,
  ADMIN_FIELD_CLASS,
  AdminConfirmDialog,
  AdminDrawer,
  AdminPageHeader,
  AdminStatCard,
  AdminStatusBadge,
  AdminTableShell,
  AdminToast,
  type AdminBadgeTone,
} from '@/components/admin';
import { ErrorState } from '@/components/feedback/ErrorState';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/useAuth';
import { formatVietnamDateTime } from '@/lib/utils/format';
import {
  fetchCinemaStaff,
  updateStaffStatus,
  type StaffMemberItem,
} from './reports.api';

const PAGE_SIZE = 10;

const STATUS_BADGE_MAP: Record<
  StaffMemberItem['status'],
  { label: string; tone: AdminBadgeTone }
> = {
  active: { label: 'Hoạt động', tone: 'success' },
  pending: { label: 'Chờ kích hoạt', tone: 'warning' },
  disabled: { label: 'Đã vô hiệu', tone: 'danger' },
  locked: { label: 'Đã khóa', tone: 'danger' },
};

const ROLE_BADGE_MAP: Record<StaffMemberItem['role'], { label: string; tone: AdminBadgeTone }> = {
  manager: { label: 'Quản lý (Manager)', tone: 'info' },
  staff: { label: 'Nhân viên (Staff)', tone: 'neutral' },
};

export function StaffManagementPage() {
  const { user } = useAuth();
  const isManagerOrAdmin = user?.role === 'manager' || user?.role === 'admin';
  const isAdmin = user?.role === 'admin';

  const [staff, setStaff] = useState<StaffMemberItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Filters & pagination
  const [searchText, setSearchText] = useState('');
  const [filterRole, setFilterRole] = useState<'' | StaffMemberItem['role']>('');
  const [filterStatus, setFilterStatus] = useState<'' | StaffMemberItem['status']>('');
  const [filterCinemaId, setFilterCinemaId] = useState('');
  const [page, setPage] = useState(1);

  // Detail drawer & confirm status dialog
  const [selectedMember, setSelectedMember] = useState<StaffMemberItem | null>(null);
  const [pendingStatusAction, setPendingStatusAction] = useState<{
    member: StaffMemberItem;
    nextStatus: 'active' | 'disabled';
  } | null>(null);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    if (!toastMessage) return;
    const timer = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(timer);
  }, [toastMessage]);

  const loadStaff = useCallback(async () => {
    if (!isManagerOrAdmin) return;
    setLoading(true);
    setError(null);
    try {
      const targetCinema = isAdmin
        ? filterCinemaId || undefined
        : (user?.cinemaId ?? undefined);
      const list = await fetchCinemaStaff(targetCinema);
      setStaff(list);
    } catch (err) {
      const message =
        err instanceof ApiClientError ? err.message : 'Không thể tải danh sách nhân viên.';
      setError(message);
    } finally {
      setLoading(false);
    }
  }, [isManagerOrAdmin, isAdmin, filterCinemaId, user?.cinemaId]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const cinemaOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of staff) {
      if (m.cinemaId && m.cinemaName) {
        map.set(m.cinemaId, m.cinemaName);
      }
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [staff]);

  const filteredStaff = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return staff.filter((m) => {
      if (filterRole && m.role !== filterRole) return false;
      if (filterStatus && m.status !== filterStatus) return false;
      if (q) {
        const hay = `${m.fullName} ${m.email} ${m.phone ?? ''} ${m.cinemaName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [staff, filterRole, filterStatus, searchText]);

  const totalPages = Math.max(1, Math.ceil(filteredStaff.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const pagedStaff = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return filteredStaff.slice(start, start + PAGE_SIZE);
  }, [filteredStaff, safePage]);

  const stats = useMemo(() => {
    const activeCount = staff.filter((m) => m.status === 'active').length;
    const inactiveCount = staff.filter((m) => m.status === 'disabled' || m.status === 'locked').length;
    return { total: staff.length, activeCount, inactiveCount };
  }, [staff]);

  const hasActiveFilters = Boolean(
    searchText.trim() || filterRole || filterStatus || (isAdmin && filterCinemaId),
  );

  const handleResetFilters = () => {
    setSearchText('');
    setFilterRole('');
    setFilterStatus('');
    if (isAdmin) setFilterCinemaId('');
    setPage(1);
  };

  const canModifyMember = (member: StaffMemberItem) =>
    member.id !== user?.id && (member.role === 'staff' || isAdmin);

  const handleConfirmStatusChange = async () => {
    if (!pendingStatusAction) return;
    const { member, nextStatus } = pendingStatusAction;
    setUpdatingId(member.id);
    setActionError(null);
    try {
      await updateStaffStatus(member.id, nextStatus);
      setStaff((prev) =>
        prev.map((item) => (item.id === member.id ? { ...item, status: nextStatus } : item)),
      );
      setSelectedMember((prev) =>
        prev && prev.id === member.id ? { ...prev, status: nextStatus } : prev,
      );
      setToastMessage(
        nextStatus === 'disabled'
          ? `Đã vô hiệu hóa tài khoản ${member.fullName}.`
          : `Đã kích hoạt lại tài khoản ${member.fullName}.`,
      );
      setPendingStatusAction(null);
    } catch (err) {
      const message =
        err instanceof ApiClientError ? err.message : 'Không thể cập nhật trạng thái nhân viên.';
      setActionError(message);
      setPendingStatusAction(null);
    } finally {
      setUpdatingId(null);
    }
  };

  if (!isManagerOrAdmin) {
    return (
      <div className="mx-auto max-w-[1440px]">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-900">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-600" aria-hidden="true" />
            <div>
              <h1 className="text-lg font-semibold">Không có quyền truy cập</h1>
              <p className="mt-1 text-sm text-red-700">
                Chức năng quản lý nhân viên chỉ dành cho Quản lý rạp (Manager) hoặc Quản trị viên
                (Admin).
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] space-y-6">
      <AdminPageHeader
        title="Quản lý Nhân viên rạp"
        description={
          isAdmin
            ? 'Danh sách nhân viên và quản lý trên toàn hệ thống.'
            : 'Danh sách nhân viên thuộc phạm vi cụm rạp bạn quản lý.'
        }
      />

      <AdminToast message={toastMessage} onDismiss={() => setToastMessage(null)} />

      {actionError && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700"
        >
          {actionError}
        </div>
      )}

      {/* KPI Summary Cards */}
      <section aria-label="Thống kê nhân sự" className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <AdminStatCard
          label="Tổng nhân sự"
          value={stats.total}
          hint="Trong phạm vi quản lý"
          icon={<Users className="h-4 w-4 text-[#697586]" aria-hidden="true" />}
        />
        <AdminStatCard
          label="Đang hoạt động"
          value={stats.activeCount}
          hint="Tài khoản hợp lệ"
          icon={<UserCheck className="h-4 w-4 text-emerald-600" aria-hidden="true" />}
        />
        <AdminStatCard
          label="Đã vô hiệu / khóa"
          value={stats.inactiveCount}
          hint="Tạm ngưng truy cập"
          icon={<UserX className="h-4 w-4 text-red-600" aria-hidden="true" />}
        />
      </section>

      {/* Filter Toolbar */}
      <section aria-label="Bộ lọc nhân sự" className="rounded-xl border border-[#E5E7EB] bg-white p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-12">
          <div className="relative lg:col-span-4">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#697586]"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Tìm nhân viên"
              placeholder="Tìm họ tên, email hoặc số điện thoại..."
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              className={`${ADMIN_FIELD_CLASS} pl-9`}
            />
          </div>

          <div className="lg:col-span-3">
            <select
              aria-label="Lọc theo vai trò"
              value={filterRole}
              onChange={(e) => {
                setFilterRole((e.target.value || '') as '' | StaffMemberItem['role']);
                setPage(1);
              }}
              className={ADMIN_FIELD_CLASS}
            >
              <option value="">Tất cả vai trò</option>
              <option value="staff">Nhân viên (Staff)</option>
              <option value="manager">Quản lý (Manager)</option>
            </select>
          </div>

          <div className="lg:col-span-2">
            <select
              aria-label="Lọc theo trạng thái"
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus((e.target.value || '') as '' | StaffMemberItem['status']);
                setPage(1);
              }}
              className={ADMIN_FIELD_CLASS}
            >
              <option value="">Tất cả trạng thái</option>
              <option value="active">Hoạt động</option>
              <option value="disabled">Đã vô hiệu</option>
              <option value="locked">Đã khóa</option>
            </select>
          </div>

          <div className="flex items-center gap-2 lg:col-span-3">
            {isAdmin ? (
              <select
                aria-label="Lọc theo cụm rạp"
                value={filterCinemaId}
                onChange={(e) => {
                  setFilterCinemaId(e.target.value);
                  setPage(1);
                }}
                className={ADMIN_FIELD_CLASS}
              >
                <option value="">Tất cả cụm rạp</option>
                {cinemaOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            ) : (
              <div className="flex h-10 w-full items-center rounded-lg border border-[#E5E7EB] bg-[#F8F9FA] px-3 text-xs font-medium text-[#697586]">
                Phạm vi: {staff[0]?.cinemaName ?? 'Cụm rạp được phân công'}
              </div>
            )}

            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                aria-label="Đặt lại bộ lọc"
                title="Đặt lại bộ lọc"
                className="inline-flex h-10 shrink-0 items-center justify-center rounded-lg border border-[#E5E7EB] bg-white px-2.5 text-[#697586] hover:bg-[#F8F9FA] hover:text-[#1F2933]"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Staff Directory Table */}
      {error ? (
        <ErrorState
          title="Không thể tải danh sách nhân viên"
          message={error}
          onRetry={() => {
            void loadStaff();
          }}
        />
      ) : (
        <AdminTableShell
          loading={loading && staff.length === 0}
          isRefreshing={loading && staff.length > 0}
          isEmpty={filteredStaff.length === 0}
          emptyTitle="Chưa có nhân viên nào phù hợp."
          emptyDescription="Thử thay đổi bộ lọc tìm kiếm hoặc kiểm tra phạm vi cụm rạp."
          page={safePage}
          pageSize={PAGE_SIZE}
          total={filteredStaff.length}
          totalPages={totalPages}
          itemCount={pagedStaff.length}
          itemLabel="nhân sự"
          onPageChange={setPage}
          desktopTable={
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-[#E5E7EB] bg-[#F8F9FA] text-[12px] font-semibold uppercase tracking-wide text-[#697586]">
                  <th className="px-4 py-3.5">Nhân sự</th>
                  <th className="px-4 py-3.5">Vai trò</th>
                  <th className="px-4 py-3.5">Cụm rạp</th>
                  <th className="px-4 py-3.5">Trạng thái</th>
                  <th className="px-4 py-3.5">Ngày tạo</th>
                  <th className="px-4 py-3.5 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5E7EB] text-sm">
                {pagedStaff.map((m) => {
                  const statusMeta = STATUS_BADGE_MAP[m.status];
                  const roleMeta = ROLE_BADGE_MAP[m.role];
                  const modifiable = canModifyMember(m);
                  const nextStatus = m.status === 'active' ? 'disabled' : 'active';

                  return (
                    <tr key={m.id} className="h-[68px] transition-colors hover:bg-[#F8F9FA]/75">
                      <td className="px-4 py-3">
                        <p className="font-medium text-[#1F2933]">{m.fullName}</p>
                        <p className="mt-0.5 text-xs text-[#697586]">
                          {m.email}
                          {m.phone ? ` • ${m.phone}` : ''}
                        </p>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <AdminStatusBadge tone={roleMeta.tone}>{roleMeta.label}</AdminStatusBadge>
                      </td>
                      <td className="px-4 py-3 text-sm text-[#1F2933]">
                        {m.cinemaName ?? 'Toàn hệ thống'}
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap">
                        <AdminStatusBadge tone={statusMeta.tone}>{statusMeta.label}</AdminStatusBadge>
                      </td>
                      <td className="px-4 py-3 whitespace-nowrap text-xs text-[#697586]">
                        {m.createdAt ? formatVietnamDateTime(m.createdAt) : '—'}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedMember(m)}
                            aria-label={`Xem chi tiết ${m.fullName}`}
                            className={ADMIN_BTN_COMPACT_CLASS}
                          >
                            <Eye className="h-3.5 w-3.5 text-[#697586]" aria-hidden="true" />
                            <span>Chi tiết</span>
                          </button>

                          {modifiable && (
                            <button
                              type="button"
                              disabled={updatingId === m.id}
                              onClick={() => setPendingStatusAction({ member: m, nextStatus })}
                              className={ADMIN_BTN_COMPACT_CLASS}
                            >
                              {m.status === 'active' ? 'Vô hiệu hóa' : 'Kích hoạt'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          }
          mobileCards={
            <>
              {pagedStaff.map((m) => {
                const statusMeta = STATUS_BADGE_MAP[m.status];
                const roleMeta = ROLE_BADGE_MAP[m.role];
                const modifiable = canModifyMember(m);
                const nextStatus = m.status === 'active' ? 'disabled' : 'active';

                return (
                  <div key={m.id} className="space-y-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-semibold text-[#1F2933]">{m.fullName}</p>
                        <p className="mt-0.5 truncate text-xs text-[#697586]">{m.email}</p>
                      </div>
                      <AdminStatusBadge tone={statusMeta.tone}>{statusMeta.label}</AdminStatusBadge>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#697586]">
                      <AdminStatusBadge tone={roleMeta.tone}>{roleMeta.label}</AdminStatusBadge>
                      <span>{m.cinemaName ?? 'Toàn hệ thống'}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedMember(m)}
                        className={ADMIN_BTN_COMPACT_CLASS}
                      >
                        <Eye className="h-3.5 w-3.5 text-[#697586]" aria-hidden="true" />
                        <span>Chi tiết</span>
                      </button>
                      {modifiable && (
                        <button
                          type="button"
                          disabled={updatingId === m.id}
                          onClick={() => setPendingStatusAction({ member: m, nextStatus })}
                          className={ADMIN_BTN_COMPACT_CLASS}
                        >
                          {m.status === 'active' ? 'Vô hiệu hóa' : 'Kích hoạt'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </>
          }
        />
      )}

      {/* Staff Detail Drawer */}
      <AdminDrawer
        open={Boolean(selectedMember)}
        onClose={() => setSelectedMember(null)}
        title="Thông tin nhân sự"
        subtitle={selectedMember?.email}
        titleId="staff-detail-drawer-title"
        maxWidthClass="max-w-md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setSelectedMember(null)}
              className={ADMIN_BTN_SECONDARY_CLASS}
            >
              Đóng
            </button>
            {selectedMember && canModifyMember(selectedMember) && (
              <button
                type="button"
                disabled={updatingId === selectedMember.id}
                onClick={() =>
                  setPendingStatusAction({
                    member: selectedMember,
                    nextStatus: selectedMember.status === 'active' ? 'disabled' : 'active',
                  })
                }
                className="inline-flex h-10 items-center justify-center rounded-lg bg-[#A65D42] px-4 text-sm font-medium text-white transition-colors hover:bg-[#8F4F37] disabled:opacity-60"
              >
                {selectedMember.status === 'active' ? 'Vô hiệu hóa' : 'Kích hoạt lại'}
              </button>
            )}
          </>
        }
      >
        {selectedMember && (
          <dl className="space-y-4 text-sm">
            <div>
              <dt className="text-xs font-medium text-[#697586]">Họ và tên</dt>
              <dd className="mt-1 font-medium text-[#1F2933]">{selectedMember.fullName}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#697586]">Email</dt>
              <dd className="mt-1 text-[#1F2933]">{selectedMember.email}</dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#697586]">Số điện thoại</dt>
              <dd className="mt-1 text-[#1F2933]">{selectedMember.phone ?? 'Chưa cập nhật'}</dd>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-xs font-medium text-[#697586]">Vai trò</dt>
                <dd className="mt-1">
                  <AdminStatusBadge tone={ROLE_BADGE_MAP[selectedMember.role].tone}>
                    {ROLE_BADGE_MAP[selectedMember.role].label}
                  </AdminStatusBadge>
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-[#697586]">Trạng thái</dt>
                <dd className="mt-1">
                  <AdminStatusBadge tone={STATUS_BADGE_MAP[selectedMember.status].tone}>
                    {STATUS_BADGE_MAP[selectedMember.status].label}
                  </AdminStatusBadge>
                </dd>
              </div>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#697586]">Cụm rạp được phân công</dt>
              <dd className="mt-1 font-medium text-[#1F2933]">
                {selectedMember.cinemaName ?? 'Toàn hệ thống'}
              </dd>
            </div>
            <div>
              <dt className="text-xs font-medium text-[#697586]">Ngày tạo tài khoản</dt>
              <dd className="mt-1 text-[#1F2933]">
                {selectedMember.createdAt ? formatVietnamDateTime(selectedMember.createdAt) : '—'}
              </dd>
            </div>
          </dl>
        )}
      </AdminDrawer>

      {/* Confirm Status Change Dialog */}
      <AdminConfirmDialog
        open={Boolean(pendingStatusAction)}
        titleId="confirm-staff-status-title"
        title={
          pendingStatusAction?.nextStatus === 'disabled'
            ? 'Xác nhận vô hiệu hóa nhân sự'
            : 'Xác nhận kích hoạt nhân sự'
        }
        description={
          pendingStatusAction?.nextStatus === 'disabled'
            ? `Bạn có chắc muốn vô hiệu hóa tài khoản "${pendingStatusAction.member.fullName}"? Nhân sự sẽ không thể đăng nhập hoặc soát vé QR.`
            : `Kích hoạt lại tài khoản "${pendingStatusAction?.member.fullName ?? ''}" để tiếp tục làm việc.`
        }
        tone={pendingStatusAction?.nextStatus === 'disabled' ? 'danger' : 'neutral'}
        confirmLabel="Xác nhận"
        cancelLabel="Quay lại"
        loading={Boolean(updatingId)}
        onCancel={() => setPendingStatusAction(null)}
        onConfirm={() => void handleConfirmStatusChange()}
      />
    </div>
  );
}
