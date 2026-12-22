import { zodResolver } from '@hookform/resolvers/zod';
import { Archive, Flame, Pencil, Plus, Search, X } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import {
  useArchiveMovieMutation,
  useCreateMovieMutation,
  useMoviesQuery,
  useUpdateMovieMutation,
  type AgeRating,
  type MovieDto,
  type MovieFormat,
  type MovieStatus,
} from '@/features/movies/api/moviesApi';
import { formatViDate } from '@/features/movies/utils/format';
import { ApiClientError } from '@/lib/api/client';

const optionalHttpUrl = z
  .string()
  .trim()
  .refine(
    (v) => v === '' || v.startsWith('http://') || v.startsWith('https://'),
    'URL phải bắt đầu bằng http:// hoặc https://',
  )
  .optional();

const MOVIE_FORMAT_CHOICES: MovieFormat[] = ['2D', '3D', 'IMAX', '4DX'];

const movieFormSchema = z.object({
  title: z.string().trim().min(1, 'Vui lòng nhập tên phim').max(255, 'Tối đa 255 ký tự'),
  durationMin: z.coerce
    .number()
    .int('Thời lượng phải là số nguyên')
    .min(1, 'Thời lượng phải lớn hơn 0')
    .max(600, 'Thời lượng tối đa 600 phút'),
  ageRating: z.enum(['P', 'C13', 'C16', 'C18']),
  status: z.enum(['now_showing', 'coming_soon', 'active', 'inactive', 'hidden']),
  releaseDate: z
    .string()
    .trim()
    .refine((v) => v === '' || /^\d{4}-\d{2}-\d{2}$/.test(v), 'Ngày khởi chiếu không hợp lệ')
    .optional(),
  posterUrl: optionalHttpUrl,
  backdropUrl: optionalHttpUrl,
  trailerUrl: optionalHttpUrl,
  genre: z.string().trim().max(150, 'Tối đa 150 ký tự').optional(),
  director: z.string().trim().max(255, 'Tối đa 255 ký tự').optional(),
  cast: z.string().trim().max(2000, 'Tối đa 2000 ký tự').optional(),
  formats: z.array(z.enum(['2D', '3D', 'IMAX', '4DX'])).min(1, 'Chọn ít nhất 1 định dạng'),
  isHot: z.boolean().default(false),
  synopsis: z.string().trim().max(5000, 'Tối đa 5000 ký tự').optional(),
});

type MovieFormValues = z.infer<typeof movieFormSchema>;

const STATUS_LABEL: Record<MovieStatus, string> = {
  now_showing: 'Đang chiếu',
  coming_soon: 'Sắp chiếu',
  active: 'Đang hoạt động',
  inactive: 'Tạm ngưng',
  hidden: 'Đã ẩn',
};

export function AdminMoviesPage() {
  const [searchText, setSearchText] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | MovieStatus>('');
  const [page, setPage] = useState(1);

  const [formOpen, setFormOpen] = useState(false);
  const [editingMovie, setEditingMovie] = useState<MovieDto | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<MovieDto | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const { data: moviesRes, isLoading, isError, refetch } = useMoviesQuery({
    q: searchText.trim() || undefined,
    status: statusFilter || undefined,
    page,
    pageSize: 20,
    sortBy: 'createdAt',
    sortOrder: 'desc',
  });

  const createMutation = useCreateMovieMutation();
  const updateMutation = useUpdateMovieMutation();
  const archiveMutation = useArchiveMovieMutation();

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<MovieFormValues>({
    resolver: zodResolver(movieFormSchema),
    defaultValues: {
      title: '',
      durationMin: 120,
      ageRating: 'P',
      status: 'now_showing',
      releaseDate: '',
      posterUrl: '',
      backdropUrl: '',
      trailerUrl: '',
      genre: '',
      director: '',
      cast: '',
      formats: ['2D'],
      isHot: false,
      synopsis: '',
    },
  });

  const openCreateModal = () => {
    setEditingMovie(null);
    setServerError(null);
    reset({
      title: '',
      durationMin: 120,
      ageRating: 'P',
      status: 'now_showing',
      releaseDate: '',
      posterUrl: '',
      backdropUrl: '',
      trailerUrl: '',
      genre: '',
      director: '',
      cast: '',
      formats: ['2D'],
      isHot: false,
      synopsis: '',
    });
    setFormOpen(true);
  };

  const openEditModal = (movie: MovieDto) => {
    setEditingMovie(movie);
    setServerError(null);
    reset({
      title: movie.title,
      durationMin: movie.durationMin,
      ageRating: movie.ageRating,
      status: movie.status,
      releaseDate: movie.releaseDate ?? '',
      posterUrl: movie.posterUrl ?? '',
      backdropUrl: movie.backdropUrl ?? '',
      trailerUrl: movie.trailerUrl ?? '',
      genre: movie.genre ?? '',
      director: movie.director ?? '',
      cast: movie.cast ?? '',
      formats: movie.formats && movie.formats.length > 0 ? movie.formats : ['2D'],
      isHot: Boolean(movie.isHot),
      synopsis: movie.synopsis ?? '',
    });
    setFormOpen(true);
  };

  const onSubmit = async (values: MovieFormValues) => {
    setServerError(null);
    const payload = {
      title: values.title,
      durationMin: values.durationMin,
      ageRating: values.ageRating as AgeRating,
      status: values.status as MovieStatus,
      releaseDate: values.releaseDate ? values.releaseDate : null,
      posterUrl: values.posterUrl ? values.posterUrl : null,
      backdropUrl: values.backdropUrl ? values.backdropUrl : null,
      trailerUrl: values.trailerUrl ? values.trailerUrl : null,
      genre: values.genre ? values.genre : null,
      director: values.director ? values.director : null,
      cast: values.cast ? values.cast : null,
      formats: values.formats as MovieFormat[],
      isHot: values.isHot,
      synopsis: values.synopsis ? values.synopsis : null,
    };

    try {
      if (editingMovie) {
        await updateMutation.mutateAsync({ movieId: editingMovie.id, payload });
        setFeedbackBanner(`Đã cập nhật phim "${values.title}".`);
      } else {
        await createMutation.mutateAsync(payload);
        setFeedbackBanner(`Đã thêm phim mới "${values.title}".`);
      }
      setFormOpen(false);
    } catch (err) {
      if (err instanceof ApiClientError) {
        setServerError(err.message);
      } else {
        setServerError('Không thể lưu thông tin phim. Vui lòng thử lại.');
      }
    }
  };

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    setServerError(null);
    try {
      await archiveMutation.mutateAsync(archiveTarget.id);
      setFeedbackBanner(`Đã ẩn phim "${archiveTarget.title}" khỏi danh sách công khai.`);
      setArchiveTarget(null);
    } catch (err) {
      setServerError(
        err instanceof ApiClientError ? err.message : 'Không thể ẩn phim. Vui lòng thử lại.',
      );
    }
  };

  const movies = moviesRes?.data ?? [];
  const total = moviesRes?.meta.total ?? 0;
  const totalPages = moviesRes?.meta.totalPages ?? 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#261305]">Quản lý danh mục phim</h1>
          <p className="mt-1 text-sm text-[#5C4433]">
            Thêm, cập nhật thông tin hoặc ẩn phim (soft-archive, giữ nguyên lịch sử suất chiếu).
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex h-11 items-center gap-2 rounded-lg bg-[#B85200] px-4 text-sm font-bold text-[#FFF9F3] hover:bg-[#9A4600] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200] focus-visible:ring-offset-2"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Thêm phim mới</span>
        </button>
      </div>

      {feedbackBanner && (
        <div
          role="status"
          className="flex items-center justify-between rounded-lg border border-[#D7C4B0] bg-[#F2DFCA]/60 px-4 py-3 text-sm font-medium text-[#261305]"
        >
          <span>{feedbackBanner}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner(null)}
            aria-label="Đóng thông báo"
            className="text-[#5C4433] hover:text-[#261305]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-lg border border-[#E5D2BC] bg-white p-4 sm:flex-row sm:items-end">
        <div className="flex-1">
          <label htmlFor="admin-movies-search" className="block text-xs font-semibold text-[#261305]">
            Tìm kiếm phim
          </label>
          <div className="relative mt-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C4433]"
              aria-hidden="true"
            />
            <input
              id="admin-movies-search"
              type="search"
              value={searchText}
              onChange={(e) => {
                setSearchText(e.target.value);
                setPage(1);
              }}
              placeholder="Nhập tên phim..."
              className="h-10 w-full rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] pl-9 pr-3 text-sm text-[#261305] focus-visible:border-[#B85200] focus-visible:outline-none"
            />
          </div>
        </div>

        <div className="w-full sm:w-52">
          <label htmlFor="admin-movies-status" className="block text-xs font-semibold text-[#261305]">
            Trạng thái
          </label>
          <select
            id="admin-movies-status"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as '' | MovieStatus);
              setPage(1);
            }}
            className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] px-3 text-sm text-[#261305] focus-visible:border-[#B85200] focus-visible:outline-none"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="now_showing">Đang chiếu</option>
            <option value="coming_soon">Sắp chiếu</option>
            <option value="hidden">Đã ẩn</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-lg border border-[#E5D2BC] bg-white">
        {isLoading ? (
          <p role="status" className="p-6 text-sm text-[#5C4433]">
            Đang tải danh sách phim...
          </p>
        ) : isError ? (
          <div role="alert" className="p-6 text-center">
            <p className="text-sm font-semibold text-[#261305]">Không thể tải danh sách phim.</p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-3 rounded-lg bg-[#B85200] px-4 py-2 text-xs font-semibold text-[#FFF9F3]"
            >
              Thử lại
            </button>
          </div>
        ) : movies.length === 0 ? (
          <p className="p-6 text-center text-sm text-[#5C4433]">Chưa có phim phù hợp.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-[#E5D2BC] bg-[#F2DFCA]/55 text-xs uppercase text-[#5C4433]">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tên phim</th>
                  <th className="px-4 py-3 font-semibold">Thời lượng</th>
                  <th className="px-4 py-3 font-semibold">Phân loại</th>
                  <th className="px-4 py-3 font-semibold">Khởi chiếu</th>
                  <th className="px-4 py-3 font-semibold">Trạng thái</th>
                  <th className="px-4 py-3 text-right font-semibold">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5D2BC]">
                {movies.map((movie) => (
                  <tr key={movie.id} className="hover:bg-[#FFF9F3]">
                    <td className="px-4 py-3 font-semibold text-[#261305]">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{movie.title}</span>
                        {movie.isHot && (
                          <span className="inline-flex items-center gap-0.5 rounded bg-[#B85200] px-1.5 py-0.5 text-[11px] font-bold text-[#FFF9F3]">
                            <Flame className="h-3 w-3" aria-hidden="true" />
                            HOT
                          </span>
                        )}
                      </div>
                      {movie.genre && (
                        <p className="mt-0.5 text-xs font-normal text-[#5C4433]">{movie.genre}</p>
                      )}
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#5C4433]">{movie.durationMin} phút</td>
                    <td className="px-4 py-3">
                      <span className="rounded border border-[#D7C4B0] bg-[#F2DFCA]/60 px-2 py-0.5 text-xs font-bold text-[#261305]">
                        {movie.ageRating}
                      </span>
                    </td>
                    <td className="px-4 py-3 tabular-nums text-[#5C4433]">
                      {formatViDate(movie.releaseDate) ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-[#261305]">
                      {STATUS_LABEL[movie.status]}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(movie)}
                          aria-label={`Sửa phim ${movie.title}`}
                          className="inline-flex h-8 items-center gap-1 rounded border border-[#D7C4B0] px-2.5 text-xs font-semibold text-[#261305] hover:bg-[#F2DFCA]"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Sửa</span>
                        </button>
                        {movie.status !== 'hidden' && (
                          <button
                            type="button"
                            onClick={() => setArchiveTarget(movie)}
                            aria-label={`Ẩn phim ${movie.title}`}
                            className="inline-flex h-8 items-center gap-1 rounded border border-[#9A4600]/40 px-2.5 text-xs font-semibold text-[#9A4600] hover:bg-[#F2DFCA]"
                          >
                            <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Ẩn</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[#E5D2BC] px-4 py-3 text-xs text-[#5C4433]">
            <span>Tổng {total} phim</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded border border-[#D7C4B0] px-2.5 py-1 font-semibold text-[#261305] disabled:opacity-50"
              >
                Trước
              </button>
              <span>
                Trang {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded border border-[#D7C4B0] px-2.5 py-1 font-semibold text-[#261305] disabled:opacity-50"
              >
                Sau
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Create / Edit Modal */}
      {formOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="movie-form-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#261305]/60 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] p-6">
            <div className="flex items-center justify-between border-b border-[#E5D2BC] pb-3">
              <h2 id="movie-form-title" className="text-lg font-bold text-[#261305]">
                {editingMovie ? 'Cập nhật thông tin phim' : 'Thêm phim mới'}
              </h2>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Đóng hộp thoại"
                className="rounded p-1 text-[#5C4433] hover:bg-[#F2DFCA]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {serverError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-[#9A4600] bg-[#F2DFCA] px-3 py-2 text-xs font-semibold text-[#9A4600]"
              >
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="mt-4 space-y-4" noValidate>
              <div>
                <label htmlFor="movie-title" className="block text-xs font-semibold text-[#261305]">
                  Tên phim *
                </label>
                <input
                  id="movie-title"
                  {...register('title')}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                />
                {errors.title && (
                  <p role="alert" className="mt-1 text-xs font-medium text-[#9A4600]">
                    {errors.title.message}
                  </p>
                )}
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="movie-duration" className="block text-xs font-semibold text-[#261305]">
                    Thời lượng (phút) *
                  </label>
                  <input
                    id="movie-duration"
                    type="number"
                    {...register('durationMin')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                  />
                  {errors.durationMin && (
                    <p role="alert" className="mt-1 text-xs font-medium text-[#9A4600]">
                      {errors.durationMin.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="movie-age" className="block text-xs font-semibold text-[#261305]">
                    Phân loại *
                  </label>
                  <select
                    id="movie-age"
                    {...register('ageRating')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                  >
                    <option value="P">P</option>
                    <option value="C13">C13</option>
                    <option value="C16">C16</option>
                    <option value="C18">C18</option>
                  </select>
                </div>

                <div>
                  <label htmlFor="movie-status" className="block text-xs font-semibold text-[#261305]">
                    Trạng thái *
                  </label>
                  <select
                    id="movie-status"
                    {...register('status')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                  >
                    <option value="now_showing">Đang chiếu</option>
                    <option value="coming_soon">Sắp chiếu</option>
                    <option value="hidden">Đã ẩn</option>
                  </select>
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="movie-release" className="block text-xs font-semibold text-[#261305]">
                    Ngày khởi chiếu
                  </label>
                  <input
                    id="movie-release"
                    type="date"
                    {...register('releaseDate')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                  />
                </div>

                <div>
                  <label htmlFor="movie-poster" className="block text-xs font-semibold text-[#261305]">
                    URL áp phích
                  </label>
                  <input
                    id="movie-poster"
                    type="url"
                    placeholder="https://..."
                    {...register('posterUrl')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                  />
                  {errors.posterUrl && (
                    <p role="alert" className="mt-1 text-xs font-medium text-[#9A4600]">
                      {errors.posterUrl.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="movie-genre" className="block text-xs font-semibold text-[#261305]">
                    Thể loại
                  </label>
                  <input
                    id="movie-genre"
                    placeholder="Tình cảm, Tâm lý"
                    {...register('genre')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                  />
                </div>

                <div>
                  <label htmlFor="movie-director" className="block text-xs font-semibold text-[#261305]">
                    Đạo diễn
                  </label>
                  <input
                    id="movie-director"
                    {...register('director')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="movie-cast" className="block text-xs font-semibold text-[#261305]">
                  Diễn viên
                </label>
                <input
                  id="movie-cast"
                  placeholder="Tên các diễn viên chính, ngăn cách bằng dấu phẩy"
                  {...register('cast')}
                  className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="movie-backdrop" className="block text-xs font-semibold text-[#261305]">
                    URL ảnh nền (Backdrop)
                  </label>
                  <input
                    id="movie-backdrop"
                    type="url"
                    placeholder="https://..."
                    {...register('backdropUrl')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                  />
                  {errors.backdropUrl && (
                    <p role="alert" className="mt-1 text-xs font-medium text-[#9A4600]">
                      {errors.backdropUrl.message}
                    </p>
                  )}
                </div>

                <div>
                  <label htmlFor="movie-trailer" className="block text-xs font-semibold text-[#261305]">
                    URL Trailer
                  </label>
                  <input
                    id="movie-trailer"
                    type="url"
                    placeholder="https://..."
                    {...register('trailerUrl')}
                    className="mt-1 h-10 w-full rounded-lg border border-[#D7C4B0] bg-white px-3 text-sm text-[#261305]"
                  />
                  {errors.trailerUrl && (
                    <p role="alert" className="mt-1 text-xs font-medium text-[#9A4600]">
                      {errors.trailerUrl.message}
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-[#E5D2BC] bg-white px-3.5 py-2.5">
                <fieldset>
                  <legend className="text-xs font-semibold text-[#261305]">Định dạng chiếu *</legend>
                  <div className="mt-1 flex flex-wrap gap-3">
                    {MOVIE_FORMAT_CHOICES.map((fmt) => (
                      <label key={fmt} className="inline-flex items-center gap-1.5 text-sm text-[#261305]">
                        <input type="checkbox" value={fmt} {...register('formats')} />
                        <span>{fmt}</span>
                      </label>
                    ))}
                  </div>
                  {errors.formats && (
                    <p role="alert" className="mt-1 text-xs font-medium text-[#9A4600]">
                      {errors.formats.message}
                    </p>
                  )}
                </fieldset>

                <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#261305]">
                  <input type="checkbox" {...register('isHot')} />
                  <span>Gắn nhãn phim HOT</span>
                </label>
              </div>

              <div>
                <label htmlFor="movie-synopsis" className="block text-xs font-semibold text-[#261305]">
                  Mô tả phim
                </label>
                <textarea
                  id="movie-synopsis"
                  rows={3}
                  {...register('synopsis')}
                  className="mt-1 w-full rounded-lg border border-[#D7C4B0] bg-white p-3 text-sm text-[#261305]"
                />
              </div>

              <div className="flex justify-end gap-3 border-t border-[#E5D2BC] pt-4">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="inline-flex h-10 items-center rounded-lg border border-[#D7C4B0] px-4 text-sm font-semibold text-[#261305] hover:bg-[#F2DFCA]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="inline-flex h-10 items-center rounded-lg bg-[#B85200] px-5 text-sm font-bold text-[#FFF9F3] hover:bg-[#9A4600] disabled:opacity-50"
                >
                  {isSubmitting ? 'Đang lưu...' : editingMovie ? 'Lưu thay đổi' : 'Tạo phim'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Confirm Archive Dialog */}
      {archiveTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="archive-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#261305]/60 p-4"
        >
          <div className="w-full max-w-md rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] p-6">
            <h2 id="archive-confirm-title" className="text-lg font-bold text-[#261305]">
              Xác nhận ẩn phim
            </h2>
            <p className="mt-2 text-sm text-[#5C4433]">
              Bạn có chắc muốn ẩn phim <strong>{archiveTarget.title}</strong>? Phim sẽ không còn hiển
              thị với khách hàng nhưng dữ liệu suất chiếu và lịch sử vẫn được giữ nguyên.
            </p>
            <div className="mt-5 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setArchiveTarget(null)}
                className="inline-flex h-10 items-center rounded-lg border border-[#D7C4B0] px-4 text-sm font-semibold text-[#261305]"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void confirmArchive()}
                disabled={archiveMutation.isPending}
                className="inline-flex h-10 items-center rounded-lg bg-[#B85200] px-4 text-sm font-bold text-[#FFF9F3] hover:bg-[#9A4600] disabled:opacity-50"
              >
                {archiveMutation.isPending ? 'Đang xử lý...' : 'Xác nhận ẩn'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
