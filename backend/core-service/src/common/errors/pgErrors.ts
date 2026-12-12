import { AppError } from './AppError.js';

export interface PgErrorShape {
  code: string;
  constraint?: string;
}

const PG_SQLSTATE_REGEX = /^[0-9A-Z]{5}$/;
const MAX_CAUSE_DEPTH = 5;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Safely traverses error cause chains (.cause, .originalError, .parent) via bounded BFS with cycle
 * protection to extract PostgreSQL SQLSTATE codes and constraint names without exposing raw SQL/secrets.
 */
export function extractPgError(err: unknown): PgErrorShape | null {
  const visited = new Set<unknown>();
  const queue: Array<{ node: unknown; depth: number }> = [{ node: err, depth: 0 }];
  let head = 0;

  while (head < queue.length) {
    const entry = queue[head];
    head += 1;
    if (!entry) {
      continue;
    }

    const { node, depth } = entry;
    if (depth > MAX_CAUSE_DEPTH || !isRecord(node) || visited.has(node)) {
      continue;
    }
    visited.add(node);

    const code = node['code'];
    if (typeof code === 'string' && PG_SQLSTATE_REGEX.test(code)) {
      const constraint = node['constraint'];
      return {
        code,
        ...(typeof constraint === 'string' && constraint.length > 0 ? { constraint } : {}),
      };
    }

    if (depth < MAX_CAUSE_DEPTH) {
      const nextNodes = [node['cause'], node['originalError'], node['parent']];
      for (const child of nextNodes) {
        if (isRecord(child) && !visited.has(child)) {
          queue.push({ node: child, depth: depth + 1 });
        }
      }
    }
  }

  return null;
}

export function isPgErrorCode(err: unknown, code: string): boolean {
  const pgErr = extractPgError(err);
  return pgErr !== null && pgErr.code === code;
}

export function isTransientPgError(err: unknown): boolean {
  const pgErr = extractPgError(err);
  return pgErr !== null && (pgErr.code === '40001' || pgErr.code === '40P01');
}

/**
 * Maps known PostgreSQL SQLSTATE errors to standardized AppError instances with static,
 * non-leaky error messages (never leaking raw SQL, table/schema details, or secrets).
 */
export function mapPgError(err: unknown): AppError | null {
  if (err instanceof AppError) {
    return err;
  }

  const pgErr = extractPgError(err);
  if (!pgErr) {
    return null;
  }

  switch (pgErr.code) {
    case '23P01': {
      if (pgErr.constraint === 'showtime_no_room_overlap') {
        return new AppError(
          409,
          'SHOWTIME_OVERLAP',
          'Showtime overlaps an existing showtime or required 15-minute turnaround buffer.',
        );
      }
      return new AppError(
        409,
        'EXCLUSION_CONFLICT',
        'Request conflicts with an existing schedule or exclusivity rule.',
      );
    }

    case '23505': {
      switch (pgErr.constraint) {
        case 'uq_seat_hold_active':
          return new AppError(
            409,
            'SEAT_UNAVAILABLE',
            'One or more selected seats are currently held.',
          );
        case 'uq_seat_allocation_active':
          return new AppError(
            409,
            'SEAT_UNAVAILABLE',
            'One or more selected seats have already been sold.',
          );
        case 'uq_hold_idempotency':
          return new AppError(
            409,
            'IDEMPOTENCY_CONFLICT',
            'A request with this idempotency key conflicts with an existing hold.',
          );
        case 'uq_ticket_prices_showtime_seat_type':
          return new AppError(
            409,
            'PRICE_ALREADY_EXISTS',
            'Ticket price already exists for this showtime and seat type.',
          );
        case 'uq_users_email':
        case 'uq_users_email_lower':
          return new AppError(
            409,
            'EMAIL_ALREADY_EXISTS',
            'An account with this email already exists.',
          );
        case 'uq_bookings_hold_group_active':
        case 'uq_bookings_hold_group_idempotency':
        case 'uq_bookings_code':
          return new AppError(
            409,
            'BOOKING_CONFLICT',
            'Booking conflicts with an existing record.',
          );
        case 'uq_ticket_checkins_ticket_id':
          return new AppError(
            409,
            'ALREADY_CHECKED_IN',
            'This ticket has already been checked in.',
          );
        default:
          return new AppError(409, 'CONFLICT', 'A conflicting record already exists.');
      }
    }

    case '23503':
      return new AppError(
        409,
        'REFERENCE_CONFLICT',
        'Referenced resource does not exist or is still in use.',
      );

    case '23514':
      return new AppError(
        422,
        'CHECK_CONSTRAINT_VIOLATION',
        'Request violates a domain validation constraint.',
      );

    case '40001':
      return new AppError(
        409,
        'SERIALIZATION_CONFLICT',
        'Concurrent update conflict detected. Please retry.',
      );

    case '40P01':
      return new AppError(
        409,
        'DEADLOCK_CONFLICT',
        'Concurrent lock conflict detected. Please retry.',
      );

    case '22P02':
      return new AppError(
        400,
        'INVALID_INPUT',
        'Request contains a malformed identifier or value.',
      );

    default:
      return null;
  }
}

export function throwMappedPgError(err: unknown): never {
  throw mapPgError(err) ?? err;
}
