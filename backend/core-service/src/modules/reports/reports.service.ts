import type { Knex } from 'knex';
import { AppError } from '../../common/errors/AppError.js';
import { getDb } from '../../config/database.js';
import { type ReportsRepository, reportsRepository } from './reports.repository.js';
import type { ReportQueryInput } from './reports.schemas.js';
import type {
  ManagerActor,
  ReportSummaryResult,
  RevenueReportResult,
} from './reports.types.js';

export class ReportsService {
  constructor(
    private readonly repo: ReportsRepository = reportsRepository,
    private readonly dbProvider: () => Knex = getDb,
  ) {}

  private assertCinemaScope(actor: ManagerActor, cinemaId: string): void {
    if (actor.roles.includes('admin')) {
      return;
    }
    if (!actor.cinemaId || actor.cinemaId !== cinemaId) {
      throw new AppError(
        403,
        'FORBIDDEN',
        'You are not authorized to view reports for this cinema.',
      );
    }
  }

  private toDateRangeIso(from: string, to: string): { fromIso: string; toIso: string } {
    return {
      fromIso: `${from}T00:00:00+07:00`,
      toIso: `${to}T23:59:59.999+07:00`,
    };
  }

  async getRevenueReport(
    query: ReportQueryInput,
    actor: ManagerActor,
  ): Promise<RevenueReportResult> {
    this.assertCinemaScope(actor, query.cinemaId);
    const db = this.dbProvider();

    const exists = await this.repo.cinemaExists(db, query.cinemaId);
    if (!exists) {
      throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found.');
    }

    const { fromIso, toIso } = this.toDateRangeIso(query.from, query.to);
    const { totalRevenueVnd, byMovie } = await this.repo.getRevenueAndTicketsByMovie(db, {
      cinemaId: query.cinemaId,
      fromIso,
      toIso,
    });

    return {
      cinemaId: query.cinemaId,
      from: query.from,
      to: query.to,
      revenueVnd: totalRevenueVnd,
      currency: 'VND',
      byMovie,
    };
  }

  async getSummaryReport(
    query: ReportQueryInput,
    actor: ManagerActor,
  ): Promise<ReportSummaryResult> {
    this.assertCinemaScope(actor, query.cinemaId);
    const db = this.dbProvider();

    const exists = await this.repo.cinemaExists(db, query.cinemaId);
    if (!exists) {
      throw new AppError(404, 'CINEMA_NOT_FOUND', 'Cinema not found.');
    }

    const { fromIso, toIso } = this.toDateRangeIso(query.from, query.to);
    const [movieStats, occupancyStats] = await Promise.all([
      this.repo.getRevenueAndTicketsByMovie(db, {
        cinemaId: query.cinemaId,
        fromIso,
        toIso,
      }),
      this.repo.getOccupancyByShowtime(db, {
        cinemaId: query.cinemaId,
        fromIso,
        toIso,
      }),
    ]);

    const occupancyRate =
      occupancyStats.totalCapacity > 0
        ? Math.min(1, Number((occupancyStats.totalTickets / occupancyStats.totalCapacity).toFixed(4)))
        : 0;

    return {
      cinemaId: query.cinemaId,
      from: query.from,
      to: query.to,
      totalTickets: occupancyStats.totalTickets,
      totalVnd: occupancyStats.totalRevenueVnd,
      occupancyRate,
      totalCapacity: occupancyStats.totalCapacity,
      byMovie: movieStats.byMovie,
      byShowtime: occupancyStats.byShowtime,
    };
  }
}

export const reportsService = new ReportsService();
