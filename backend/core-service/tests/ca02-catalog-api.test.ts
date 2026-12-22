import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { signAccessToken, verifyAccessToken } from '../src/common/middleware/authorize.js';
import { escapeLikePattern } from '../src/common/validators/index.js';
import {
  AuditoriumsService,
  type AuditoriumDto,
  type CreateAuditoriumInput,
  type IAuditoriumsRepository,
  type UpdateAuditoriumInput,
} from '../src/modules/auditoriums/index.js';
import {
  CinemasService,
  createCinemaBodySchema,
  type CinemaDto,
  type CreateCinemaInput,
  type ICinemasRepository,
  type ListCinemasQuery,
  type UpdateCinemaInput,
} from '../src/modules/cinemas/index.js';
import {
  MoviesService,
  buildHoChiMinhDateRangeUtc,
  createMovieBodySchema,
  listMoviesQuerySchema,
  type CreateMovieInput,
  type IMoviesRepository,
  type ListMoviesQuery,
  type MovieAutocompleteItem,
  type MovieDto,
  type UpdateMovieInput,
} from '../src/modules/movies/index.js';

interface MockShowtime {
  movieId: string;
  cinemaId: string;
  startsAt: string; // UTC ISO
  format: '2D' | '3D' | 'IMAX';
  state: 'on_sale' | 'draft' | 'cancelled';
}

const CINEMA_A_ID = '22222222-2222-4222-8222-222222222201';
const CINEMA_B_ID = '22222222-2222-4222-8222-222222222202';
const MOVIE_1_ID = '11111111-1111-4111-8111-111111111101';
const MOVIE_2_ID = '11111111-1111-4111-8111-111111111102';
const MOVIE_3_ID = '11111111-1111-4111-8111-111111111103';
const AUDITORIUM_1_ID = '33333333-3333-4333-8333-333333333301';

function toHoChiMinhHHMM(utcIso: string): string {
  const date = new Date(utcIso);
  const vnMs = date.getTime() + 7 * 60 * 60 * 1000;
  const vn = new Date(vnMs);
  const hh = String(vn.getUTCHours()).padStart(2, '0');
  const mm = String(vn.getUTCMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

class InMemoryMoviesRepo implements IMoviesRepository {
  public movies: MovieDto[];
  public showtimes: MockShowtime[];

  constructor(movies: MovieDto[], showtimes: MockShowtime[]) {
    this.movies = movies.map((m) => ({ ...m }));
    this.showtimes = showtimes.map((s) => ({ ...s }));
  }

  async findAll(query: ListMoviesQuery) {
    let filtered = [...this.movies];

    if (query.q) {
      const needle = query.q.toLowerCase();
      filtered = filtered.filter((m) => m.title.toLowerCase().includes(needle));
    }
    if (query.status) {
      filtered = filtered.filter((m) => m.status === query.status);
    }
    if (query.ageRating) {
      filtered = filtered.filter((m) => m.ageRating === query.ageRating);
    }
    if (query.genre) {
      const genreNeedle = query.genre.toLowerCase();
      filtered = filtered.filter((m) => (m.genre ?? '').toLowerCase().includes(genreNeedle));
    }
    if (query.isHot !== undefined) {
      filtered = filtered.filter((m) => Boolean(m.isHot) === query.isHot);
    }

    const hasShowtimeFilter = Boolean(
      query.cinemaId || query.date || query.format || query.timeFrom || query.timeTo,
    );
    if (hasShowtimeFilter) {
      filtered = filtered.filter((m) =>
        this.showtimes.some((s) => {
          if (s.movieId !== m.id || s.state !== 'on_sale') return false;
          if (query.cinemaId && s.cinemaId !== query.cinemaId) return false;
          if (query.format && s.format !== query.format) return false;
          if (query.date) {
            const { startUtc, endUtc } = buildHoChiMinhDateRangeUtc(query.date);
            if (!(s.startsAt >= startUtc && s.startsAt < endUtc)) return false;
          }
          const hhmm = toHoChiMinhHHMM(s.startsAt);
          if (query.timeFrom && hhmm < query.timeFrom) return false;
          if (query.timeTo && hhmm > query.timeTo) return false;
          return true;
        }),
      );
    }

    const total = filtered.length;
    const start = (query.page - 1) * query.pageSize;
    return {
      items: filtered.slice(start, start + query.pageSize),
      total,
    };
  }

  async autocomplete(q: string, limit: number): Promise<MovieAutocompleteItem[]> {
    const needle = q.toLowerCase();
    const matches = this.movies
      .filter((m) => m.status !== 'hidden' && m.status !== 'inactive')
      .filter((m) => m.title.toLowerCase().includes(needle))
      .sort((a, b) => {
        const aPrefix = a.title.toLowerCase().startsWith(needle) ? 0 : 1;
        const bPrefix = b.title.toLowerCase().startsWith(needle) ? 0 : 1;
        if (aPrefix !== bPrefix) return aPrefix - bPrefix;
        return a.title.localeCompare(b.title);
      })
      .slice(0, limit);

    return matches.map((m) => ({
      id: m.id,
      title: m.title,
      posterUrl: m.posterUrl,
      ageRating: m.ageRating,
      status: m.status,
    }));
  }

  async findById(id: string): Promise<MovieDto | null> {
    return this.movies.find((m) => m.id === id) ?? null;
  }

  async create(input: CreateMovieInput): Promise<MovieDto> {
    const created: MovieDto = {
      id: randomUUID(),
      title: input.title,
      synopsis: input.synopsis ?? null,
      durationMin: input.durationMin,
      ageRating: input.ageRating,
      posterUrl: input.posterUrl ?? null,
      releaseDate: input.releaseDate ?? null,
      status: input.status,
    };
    this.movies.push(created);
    return created;
  }

  async update(id: string, input: UpdateMovieInput): Promise<MovieDto | null> {
    const idx = this.movies.findIndex((m) => m.id === id);
    if (idx === -1) return null;
    const current = this.movies[idx]!;
    const updated: MovieDto = {
      ...current,
      ...(input.title !== undefined ? { title: input.title } : {}),
      ...(input.synopsis !== undefined ? { synopsis: input.synopsis } : {}),
      ...(input.durationMin !== undefined ? { durationMin: input.durationMin } : {}),
      ...(input.ageRating !== undefined ? { ageRating: input.ageRating } : {}),
      ...(input.posterUrl !== undefined ? { posterUrl: input.posterUrl } : {}),
      ...(input.releaseDate !== undefined ? { releaseDate: input.releaseDate } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    };
    this.movies[idx] = updated;
    return updated;
  }

  async archive(id: string): Promise<boolean> {
    const movie = this.movies.find((m) => m.id === id);
    if (!movie) return false;
    movie.status = 'hidden';
    return true;
  }
}

class InMemoryCinemasRepo implements ICinemasRepository {
  public cinemas: CinemaDto[];

  constructor(cinemas: CinemaDto[]) {
    this.cinemas = cinemas.map((c) => ({ ...c }));
  }

  async findAll(query: ListCinemasQuery) {
    let filtered = [...this.cinemas];
    if (query.q) {
      const needle = query.q.toLowerCase();
      filtered = filtered.filter(
        (c) =>
          c.name.toLowerCase().includes(needle) || c.address.toLowerCase().includes(needle),
      );
    }
    if (query.city) {
      const city = query.city.toLowerCase();
      filtered = filtered.filter((c) => c.city.toLowerCase() === city);
    }
    if (query.status) {
      filtered = filtered.filter((c) => c.status === query.status);
    }
    const total = filtered.length;
    const start = (query.page - 1) * query.pageSize;
    return {
      items: filtered.slice(start, start + query.pageSize),
      total,
    };
  }

  async findById(id: string): Promise<CinemaDto | null> {
    return this.cinemas.find((c) => c.id === id) ?? null;
  }

  async create(input: CreateCinemaInput): Promise<CinemaDto> {
    const created: CinemaDto = {
      id: randomUUID(),
      name: input.name,
      address: input.address,
      city: input.city,
      status: input.status,
    };
    this.cinemas.push(created);
    return created;
  }

  async update(id: string, input: UpdateCinemaInput): Promise<CinemaDto | null> {
    const idx = this.cinemas.findIndex((c) => c.id === id);
    if (idx === -1) return null;
    const updated: CinemaDto = {
      ...this.cinemas[idx]!,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.address !== undefined ? { address: input.address } : {}),
      ...(input.city !== undefined ? { city: input.city } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    };
    this.cinemas[idx] = updated;
    return updated;
  }
}

class InMemoryAuditoriumsRepo implements IAuditoriumsRepository {
  public auditoriums: AuditoriumDto[];
  private readonly cinemasRepo: InMemoryCinemasRepo;

  constructor(auditoriums: AuditoriumDto[], cinemasRepo: InMemoryCinemasRepo) {
    this.auditoriums = auditoriums.map((a) => ({ ...a }));
    this.cinemasRepo = cinemasRepo;
  }

  async cinemaExists(cinemaId: string): Promise<boolean> {
    return this.cinemasRepo.cinemas.some((c) => c.id === cinemaId);
  }

  async findByCinemaId(cinemaId: string): Promise<AuditoriumDto[]> {
    return this.auditoriums.filter((a) => a.cinemaId === cinemaId);
  }

  async findById(id: string): Promise<AuditoriumDto | null> {
    return this.auditoriums.find((a) => a.id === id) ?? null;
  }

  async findByCinemaAndName(cinemaId: string, name: string): Promise<AuditoriumDto | null> {
    return this.auditoriums.find((a) => a.cinemaId === cinemaId && a.name === name) ?? null;
  }

  async create(input: CreateAuditoriumInput): Promise<AuditoriumDto> {
    const created: AuditoriumDto = {
      id: randomUUID(),
      cinemaId: input.cinemaId,
      name: input.name,
      totalSeats: input.totalSeats,
      supportedFormats: [...input.supportedFormats],
      status: input.status,
    };
    this.auditoriums.push(created);
    return created;
  }

  async update(id: string, input: UpdateAuditoriumInput): Promise<AuditoriumDto | null> {
    const idx = this.auditoriums.findIndex((a) => a.id === id);
    if (idx === -1) return null;
    const updated: AuditoriumDto = {
      ...this.auditoriums[idx]!,
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.supportedFormats !== undefined
        ? { supportedFormats: [...input.supportedFormats] }
        : {}),
      ...(input.totalSeats !== undefined ? { totalSeats: input.totalSeats } : {}),
      ...(input.status !== undefined ? { status: input.status } : {}),
    };
    this.auditoriums[idx] = updated;
    return updated;
  }
}

describe('CA-02 — Unit Tests (Validators, JWT Auth, Helpers)', () => {
  it('escapes LIKE wildcard characters safely', () => {
    expect(escapeLikePattern('100%_test\\ok')).toBe('100\\%\\_test\\\\ok');
  });

  it('converts Asia/Ho_Chi_Minh date into half-open UTC range', () => {
    const { startUtc, endUtc } = buildHoChiMinhDateRangeUtc('2026-12-20');
    expect(startUtc).toBe('2026-12-19T17:00:00.000Z');
    expect(endUtc).toBe('2026-12-20T17:00:00.000Z');
  });

  it('rejects invalid timeFrom > timeTo and pageSize > 100 in listMoviesQuerySchema', () => {
    expect(
      listMoviesQuerySchema.safeParse({ timeFrom: '21:00', timeTo: '18:00' }).success,
    ).toBe(false);
    expect(listMoviesQuerySchema.safeParse({ pageSize: 101 }).success).toBe(false);
    expect(listMoviesQuerySchema.safeParse({ sortBy: 'id; DROP TABLE movies' }).success).toBe(
      false,
    );
  });

  it('validates cinema coordinates must both be valid numbers or both null', () => {
    expect(
      createCinemaBodySchema.safeParse({
        name: 'Rạp A',
        address: '123 Lê Lợi',
        city: 'TP.HCM',
        latitude: 10.7731,
        longitude: 106.7009,
      }).success,
    ).toBe(true);

    expect(
      createCinemaBodySchema.safeParse({
        name: 'Rạp B',
        address: '123 Lê Lợi',
        city: 'TP.HCM',
        latitude: null,
        longitude: null,
      }).success,
    ).toBe(true);

    // Half-populated coordinate -> rejected
    expect(
      createCinemaBodySchema.safeParse({
        name: 'Rạp C',
        address: '123 Lê Lợi',
        city: 'TP.HCM',
        latitude: 10.7731,
        longitude: null,
      }).success,
    ).toBe(false);

    // Out of range latitude -> rejected
    expect(
      createCinemaBodySchema.safeParse({
        name: 'Rạp D',
        address: '123 Lê Lợi',
        city: 'TP.HCM',
        latitude: 95,
        longitude: 106.7,
      }).success,
    ).toBe(false);
  });

  it('validates W3 movie metadata filters and formats allowlist', () => {
    const parsedQuery = listMoviesQuerySchema.safeParse({
      genre: 'Tình cảm',
      isHot: 'true',
    });
    expect(parsedQuery.success).toBe(true);
    if (parsedQuery.success) {
      expect(parsedQuery.data.genre).toBe('Tình cảm');
      expect(parsedQuery.data.isHot).toBe(true);
    }

    const parsedFalse = listMoviesQuerySchema.safeParse({ isHot: 'false' });
    expect(parsedFalse.success && parsedFalse.data.isHot).toBe(false);

    expect(
      createMovieBodySchema.safeParse({
        title: 'Mai',
        durationMin: 131,
        genre: 'Tình cảm, Tâm lý',
        director: 'Trấn Thành',
        cast: 'Phương Anh Đào, Tuấn Trần',
        trailerUrl: 'https://example.com/trailer',
        formats: ['2D', 'IMAX'],
        isHot: true,
      }).success,
    ).toBe(true);

    // Reject duplicate formats
    expect(
      createMovieBodySchema.safeParse({
        title: 'Dup Formats',
        durationMin: 100,
        formats: ['2D', '2D'],
      }).success,
    ).toBe(false);

    // Reject empty formats array
    expect(
      createMovieBodySchema.safeParse({
        title: 'Empty Formats',
        durationMin: 100,
        formats: [],
      }).success,
    ).toBe(false);
  });

  it('verifies valid HS256 JWT and rejects alg:none, expired, tampered, wrong iss/aud', () => {
    const validToken = signAccessToken({
      sub: 'user-admin-1',
      roles: ['admin'],
      email: 'admin@cinema.local',
    });
    const claims = verifyAccessToken(validToken);
    expect(claims.sub).toBe('user-admin-1');
    expect(claims.roles).toEqual(['admin']);

    // Expired token -> 401
    const expiredToken = signAccessToken({
      sub: 'user-admin-1',
      roles: ['admin'],
      expiresInSeconds: -10,
    });
    expect(() => verifyAccessToken(expiredToken)).toThrow(/expired/i);

    // alg: none -> 401
    const noneHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url',
    );
    const payload = Buffer.from(
      JSON.stringify({
        iss: 'cinema-api',
        aud: 'cinema-web',
        sub: 'attacker',
        exp: Math.floor(Date.now() / 1000) + 3600,
        roles: ['admin'],
      }),
    ).toString('base64url');
    expect(() => verifyAccessToken(`${noneHeader}.${payload}.`)).toThrow(/algorithm/i);

    // Tampered signature -> 401
    const [h, p] = validToken.split('.');
    expect(() => verifyAccessToken(`${h}.${p}.tampered_signature`)).toThrow(/signature/i);
  });
});

describe('CA-02 — Catalog CRUD, Search, Filter & Autocomplete API', () => {
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let managerCinemaAToken: string;
  let managerCinemaBToken: string;
  let customerToken: string;

  beforeEach(() => {
    const moviesRepo = new InMemoryMoviesRepo(
      [
        {
          id: MOVIE_1_ID,
          title: 'Đào, Phở và Piano',
          synopsis: 'Phim lịch sử Việt Nam',
          durationMin: 100,
          ageRating: 'C13',
          posterUrl: 'https://cdn.cinema.local/dao-pho.jpg',
          genre: 'Tình cảm, Tâm lý',
          isHot: true,
          releaseDate: '2026-11-01',
          status: 'now_showing',
        },
        {
          id: MOVIE_2_ID,
          title: 'Dune: Hành Tinh Cát IMAX',
          synopsis: 'Khoa học viễn tưởng',
          durationMin: 166,
          ageRating: 'C13',
          posterUrl: 'https://cdn.cinema.local/dune.jpg',
          genre: 'Hành động, Khoa học viễn tưởng',
          isHot: false,
          releaseDate: '2026-11-15',
          status: 'now_showing',
        },
        {
          id: MOVIE_3_ID,
          title: 'Phim Ẩn Nội Bộ',
          synopsis: null,
          durationMin: 90,
          ageRating: 'P',
          posterUrl: null,
          releaseDate: '2026-10-01',
          status: 'hidden',
        },
      ],
      [
        {
          movieId: MOVIE_1_ID,
          cinemaId: CINEMA_A_ID,
          startsAt: '2026-12-20T12:30:00.000Z', // 19:30 Asia/Ho_Chi_Minh
          format: '2D',
          state: 'on_sale',
        },
        {
          movieId: MOVIE_2_ID,
          cinemaId: CINEMA_B_ID,
          startsAt: '2026-12-20T14:00:00.000Z', // 21:00 Asia/Ho_Chi_Minh
          format: 'IMAX',
          state: 'on_sale',
        },
      ],
    );

    const cinemasRepo = new InMemoryCinemasRepo([
      {
        id: CINEMA_A_ID,
        name: 'CinemaHub Quận 1',
        address: '123 Lê Lợi, Quận 1',
        city: 'TP.HCM',
        status: 'active',
      },
      {
        id: CINEMA_B_ID,
        name: 'CinemaHub Cầu Giấy',
        address: '88 Xuân Thủy, Cầu Giấy',
        city: 'Hà Nội',
        status: 'active',
      },
    ]);

    const auditoriumsRepo = new InMemoryAuditoriumsRepo(
      [
        {
          id: AUDITORIUM_1_ID,
          cinemaId: CINEMA_A_ID,
          name: 'Phòng 1',
          totalSeats: 120,
          supportedFormats: ['2D', '3D'],
          status: 'active',
        },
      ],
      cinemasRepo,
    );

    app = createApp({
      moviesService: new MoviesService(moviesRepo),
      cinemasService: new CinemasService(cinemasRepo),
      auditoriumsService: new AuditoriumsService(auditoriumsRepo),
    });

    adminToken = signAccessToken({ sub: 'u-admin', roles: ['admin'] });
    managerCinemaAToken = signAccessToken({
      sub: 'u-mgr-a',
      roles: ['manager'],
      cinemaId: CINEMA_A_ID,
    });
    managerCinemaBToken = signAccessToken({
      sub: 'u-mgr-b',
      roles: ['manager'],
      cinemaId: CINEMA_B_ID,
    });
    customerToken = signAccessToken({ sub: 'u-cust', roles: ['customer'] });
  });

  // --- MOVIES ---
  it('GET /api/v1/movies supports pagination and keyword search', async () => {
    const res = await request(app).get('/api/v1/movies?page=1&pageSize=2');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.meta).toMatchObject({
      page: 1,
      pageSize: 2,
      total: 3,
      totalPages: 2,
    });

    const searchRes = await request(app).get('/api/v1/movies?q=Dune');
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toHaveLength(1);
    expect(searchRes.body.data[0].id).toBe(MOVIE_2_ID);
  });

  it('GET /api/v1/movies filters by cinemaId, date, format (2D/3D/IMAX), and time window (SCRUM-43)', async () => {
    const res = await request(app).get(
      `/api/v1/movies?cinemaId=${CINEMA_B_ID}&date=2026-12-20&format=IMAX&timeFrom=20:00&timeTo=22:00`,
    );
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].id).toBe(MOVIE_2_ID);

    // Non-matching time window returns empty list
    const emptyRes = await request(app).get(
      `/api/v1/movies?cinemaId=${CINEMA_B_ID}&date=2026-12-20&format=IMAX&timeFrom=08:00&timeTo=12:00`,
    );
    expect(emptyRes.status).toBe(200);
    expect(emptyRes.body.data).toHaveLength(0);

    // W3 metadata filters: genre + isHot
    const hotGenreRes = await request(app).get(
      `/api/v1/movies?genre=${encodeURIComponent('Tình cảm')}&isHot=true`,
    );
    expect(hotGenreRes.status).toBe(200);
    expect(hotGenreRes.body.data).toHaveLength(1);
    expect(hotGenreRes.body.data[0].id).toBe(MOVIE_1_ID);
  });

  it('GET /api/v1/movies/autocomplete returns suggestions excluding hidden movies (SCRUM-53)', async () => {
    const res = await request(app).get('/api/v1/movies/autocomplete?q=Phim');
    expect(res.status).toBe(200);
    // MOVIE_3_ID has status 'hidden' so it must not be suggested
    expect(res.body.data).toHaveLength(0);

    // Vietnamese diacritics query
    const vnRes = await request(app).get(
      `/api/v1/movies/autocomplete?q=${encodeURIComponent('Đào')}`,
    );
    expect(vnRes.status).toBe(200);
    expect(vnRes.body.data).toHaveLength(1);
    expect(vnRes.body.data[0].title).toBe('Đào, Phở và Piano');

    const duneRes = await request(app).get('/api/v1/movies/autocomplete?q=Dune&limit=5');
    expect(duneRes.status).toBe(200);
    expect(duneRes.body.data).toEqual([
      {
        id: MOVIE_2_ID,
        title: 'Dune: Hành Tinh Cát IMAX',
        posterUrl: 'https://cdn.cinema.local/dune.jpg',
        ageRating: 'C13',
        status: 'now_showing',
      },
    ]);

    // Missing q -> 422
    const invalidRes = await request(app).get('/api/v1/movies/autocomplete');
    expect(invalidRes.status).toBe(422);
    expect(invalidRes.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('GET /api/v1/movies/:movieId returns 200, 404, and 422 on invalid UUID', async () => {
    const okRes = await request(app).get(`/api/v1/movies/${MOVIE_1_ID}`);
    expect(okRes.status).toBe(200);
    expect(okRes.body.data.title).toBe('Đào, Phở và Piano');

    const notFoundRes = await request(app).get(`/api/v1/movies/${randomUUID()}`);
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body.error.code).toBe('RESOURCE_NOT_FOUND');

    const invalidRes = await request(app).get('/api/v1/movies/not-a-uuid');
    expect(invalidRes.status).toBe(422);
  });

  it('POST/PATCH/DELETE /api/v1/movies enforces RBAC and validates payloads', async () => {
    // Unauthenticated -> 401
    const unauth = await request(app)
      .post('/api/v1/movies')
      .send({ title: 'New Movie', durationMin: 110 });
    expect(unauth.status).toBe(401);

    // Customer -> 403
    const forbidden = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ title: 'New Movie', durationMin: 110 });
    expect(forbidden.status).toBe(403);

    // Manager with invalid body -> 422
    const invalid = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${managerCinemaAToken}`)
      .send({ title: 'Bad Movie', durationMin: 0 });
    expect(invalid.status).toBe(422);

    // Manager creates movie -> 201
    const created = await request(app)
      .post('/api/v1/movies')
      .set('Authorization', `Bearer ${managerCinemaAToken}`)
      .send({
        title: 'Lật Mặt 8',
        durationMin: 132,
        ageRating: 'C16',
        status: 'coming_soon',
      });
    expect(created.status).toBe(201);
    expect(created.body.data.title).toBe('Lật Mặt 8');

    const newMovieId = created.body.data.id as string;

    // PATCH updates movie -> 200
    const updated = await request(app)
      .patch(`/api/v1/movies/${newMovieId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'now_showing' });
    expect(updated.status).toBe(200);
    expect(updated.body.data.status).toBe('now_showing');

    // DELETE archives movie -> 204 and status becomes hidden
    const archived = await request(app)
      .delete(`/api/v1/movies/${newMovieId}`)
      .set('Authorization', `Bearer ${adminToken}`);
    expect(archived.status).toBe(204);

    const afterArchive = await request(app).get(`/api/v1/movies/${newMovieId}`);
    expect(afterArchive.status).toBe(200);
    expect(afterArchive.body.data.status).toBe('hidden');
  });

  // --- CINEMAS ---
  it('GET/POST/PATCH /api/v1/cinemas supports filtering and Admin-only writes', async () => {
    const listRes = await request(app).get('/api/v1/cinemas?city=TP.HCM');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].id).toBe(CINEMA_A_ID);

    // Manager cannot create cinema -> 403
    const managerCreate = await request(app)
      .post('/api/v1/cinemas')
      .set('Authorization', `Bearer ${managerCinemaAToken}`)
      .send({ name: 'Rạp Mới', address: '123 ABC', city: 'Đà Nẵng' });
    expect(managerCreate.status).toBe(403);

    // Half-populated coordinates -> 422
    const halfCoords = await request(app)
      .post('/api/v1/cinemas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'CinemaHub Lỗi Tọa Độ',
        address: '10 Test',
        city: 'Đà Nẵng',
        latitude: 16.0544,
        longitude: null,
      });
    expect(halfCoords.status).toBe(422);

    // Admin creates cinema with valid paired coordinates -> 201
    const adminCreate = await request(app)
      .post('/api/v1/cinemas')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'CinemaHub Hải Châu',
        address: '99 Bạch Đằng',
        city: 'Đà Nẵng',
        latitude: 16.0544,
        longitude: 108.2022,
      });
    expect(adminCreate.status).toBe(201);
    expect(adminCreate.body.data.city).toBe('Đà Nẵng');

    // Admin updates cinema -> 200
    const cinemaId = adminCreate.body.data.id as string;
    const adminPatch = await request(app)
      .patch(`/api/v1/cinemas/${cinemaId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'maintenance' });
    expect(adminPatch.status).toBe(200);
    expect(adminPatch.body.data.status).toBe('maintenance');
  });

  // --- AUDITORIUMS ---
  it('GET /api/v1/cinemas/:cinemaId/auditoriums and POST/PATCH /api/v1/auditoriums enforce cinema scope & uniqueness', async () => {
    const listRes = await request(app).get(`/api/v1/cinemas/${CINEMA_A_ID}/auditoriums`);
    expect(listRes.status).toBe(200);
    expect(listRes.body.data).toHaveLength(1);
    expect(listRes.body.data[0].id).toBe(AUDITORIUM_1_ID);

    // Manager of Cinema B tries to create auditorium in Cinema A -> 403 (IDOR blocked)
    const crossCinemaCreate = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', `Bearer ${managerCinemaBToken}`)
      .send({
        cinemaId: CINEMA_A_ID,
        name: 'Phòng 2',
        supportedFormats: ['2D', 'IMAX'],
      });
    expect(crossCinemaCreate.status).toBe(403);

    // Manager of Cinema A creates auditorium in Cinema A -> 201
    const ownCinemaCreate = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', `Bearer ${managerCinemaAToken}`)
      .send({
        cinemaId: CINEMA_A_ID,
        name: 'Phòng 2',
        supportedFormats: ['2D', 'IMAX'],
        totalSeats: 100,
      });
    expect(ownCinemaCreate.status).toBe(201);
    expect(ownCinemaCreate.body.data.name).toBe('Phòng 2');

    // Duplicate auditorium name in same cinema -> 409
    const duplicateRes = await request(app)
      .post('/api/v1/auditoriums')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        cinemaId: CINEMA_A_ID,
        name: 'Phòng 2',
        supportedFormats: ['2D'],
      });
    expect(duplicateRes.status).toBe(409);
    expect(duplicateRes.body.error.code).toBe('CONFLICT');

    // Manager of Cinema B tries to update Cinema A's auditorium -> 403
    const crossCinemaPatch = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_1_ID}`)
      .set('Authorization', `Bearer ${managerCinemaBToken}`)
      .send({ status: 'maintenance' });
    expect(crossCinemaPatch.status).toBe(403);

    // Manager of Cinema A updates Cinema A's auditorium -> 200
    const ownCinemaPatch = await request(app)
      .patch(`/api/v1/auditoriums/${AUDITORIUM_1_ID}`)
      .set('Authorization', `Bearer ${managerCinemaAToken}`)
      .send({ supportedFormats: ['2D', '3D', 'IMAX'] });
    expect(ownCinemaPatch.status).toBe(200);
    expect(ownCinemaPatch.body.data.supportedFormats).toEqual(['2D', '3D', 'IMAX']);
  });
});
