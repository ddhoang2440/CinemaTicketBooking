export interface MovieReportBreakdown {
  movieId: string;
  movieTitle: string;
  ticketsSold: number;
  revenueVnd: number;
}

export interface ShowtimeOccupancyBreakdown {
  showtimeId: string;
  movieTitle: string;
  auditoriumName: string;
  startsAt: string;
  ticketsSold: number;
  capacity: number;
  occupancyRate: number;
  revenueVnd: number;
}

export interface RevenueReportResult {
  cinemaId: string;
  from: string;
  to: string;
  revenueVnd: number;
  currency: 'VND';
  byMovie: MovieReportBreakdown[];
}

export interface ReportSummaryResult {
  cinemaId: string;
  from: string;
  to: string;
  totalTickets: number;
  totalVnd: number;
  occupancyRate: number;
  totalCapacity: number;
  byMovie: MovieReportBreakdown[];
  byShowtime: ShowtimeOccupancyBreakdown[];
}

export interface ManagerActor {
  userId: string;
  roles: string[];
  cinemaId?: string | null;
}
