import { zodResolver } from '@hookform/resolvers/zod';
import { Armchair, Building2, Pencil, Plus, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  useAuditoriumSeatsQuery,
  useCinemaAuditoriumsQuery,
  useCinemasQuery,
  useCreateAuditoriumMutation,
  useCreateCinemaMutation,
  useUpdateCinemaMutation,
  type AuditoriumDto,
  type AuditoriumFormat,
  type CinemaDto,
  type SeatMapItemDto,
} from '@/features/cinemas/api/cinemasApi';
import { ApiClientError } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/useAuth';
import { cn } from '@/lib/utils/cn';

const cinemaFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Vui lòng nhập tên cụm rạp').max(255),
    address: z.string().trim().min(1, 'Vui lòng nhập địa chỉ').max(500),
    city: z.string().trim().min(1, 'Vui lòng nhập thành phố').max(100),
    latitude: z.string().trim().optional(),
    longitude: z.string().trim().optional(),
    status: z.enum(['active', 'inactive', 'maintenance']),
  })
  .superRefine((data, ctx) => {
    const latStr = data.latitude ?? '';
    const lngStr = data.longitude ?? '';
    if (latStr === '' && lngStr === '') return;

    if ((latStr === '') !== (lngStr === '')) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['latitude'],
        message: 'Vĩ độ và kinh độ phải nhập đủ cả hai hoặc cùng để trống',
      });
      return;
    }

    const lat = Number(latStr);
    const lng = Number(lngStr);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['latitude'],
        message: 'Vĩ độ phải nằm trong khoảng -90 đến 90',
      });
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['longitude'],
        message: 'Kinh độ phải nằm trong khoảng -180 đến 180',
      });
    }
  });

const createAuditoriumSchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên phòng chiếu').max(100),
  totalSeats: z.coerce.number().int().min(0, 'Số ghế không âm').max(2000),
  supportedFormats: z
    .array(z.enum(['2D', '3D', 'IMAX', '4DX']))
    .min(1, 'Chọn ít nhất 1 định dạng'),
  status: z.enum(['active', 'inactive', 'maintenance']),
});

type CinemaFormValues = z.infer<typeof cinemaFormSchema>;
type CreateAuditoriumForm = z.infer<typeof createAuditoriumSchema>;

const FORMAT_CHOICES: AuditoriumFormat[] = ['2D', '3D', 'IMAX', '4DX'];

function PhysicalSeatMapPreview({ auditorium }: { auditorium: AuditoriumDto }) {
  const { data: seats = [], isLoading, isError } = useAuditoriumSeatsQuery(auditorium.id);

  const rows = useMemo(() => {
    const grouped = new Map<string, SeatMapItemDto[]>();
    for (const seat of seats) {
      const list = grouped.get(seat.row) ?? [];
      list.push(seat);
      grouped.set(seat.row, list);
    }
    return Array.from(grouped.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [seats]);

  const couplePairCount = useMemo(() => {
    const ids = new Set(seats.filter((s) => s.couplePairId).map((s) => s.couplePairId));
    return ids.size;
  }, [seats]);

  return (
    <div className="rounded-lg border border-[#E5D2BC] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5D2BC] pb-3">
        <div>
          <h3 className="text-base font-bold text-[#261305]">
            Sơ đồ ghế vật lý — {auditorium.name}
          </h3>
          <p className="text-xs text-[#5C4433]">
            Tổng {seats.length} ghế • {couplePairCount} cặp ghế đôi (mỗi cặp gồm 2 ghế liên kết)
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs text-[#5C4433]">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border border-[#D7C4B0] bg-[#FFF9F3]" />
            Thường
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border border-[#B85200] bg-[#F4B057]/40" />
            VIP
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-3.5 w-3.5 rounded border border-[#261305] bg-[#261305]" />
            Ghế đôi (theo cặp)
          </span>
        </div>
      </div>

      {isLoading ? (
        <p role="status" className="py-6 text-center text-sm text-[#5C4433]">
          Đang tải sơ đồ ghế...
        </p>
      ) : isError ? (
        <p role="alert" className="py-6 text-center text-sm font-semibold text-[#9A4600]">
          Không thể tải sơ đồ ghế của phòng chiếu này.
        </p>
      ) : rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-[#5C4433]">
          Phòng chiếu chưa có ghế vật lý được cấu hình.
        </p>
      ) : (
        <div className="mt-4 space-y-2 overflow-x-auto">
          <div className="mx-auto mb-4 w-2/3 rounded border border-[#D7C4B0] bg-[#F2DFCA]/60 py-1.5 text-center text-xs font-semibold uppercase tracking-wider text-[#5C4433]">
            Màn hình chiếu
          </div>
          {rows.map(([rowLabel, rowSeats]) => (
            <div key={rowLabel} className="flex items-center gap-2">
              <span className="w-6 shrink-0 text-center text-xs font-bold text-[#5C4433]">
                {rowLabel}
              </span>
              <div className="flex flex-wrap gap-1.5">
                {rowSeats.map((seat) => (
                  <span
                    key={seat.seatId}
                    title={
                      seat.couplePairId
                        ? `Ghế đôi ${seat.row}${seat.number} (cặp ${seat.couplePairId.slice(0, 8)})`
                        : `Ghế ${seat.seatType} ${seat.row}${seat.number}`
                    }
                    className={cn(
                      'inline-flex h-8 min-w-[34px] items-center justify-center rounded border px-1.5 text-xs font-semibold tabular-nums',
                      !seat.isActive
                        ? 'border-dashed border-[#D7C4B0] bg-[#F2DFCA]/30 text-[#5C4433]/60 line-through'
                        : seat.seatType === 'couple'
                          ? 'border-[#261305] bg-[#261305] text-[#FFF9F3]'
                          : seat.seatType === 'vip'
                            ? 'border-[#B85200] bg-[#F4B057]/35 text-[#261305]'
                            : 'border-[#D7C4B0] bg-[#FFF9F3] text-[#261305]',
                    )}
                  >
                    {seat.row}
                    {seat.number}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminCinemasPage() {
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [selectedCinemaId, setSelectedCinemaId] = useState<string>('');
  const [selectedAuditorium, setSelectedAuditorium] = useState<AuditoriumDto | null>(null);
  const [cinemaModalOpen, setCinemaModalOpen] = useState(false);
  const [editingCinema, setEditingCinema] = useState<CinemaDto | null>(null);
  const [auditoriumModalOpen, setAuditoriumModalOpen] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const { data: cinemasRes, isLoading: cinemasLoading } = useCinemasQuery({
    page: 1,
    pageSize: 100,
  });
  const cinemas = cinemasRes?.data ?? [];
  const activeCinemaId = selectedCinemaId || cinemas[0]?.id || '';
  const activeCinema = cinemas.find((c) => c.id === activeCinemaId) ?? null;

  const { data: auditoriums = [], isLoading: auditoriumsLoading } =
    useCinemaAuditoriumsQuery(activeCinemaId || undefined);

  const createCinemaMutation = useCreateCinemaMutation();
  const updateCinemaMutation = useUpdateCinemaMutation();
  const createAuditoriumMutation = useCreateAuditoriumMutation();

  const cinemaForm = useForm<CinemaFormValues>({
    resolver: zodResolver(cinemaFormSchema),
    defaultValues: { name: '', address: '', city: '', latitude: '', longitude: '', status: 'active' },
  });

  const auditoriumForm = useForm<CreateAuditoriumForm>({
    resolver: zodResolver(createAuditoriumSchema),
    defaultValues: { name: '', totalSeats: 80, supportedFormats: ['2D'], status: 'active' },
  });

  const openCreateCinemaModal = () => {
    setEditingCinema(null);
    setServerError(null);
    cinemaForm.reset({
      name: '',
      address: '',
      city: '',
      latitude: '',
      longitude: '',
      status: 'active',
    });
    setCinemaModalOpen(true);
  };

  const openEditCinemaModal = (cinema: CinemaDto) => {
    setEditingCinema(cinema);
    setServerError(null);
    cinemaForm.reset({
      name: cinema.name,
      address: cinema.address,
      city: cinema.city,
      latitude: typeof cinema.latitude === 'number' ? String(cinema.latitude) : '',
      longitude: typeof cinema.longitude === 'number' ? String(cinema.longitude) : '',
      status: cinema.status,
    });
    setCinemaModalOpen(true);
  };

  const handleSaveCinema = async (values: CinemaFormValues) => {
    setServerError(null);
    const hasCoords = Boolean(values.latitude && values.longitude);
    const payload = {
      name: values.name,
      address: values.address,
      city: values.city,
      latitude: hasCoords ? Number(values.latitude) : null,
      longitude: hasCoords ? Number(values.longitude) : null,
      status: values.status,
    };

    try {
      if (editingCinema) {
        const updated = await updateCinemaMutation.mutateAsync({
          cinemaId: editingCinema.id,
          payload,
        });
        setBanner(`Đã cập nhật cụm rạp "${updated.name}".`);
      } else {
        const created = await createCinemaMutation.mutateAsync(payload);
        setSelectedCinemaId(created.id);
        setBanner(`Đã tạo cụm rạp "${created.name}".`);
      }
      setCinemaModalOpen(false);
      cinemaForm.reset();
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : 'Không thể lưu thông tin cụm rạp.',
      );
    }
  };

  const handleCreateAuditorium = async (values: CreateAuditoriumForm) => {
    if (!activeCinemaId) return;
    setServerError(null);
    try {
      const created = await createAuditoriumMutation.mutateAsync({
        cinemaId: activeCinemaId,
        ...values,
      });
      setBanner(`Đã tạo phòng chiếu "${created.name}".`);
      setAuditoriumModalOpen(false);
      auditoriumForm.reset();
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : 'Không thể tạo phòng chiếu mới.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#261305]">Quản lý rạp &amp; phòng chiếu</h1>
          <p className="mt-1 text-sm text-[#5C4433]">
            Quản trị danh sách cụm rạp, phòng chiếu và kiểm tra sơ đồ ghế vật lý (CA-04).
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5">
          {isAdmin && (
            <button
              type="button"
              onClick={openCreateCinemaModal}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#B85200] px-4 text-sm font-bold text-[#FFF9F3] hover:bg-[#9A4600]"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Thêm cụm rạp</span>
            </button>
          )}
          {isAdmin && activeCinema && (
            <button
              type="button"
              onClick={() => openEditCinemaModal(activeCinema)}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#D7C4B0] bg-white px-4 text-sm font-semibold text-[#261305] hover:bg-[#F2DFCA]"
            >
              <Pencil className="h-4 w-4" aria-hidden="true" />
              <span>Sửa rạp đang chọn</span>
            </button>
          )}
          <button
            type="button"
            disabled={!activeCinemaId}
            onClick={() => {
              setServerError(null);
              setAuditoriumModalOpen(true);
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#261305]/30 bg-white px-4 text-sm font-semibold text-[#261305] hover:bg-[#F2DFCA] disabled:opacity-50"
          >
            <Building2 className="h-4 w-4" aria-hidden="true" />
            <span>Thêm phòng chiếu</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          role="status"
          className="flex items-center justify-between rounded-lg border border-[#D7C4B0] bg-[#F2DFCA]/60 px-4 py-3 text-sm font-medium text-[#261305]"
        >
          <span>{banner}</span>
          <button type="button" onClick={() => setBanner(null)} aria-label="Đóng thông báo">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Cinema Selector + Auditoriums Table */}
      <div className="grid gap-6 lg:grid-cols-12">
        <section
          aria-label="Danh sách cụm rạp"
          className="space-y-2 rounded-lg border border-[#E5D2BC] bg-white p-4 lg:col-span-4"
        >
          <h2 className="text-sm font-bold text-[#261305]">Cụm rạp ({cinemas.length})</h2>
          {cinemasLoading ? (
            <p className="text-xs text-[#5C4433]">Đang tải cụm rạp...</p>
          ) : (
            <div className="space-y-1.5">
              {cinemas.map((cinema) => {
                const active = cinema.id === activeCinemaId;
                return (
                  <button
                    key={cinema.id}
                    type="button"
                    onClick={() => {
                      setSelectedCinemaId(cinema.id);
                      setSelectedAuditorium(null);
                    }}
                    className={cn(
                      'w-full rounded-lg border px-3 py-2.5 text-left transition-colors',
                      active
                        ? 'border-[#261305] bg-[#261305] text-[#FFF9F3]'
                        : 'border-[#E5D2BC] bg-[#FFF9F3] text-[#261305] hover:bg-[#F2DFCA]',
                    )}
                  >
                    <p className="text-sm font-semibold">{cinema.name}</p>
                    <p className={cn('text-xs', active ? 'text-[#FFF9F3]/80' : 'text-[#5C4433]')}>
                      {cinema.city} • {cinema.address}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section
          aria-label="Phòng chiếu thuộc rạp"
          className="space-y-4 lg:col-span-8"
        >
          <div className="rounded-lg border border-[#E5D2BC] bg-white p-4">
            <h2 className="text-sm font-bold text-[#261305]">
              Phòng chiếu {activeCinema ? `— ${activeCinema.name}` : ''}
            </h2>

            {auditoriumsLoading ? (
              <p className="mt-3 text-xs text-[#5C4433]">Đang tải phòng chiếu...</p>
            ) : auditoriums.length === 0 ? (
              <p className="mt-3 text-xs text-[#5C4433]">Chưa có phòng chiếu nào thuộc rạp này.</p>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {auditoriums.map((room) => {
                  const isViewing = selectedAuditorium?.id === room.id;
                  return (
                    <div
                      key={room.id}
                      className={cn(
                        'rounded-lg border p-3.5',
                        isViewing
                          ? 'border-[#B85200] bg-[#F2DFCA]/45'
                          : 'border-[#E5D2BC] bg-[#FFF9F3]',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#261305]">{room.name}</span>
                        <span className="text-xs text-[#5C4433] tabular-nums">
                          {room.totalSeats} ghế
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {room.supportedFormats.map((fmt) => (
                          <span
                            key={fmt}
                            className="rounded border border-[#D7C4B0] bg-white px-2 py-0.5 text-xs font-semibold text-[#261305]"
                          >
                            {fmt}
                          </span>
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() => setSelectedAuditorium(room)}
                        className="mt-3 inline-flex items-center gap-1.5 text-xs font-bold text-[#9A4600] hover:underline"
                      >
                        <Armchair className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Xem sơ đồ ghế</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {selectedAuditorium && <PhysicalSeatMapPreview auditorium={selectedAuditorium} />}
        </section>
      </div>

      {/* Create / Edit Cinema Modal */}
      {cinemaModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-cinema-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#261305]/60 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] p-6">
            <h2 id="create-cinema-title" className="text-lg font-bold text-[#261305]">
              {editingCinema ? 'Cập nhật cụm rạp' : 'Thêm cụm rạp mới'}
            </h2>
            {serverError && (
              <p role="alert" className="mt-3 text-xs font-semibold text-[#9A4600]">
                {serverError}
              </p>
            )}
            <form
              onSubmit={cinemaForm.handleSubmit(handleSaveCinema)}
              className="mt-4 space-y-3"
              noValidate
            >
              <div>
                <label htmlFor="cinema-name" className="block text-xs font-semibold text-[#261305]">
                  Tên cụm rạp *
                </label>
                <input
                  id="cinema-name"
                  {...cinemaForm.register('name')}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm"
                />
                {cinemaForm.formState.errors.name && (
                  <p role="alert" className="mt-1 text-xs text-[#9A4600]">
                    {cinemaForm.formState.errors.name.message}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="cinema-address" className="block text-xs font-semibold text-[#261305]">
                  Địa chỉ *
                </label>
                <input
                  id="cinema-address"
                  {...cinemaForm.register('address')}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm"
                />
                {cinemaForm.formState.errors.address && (
                  <p role="alert" className="mt-1 text-xs text-[#9A4600]">
                    {cinemaForm.formState.errors.address.message}
                  </p>
                )}
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="cinema-city" className="block text-xs font-semibold text-[#261305]">
                    Thành phố *
                  </label>
                  <input
                    id="cinema-city"
                    {...cinemaForm.register('city')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm"
                  />
                  {cinemaForm.formState.errors.city && (
                    <p role="alert" className="mt-1 text-xs text-[#9A4600]">
                      {cinemaForm.formState.errors.city.message}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="cinema-status" className="block text-xs font-semibold text-[#261305]">
                    Trạng thái *
                  </label>
                  <select
                    id="cinema-status"
                    {...cinemaForm.register('status')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm"
                  >
                    <option value="active">Đang hoạt động</option>
                    <option value="maintenance">Đang bảo trì</option>
                    <option value="inactive">Tạm ngưng</option>
                  </select>
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="cinema-lat" className="block text-xs font-semibold text-[#261305]">
                    Vĩ độ (Latitude)
                  </label>
                  <input
                    id="cinema-lat"
                    placeholder="10.7731"
                    {...cinemaForm.register('latitude')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm"
                  />
                  {cinemaForm.formState.errors.latitude && (
                    <p role="alert" className="mt-1 text-xs text-[#9A4600]">
                      {cinemaForm.formState.errors.latitude.message}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="cinema-lng" className="block text-xs font-semibold text-[#261305]">
                    Kinh độ (Longitude)
                  </label>
                  <input
                    id="cinema-lng"
                    placeholder="106.7009"
                    {...cinemaForm.register('longitude')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm"
                  />
                  {cinemaForm.formState.errors.longitude && (
                    <p role="alert" className="mt-1 text-xs text-[#9A4600]">
                      {cinemaForm.formState.errors.longitude.message}
                    </p>
                  )}
                </div>
              </div>
              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setCinemaModalOpen(false)}
                  className="h-10 rounded-lg border border-[#D7C4B0] px-4 text-sm font-semibold text-[#261305]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="h-10 rounded-lg bg-[#B85200] px-4 text-sm font-bold text-[#FFF9F3] hover:bg-[#9A4600]"
                >
                  {editingCinema ? 'Lưu thay đổi' : 'Tạo rạp'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create Auditorium Modal */}
      {auditoriumModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="create-auditorium-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#261305]/60 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] p-6">
            <h2 id="create-auditorium-title" className="text-lg font-bold text-[#261305]">
              Thêm phòng chiếu {activeCinema ? `— ${activeCinema.name}` : ''}
            </h2>
            {serverError && (
              <p role="alert" className="mt-3 text-xs font-semibold text-[#9A4600]">
                {serverError}
              </p>
            )}
            <form
              onSubmit={auditoriumForm.handleSubmit(handleCreateAuditorium)}
              className="mt-4 space-y-3"
              noValidate
            >
              <div>
                <label htmlFor="aud-name" className="block text-xs font-semibold text-[#261305]">
                  Tên phòng chiếu *
                </label>
                <input
                  id="aud-name"
                  {...auditoriumForm.register('name')}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm"
                />
                {auditoriumForm.formState.errors.name && (
                  <p role="alert" className="mt-1 text-xs text-[#9A4600]">
                    {auditoriumForm.formState.errors.name.message}
                  </p>
                )}
              </div>
              <div>
                <label htmlFor="aud-seats" className="block text-xs font-semibold text-[#261305]">
                  Tổng số ghế *
                </label>
                <input
                  id="aud-seats"
                  type="number"
                  {...auditoriumForm.register('totalSeats')}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm"
                />
              </div>
              <fieldset>
                <legend className="text-xs font-semibold text-[#261305]">Định dạng hỗ trợ *</legend>
                <div className="mt-1.5 flex flex-wrap gap-3">
                  {FORMAT_CHOICES.map((fmt) => (
                    <label key={fmt} className="inline-flex items-center gap-1.5 text-sm">
                      <input
                        type="checkbox"
                        value={fmt}
                        {...auditoriumForm.register('supportedFormats')}
                      />
                      <span>{fmt}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="flex justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setAuditoriumModalOpen(false)}
                  className="h-10 rounded-lg border border-[#D7C4B0] px-4 text-sm font-semibold text-[#261305]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="h-10 rounded-lg bg-[#B85200] px-4 text-sm font-bold text-[#FFF9F3] hover:bg-[#9A4600]"
                >
                  Tạo phòng
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
