import { apiFetch } from '@/lib/api/client';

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

export interface RevenueReportResponse {
  cinemaId: string;
  from: string;
  to: string;
  revenueVnd: number;
  currency: 'VND';
  byMovie: MovieReportBreakdown[];
}

export interface ReportSummaryResponse {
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

export interface StaffMemberItem {
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  status: 'active' | 'pending' | 'locked' | 'disabled';
  role: 'staff' | 'manager';
  cinemaId: string | null;
  cinemaName: string | null;
  createdAt: string;
}

export async function fetchRevenueReport(params: {
  cinemaId: string;
  from: string;
  to: string;
}): Promise<RevenueReportResponse> {
  const qs = new URLSearchParams(params).toString();
  const res = await apiFetch<RevenueReportResponse>(`/reports/revenue?${qs}`);
  return res.data;
}

export async function fetchOccupancyReport(params: {
  cinemaId: string;
  from: string;
  to: string;
}): Promise<ReportSummaryResponse> {
  const qs = new URLSearchParams(params).toString();
  const res = await apiFetch<ReportSummaryResponse>(`/reports/occupancy?${qs}`);
  return res.data;
}

export async function fetchCinemaStaff(cinemaId?: string): Promise<StaffMemberItem[]> {
  const qs = cinemaId ? `?cinemaId=${encodeURIComponent(cinemaId)}` : '';
  const res = await apiFetch<StaffMemberItem[]>(`/users/staff${qs}`);
  return Array.isArray(res.data) ? res.data : [];
}

export async function updateStaffStatus(
  userId: string,
  status: 'active' | 'disabled' | 'locked',
): Promise<{ id: string; status: string }> {
  const res = await apiFetch<{ id: string; status: string }>(
    `/users/staff/${encodeURIComponent(userId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    },
  );
  return res.data;
}
