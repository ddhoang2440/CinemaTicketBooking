import type { Knex } from 'knex';
import type {
  MovieReportBreakdown,
  ShowtimeOccupancyBreakdown,
} from './reports.types.js';

export class ReportsRepository {
  async cinemaExists(db: Knex, cinemaId: string): Promise<boolean> {
    const row = await db('core.cinemas').where({ id: cinemaId }).first('id');
    return row !== undefined;
  }

  async getRevenueAndTicketsByMovie(
    db: Knex,
    params: { cinemaId: string; fromIso: string; toIso: string },
  ): Promise<{ totalRevenueVnd: number; totalTickets: number; byMovie: MovieReportBreakdown[] }> {
    const bookingRows = await db('core.bookings as b')
      .join('core.seat_hold_groups as shg', 'shg.id', 'b.hold_group_id')
      .join('core.showtimes as s', 's.id', 'shg.showtime_id')
      .join('core.movies as m', 'm.id', 's.movie_id')
      .where('s.cinema_id', params.cinemaId)
      .where('b.status', 'confirmed')
      .where('s.starts_at', '>=', params.fromIso)
      .where('s.starts_at', '<=', params.toIso)
      .groupBy('m.id', 'm.title')
      .select(
        'm.id as movie_id',
        'm.title as movie_title',
        db.raw('COALESCE(SUM(b.total_vnd), 0)::bigint as revenue_vnd'),
      );

    const ticketRows = await db('core.tickets as t')
      .join('core.bookings as b', 'b.id', 't.booking_id')
      .join('core.showtimes as s', 's.id', 't.showtime_id')
      .where('s.cinema_id', params.cinemaId)
      .where('b.status', 'confirmed')
      .whereNot('t.status', 'cancelled')
      .where('s.starts_at', '>=', params.fromIso)
      .where('s.starts_at', '<=', params.toIso)
      .groupBy('s.movie_id')
      .select('s.movie_id', db.raw('COUNT(t.id)::int as tickets_sold'));

    const ticketMap = new Map<string, number>();
    for (const r of ticketRows) {
      ticketMap.set(String(r.movie_id), Number(r.tickets_sold));
    }

    let totalRevenueVnd = 0;
    let totalTickets = 0;

    const byMovie: MovieReportBreakdown[] = bookingRows.map((row) => {
      const movieId = String(row.movie_id);
      const revenueVnd = Number(row.revenue_vnd ?? 0);
      const ticketsSold = ticketMap.get(movieId) ?? 0;
      totalRevenueVnd += revenueVnd;
      totalTickets += ticketsSold;
      return {
        movieId,
        movieTitle: String(row.movie_title),
        ticketsSold,
        revenueVnd,
      };
    });

    return { totalRevenueVnd, totalTickets, byMovie };
  }

  async getOccupancyByShowtime(
    db: Knex,
    params: { cinemaId: string; fromIso: string; toIso: string },
  ): Promise<{
    totalTickets: number;
    totalCapacity: number;
    totalRevenueVnd: number;
    byShowtime: ShowtimeOccupancyBreakdown[];
  }> {
    const showtimes = await db('core.showtimes as s')
      .join('core.movies as m', 'm.id', 's.movie_id')
      .join('core.auditoriums as a', 'a.id', 's.auditorium_id')
      .where('s.cinema_id', params.cinemaId)
      .whereNot('s.state', 'cancelled')
      .where('s.starts_at', '>=', params.fromIso)
      .where('s.starts_at', '<=', params.toIso)
      .orderBy('s.starts_at', 'asc')
      .select(
        's.id as showtime_id',
        'm.title as movie_title',
        'a.id as auditorium_id',
        'a.name as auditorium_name',
        's.starts_at',
      );

    if (showtimes.length === 0) {
      return { totalTickets: 0, totalCapacity: 0, totalRevenueVnd: 0, byShowtime: [] };
    }

    const auditoriumIds = [...new Set(showtimes.map((s) => String(s.auditorium_id)))];
    const showtimeIds = showtimes.map((s) => String(s.showtime_id));

    const capacityRows = await db('core.seats')
      .whereIn('auditorium_id', auditoriumIds)
      .where('is_active', true)
      .groupBy('auditorium_id')
      .select('auditorium_id', db.raw('COUNT(id)::int as capacity'));

    const capacityMap = new Map<string, number>();
    for (const r of capacityRows) {
      capacityMap.set(String(r.auditorium_id), Number(r.capacity));
    }

    const ticketRows = await db('core.tickets as t')
      .join('core.bookings as b', 'b.id', 't.booking_id')
      .whereIn('t.showtime_id', showtimeIds)
      .where('b.status', 'confirmed')
      .whereNot('t.status', 'cancelled')
      .groupBy('t.showtime_id')
      .select('t.showtime_id', db.raw('COUNT(t.id)::int as tickets_sold'));

    const ticketMap = new Map<string, number>();
    for (const r of ticketRows) {
      ticketMap.set(String(r.showtime_id), Number(r.tickets_sold));
    }

    const revenueRows = await db('core.bookings as b')
      .join('core.seat_hold_groups as shg', 'shg.id', 'b.hold_group_id')
      .whereIn('shg.showtime_id', showtimeIds)
      .where('b.status', 'confirmed')
      .groupBy('shg.showtime_id')
      .select(
        'shg.showtime_id',
        db.raw('COALESCE(SUM(b.total_vnd), 0)::bigint as revenue_vnd'),
      );

    const revenueMap = new Map<string, number>();
    for (const r of revenueRows) {
      revenueMap.set(String(r.showtime_id), Number(r.revenue_vnd ?? 0));
    }

    let totalTickets = 0;
    let totalCapacity = 0;
    let totalRevenueVnd = 0;

    const byShowtime: ShowtimeOccupancyBreakdown[] = showtimes.map((s) => {
      const showtimeId = String(s.showtime_id);
      const auditoriumId = String(s.auditorium_id);
      const capacity = capacityMap.get(auditoriumId) ?? 0;
      const ticketsSold = ticketMap.get(showtimeId) ?? 0;
      const revenueVnd = revenueMap.get(showtimeId) ?? 0;
      const occupancyRate = capacity > 0 ? Math.min(1, Number((ticketsSold / capacity).toFixed(4))) : 0;

      totalTickets += ticketsSold;
      totalCapacity += capacity;
      totalRevenueVnd += revenueVnd;

      return {
        showtimeId,
        movieTitle: String(s.movie_title),
        auditoriumName: String(s.auditorium_name),
        startsAt: new Date(s.starts_at as string | Date).toISOString(),
        ticketsSold,
        capacity,
        occupancyRate,
        revenueVnd,
      };
    });

    return { totalTickets, totalCapacity, totalRevenueVnd, byShowtime };
  }
}

export const reportsRepository = new ReportsRepository();
