import { randomInt } from 'node:crypto';
import { getDb } from '../../config/database.js';
import { env } from '../../config/env.js';
import { AppError } from '../../common/errors/AppError.js';
import { logger } from '../../common/utils/logger.js';
import {
  comparePassword,
  generateRandomToken,
  hashVerificationCode,
  hashPassword,
  hashToken,
} from '../../common/utils/hash.util.js';
import { signAccessToken, signServiceToken } from '../../common/utils/jwt.util.js';
import type { LoginInput, RegisterInput } from './auth.validator.js';

const REFRESH_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const EMAIL_VERIFICATION_TTL_MS = 15 * 60 * 1000;

interface PublicUser {
  id: string;
  email: string;
  role: string;
}

function getUserRole(db: ReturnType<typeof getDb>, userId: string) {
  return db('user_roles')
    .join('roles', 'user_roles.role_id', 'roles.id')
    .where('user_roles.user_id', userId)
    .select('roles.code')
    .first();
}

function isEmailUniqueViolation(error: unknown): boolean {
  if (
    typeof error !== 'object' ||
    error === null ||
    !('code' in error) ||
    !('constraint' in error)
  ) {
    return false;
  }

  return (
    error.code === '23505' &&
    (error.constraint === 'uq_users_email' || error.constraint === 'uq_users_email_lower')
  );
}

export async function registerUser(data: RegisterInput): Promise<{ id: string; email: string }> {
  const db = getDb();
  const email = data.email.trim().toLowerCase();
  const passwordHash = await hashPassword(data.password);
  const verificationCode = randomInt(0, 1_000_000).toString().padStart(6, '0');
  const now = new Date();

  let user: { id: string; email: string };
  try {
    user = await db.transaction(async (trx) => {
      const existingUser = await trx('users').whereRaw('LOWER(email) = ?', [email]).first();
      if (existingUser) {
        throw new AppError(409, 'EMAIL_EXISTS', 'Email đã được sử dụng');
      }

      const role = await trx('roles').where({ code: 'customer' }).first();
      if (!role) {
        throw new AppError(500, 'DEFAULT_ROLE_MISSING', 'Không tìm thấy role customer');
      }

      const [newUser] = await trx('users')
        .insert({
          email,
          password_hash: passwordHash,
          full_name: data.fullName,
          status: 'pending',
          is_verified: false,
        })
        .returning(['id', 'email']);

      if (!newUser) {
        throw new AppError(500, 'USER_CREATION_FAILED', 'Không thể tạo tài khoản');
      }

      await trx('user_roles').insert({ user_id: newUser.id, role_id: role.id });
      await trx('email_verifications').insert({
        user_id: newUser.id,
        token_hash: hashVerificationCode(verificationCode, env.JWT_SECRET),
        expires_at: new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
      });

      return newUser as { id: string; email: string };
    });
  } catch (error) {
    if (isEmailUniqueViolation(error)) {
      throw new AppError(409, 'EMAIL_EXISTS', 'Email đã được sử dụng');
    }
    throw error;
  }

  try {
    const serviceJwt = signServiceToken('notifications:send');
    const response = await fetch(`${env.NOTIFICATION_SERVICE_URL}/internal/notifications/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${serviceJwt}`,
      },
      body: JSON.stringify({
        templateCode: 'email_verification',
        recipientEmail: email,
        payload: { name: data.fullName, verificationCode },
        idempotencyKey: `verify_${user.id}`,
      }),
      signal: AbortSignal.timeout(5_000),
    });

    if (!response.ok) {
      logger.warn('Notification Service rejected verification email', {
        status: response.status,
        userId: user.id,
      });
    }
  } catch (error) {
    logger.warn('Failed to send verification email', {
      userId: user.id,
      error: error instanceof Error ? error.message : String(error),
    });
  }

  return user;
}

export async function verifyEmail(verificationCode: string): Promise<void> {
  const db = getDb();
  const tokenHash = hashVerificationCode(verificationCode, env.JWT_SECRET);
  const now = new Date();

  await db.transaction(async (trx) => {
    const verification = await trx('email_verifications')
      .where({ token_hash: tokenHash })
      .forUpdate()
      .first();

    if (
      !verification ||
      verification.is_used ||
      new Date(verification.expires_at).getTime() <= now.getTime()
    ) {
      throw new AppError(
        400,
        'INVALID_VERIFICATION_TOKEN',
        'Token xác thực không hợp lệ hoặc đã hết hạn',
      );
    }

    await trx('email_verifications')
      .where({ id: verification.id, is_used: false })
      .update({ is_used: true, consumed_at: now });
    await trx('users')
      .where({ id: verification.user_id, status: 'pending' })
      .update({ status: 'active', is_verified: true, verified_at: now, updated_at: now });
  });
}

export async function loginUser(data: LoginInput): Promise<{
  accessToken: string;
  rawRefreshToken: string;
  user: PublicUser;
}> {
  const db = getDb();
  const user = await db('users')
    .whereRaw('LOWER(email) = ?', [data.email.trim().toLowerCase()])
    .first();

  if (!user || !(await comparePassword(data.password, user.password_hash))) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Sai email hoặc mật khẩu');
  }
  if (user.status !== 'active' || !user.is_verified) {
    throw new AppError(403, 'ACCOUNT_INACTIVE', 'Tài khoản chưa xác thực email');
  }

  const role = await getUserRole(db, user.id);
  if (!role) {
    throw new AppError(500, 'USER_ROLE_MISSING', 'Tài khoản chưa được gán role');
  }

  const rawRefreshToken = generateRandomToken();
  const accessToken = signAccessToken({
    userId: user.id,
    role: role.code,
    cinemaId: user.cinema_id ?? null,
    email: user.email,
  });
  await db('refresh_sessions').insert({
    user_id: user.id,
    token_hash: hashToken(rawRefreshToken),
    expires_at: new Date(Date.now() + REFRESH_SESSION_TTL_MS),
  });

  return {
    accessToken,
    rawRefreshToken,
    user: { id: user.id, email: user.email, role: role.code },
  };
}

type RefreshResult =
  | { kind: 'rotated'; accessToken: string; rawRefreshToken: string }
  | { kind: 'reuse' }
  | { kind: 'inactive' };

export async function refreshSession(rawRefreshToken: string): Promise<{
  accessToken: string;
  rawRefreshToken: string;
}> {
  const db = getDb();
  const tokenHash = hashToken(rawRefreshToken);
  const now = new Date();

  const result = await db.transaction<RefreshResult>(async (trx) => {
    const sessionHint = await trx('refresh_sessions').where({ token_hash: tokenHash }).first();
    if (!sessionHint) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Phiên làm việc không tồn tại');
    }

    await trx('users').where({ id: sessionHint.user_id }).forUpdate().first();

    const session = await trx('refresh_sessions')
      .where({ token_hash: tokenHash })
      .forUpdate()
      .first();

    if (!session) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Phiên làm việc không tồn tại');
    }

    if (session.is_revoked) {
      const familySessionIds = new Set<string>([session.id]);
      let parentIds = [session.id];

      while (parentIds.length > 0) {
        const descendants = await trx('refresh_sessions')
          .whereIn('rotated_from', parentIds)
          .select('id');
        const childIds: string[] = [];

        for (const descendant of descendants) {
          const childId = String(descendant.id);
          if (!familySessionIds.has(childId)) {
            familySessionIds.add(childId);
            childIds.push(childId);
          }
        }

        parentIds = childIds;
      }

      await trx('refresh_sessions')
        .whereIn('id', [...familySessionIds])
        .where({ is_revoked: false })
        .update({ is_revoked: true, revoked_at: now, updated_at: now });
      return { kind: 'reuse' };
    }

    if (new Date(session.expires_at).getTime() <= now.getTime()) {
      throw new AppError(401, 'REFRESH_EXPIRED', 'Phiên làm việc đã hết hạn');
    }

    const user = await trx('users').where({ id: session.user_id }).first();
    if (!user || user.status !== 'active' || !user.is_verified) {
      await trx('refresh_sessions')
        .where({ id: session.id, is_revoked: false })
        .update({ is_revoked: true, revoked_at: now, updated_at: now });
      return { kind: 'inactive' };
    }

    const role = await trx('user_roles')
      .join('roles', 'user_roles.role_id', 'roles.id')
      .where('user_roles.user_id', user.id)
      .select('roles.code')
      .first();

    if (!role) {
      throw new AppError(500, 'USER_ROLE_MISSING', 'Tài khoản chưa được gán role');
    }

    await trx('refresh_sessions')
      .where({ id: session.id, is_revoked: false })
      .update({ is_revoked: true, revoked_at: now, updated_at: now });

    const nextRawRefreshToken = generateRandomToken();
    await trx('refresh_sessions').insert({
      user_id: user.id,
      token_hash: hashToken(nextRawRefreshToken),
      expires_at: new Date(now.getTime() + REFRESH_SESSION_TTL_MS),
      rotated_from: session.id,
    });

    return {
      kind: 'rotated',
      accessToken: signAccessToken({
        userId: user.id,
        role: role.code,
        cinemaId: user.cinema_id ?? null,
        email: user.email,
      }),
      rawRefreshToken: nextRawRefreshToken,
    };
  });

  if (result.kind === 'reuse') {
    throw new AppError(
      401,
      'TOKEN_REUSE_DETECTED',
      'Phát hiện lạm dụng token. Vui lòng đăng nhập lại.',
    );
  }
  if (result.kind === 'inactive') {
    throw new AppError(403, 'ACCOUNT_INACTIVE', 'Tài khoản chưa xác thực email');
  }

  return { accessToken: result.accessToken, rawRefreshToken: result.rawRefreshToken };
}

export async function revokeRefreshSession(rawRefreshToken: string): Promise<void> {
  const now = new Date();
  await getDb()('refresh_sessions')
    .where({ token_hash: hashToken(rawRefreshToken), is_revoked: false })
    .update({ is_revoked: true, revoked_at: now, updated_at: now });
}
