import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { UserRole } from '@cinema/shared-types';
import { verifyServiceJwt, type ServiceJwtClaims } from '@cinema/shared-utils';
import { z } from 'zod';
import { getDb } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../errors/AppError.js';

export interface RoleAssignment {
  role: UserRole;
  cinemaId: string | null;
}

export interface UserAuthContext {
  type: 'user';
  userId: string;
  email: string;
  roles: UserRole[];
  cinemaIds: string[];
  roleAssignments: RoleAssignment[];
  ownerRef: `user:${string}`;
}

export interface GuestAuthContext {
  type: 'guest';
  guestTokenHash: string;
  ownerRef: `guest:${string}`;
}

export type AuthContext = UserAuthContext | GuestAuthContext;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthContext;
      serviceClaims?: ServiceJwtClaims;
    }
  }
}

const VALID_ROLES = new Set<UserRole>(['customer', 'staff', 'manager', 'admin']);
const UUID_SCHEMA = z.string().uuid();
const BASE64URL_REGEX = /^[A-Za-z0-9_-]+$/;
const GUEST_SESSION_REGEX = /^[!-~]{8,256}$/;

function isUserRole(value: string): value is UserRole {
  return VALID_ROLES.has(value as UserRole);
}

function decodeBase64UrlToBuffer(segment: string): Buffer {
  if (!BASE64URL_REGEX.test(segment)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Malformed JWT encoding.');
  }
  let base64 = segment.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64');
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> {
  try {
    const raw = decodeBase64UrlToBuffer(segment).toString('utf8');
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new AppError(401, 'UNAUTHORIZED', 'Invalid JWT JSON object.');
    }
    return parsed as Record<string, unknown>;
  } catch (err) {
    if (err instanceof AppError) {
      throw err;
    }
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid JWT encoding.');
  }
}

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader === undefined) {
    return null;
  }
  if (!authHeader.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Malformed Authorization header.');
  }
  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Bearer token is empty.');
  }
  return token;
}

function verifyAudience(audClaim: unknown, expectedAudience: string): boolean {
  if (typeof audClaim === 'string') {
    return audClaim === expectedAudience;
  }
  if (Array.isArray(audClaim)) {
    return audClaim.some((item) => typeof item === 'string' && item === expectedAudience);
  }
  return false;
}

export async function verifyUserAccessToken(token: string): Promise<UserAuthContext> {
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 32) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication secret is not configured.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new AppError(401, 'UNAUTHORIZED', 'Malformed JWT token.');
  }

  const [encodedHeader, encodedPayload, encodedSignature] = parts as [string, string, string];
  if (!encodedHeader || !encodedPayload || !encodedSignature) {
    throw new AppError(401, 'UNAUTHORIZED', 'Malformed JWT token.');
  }

  const header = decodeBase64UrlJson(encodedHeader);
  if (header['alg'] !== 'HS256') {
    throw new AppError(401, 'UNAUTHORIZED', 'Unsupported JWT algorithm.');
  }

  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const expectedSig = createHmac('sha256', env.JWT_SECRET).update(signingInput).digest();
  const actualSig = decodeBase64UrlToBuffer(encodedSignature);

  if (expectedSig.length !== actualSig.length || !timingSafeEqual(expectedSig, actualSig)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid JWT signature.');
  }

  const payload = decodeBase64UrlJson(encodedPayload);

  if (payload['iss'] !== env.JWT_ISSUER) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid JWT issuer.');
  }

  if (!verifyAudience(payload['aud'], env.JWT_AUDIENCE)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid JWT audience.');
  }

  const now = Math.floor(Date.now() / 1000);
  const exp = payload['exp'];
  if (typeof exp !== 'number' || !Number.isFinite(exp)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Missing or invalid JWT expiration.');
  }
  if (exp <= now) {
    throw new AppError(401, 'UNAUTHORIZED', 'JWT token expired.');
  }

  const nbf = payload['nbf'];
  if (nbf !== undefined) {
    if (typeof nbf !== 'number' || !Number.isFinite(nbf) || nbf > now) {
      throw new AppError(401, 'UNAUTHORIZED', 'JWT token is not yet valid.');
    }
  }

  if (payload['type'] === 'refresh' || payload['tokenType'] === 'refresh') {
    throw new AppError(401, 'UNAUTHORIZED', 'Refresh tokens cannot authenticate API requests.');
  }

  const subResult = UUID_SCHEMA.safeParse(payload['sub']);
  if (!subResult.success) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid JWT subject.');
  }
  const userId = subResult.data;

  const db = getDb();
  const userRow = await db('core.users as u')
    .leftJoin('core.roles as r', 'u.role_id', 'r.id')
    .select<{
      id: string;
      email: string;
      status: string;
      primaryRoleCode: string | null;
      primaryCinemaId: string | null;
    }>(
      'u.id as id',
      'u.email as email',
      'u.status as status',
      'r.code as primaryRoleCode',
      'u.cinema_id as primaryCinemaId',
    )
    .where('u.id', userId)
    .first();

  if (!userRow || userRow.status !== 'active') {
    throw new AppError(401, 'UNAUTHORIZED', 'User account is missing or inactive.');
  }

  const userRoleRows = await db('core.user_roles as ur')
    .innerJoin('core.roles as r', 'ur.role_id', 'r.id')
    .select<{ roleCode: string; cinemaId: string | null }[]>(
      'r.code as roleCode',
      'ur.cinema_id as cinemaId',
    )
    .where('ur.user_id', userRow.id);

  const assignmentMap = new Map<string, RoleAssignment>();
  const addAssignment = (roleCode: string | null, cinemaId: string | null): void => {
    if (!roleCode || !isUserRole(roleCode)) {
      return;
    }
    const normalizedCinemaId = roleCode === 'admin' || roleCode === 'customer' ? null : cinemaId;
    const key = `${roleCode}:${normalizedCinemaId ?? ''}`;
    if (!assignmentMap.has(key)) {
      assignmentMap.set(key, { role: roleCode, cinemaId: normalizedCinemaId });
    }
  };

  addAssignment(userRow.primaryRoleCode, userRow.primaryCinemaId);
  for (const row of userRoleRows) {
    addAssignment(row.roleCode, row.cinemaId);
  }

  const roleAssignments = [...assignmentMap.values()];
  const roles = [...new Set(roleAssignments.map((a) => a.role))];
  const cinemaIds = [
    ...new Set(
      roleAssignments
        .map((a) => a.cinemaId)
        .filter((id): id is string => typeof id === 'string' && id.length > 0),
    ),
  ];

  return {
    type: 'user',
    userId: userRow.id,
    email: userRow.email,
    roles,
    cinemaIds,
    roleAssignments,
    ownerRef: `user:${userRow.id}`,
  };
}

function parseGuestSession(req: Request): GuestAuthContext | null {
  const rawHeader = req.headers['x-guest-session'];
  if (rawHeader === undefined) {
    return null;
  }
  const token = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (typeof token !== 'string' || !GUEST_SESSION_REGEX.test(token)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid X-Guest-Session header.');
  }
  const guestTokenHash = createHash('sha256').update(token).digest('hex');
  return {
    type: 'guest',
    guestTokenHash,
    ownerRef: `guest:${guestTokenHash}`,
  };
}

export function toAuthenticatedUser(auth: UserAuthContext) {
  return {
    id: auth.userId,
    email: auth.email,
    ...(auth.roles[0] ? { role: auth.roles[0] } : {}),
    roles: auth.roles,
    cinemaId: auth.cinemaIds[0] ?? null,
  };
}

export async function requireAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required.');
    }
    const userAuth = await verifyUserAccessToken(token);
    req.auth = userAuth;
    req.user = toAuthenticatedUser(userAuth);
    next();
  } catch (err) {
    next(err);
  }
}

export async function optionalAuth(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (token !== null) {
      const userAuth = await verifyUserAccessToken(token);
      req.auth = userAuth;
      req.user = toAuthenticatedUser(userAuth);
      next();
      return;
    }

    const guest = parseGuestSession(req);
    req.auth = guest ?? undefined;
    next();
  } catch (err) {
    next(err);
  }
}

export async function requireActorOrGuest(
  req: Request,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractBearerToken(req);
    if (token !== null) {
      const userAuth = await verifyUserAccessToken(token);
      req.auth = userAuth;
      req.user = toAuthenticatedUser(userAuth);
      next();
      return;
    }

    const guest = parseGuestSession(req);
    if (!guest) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication or guest session is required.');
    }
    req.auth = guest;
    next();
  } catch (err) {
    next(err);
  }
}

function extractTargetCinemaId(req: Request): string | null {
  const paramCinemaId = req.params?.['cinemaId'];
  if (paramCinemaId !== undefined && typeof paramCinemaId !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid cinemaId parameter.');
  }

  let bodyCinemaId: unknown;
  if (
    typeof req.body === 'object' &&
    req.body !== null &&
    !Array.isArray(req.body) &&
    'cinemaId' in req.body
  ) {
    bodyCinemaId = (req.body as Record<string, unknown>)['cinemaId'];
    if (bodyCinemaId !== undefined && bodyCinemaId !== null && typeof bodyCinemaId !== 'string') {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid cinemaId parameter.');
    }
  }

  const queryCinemaId = req.query?.['cinemaId'];
  if (queryCinemaId !== undefined && typeof queryCinemaId !== 'string') {
    throw new AppError(400, 'VALIDATION_ERROR', 'Invalid cinemaId query parameter.');
  }

  if (typeof paramCinemaId === 'string' && paramCinemaId.trim().length > 0) {
    return paramCinemaId.trim();
  }

  if (typeof bodyCinemaId === 'string' && bodyCinemaId.trim().length > 0) {
    return bodyCinemaId.trim();
  }

  if (typeof queryCinemaId === 'string' && queryCinemaId.trim().length > 0) {
    return queryCinemaId.trim();
  }

  return null;
}

export function requireRolePermissions(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const auth = req.auth;
    if (!auth || auth.type !== 'user') {
      next(new AppError(401, 'UNAUTHORIZED', 'Authenticated user required.'));
      return;
    }

    if (allowedRoles.length === 0) {
      next(new AppError(403, 'FORBIDDEN', 'No roles permitted for this route.'));
      return;
    }

    const matchedRoles = allowedRoles.filter((role) => auth.roles.includes(role));
    if (matchedRoles.length === 0) {
      next(new AppError(403, 'FORBIDDEN', 'Insufficient role permissions.'));
      return;
    }

    next();
  };
}

export function requireRoles(...allowedRoles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const auth = req.auth;
    if (!auth || auth.type !== 'user') {
      next(new AppError(401, 'UNAUTHORIZED', 'Authenticated user required.'));
      return;
    }

    if (allowedRoles.length === 0) {
      next(new AppError(403, 'FORBIDDEN', 'No roles permitted for this route.'));
      return;
    }

    const matchedRoles = allowedRoles.filter((role) => auth.roles.includes(role));
    if (matchedRoles.length === 0) {
      next(new AppError(403, 'FORBIDDEN', 'Insufficient role permissions.'));
      return;
    }

    if (allowedRoles.includes('admin') && auth.roles.includes('admin')) {
      next();
      return;
    }

    let targetCinemaId: string | null;
    try {
      targetCinemaId = extractTargetCinemaId(req);
    } catch (err) {
      next(err);
      return;
    }

    if (targetCinemaId !== null) {
      const normalizedTargetCinemaId = targetCinemaId.toLowerCase();
      const hasScopedAccess = auth.roleAssignments.some(
        (assignment) =>
          allowedRoles.includes(assignment.role) &&
          assignment.cinemaId?.toLowerCase() === normalizedTargetCinemaId,
      );
      if (!hasScopedAccess) {
        next(new AppError(403, 'FORBIDDEN', 'User is not authorized for the target cinema.'));
        return;
      }
    }

    next();
  };
}

export function assertCinemaScope(
  auth: AuthContext | undefined,
  cinemaId: string,
  allowedRoles?: readonly UserRole[],
): void {
  if (!auth || auth.type !== 'user') {
    throw new AppError(401, 'UNAUTHORIZED', 'Authenticated user required.');
  }
  if (allowedRoles !== undefined && allowedRoles.length === 0) {
    throw new AppError(403, 'FORBIDDEN', 'No roles permitted for this cinema scope.');
  }

  const permittedRoles: readonly UserRole[] = allowedRoles ?? ['staff', 'manager', 'admin'];
  if (permittedRoles.includes('admin') && auth.roles.includes('admin')) {
    return;
  }

  const normalizedCinemaId = cinemaId.toLowerCase();
  const hasScope = auth.roleAssignments.some(
    (assignment) =>
      (assignment.role === 'staff' || assignment.role === 'manager') &&
      permittedRoles.includes(assignment.role) &&
      assignment.cinemaId?.toLowerCase() === normalizedCinemaId,
  );
  if (!hasScope) {
    throw new AppError(403, 'FORBIDDEN', 'User is not authorized for this cinema.');
  }
}

export function requireServiceAuth(requiredScope?: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    let token: string | null;
    try {
      token = extractBearerToken(req);
    } catch (err) {
      next(err);
      return;
    }

    if (!token) {
      next(new AppError(401, 'UNAUTHORIZED', 'Missing or malformed Authorization header.'));
      return;
    }

    try {
      const claims = verifyServiceJwt({
        token,
        secret: env.SERVICE_JWT_SECRET,
        expectedIssuer: env.SERVICE_JWT_ISSUER,
        expectedAudience: 'core-service',
        ...(requiredScope ? { requiredScope } : {}),
      });
      req.serviceClaims = claims;
      next();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Invalid service token';
      if (message.includes('Missing required scope')) {
        next(new AppError(403, 'FORBIDDEN', message));
        return;
      }
      next(new AppError(401, 'UNAUTHORIZED', message));
    }
  };
}
