import crypto from 'node:crypto';
import knex, { type Knex } from 'knex';

type ProfileName = 'small' | 'medium' | 'large';
type PopularityTier = 'high' | 'medium' | 'low';
type TimeSlot = 'morning' | 'afternoon' | 'evening' | 'late_evening';
type OccupancyBucket = 'empty' | 'low' | 'medium' | 'high' | 'sold_out';

interface ProfileConfig {
  movies: number;
  cinemas: number;
  auditoriumsPerCinema: [number, number];
  pastDays: number;
  futureDays: number;
  customers: number;
  staff: number;
}

const PROFILES: Record<ProfileName, ProfileConfig> = {
  small: {
    movies: 10,
    cinemas: 2,
    auditoriumsPerCinema: [3, 4],
    pastDays: 1,
    futureDays: 2,
    customers: 30,
    staff: 3,
  },
  medium: {
    movies: 24,
    cinemas: 5,
    auditoriumsPerCinema: [4, 6],
    pastDays: 4,
    futureDays: 6,
    customers: 120,
    staff: 6,
  },
  large: {
    movies: 35,
    cinemas: 8,
    auditoriumsPerCinema: [5, 7],
    pastDays: 7,
    futureDays: 14,
    customers: 240,
    staff: 10,
  },
};

const MOVIE_TITLES = [
  'Ánh Đèn Rạp Cũ',
  'Đêm Cuối Ở Sài Gòn',
  'Chuyến Tàu Phương Nam',
  'Bầu Trời Không Mây',
  'Người Giữ Ký Ức',
  'Mùa Gió Chướng',
  'Thành Phố Ngủ Quên',
  'Hẹn Nhau Mùa Thu',
  'Kẻ Đánh Cắp Giờ Vàng',
  'Dưới Tán Phượng Vĩ',
  'Vùng Biển Lặng',
  'Tiếng Vọng Từ Thung Lũng',
  'Đường Ray Số 7',
  'Ánh Trăng Trên Sông Hàn',
  'Bí Mật Căn Phòng 404',
  'Hành Trình Về Phía Đông',
  'Những Ngày Nắng Đẹp',
  'Cơn Mưa Tháng Bảy',
  'Người Lạ Quen Thuộc',
  'Bản Giao Hưởng Mùa Đông',
  'Khúc Hát Hoàng Hôn',
  'Ngọn Hải Đăng Cuối Cùng',
  'Phố Cổ Chiều Mưa',
  'Giấc Mơ Sân Ga',
  'Vượt Qua Ranh Giới',
  'Lối Rẽ Định Mệnh',
  'Chiếc Hộp Thời Gian',
  'Mặt Trời Lúc Nửa Đêm',
  'Lời Hứa Năm Hai Mươi',
  'Đảo Gió Lộng',
  'Ký Ức Phố Thị',
  'Chiều Tím Sông Hương',
  'Bến Đợi Ngày Về',
  'Nhịp Đập Thành Phố',
  'Dấu Chân Trên Cát',
];

const GENRES = [
  'Tâm lý, Tình cảm',
  'Hành động, Phiêu lưu',
  'Gia đình, Hài',
  'Khoa học viễn tưởng',
  'Hoạt hình, Gia đình',
  'Kinh dị, Bí ẩn',
  'Âm nhạc, Tâm lý',
];

const CITIES: Array<{ city: string; district: string; lat: number; lng: number }> = [
  { city: 'TP. Hồ Chí Minh', district: 'Quận 1', lat: 10.7769, lng: 106.7009 },
  { city: 'TP. Hồ Chí Minh', district: 'Quận 7', lat: 10.7294, lng: 106.7218 },
  { city: 'Hà Nội', district: 'Cầu Giấy', lat: 21.0362, lng: 105.7906 },
  { city: 'Hà Nội', district: 'Hoàn Kiếm', lat: 21.0285, lng: 105.8542 },
  { city: 'Đà Nẵng', district: 'Hải Châu', lat: 16.0544, lng: 108.2022 },
  { city: 'Cần Thơ', district: 'Ninh Kiều', lat: 10.0452, lng: 105.7469 },
  { city: 'Hải Phòng', district: 'Ngô Quyền', lat: 20.8449, lng: 106.6881 },
  { city: 'TP. Hồ Chí Minh', district: 'Thủ Đức', lat: 10.8494, lng: 106.7537 },
];

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pickWeighted<T>(rand: () => number, items: Array<{ item: T; weight: number }>): T {
  const total = items.reduce((acc, x) => acc + x.weight, 0);
  let r = rand() * total;
  for (const entry of items) {
    r -= entry.weight;
    if (r <= 0) return entry.item;
  }
  return items[items.length - 1].item;
}

function seedUuid(prefixHex4: string, index: number): string {
  return `${prefixHex4}0000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}

function parseArgs(argv: string[]) {
  const opts = {
    profile: 'small' as ProfileName,
    seed: 20261212,
    refDate: new Date().toISOString().slice(0, 10),
    clean: false,
    dryRun: false,
  };
  for (const arg of argv) {
    if (arg.startsWith('--profile=')) {
      const val = arg.split('=')[1] as ProfileName;
      if (!PROFILES[val]) throw new Error(`Invalid --profile=${val}`);
      opts.profile = val;
    } else if (arg.startsWith('--seed=')) {
      opts.seed = Number(arg.split('=')[1]) || 20261212;
    } else if (arg.startsWith('--ref-date=')) {
      opts.refDate = arg.split('=')[1];
    } else if (arg === '--clean') {
      opts.clean = true;
    } else if (arg === '--dry-run') {
      opts.dryRun = true;
    }
  }
  return opts;
}

async function assertSafeDatabase(db: Knex): Promise<{ database: string; user: string }> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run realistic seed script in NODE_ENV=production.');
  }
  const res = await db.raw<{ rows: Array<{ db: string; usr: string }> }>(
    'SELECT current_database() AS db, current_user AS usr',
  );
  const row = res.rows[0];
  if (!/^(cinema|cinema_test|cinema_dev)$/i.test(row.db)) {
    throw new Error(
      `Refusing to seed database "${row.db}". Expected local/test DB (cinema, cinema_test, cinema_dev).`,
    );
  }
  return { database: row.db, user: row.usr };
}

async function cleanSyntheticData(trx: Knex.Transaction): Promise<void> {
  // Reverse FK order; strictly scoped to deterministic f00* UUIDs and @seed.cinema.local
  await trx.raw(`DELETE FROM payment.refunds WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM payment.payment_events WHERE payment_id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM payment.payments WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.ticket_checkins WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.tickets WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.seat_allocations WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.booking_concessions WHERE booking_id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.booking_seats WHERE booking_id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.bookings WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.seat_holds WHERE hold_group_id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.seat_hold_groups WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.ticket_prices WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.showtimes WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.seats WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.seat_pairs WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.auditoriums WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.user_roles WHERE user_id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.users WHERE id::text LIKE 'f00%' OR email LIKE '%@seed.cinema.local'`);
  await trx.raw(`DELETE FROM core.cinemas WHERE id::text LIKE 'f00%'`);
  await trx.raw(`DELETE FROM core.movies WHERE id::text LIKE 'f00%'`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cfg = PROFILES[opts.profile];
  const connectionString =
    process.env.DATABASE_URL ??
    'postgresql://cinema_user:cinema_dev_password_placeholder@127.0.0.1:55432/cinema';

  const db = knex({
    client: 'pg',
    connection: connectionString,
    pool: { min: 1, max: 4 },
  });

  try {
    const target = await assertSafeDatabase(db);
    const totalDays = cfg.pastDays + 1 + cfg.futureDays;
    const estShowtimes = cfg.cinemas * 4 * totalDays * 4;

    console.log('=== CinemaHub Frequency-Based Realistic Seed ===');
    console.log(`Target DB   : ${target.database} (user: ${target.user})`);
    console.log(`Mode        : ${opts.clean ? 'CLEAN ONLY' : `SEED (${opts.profile.toUpperCase()})`}`);
    console.log(`PRNG Seed   : ${opts.seed}`);
    console.log(`Ref Date    : ${opts.refDate} (UTC)`);
    if (!opts.clean) {
      console.log(
        `Est. Scale  : ~${cfg.movies} movies, ${cfg.cinemas} cinemas, ~${totalDays} days, ~${estShowtimes} showtimes, ${cfg.customers} customers`,
      );
      console.log(
        'Tables      : core.{movies,cinemas,auditoriums,seat_pairs,seats,users,user_roles,showtimes,ticket_prices,seat_hold_groups,bookings,booking_seats,booking_concessions,seat_allocations,tickets,ticket_checkins}, payment.{payments,refunds}',
      );
    }

    if (opts.dryRun) {
      console.log('Dry-run requested. No database changes made.');
      return;
    }

    if (opts.clean) {
      await db.transaction(async (trx) => {
        await cleanSyntheticData(trx);
      });
      console.log('Cleaned all synthetic f00* seed records safely.');
      return;
    }

    const rand = createPrng(opts.seed);
    const nowReal = new Date();
    const isTodayRef = opts.refDate === nowReal.toISOString().slice(0, 10);
    const refMiddayUtc = isTodayRef ? nowReal : new Date(`${opts.refDate}T12:00:00.000Z`);

    await db.transaction(async (trx) => {
      // Idempotent reset of prior synthetic records before regenerating
      await cleanSyntheticData(trx);

      const roles = await trx.withSchema('core').from('roles').select('id', 'code');
      const roleMap = new Map(roles.map((r) => [r.code as string, r.id as string]));
      const customerRoleId = roleMap.get('customer');
      const staffRoleId = roleMap.get('staff');
      if (!customerRoleId || !staffRoleId) {
        throw new Error('Missing baseline roles in core.roles. Run baseline db:seed:run first.');
      }

      const concessions = await trx
        .withSchema('core')
        .from('concessions')
        .select('id', 'unit_price_vnd');

      // 1. Movies (20% high, 50% medium, 30% low)
      const highCount = Math.max(1, Math.round(cfg.movies * 0.2));
      const medCount = Math.max(1, Math.round(cfg.movies * 0.5));
      const movies: Array<{
        id: string;
        durationMin: number;
        formats: Array<'2D' | '3D' | 'IMAX'>;
        tier: PopularityTier;
        weight: number;
      }> = [];

      const movieRows = [];
      for (let i = 1; i <= cfg.movies; i++) {
        const tier: PopularityTier =
          i <= highCount ? 'high' : i <= highCount + medCount ? 'medium' : 'low';
        const weight = tier === 'high' ? 4.0 : tier === 'medium' ? 2.0 : 0.8;
        const durationMin = 95 + Math.floor(rand() * 65);
        const formats: Array<'2D' | '3D' | 'IMAX'> =
          tier === 'high'
            ? ['2D', '3D', 'IMAX']
            : rand() < 0.45
              ? ['2D', '3D']
              : ['2D'];
        const id = seedUuid('f001', i);
        const title = MOVIE_TITLES[(i - 1) % MOVIE_TITLES.length];
        movies.push({ id, durationMin, formats, tier, weight });
        movieRows.push({
          id,
          title,
          synopsis: `Phim ${title} thuộc nhóm phổ biến ${tier.toUpperCase()} phục vụ kiểm thử tần suất.`,
          duration_min: durationMin,
          age_rating: pickWeighted(rand, [
            { item: 'P', weight: 30 },
            { item: 'C13', weight: 35 },
            { item: 'C16', weight: 20 },
            { item: 'C18', weight: 15 },
          ]),
          poster_url: `https://placehold.co/300x450/20252b/f8f9fa?text=${encodeURIComponent(title.slice(0, 12))}`,
          genre: GENRES[i % GENRES.length],
          director: `Đạo diễn ${i}`,
          cast_list: `Diễn viên A${i}, Diễn viên B${i}`,
          formats,
          is_hot: tier === 'high',
          release_date: new Date(refMiddayUtc.getTime() - (15 + i * 2) * 86400000)
            .toISOString()
            .slice(0, 10),
          status: 'active',
        });
      }
      await trx.withSchema('core').into('movies').insert(movieRows);

      // 2. Cinemas, Auditoriums, Seat Pairs & Seats
      const cinemaRows = [];
      const auditoriumRows = [];
      const seatPairRows = [];
      const seatRows = [];

      interface SeatMeta {
        id: string;
        seatType: 'standard' | 'vip' | 'couple';
        couplePairId: string | null;
      }
      const auditoriums: Array<{
        id: string;
        cinemaId: string;
        supportedFormats: Array<'2D' | '3D' | 'IMAX'>;
        seats: SeatMeta[];
        couplePairs: Map<string, SeatMeta[]>;
      }> = [];

      let audSeq = 1;
      let pairSeq = 1;
      let seatSeq = 1;

      for (let c = 1; c <= cfg.cinemas; c++) {
        const cId = seedUuid('f002', c);
        const loc = CITIES[(c - 1) % CITIES.length];
        cinemaRows.push({
          id: cId,
          name: `CinemaHub ${loc.district} #${c}`,
          address: `${100 + c * 17} Đường Trung Tâm, ${loc.district}`,
          city: loc.city,
          latitude: loc.lat + c * 0.002,
          longitude: loc.lng + c * 0.002,
          status: 'active',
        });

        const [minA, maxA] = cfg.auditoriumsPerCinema;
        const audCount = minA + Math.floor(rand() * (maxA - minA + 1));

        for (let a = 1; a <= audCount; a++) {
          const aId = seedUuid('f003', audSeq++);
          const supportedFormats: Array<'2D' | '3D' | 'IMAX'> =
            a === 1 ? ['2D', '3D', 'IMAX'] : a === 2 ? ['2D', '3D'] : ['2D'];
          const cols = 10;
          const stdRows = ['A', 'B', 'C', 'D'];
          const vipRows = ['E', 'F'];
          const totalSeats = (stdRows.length + vipRows.length) * cols + 6; // +3 couple pairs (6 seats)

          auditoriumRows.push({
            id: aId,
            cinema_id: cId,
            name: `Phòng ${a}${a === 1 ? ' - IMAX' : ''}`,
            total_seats: totalSeats,
            supported_formats: supportedFormats,
            status: 'active',
          });

          const audSeats: SeatMeta[] = [];
          const couplePairs = new Map<string, SeatMeta[]>();

          for (const rowLabel of [...stdRows, ...vipRows]) {
            const seatType = vipRows.includes(rowLabel) ? 'vip' : 'standard';
            for (let num = 1; num <= cols; num++) {
              const sId = seedUuid('f005', seatSeq++);
              seatRows.push({
                id: sId,
                auditorium_id: aId,
                row_label: rowLabel,
                seat_number: num,
                seat_type: seatType,
                couple_pair_id: null,
                is_active: true,
              });
              audSeats.push({ id: sId, seatType, couplePairId: null });
            }
          }

          // Row G: 3 couple pairs (G1-G2, G3-G4, G5-G6)
          for (let p = 0; p < 3; p++) {
            const pairId = seedUuid('f004', pairSeq++);
            seatPairRows.push({ id: pairId, auditorium_id: aId });
            const pairSeats: SeatMeta[] = [];
            for (let offset = 1; offset <= 2; offset++) {
              const sId = seedUuid('f005', seatSeq++);
              seatRows.push({
                id: sId,
                auditorium_id: aId,
                row_label: 'G',
                seat_number: p * 2 + offset,
                seat_type: 'couple',
                couple_pair_id: pairId,
                is_active: true,
              });
              const meta: SeatMeta = { id: sId, seatType: 'couple', couplePairId: pairId };
              audSeats.push(meta);
              pairSeats.push(meta);
            }
            couplePairs.set(pairId, pairSeats);
          }

          auditoriums.push({
            id: aId,
            cinemaId: cId,
            supportedFormats,
            seats: audSeats,
            couplePairs,
          });
        }
      }

      await trx.withSchema('core').into('cinemas').insert(cinemaRows);
      await trx.withSchema('core').into('auditoriums').insert(auditoriumRows);
      await trx.withSchema('core').into('seat_pairs').insert(seatPairRows);
      for (let i = 0; i < seatRows.length; i += 500) {
        await trx.withSchema('core').into('seats').insert(seatRows.slice(i, i + 500));
      }

      // 3. Synthetic Customers & Staff (non-privileged random hashes, never printed)
      const dummyPasswordHash = crypto
        .scryptSync(crypto.randomBytes(16).toString('hex'), 'seed-salt', 32)
        .toString('hex');
      const userRows = [];
      const userRoleRows = [];
      const customerIds: string[] = [];
      const staffIds: string[] = [];
      let userSeq = 1;

      for (let s = 1; s <= cfg.staff; s++) {
        const uId = seedUuid('f006', userSeq++);
        const assignedCinema = cinemaRows[(s - 1) % cinemaRows.length].id;
        staffIds.push(uId);
        userRows.push({
          id: uId,
          email: `seed_staff_${String(s).padStart(3, '0')}@seed.cinema.local`,
          password_hash: dummyPasswordHash,
          full_name: `Nhân viên Seed ${s}`,
          phone: `090100${String(s).padStart(4, '0')}`,
          status: 'active',
          is_verified: true,
          verified_at: nowReal,
          role_id: staffRoleId,
          cinema_id: assignedCinema,
        });
        userRoleRows.push({
          user_id: uId,
          role_id: staffRoleId,
          cinema_id: assignedCinema,
        });
      }

      for (let u = 1; u <= cfg.customers; u++) {
        const uId = seedUuid('f006', userSeq++);
        customerIds.push(uId);
        userRows.push({
          id: uId,
          email: `seed_cust_${String(u).padStart(4, '0')}@seed.cinema.local`,
          password_hash: dummyPasswordHash,
          full_name: `Khách hàng Seed ${u}`,
          phone: `091200${String(u).padStart(4, '0')}`,
          status: 'active',
          is_verified: true,
          verified_at: nowReal,
          role_id: customerRoleId,
          cinema_id: null,
        });
        userRoleRows.push({
          user_id: uId,
          role_id: customerRoleId,
          cinema_id: null,
        });
      }

      await trx.withSchema('core').into('users').insert(userRows);
      await trx.withSchema('core').into('user_roles').insert(userRoleRows);

      // 4. Showtimes & Ticket Prices (non-overlapping per auditorium with >= 15m buffer)
      const SLOT_STARTS: Record<TimeSlot, number[]> = {
        morning: [9 * 60 + 15, 10 * 60 + 30],
        afternoon: [13 * 60, 14 * 60 + 15, 15 * 60 + 30],
        evening: [17 * 60 + 30, 18 * 60 + 45, 19 * 60 + 45],
        late_evening: [20 * 60 + 45, 21 * 60 + 45, 22 * 60 + 30],
      };

      const showtimeRows = [];
      const priceRows = [];
      const showtimeMeta: Array<{
        id: string;
        auditorium: (typeof auditoriums)[number];
        startsAt: Date;
        endsAt: Date;
        state: 'draft' | 'on_sale' | 'sales_paused' | 'started' | 'completed' | 'cancelled';
        movieWeight: number;
        isWeekend: boolean;
        prices: Record<'standard' | 'vip' | 'couple', number>;
      }> = [];

      let stSeq = 1;
      let priceSeq = 1;

      for (let dayOffset = -cfg.pastDays; dayOffset <= cfg.futureDays; dayOffset++) {
        const dayMidnightUtc = new Date(
          Date.UTC(
            refMiddayUtc.getUTCFullYear(),
            refMiddayUtc.getUTCMonth(),
            refMiddayUtc.getUTCDate() + dayOffset,
            0,
            0,
            0,
          ),
        );
        // ICT (UTC+7) day-of-week
        const dow = dayMidnightUtc.getUTCDay();
        const isWeekend = dow === 0 || dow === 5 || dow === 6;

        for (const aud of auditoriums) {
          const targetSlots = isWeekend ? 4 : 3;
          const occupied: Array<{ startMs: number; endWithBufferMs: number }> = [];

          for (let attempt = 0; attempt < targetSlots * 3 && occupied.length < targetSlots; attempt++) {
            const slot = pickWeighted<TimeSlot>(rand, [
              { item: 'morning', weight: 10 },
              { item: 'afternoon', weight: 20 },
              { item: 'evening', weight: 35 },
              { item: 'late_evening', weight: 35 },
            ]);
            const candidates = SLOT_STARTS[slot];
            const startMinIct = candidates[Math.floor(rand() * candidates.length)];
            // Convert ICT minute-of-day to UTC timestamp (ICT = UTC+7)
            const startsAt = new Date(dayMidnightUtc.getTime() + (startMinIct - 7 * 60) * 60000);
            const movie = pickWeighted(
              rand,
              movies.map((m) => ({ item: m, weight: m.weight })),
            );
            const compatibleFormats = movie.formats.filter((f) => aud.supportedFormats.includes(f));
            const format =
              compatibleFormats[Math.floor(rand() * compatibleFormats.length)] ?? '2D';
            const endsAt = new Date(startsAt.getTime() + movie.durationMin * 60000);
            const endWithBufferMs = endsAt.getTime() + 16 * 60000; // 15m turnaround + 1m safety

            const overlaps = occupied.some(
              (iv) => startsAt.getTime() < iv.endWithBufferMs && endWithBufferMs > iv.startMs,
            );
            if (overlaps) continue;

            occupied.push({ startMs: startsAt.getTime(), endWithBufferMs });

            let state: 'draft' | 'on_sale' | 'sales_paused' | 'started' | 'completed' | 'cancelled';
            if (endsAt.getTime() < refMiddayUtc.getTime() - 2 * 3600000) {
              state = rand() < 0.06 ? 'cancelled' : 'completed';
            } else if (
              startsAt.getTime() <= refMiddayUtc.getTime() &&
              endsAt.getTime() >= refMiddayUtc.getTime()
            ) {
              state = 'started';
            } else {
              state = pickWeighted(rand, [
                { item: 'on_sale' as const, weight: 82 },
                { item: 'draft' as const, weight: 12 },
                { item: 'sales_paused' as const, weight: 6 },
              ]);
            }

            const stId = seedUuid('f007', stSeq++);
            const subtitleType =
              format === 'IMAX'
                ? 'subtitled'
                : pickWeighted(rand, [
                    { item: 'subtitled', weight: 70 },
                    { item: 'dubbed', weight: 20 },
                    { item: 'original', weight: 10 },
                  ]);

            showtimeRows.push({
              id: stId,
              movie_id: movie.id,
              cinema_id: aud.cinemaId,
              auditorium_id: aud.id,
              starts_at: startsAt,
              ends_at: endsAt,
              format,
              subtitle_type: subtitleType,
              state,
            });

            const baseStd =
              (format === 'IMAX' ? 145000 : format === '3D' ? 115000 : 85000) +
              (isWeekend ? 15000 : 0) +
              (slot === 'evening' || slot === 'late_evening' ? 10000 : 0);
            const prices = {
              standard: baseStd,
              vip: baseStd + 25000,
              couple: baseStd * 2 + 20000,
            };

            for (const seatType of ['standard', 'vip', 'couple'] as const) {
              priceRows.push({
                id: seedUuid('f008', priceSeq++),
                showtime_id: stId,
                seat_type: seatType,
                amount_vnd: prices[seatType],
              });
            }

            showtimeMeta.push({
              id: stId,
              auditorium: aud,
              startsAt,
              endsAt,
              state,
              movieWeight: movie.weight,
              isWeekend,
              prices,
            });
          }
        }
      }

      for (let i = 0; i < showtimeRows.length; i += 500) {
        await trx.withSchema('core').into('showtimes').insert(showtimeRows.slice(i, i + 500));
      }
      for (let i = 0; i < priceRows.length; i += 500) {
        await trx.withSchema('core').into('ticket_prices').insert(priceRows.slice(i, i + 500));
      }

      // 5. Bookings, Seat Hold Groups, Allocations, Tickets, Check-ins, Payments, Refunds
      const holdGroupRows = [];
      const bookingRows = [];
      const bookingSeatRows = [];
      const bookingConcessionRows = [];
      const allocationRows = [];
      const ticketRows = [];
      const checkinRows = [];
      const paymentRows = [];
      const refundRows = [];

      let holdSeq = 1;
      let bookingSeq = 1;
      let allocSeq = 1;
      let ticketSeq = 1;
      let checkinSeq = 1;
      let paymentSeq = 1;
      let refundSeq = 1;

      for (const st of showtimeMeta) {
        if (st.state === 'draft' || st.state === 'cancelled') continue;

        const isFutureOnSale = st.state === 'on_sale' && st.startsAt.getTime() > refMiddayUtc.getTime();
        const bucket = pickWeighted<OccupancyBucket>(rand, [
          { item: 'empty', weight: 15 },
          { item: 'low', weight: 30 },
          { item: 'medium', weight: 30 },
          { item: 'high', weight: 18 },
          // Keep future on_sale mostly available for E2E booking tests
          { item: 'sold_out', weight: isFutureOnSale ? 3 : 7 },
        ]);

        if (bucket === 'empty') continue;

        const ratio =
          bucket === 'low'
            ? 0.08 + rand() * 0.2
            : bucket === 'medium'
              ? 0.32 + rand() * 0.3
              : bucket === 'high'
                ? 0.68 + rand() * 0.2
                : 1.0;

        // Build atomic selectable units (single seats + linked couple pairs)
        const units: Array<{ seats: SeatMeta[] }> = [];
        for (const s of st.auditorium.seats) {
          if (s.seatType !== 'couple') {
            units.push({ seats: [s] });
          }
        }
        for (const pairSeats of st.auditorium.couplePairs.values()) {
          units.push({ seats: pairSeats });
        }

        // Deterministic shuffle of units
        for (let i = units.length - 1; i > 0; i--) {
          const j = Math.floor(rand() * (i + 1));
          [units[i], units[j]] = [units[j], units[i]];
        }

        const targetSeatCount =
          bucket === 'sold_out'
            ? st.auditorium.seats.length
            : Math.min(
                st.auditorium.seats.length,
                Math.max(1, Math.round(st.auditorium.seats.length * ratio)),
              );

        let allocatedCount = 0;
        let unitIdx = 0;

        while (allocatedCount < targetSeatCount && unitIdx < units.length) {
          // Pick 1-6 seats per booking (never exceeding 8 physical seats)
          const desiredSeats =
            bucket === 'sold_out'
              ? 4
              : pickWeighted(rand, [
                  { item: 1, weight: 20 },
                  { item: 2, weight: 45 },
                  { item: 3, weight: 15 },
                  { item: 4, weight: 15 },
                  { item: 6, weight: 5 },
                ]);

          const chosenSeats: SeatMeta[] = [];
          while (
            unitIdx < units.length &&
            chosenSeats.length < desiredSeats &&
            chosenSeats.length + units[unitIdx].seats.length <= 8
          ) {
            chosenSeats.push(...units[unitIdx].seats);
            unitIdx++;
          }
          if (chosenSeats.length === 0) break;

          const custId = customerIds[Math.floor(rand() * customerIds.length)];
          const holdId = seedUuid('f009', holdSeq++);
          const bookingId = seedUuid('f00a', bookingSeq);
          const bookingCode = `CH${String(bookingSeq).padStart(7, '0')}`;
          bookingSeq++;

          const leadHours = 2 + Math.floor(rand() * 72);
          const createdAt = new Date(
            Math.min(
              st.startsAt.getTime() - 3600000,
              Math.max(refMiddayUtc.getTime() - 10 * 86400000, st.startsAt.getTime() - leadHours * 3600000),
            ),
          );
          const holdExpiresAt = new Date(createdAt.getTime() + 5 * 60000);
          const bookingExpiresAt = new Date(createdAt.getTime() + 15 * 60000);

          const outcome =
            bucket === 'sold_out'
              ? ('confirmed' as const)
              : pickWeighted(rand, [
                  { item: 'confirmed' as const, weight: 76 },
                  { item: 'refunded' as const, weight: 8 },
                  { item: 'cancelled_nopay' as const, weight: 3 },
                  { item: 'payment_failed' as const, weight: 7 },
                  { item: 'expired' as const, weight: 5 },
                  { item: 'pending_payment' as const, weight: isFutureOnSale ? 3 : 0 },
                ]);

          // Compute exact seat + concession total
          let seatTotal = 0;
          const bSeatRows = chosenSeats.map((s) => {
            const unitPrice = st.prices[s.seatType];
            seatTotal += unitPrice;
            return {
              booking_id: bookingId,
              showtime_id: st.id,
              seat_id: s.id,
              unit_price_vnd: unitPrice,
              created_at: createdAt,
            };
          });

          let concessionTotal = 0;
          const bConcessionRows = [];
          if (concessions.length > 0 && rand() < 0.35) {
            const item = concessions[Math.floor(rand() * concessions.length)];
            const qty = rand() < 0.7 ? 1 : 2;
            const unitPrice = Number(item.unit_price_vnd);
            concessionTotal += unitPrice * qty;
            bConcessionRows.push({
              booking_id: bookingId,
              concession_id: item.id,
              quantity: qty,
              unit_price_vnd: unitPrice,
              created_at: createdAt,
            });
          }
          const totalVnd = seatTotal + concessionTotal;

          const paymentId = seedUuid('f00e', paymentSeq++);

          if (outcome === 'confirmed') {
            allocatedCount += chosenSeats.length;
            holdGroupRows.push({
              id: holdId,
              showtime_id: st.id,
              owner_ref: custId,
              status: 'confirmed',
              idempotency_key: `seed-hold-${holdId}`,
              expires_at: holdExpiresAt,
              created_at: createdAt,
              updated_at: createdAt,
            });
            bookingRows.push({
              id: bookingId,
              booking_code: bookingCode,
              user_id: custId,
              contact_name: `Khách hàng Seed`,
              contact_email: `seed_cust@seed.cinema.local`,
              contact_phone: '0912000001',
              hold_group_id: holdId,
              payment_id: paymentId,
              idempotency_key: `seed-bk-${bookingId}`,
              status: 'confirmed',
              total_vnd: totalVnd,
              expires_at: bookingExpiresAt,
              confirmed_at: new Date(createdAt.getTime() + 60000),
              created_at: createdAt,
              updated_at: createdAt,
            });
            bookingSeatRows.push(...bSeatRows);
            bookingConcessionRows.push(...bConcessionRows);

            const confirmedAt = new Date(createdAt.getTime() + 60000);
            for (const s of chosenSeats) {
              allocationRows.push({
                id: seedUuid('f00b', allocSeq++),
                showtime_id: st.id,
                auditorium_id: st.auditorium.id,
                seat_id: s.id,
                booking_id: bookingId,
                hold_group_id: holdId,
                status: 'active',
                confirmed_at: confirmedAt,
                cancelled_at: null,
                created_at: confirmedAt,
                updated_at: confirmedAt,
              });

              const tId = seedUuid('f00c', ticketSeq++);
              const canCheckin = st.state === 'completed' || st.state === 'started';
              const isCheckedIn = canCheckin && rand() < 0.72;
              ticketRows.push({
                id: tId,
                booking_id: bookingId,
                showtime_id: st.id,
                seat_id: s.id,
                qr_token_hash: crypto.createHash('sha256').update(`seed-qr-${tId}`).digest('hex'),
                status: isCheckedIn ? 'used' : 'valid',
                issued_at: confirmedAt,
                created_at: confirmedAt,
                updated_at: confirmedAt,
              });

              if (isCheckedIn) {
                const offsetMin = Math.floor(rand() * 45) - 25; // [-25m, +20m] around starts_at
                const checkedInAt = new Date(st.startsAt.getTime() + offsetMin * 60000);
                checkinRows.push({
                  id: seedUuid('f00d', checkinSeq++),
                  ticket_id: tId,
                  staff_id: staffIds[Math.floor(rand() * staffIds.length)],
                  showtime_id: st.id,
                  checked_in_at: checkedInAt,
                });
              }
            }

            paymentRows.push({
              id: paymentId,
              booking_id: bookingId,
              provider: 'mock',
              provider_payment_id: `mock_pay_${paymentId.slice(-12)}`,
              status: 'succeeded',
              amount_vnd: totalVnd,
              idempotency_key: `seed-pay-${paymentId}`,
              processed_at: confirmedAt,
              created_at: createdAt,
              updated_at: confirmedAt,
            });
          } else if (outcome === 'refunded' || outcome === 'cancelled_nopay') {
            const confirmedAt = new Date(createdAt.getTime() + 60000);
            const cancelledAt = new Date(confirmedAt.getTime() + 120000);
            holdGroupRows.push({
              id: holdId,
              showtime_id: st.id,
              owner_ref: custId,
              status: 'confirmed',
              idempotency_key: `seed-hold-${holdId}`,
              expires_at: holdExpiresAt,
              created_at: createdAt,
              updated_at: cancelledAt,
            });
            bookingRows.push({
              id: bookingId,
              booking_code: bookingCode,
              user_id: custId,
              contact_name: `Khách hàng Seed`,
              contact_email: `seed_cust@seed.cinema.local`,
              contact_phone: '0912000001',
              hold_group_id: holdId,
              payment_id: paymentId,
              idempotency_key: `seed-bk-${bookingId}`,
              status: 'cancelled',
              total_vnd: totalVnd,
              expires_at: bookingExpiresAt,
              confirmed_at: outcome === 'refunded' ? confirmedAt : null,
              cancelled_at: cancelledAt,
              created_at: createdAt,
              updated_at: cancelledAt,
            });
            bookingSeatRows.push(...bSeatRows);
            bookingConcessionRows.push(...bConcessionRows);

            if (outcome === 'refunded') {
              for (const s of chosenSeats) {
                allocationRows.push({
                  id: seedUuid('f00b', allocSeq++),
                  showtime_id: st.id,
                  auditorium_id: st.auditorium.id,
                  seat_id: s.id,
                  booking_id: bookingId,
                  hold_group_id: holdId,
                  status: 'cancelled',
                  confirmed_at: confirmedAt,
                  cancelled_at: cancelledAt,
                  created_at: confirmedAt,
                  updated_at: cancelledAt,
                });
                const tId = seedUuid('f00c', ticketSeq++);
                ticketRows.push({
                  id: tId,
                  booking_id: bookingId,
                  showtime_id: st.id,
                  seat_id: s.id,
                  qr_token_hash: crypto.createHash('sha256').update(`seed-qr-${tId}`).digest('hex'),
                  status: 'cancelled',
                  issued_at: confirmedAt,
                  created_at: confirmedAt,
                  updated_at: cancelledAt,
                });
              }
              paymentRows.push({
                id: paymentId,
                booking_id: bookingId,
                provider: 'mock',
                provider_payment_id: `mock_pay_${paymentId.slice(-12)}`,
                status: 'refunded',
                amount_vnd: totalVnd,
                idempotency_key: `seed-pay-${paymentId}`,
                processed_at: confirmedAt,
                created_at: createdAt,
                updated_at: cancelledAt,
              });
              refundRows.push({
                id: seedUuid('f00f', refundSeq++),
                payment_id: paymentId,
                booking_id: bookingId,
                amount_vnd: totalVnd,
                reason: 'customer_cancelled',
                status: 'refunded',
                idempotency_key: `seed-ref-${paymentId}`,
                processed_at: cancelledAt,
                created_at: cancelledAt,
                updated_at: cancelledAt,
              });
            } else {
              paymentRows.push({
                id: paymentId,
                booking_id: bookingId,
                provider: 'mock',
                provider_payment_id: `mock_pay_${paymentId.slice(-12)}`,
                status: 'failed',
                amount_vnd: totalVnd,
                idempotency_key: `seed-pay-${paymentId}`,
                processed_at: cancelledAt,
                created_at: createdAt,
                updated_at: cancelledAt,
              });
            }
          } else if (outcome === 'payment_failed' || outcome === 'expired') {
            holdGroupRows.push({
              id: holdId,
              showtime_id: st.id,
              owner_ref: custId,
              status: 'expired',
              idempotency_key: `seed-hold-${holdId}`,
              expires_at: holdExpiresAt,
              created_at: createdAt,
              updated_at: holdExpiresAt,
            });
            bookingRows.push({
              id: bookingId,
              booking_code: bookingCode,
              user_id: custId,
              contact_name: `Khách hàng Seed`,
              contact_email: `seed_cust@seed.cinema.local`,
              contact_phone: '0912000001',
              hold_group_id: holdId,
              payment_id: outcome === 'payment_failed' ? paymentId : null,
              idempotency_key: `seed-bk-${bookingId}`,
              status: outcome,
              total_vnd: totalVnd,
              expires_at: bookingExpiresAt,
              created_at: createdAt,
              updated_at: bookingExpiresAt,
            });
            bookingSeatRows.push(...bSeatRows);
            bookingConcessionRows.push(...bConcessionRows);

            if (outcome === 'payment_failed') {
              paymentRows.push({
                id: paymentId,
                booking_id: bookingId,
                provider: 'mock',
                provider_payment_id: `mock_pay_${paymentId.slice(-12)}`,
                status: 'failed',
                amount_vnd: totalVnd,
                idempotency_key: `seed-pay-${paymentId}`,
                processed_at: new Date(createdAt.getTime() + 45000),
                created_at: createdAt,
                updated_at: new Date(createdAt.getTime() + 45000),
              });
            }
          } else if (outcome === 'pending_payment') {
            const pendingCreated = nowReal;
            const pendingHoldExp = new Date(pendingCreated.getTime() + 5 * 60000);
            const pendingBkExp = new Date(pendingCreated.getTime() + 15 * 60000);
            holdGroupRows.push({
              id: holdId,
              showtime_id: st.id,
              owner_ref: custId,
              status: 'active',
              idempotency_key: `seed-hold-${holdId}`,
              expires_at: pendingHoldExp,
              created_at: pendingCreated,
              updated_at: pendingCreated,
            });
            bookingRows.push({
              id: bookingId,
              booking_code: bookingCode,
              user_id: custId,
              contact_name: `Khách hàng Seed`,
              contact_email: `seed_cust@seed.cinema.local`,
              contact_phone: '0912000001',
              hold_group_id: holdId,
              payment_id: paymentId,
              idempotency_key: `seed-bk-${bookingId}`,
              status: 'pending_payment',
              total_vnd: totalVnd,
              expires_at: pendingBkExp,
              created_at: pendingCreated,
              updated_at: pendingCreated,
            });
            bookingSeatRows.push(...bSeatRows);
            paymentRows.push({
              id: paymentId,
              booking_id: bookingId,
              provider: 'mock',
              provider_payment_id: null,
              status: 'initiated',
              amount_vnd: totalVnd,
              idempotency_key: `seed-pay-${paymentId}`,
              created_at: pendingCreated,
              updated_at: pendingCreated,
            });
          }
        }
      }

      const insertChunked = async (
        schema: string,
        table: string,
        rows: Record<string, unknown>[],
      ) => {
        for (let i = 0; i < rows.length; i += 500) {
          await trx.withSchema(schema).into(table).insert(rows.slice(i, i + 500));
        }
      };

      await insertChunked('core', 'seat_hold_groups', holdGroupRows);
      await insertChunked('core', 'bookings', bookingRows);
      await insertChunked('core', 'booking_seats', bookingSeatRows);
      await insertChunked('core', 'booking_concessions', bookingConcessionRows);
      await insertChunked('core', 'seat_allocations', allocationRows);
      await insertChunked('core', 'tickets', ticketRows);
      await insertChunked('core', 'ticket_checkins', checkinRows);
      await insertChunked('payment', 'payments', paymentRows);
      await insertChunked('payment', 'refunds', refundRows);

      console.log('Seed completed successfully:');
      console.log(`  movies=${movieRows.length}, cinemas=${cinemaRows.length}, auditoriums=${auditoriumRows.length}, seats=${seatRows.length}`);
      console.log(`  showtimes=${showtimeRows.length}, ticket_prices=${priceRows.length}, users=${userRows.length}`);
      console.log(`  bookings=${bookingRows.length}, allocations=${allocationRows.length}, tickets=${ticketRows.length}, checkins=${checkinRows.length}`);
      console.log(`  payments=${paymentRows.length}, refunds=${refundRows.length}`);
    });
  } finally {
    await db.destroy();
  }
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
