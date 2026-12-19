import { Search, X } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import {
  useMovieAutocompleteQuery,
  type MovieAutocompleteItem,
} from '@/features/movies/api/moviesApi';
import { cn } from '@/lib/utils/cn';

export interface MovieAutocompleteInputProps {
  value: string;
  onChange: (nextValue: string) => void;
  onSelectMovie?: (movie: MovieAutocompleteItem) => void;
  id?: string;
  label?: string;
  placeholder?: string;
}

const STATUS_LABELS: Record<string, string> = {
  now_showing: 'Đang chiếu',
  active: 'Đang chiếu',
  coming_soon: 'Sắp chiếu',
};

export function MovieAutocompleteInput({
  value,
  onChange,
  onSelectMovie,
  id,
  label = 'Tìm tên phim',
  placeholder = 'Tìm tên phim...',
}: MovieAutocompleteInputProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const listboxId = `${inputId}-listbox`;

  const [debouncedQuery, setDebouncedQuery] = useState(value);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(value);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [value]);

  const trimmed = debouncedQuery.trim();
  const { data: suggestions = [], isFetching } = useMovieAutocompleteQuery(trimmed, 8);

  useEffect(() => {
    setActiveIndex(-1);
  }, [trimmed, suggestions.length]);

  useEffect(() => {
    const onOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  const handleSelect = (item: MovieAutocompleteItem) => {
    onChange(item.title);
    setIsOpen(false);
    onSelectMovie?.(item);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen || trimmed.length === 0) return;

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (event.key === 'Enter' && activeIndex >= 0 && suggestions[activeIndex]) {
      event.preventDefault();
      handleSelect(suggestions[activeIndex]!);
    } else if (event.key === 'Escape') {
      setIsOpen(false);
    }
  };

  const showDropdown = isOpen && trimmed.length >= 1;

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={inputId} className="block text-xs font-semibold text-[#261305]">
        {label}
      </label>
      <div className="relative mt-1.5">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5C4433]"
          aria-hidden="true"
        />
        <input
          id={inputId}
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={showDropdown}
          aria-controls={showDropdown ? listboxId : undefined}
          aria-activedescendant={
            showDropdown && activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
          }
          value={value}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          className="h-11 w-full rounded-lg border border-[#D7C4B0] bg-white pl-9 pr-9 text-sm text-[#261305] placeholder:text-[#5C4433]/80 focus-visible:border-[#B85200] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]/30"
        />
        {value.length > 0 && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setIsOpen(false);
            }}
            aria-label="Xóa từ khóa tìm kiếm"
            className="absolute right-2.5 top-1/2 inline-flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-[#5C4433] hover:bg-[#F2DFCA] hover:text-[#261305] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#B85200]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Gợi ý phim"
          className="absolute z-30 mt-1.5 w-full overflow-hidden rounded-lg border border-[#D7C4B0] bg-[#FFF9F3] py-1 shadow-md"
        >
          {isFetching && suggestions.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-[#5C4433]">Đang tìm gợi ý...</p>
          ) : suggestions.length === 0 ? (
            <p className="px-3 py-2.5 text-xs text-[#5C4433]">
              Không tìm thấy gợi ý phù hợp cho &ldquo;{trimmed}&rdquo;.
            </p>
          ) : (
            suggestions.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  id={`${listboxId}-opt-${idx}`}
                  type="button"
                  role="option"
                  aria-selected={active}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleSelect(item)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-sm transition-colors',
                    active ? 'bg-[#F2DFCA] text-[#261305]' : 'text-[#261305] hover:bg-[#F2DFCA]/70',
                  )}
                >
                  <span className="font-medium">{item.title}</span>
                  <span className="shrink-0 text-xs text-[#5C4433]">
                    {item.ageRating} • {STATUS_LABELS[item.status] ?? 'Phim'}
                  </span>
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
