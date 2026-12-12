export interface BookingReturnContext {
  movieId: string;
  showtimeId: string;
  seatIds: string[];
}

export interface SafeAuthNavigationState {
  returnTo: '/booking/seats';
  bookingContext?: BookingReturnContext;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
}

export function getSafeAuthNavigationState(value: unknown): SafeAuthNavigationState | null {
  if (!isRecord(value) || value.returnTo !== '/booking/seats') {
    return null;
  }

  const context = value.bookingContext;
  if (!isRecord(context)) {
    return { returnTo: '/booking/seats' };
  }

  const seatIds = context.seatIds;
  if (
    !isId(context.movieId) ||
    !isId(context.showtimeId) ||
    !Array.isArray(seatIds) ||
    seatIds.length > 8 ||
    !seatIds.every(isId)
  ) {
    return { returnTo: '/booking/seats' };
  }

  return {
    returnTo: '/booking/seats',
    bookingContext: {
      movieId: context.movieId,
      showtimeId: context.showtimeId,
      seatIds: [...new Set(seatIds)],
    },
  };
}

export function getSafeAuthDestination(value: unknown): {
  pathname: string;
  state?: { bookingContext?: BookingReturnContext; refreshAvailability: true };
} {
  const safeState = getSafeAuthNavigationState(value);
  if (safeState) {
    return {
      pathname: safeState.returnTo,
      state: {
        ...(safeState.bookingContext ? { bookingContext: safeState.bookingContext } : {}),
        refreshAvailability: true,
      },
    };
  }

  if (
    isRecord(value) &&
    typeof value.returnTo === 'string' &&
    /^\/(booking\/(checkout|payment\/[a-zA-Z0-9_-]+)|my-tickets(\/[a-zA-Z0-9_-]+)?)(\?[a-zA-Z0-9_=&%-]*)?$/.test(
      value.returnTo,
    )
  ) {
    return { pathname: value.returnTo };
  }

  return { pathname: '/' };
}

export function getAuthRedirectState(value: unknown): SafeAuthNavigationState | undefined {
  return getSafeAuthNavigationState(value) ?? undefined;
}
