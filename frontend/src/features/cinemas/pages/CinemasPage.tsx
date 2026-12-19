import { ArrowRight, Building2, ChevronDown, ChevronUp, MapPin, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  useCinemaAuditoriumsQuery,
  useCinemasQuery,
  type CinemaDto,
} from '@/features/cinemas/api/cinemasApi';
import { cn } from '@/lib/utils/cn';

const STATUS_LABELS: Record<CinemaDto['status'], string> = {
  active: 'Đang hoạt động',
  maintenance: 'Đang bảo trì',
  inactive: 'Tạm ngưng',
};

function CinemaAuditoriumsList({ cinemaId }: { cinemaId: string }) {
  const { data: auditoriums = [], isLoading, isError } = useCinemaAuditoriumsQuery(cinemaId);

  if (isLoading) {
    return <p className="text-xs text-[#5C4433]">Đang tải danh sách phòng chiếu...</p>;
  }

  if (isError) {
    return (
      <p role="alert" className="text-xs text-[#9A4600]">
        Không thể tải danh sách phòng chiếu.
      </p>
    );
  }

  if (auditoriums.length === 0) {
    return <p className="text-xs text-[#5C4433]">Chưa có phòng chiếu được cấu hình.</p>;
  }

  return (
    <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
      {auditoriums.map((room) => (
        <div
          key={room.id}
          className="rounded-lg border border-[#E5D2BC] bg-[#FFF9F3] px-3.5 py-2.5 text-sm"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#261305]">{room.name}</span>
            <span className="text-xs text-[#5C4433] tabular-nums">{room.totalSeats} ghế</span>
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {room.supportedFormats.map((fmt) => (
              <span
                key={fmt}
                className="rounded border border-[#D7C4B0] bg-[#F2DFCA]/60 px-2 py-0.5 text-xs font-semibold text-[#261305]"
              >
                {fmt}
              </span>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function CinemasPage() {
  const [searchText, setSearchText] = useState('');
  const [selectedCity, setSelectedCity] = useState('');
  const [expandedCinemaId, setExpandedCinemaId] = useState<string | null>(null);

  const { data: allCinemasRes } = useCinemasQuery({ page: 1, pageSize: 100 });
  const {
    data: filteredRes,
    isLoading,
    isError,
    refetch,
  } = useCinemasQuery({
    q: searchText.trim() || undefined,
    city: selectedCity || undefined,
    page: 1,
    pageSize: 50,
  });

  const cities = useMemo(() => {
    const unique = new Set<string>();
    for (const c of allCinemasRes?.data ?? []) {
      if (c.city) unique.add(c.city);
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b, 'vi'));
  }, [allCinemasRes?.data]);

  const cinemas = filteredRes?.data ?? [];

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 pb-16 pt-8 sm:px-6">
      <div className="pb-6">
        <h1 className="text-3xl font-bold tracking-tight text-[#261305] sm:text-4xl">
          Hệ thống rạp chiếu
        </h1>
        <p className="mt-2 text-[15px] text-[#5C4433]">
          Tra cứu địa chỉ cụm rạp, phòng chiếu và định dạng hỗ trợ trên toàn hệ thống.
        </p>
      </div>

      {/* Filter Bar */}
      <div className="flex flex-col gap-4 border-b border-[#E5D2BC] pb-6 md:flex-row md:items-end md:justify-between">
        <div className="w-full md:max-w-sm">
          <label htmlFor="cinema-search-input" className="block text-xs font-semibold text-[#261305]">
            Tìm theo tên hoặc địa chỉ rạp
          </label>
          <div className="relative mt-1.5">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C4433]"
              aria-hidden="true"
            />
            <input
              id="cinema-search-input"
              type="search"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Nhập tên rạp hoặc địa chỉ..."
              className="h-11 w-full rounded-lg border border-[#D7C4B0] bg-white pl-9 pr-3 text-sm text-[#261305] placeholder:text-[#5C4433]/80 focus-visible:border-[#B85200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]/30"
            />
          </div>
        </div>

        <div role="group" aria-label="Lọc theo thành phố" className="flex flex-wrap gap-2">
          <button
            type="button"
            aria-pressed={selectedCity === ''}
            onClick={() => setSelectedCity('')}
            className={cn(
              'h-10 rounded-lg border px-3.5 text-sm font-medium transition-colors',
              selectedCity === ''
                ? 'border-[#261305] bg-[#261305] text-[#FFF9F3]'
                : 'border-[#D7C4B0] bg-white text-[#261305] hover:bg-[#F2DFCA]',
            )}
          >
            Tất cả thành phố
          </button>
          {cities.map((city) => {
            const active = selectedCity === city;
            return (
              <button
                key={city}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCity(city)}
                className={cn(
                  'h-10 rounded-lg border px-3.5 text-sm font-medium transition-colors',
                  active
                    ? 'border-[#261305] bg-[#261305] text-[#FFF9F3]'
                    : 'border-[#D7C4B0] bg-white text-[#261305] hover:bg-[#F2DFCA]',
                )}
              >
                {city}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results */}
      <div className="mt-8 space-y-4">
        {isLoading ? (
          <div role="status" className="space-y-4">
            <div className="h-28 rounded-lg bg-[#F2DFCA]" />
            <div className="h-28 rounded-lg bg-[#F2DFCA]" />
          </div>
        ) : isError ? (
          <div
            role="alert"
            className="rounded-lg border border-[#D7C4B0] bg-[#F2DFCA]/45 p-8 text-center"
          >
            <p className="text-base font-semibold text-[#261305]">
              Không thể tải danh sách cụm rạp. Vui lòng thử lại.
            </p>
            <button
              type="button"
              onClick={() => void refetch()}
              className="mt-4 inline-flex h-11 items-center rounded-lg bg-[#B85200] px-5 text-sm font-semibold text-[#FFF9F3] hover:bg-[#9A4600]"
            >
              Thử lại
            </button>
          </div>
        ) : cinemas.length === 0 ? (
          <div className="rounded-lg border border-[#E5D2BC] bg-[#F2DFCA]/35 p-10 text-center">
            <p className="text-base font-semibold text-[#261305]">
              Không tìm thấy cụm rạp phù hợp với tiêu chí tìm kiếm.
            </p>
          </div>
        ) : (
          cinemas.map((cinema) => {
            const isExpanded = expandedCinemaId === cinema.id;
            return (
              <article
                key={cinema.id}
                className="rounded-lg border border-[#E5D2BC] bg-white p-5"
              >
                <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-bold text-[#261305]">{cinema.name}</h2>
                      <span className="rounded border border-[#D7C4B0] bg-[#F2DFCA]/60 px-2 py-0.5 text-xs font-semibold text-[#261305]">
                        {cinema.city}
                      </span>
                      <span className="text-xs font-medium text-[#5C4433]">
                        • {STATUS_LABELS[cinema.status]}
                      </span>
                    </div>
                    <p className="mt-1.5 flex items-center gap-1.5 text-sm text-[#5C4433]">
                      <MapPin className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>{cinema.address}</span>
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-3">
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedCinemaId(isExpanded ? null : cinema.id)}
                      className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] px-3.5 text-sm font-semibold text-[#261305] hover:bg-[#F2DFCA]"
                    >
                      <Building2 className="h-4 w-4" aria-hidden="true" />
                      <span>Phòng chiếu</span>
                      {isExpanded ? (
                        <ChevronUp className="h-4 w-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-4 w-4" aria-hidden="true" />
                      )}
                    </button>

                    <Link
                      to={`/movies?cinemaId=${encodeURIComponent(cinema.id)}`}
                      className="inline-flex h-10 items-center gap-1 text-sm font-bold text-[#9A4600] hover:text-[#261305] hover:underline"
                    >
                      <span>Xem phim tại rạp</span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-4 border-t border-[#E5D2BC] pt-4">
                    <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-[#5C4433]">
                      Danh sách phòng chiếu
                    </h3>
                    <CinemaAuditoriumsList cinemaId={cinema.id} />
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
