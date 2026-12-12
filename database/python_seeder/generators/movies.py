from __future__ import annotations

from dataclasses import dataclass
from datetime import date, timedelta
import random
from typing import Literal
from urllib.parse import quote

from faker import Faker

from config import ProfileConfig, seed_uuid

PopularityTier = Literal["high", "medium", "low"]

MOVIE_TITLES = [
    "Ánh Đèn Rạp Cũ",
    "Đêm Cuối Ở Sài Gòn",
    "Chuyến Tàu Phương Nam",
    "Bầu Trời Không Mây",
    "Người Giữ Ký Ức",
    "Mùa Gió Chướng",
    "Thành Phố Ngủ Quên",
    "Hẹn Nhau Mùa Thu",
    "Kẻ Đánh Cắp Giờ Vàng",
    "Dưới Tán Phượng Vĩ",
    "Vùng Biển Lặng",
    "Tiếng Vọng Từ Thung Lũng",
    "Đường Ray Số 7",
    "Ánh Trăng Trên Sông Hàn",
    "Bí Mật Căn Phòng 404",
    "Hành Trình Về Phía Đông",
    "Những Ngày Nắng Đẹp",
    "Cơn Mưa Tháng Bảy",
    "Người Lạ Quen Thuộc",
    "Bản Giao Hưởng Mùa Đông",
    "Khúc Hát Hoàng Hôn",
    "Ngọn Hải Đăng Cuối Cùng",
    "Phố Cổ Chiều Mưa",
    "Giấc Mơ Sân Ga",
    "Vượt Qua Ranh Giới",
    "Lối Rẽ Định Mệnh",
    "Chiếc Hộp Thời Gian",
    "Mặt Trời Lúc Nửa Đêm",
    "Lời Hứa Năm Hai Mươi",
    "Đảo Gió Lộng",
    "Ký Ức Phố Thị",
    "Chiều Tím Sông Hương",
    "Bến Đợi Ngày Về",
    "Nhịp Đập Thành Phố",
    "Dấu Chân Trên Cát",
    "Bình Minh Trên Đồi",
]

GENRES = [
    "Tâm lý, Tình cảm",
    "Hành động, Phiêu lưu",
    "Gia đình, Hài",
    "Khoa học viễn tưởng",
    "Hoạt hình, Gia đình",
    "Kinh dị, Bí ẩn",
    "Âm nhạc, Tâm lý",
]

CITIES = [
    ("TP. Hồ Chí Minh", "Quận 1", 10.7769, 106.7009),
    ("TP. Hồ Chí Minh", "Quận 7", 10.7294, 106.7218),
    ("Hà Nội", "Cầu Giấy", 21.0362, 105.7906),
    ("Hà Nội", "Hoàn Kiếm", 21.0285, 105.8542),
    ("Đà Nẵng", "Hải Châu", 16.0544, 108.2022),
    ("Cần Thơ", "Ninh Kiều", 10.0452, 105.7469),
    ("Hải Phòng", "Ngô Quyền", 20.8449, 106.6881),
    ("TP. Hồ Chí Minh", "Thủ Đức", 10.8494, 106.7537),
]


@dataclass(frozen=True)
class MovieSpec:
    id: str
    title: str
    duration_min: int
    formats: tuple[str, ...]
    tier: PopularityTier
    status: str
    weight: float
    row: tuple[object, ...]


@dataclass(frozen=True)
class SeatSpec:
    id: str
    seat_type: Literal["standard", "vip", "couple"]
    couple_pair_id: str | None


@dataclass(frozen=True)
class AuditoriumSpec:
    id: str
    cinema_id: str
    supported_formats: tuple[str, ...]
    seats: tuple[SeatSpec, ...]
    couple_pairs: dict[str, tuple[SeatSpec, ...]]


@dataclass(frozen=True)
class CatalogData:
    movies: list[MovieSpec]
    cinema_rows: list[tuple[object, ...]]
    cinema_ids: list[str]
    auditorium_rows: list[tuple[object, ...]]
    seat_pair_rows: list[tuple[object, ...]]
    seat_rows: list[tuple[object, ...]]
    auditoriums: list[AuditoriumSpec]


def generate_catalog(
    cfg: ProfileConfig,
    rng: random.Random,
    faker: Faker,
    ref_date: date,
) -> CatalogData:
    high_count = max(1, round(cfg.movies * 0.20))
    med_count = max(1, round(cfg.movies * 0.50))

    movies: list[MovieSpec] = []
    for i in range(1, cfg.movies + 1):
        tier: PopularityTier = (
            "high" if i <= high_count else "medium" if i <= high_count + med_count else "low"
        )
        weight = 4.0 if tier == "high" else 2.0 if tier == "medium" else 0.8
        duration_min = rng.randint(95, 160)
        formats: tuple[str, ...] = (
            ("2D", "3D", "IMAX")
            if tier == "high"
            else ("2D", "3D")
            if rng.random() < 0.45
            else ("2D",)
        )
        title = MOVIE_TITLES[(i - 1) % len(MOVIE_TITLES)]
        if i > len(MOVIE_TITLES):
            title = f"{title} ({i})"
        m_id = seed_uuid("e001", i)
        age_rating = rng.choices(["P", "C13", "C16", "C18"], weights=[30, 35, 20, 15], k=1)[0]
        # Keep ~85% now_showing (including all high-tier) and ~15% coming_soon for /movies tabs
        status = "coming_soon" if (tier == "low" and i % 2 == 0) else "now_showing"
        release_dt = (
            ref_date + timedelta(days=7 + (i % 14))
            if status == "coming_soon"
            else ref_date - timedelta(days=14 + i * 2)
        )
        poster_url = f"https://placehold.co/300x450/20252b/f8f9fa?text={quote(title[:14])}"
        row = (
            m_id,
            title,
            f"Phim {title} ({tier.upper()}) phục vụ kiểm thử CinemaHub.",
            duration_min,
            age_rating,
            poster_url,
            None,
            GENRES[i % len(GENRES)],
            faker.name(),
            f"{faker.name()}, {faker.name()}",
            None,
            list(formats),
            tier == "high",
            release_dt,
            status,
        )
        movies.append(
            MovieSpec(
                id=m_id,
                title=title,
                duration_min=duration_min,
                formats=formats,
                tier=tier,
                status=status,
                weight=weight,
                row=row,
            )
        )

    cinema_rows: list[tuple[object, ...]] = []
    cinema_ids: list[str] = []
    auditorium_rows: list[tuple[object, ...]] = []
    seat_pair_rows: list[tuple[object, ...]] = []
    seat_rows: list[tuple[object, ...]] = []
    auditoriums: list[AuditoriumSpec] = []

    aud_seq = 1
    pair_seq = 1
    seat_seq = 1

    for c in range(1, cfg.cinemas + 1):
        c_id = seed_uuid("e002", c)
        cinema_ids.append(c_id)
        city, district, lat, lng = CITIES[(c - 1) % len(CITIES)]
        cinema_rows.append(
            (
                c_id,
                f"CinemaHub {district} #{c}",
                f"{100 + c * 15} Đường Trung Tâm, {district}",
                city,
                round(lat + c * 0.002, 6),
                round(lng + c * 0.002, 6),
                "active",
            )
        )

        aud_count = rng.randint(cfg.auditoriums_range[0], cfg.auditoriums_range[1])
        for a in range(1, aud_count + 1):
            a_id = seed_uuid("e003", aud_seq)
            aud_seq += 1
            supported_formats: tuple[str, ...] = (
                ("2D", "3D", "IMAX") if a == 1 else ("2D", "3D") if a == 2 else ("2D",)
            )
            cols = 10
            std_rows = ("A", "B", "C", "D")
            vip_rows = ("E", "F")
            total_seats = (len(std_rows) + len(vip_rows)) * cols + 6

            auditorium_rows.append(
                (
                    a_id,
                    c_id,
                    f"Phòng {a}{' - IMAX' if a == 1 else ''}",
                    total_seats,
                    list(supported_formats),
                    "active",
                )
            )

            aud_seats: list[SeatSpec] = []
            couple_pairs: dict[str, tuple[SeatSpec, ...]] = {}

            for r_label in (*std_rows, *vip_rows):
                s_type: Literal["standard", "vip"] = "vip" if r_label in vip_rows else "standard"
                for num in range(1, cols + 1):
                    s_id = seed_uuid("e005", seat_seq)
                    seat_seq += 1
                    seat_rows.append((s_id, a_id, r_label, num, s_type, None, True))
                    aud_seats.append(SeatSpec(id=s_id, seat_type=s_type, couple_pair_id=None))

            for p in range(3):
                pair_id = seed_uuid("e004", pair_seq)
                pair_seq += 1
                seat_pair_rows.append((pair_id, a_id))
                pair_seats: list[SeatSpec] = []
                for offset in (1, 2):
                    s_id = seed_uuid("e005", seat_seq)
                    seat_seq += 1
                    seat_rows.append((s_id, a_id, "G", p * 2 + offset, "couple", pair_id, True))
                    spec = SeatSpec(id=s_id, seat_type="couple", couple_pair_id=pair_id)
                    aud_seats.append(spec)
                    pair_seats.append(spec)
                couple_pairs[pair_id] = tuple(pair_seats)

            auditoriums.append(
                AuditoriumSpec(
                    id=a_id,
                    cinema_id=c_id,
                    supported_formats=supported_formats,
                    seats=tuple(aud_seats),
                    couple_pairs=couple_pairs,
                )
            )

    return CatalogData(
        movies=movies,
        cinema_rows=cinema_rows,
        cinema_ids=cinema_ids,
        auditorium_rows=auditorium_rows,
        seat_pair_rows=seat_pair_rows,
        seat_rows=seat_rows,
        auditoriums=auditoriums,
    )

