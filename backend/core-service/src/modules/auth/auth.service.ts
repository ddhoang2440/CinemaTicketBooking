import { randomInt, randomUUID } from 'node:crypto';
import { OAuth2Client } from 'google-auth-library';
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
const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;
const PASSWORD_RESET_INVALID_MESSAGE = 'Liên kết đặt lại mật khẩu không hợp lệ hoặc đã hết hạn';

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

function isGoogleSubUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    'constraint' in error &&
    error.code === '23505' &&
    error.constraint === 'uq_users_google_sub'
  );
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

async function sendAuthEmail(
  templateCode: 'email_verification' | 'password_reset',
  recipientEmail: string,
  payload: Record<string, string>,
  idempotencyKey: string,
  userId: string,
): Promise<void> {
  try {
    const serviceJwt = signServiceToken('notifications:send');
    const response = await fetch(`${env.NOTIFICATION_SERVICE_URL}/internal/notifications/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${serviceJwt}`,
      },
      body: JSON.stringify({ templateCode, recipientEmail, payload, idempotencyKey }),
      signal: AbortSignal.timeout(5_000),
    });

    if (!response.ok) {
      logger.warn('Notification Service rejected auth email', {
        status: response.status,
        userId,
        templateCode,
      });
    }
  } catch (error) {
    logger.warn('Failed to send auth email', {
      userId,
      templateCode,
      error: error instanceof Error ? error.message : String(error),
    });
  }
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

  await sendAuthEmail(
    'email_verification',
    email,
    { name: data.fullName, verificationCode },
    `verify_${user.id}_${randomUUID()}`,
    user.id,
  );

  return user;
}

export async function resendVerificationEmail(emailInput: string): Promise<void> {
  const email = emailInput.trim().toLowerCase();
  const now = new Date();
  const code = randomInt(0, 1_000_000).toString().padStart(6, '0');

  const user = await getDb().transaction(async (trx) => {
    const pendingUser = await trx('users')
      .whereRaw('LOWER(email) = ?', [email])
      .forUpdate()
      .first();
    if (!pendingUser || pendingUser.status !== 'pending' || pendingUser.is_verified) {
      return null;
    }

    await trx('email_verifications')
      .where({ user_id: pendingUser.id, is_used: false })
      .update({ is_used: true, consumed_at: now });
    await trx('email_verifications').insert({
      user_id: pendingUser.id,
      token_hash: hashVerificationCode(code, env.JWT_SECRET),
      expires_at: new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
    });

    return {
      id: pendingUser.id as string,
      email: pendingUser.email as string,
      fullName: pendingUser.full_name as string,
    };
  });

  if (user) {
    await sendAuthEmail(
      'email_verification',
      user.email,
      { name: user.fullName, verificationCode: code },
      `verify_${user.id}_${randomUUID()}`,
      user.id,
    );
  }
}

export async function requestPasswordReset(emailInput: string): Promise<void> {
  const email = emailInput.trim().toLowerCase();
  const rawToken = generateRandomToken();
  const now = new Date();

  const user = await getDb().transaction(async (trx) => {
    const account = await trx('users').whereRaw('LOWER(email) = ?', [email]).forUpdate().first();
    if (!account || account.status !== 'active' || !account.is_verified) {
      return null;
    }

    await trx('password_resets')
      .where({ user_id: account.id, is_used: false })
      .update({ is_used: true, consumed_at: now });
    await trx('password_resets').insert({
      user_id: account.id,
      token_hash: hashToken(rawToken),
      expires_at: new Date(now.getTime() + PASSWORD_RESET_TTL_MS),
    });

    return {
      id: account.id as string,
      email: account.email as string,
      fullName: account.full_name as string,
    };
  });

  if (user) {
    const resetUrl = new URL('/reset-password', env.WEB_ORIGIN);
    resetUrl.searchParams.set('token', rawToken);
    await sendAuthEmail(
      'password_reset',
      user.email,
      { name: user.fullName, resetUrl: resetUrl.toString() },
      `password_reset_${randomUUID()}`,
      user.id,
    );
  }
}

export async function resetPassword(token: string, password: string): Promise<void> {
  const db = getDb();
  const tokenHash = hashToken(token);
  const candidate = await db('password_resets').where({ token_hash: tokenHash }).first();
  if (!candidate || candidate.is_used || new Date(candidate.expires_at).getTime() <= Date.now()) {
    throw new AppError(400, 'INVALID_PASSWORD_RESET_TOKEN', PASSWORD_RESET_INVALID_MESSAGE);
  }

  const passwordHash = await hashPassword(password);
  const now = new Date();

  await db.transaction(async (trx) => {
    const user = await trx('users').where({ id: candidate.user_id }).forUpdate().first();
    const reset = await trx('password_resets')
      .where({ token_hash: tokenHash, user_id: candidate.user_id })
      .forUpdate()
      .first();

    if (!user || !reset || reset.is_used || new Date(reset.expires_at).getTime() <= now.getTime()) {
      throw new AppError(400, 'INVALID_PASSWORD_RESET_TOKEN', PASSWORD_RESET_INVALID_MESSAGE);
    }

    await trx('users')
      .where({ id: user.id })
      .update({ password_hash: passwordHash, updated_at: now });
    await trx('password_resets')
      .where({ user_id: user.id, is_used: false })
      .update({ is_used: true, consumed_at: now });
    await trx('refresh_sessions')
      .where({ user_id: user.id, is_revoked: false })
      .update({ is_revoked: true, revoked_at: now, updated_at: now });
  });
}

export async function verifyEmail(verificationCode: string): Promise<void> {
  const db = getDb();
  const tokenHash = hashVerificationCode(verificationCode, env.JWT_SECRET);
  const now = new Date();
  const candidate = await db('email_verifications').where({ token_hash: tokenHash }).first();

  if (!candidate) {
    throw new AppError(
      400,
      'INVALID_VERIFICATION_TOKEN',
      'Token xác thực không hợp lệ hoặc đã hết hạn',
    );
  }

  await db.transaction(async (trx) => {
    const user = await trx('users').where({ id: candidate.user_id }).forUpdate().first();
    const verification = await trx('email_verifications')
      .where({ id: candidate.id, user_id: candidate.user_id })
      .forUpdate()
      .first();
    if (
      !user ||
      !verification ||
      verification.is_used ||
      new Date(verification.expires_at).getTime() <= now.getTime() ||
      user.status !== 'pending' ||
      user.is_verified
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
      .where({ id: user.id, status: 'pending' })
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

  return createUserSession(db, user);
}

interface SessionUserRecord {
  id: string;
  email: string;
  cinema_id?: string | null;
}

async function createUserSession(
  db: ReturnType<typeof getDb>,
  user: SessionUserRecord,
): Promise<{ accessToken: string; rawRefreshToken: string; user: PublicUser }> {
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

export async function loginWithGoogle(
  idToken: string,
): Promise<{ accessToken: string; rawRefreshToken: string; user: PublicUser }> {
  if (!env.GOOGLE_CLIENT_ID) {
    throw new AppError(503, 'GOOGLE_LOGIN_UNAVAILABLE', 'Đăng nhập Google chưa được cấu hình');
  }

  const googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID);
  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: env.GOOGLE_CLIENT_ID,
    });
    payload = ticket.getPayload();
  } catch {
    throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Google ID token không hợp lệ hoặc đã hết hạn');
  }

  if (
    !payload ||
    typeof payload.sub !== 'string' ||
    payload.sub.length === 0 ||
    typeof payload.email !== 'string' ||
    payload.email_verified !== true
  ) {
    throw new AppError(401, 'INVALID_GOOGLE_TOKEN', 'Google ID token không hợp lệ hoặc đã hết hạn');
  }

  const identity = {
    googleSub: payload.sub,
    email: payload.email.trim().toLowerCase(),
    fullName: (payload.name?.trim() || payload.email.split('@')[0] || payload.email).slice(0, 100),
  };
  const db = getDb();

  let user: SessionUserRecord;
  try {
    user = await db.transaction(async (trx) => {
      const linkedUser = await trx('users')
        .where({ google_sub: identity.googleSub })
        .forUpdate()
        .first();
      if (linkedUser) {
        if (linkedUser.status !== 'active' || !linkedUser.is_verified) {
          throw new AppError(403, 'ACCOUNT_INACTIVE', 'Tài khoản không thể đăng nhập');
        }
        return linkedUser as SessionUserRecord;
      }

      const emailUser = await trx('users')
        .whereRaw('LOWER(email) = ?', [identity.email])
        .forUpdate()
        .first();
      if (emailUser) {
        if (emailUser.google_sub && emailUser.google_sub !== identity.googleSub) {
          throw new AppError(
            409,
            'GOOGLE_ACCOUNT_CONFLICT',
            'Email đã liên kết với tài khoản Google khác',
          );
        }
        if (emailUser.status !== 'active' && emailUser.status !== 'pending') {
          throw new AppError(403, 'ACCOUNT_INACTIVE', 'Tài khoản không thể đăng nhập');
        }

        const now = new Date();
        await trx('users')
          .where({ id: emailUser.id })
          .update({
            google_sub: identity.googleSub,
            status: 'active',
            is_verified: true,
            verified_at: emailUser.verified_at ?? now,
            updated_at: now,
          });
        return { ...emailUser, status: 'active', is_verified: true } as SessionUserRecord;
      }

      const role = await trx('roles').where({ code: 'customer' }).first();
      if (!role) {
        throw new AppError(500, 'DEFAULT_ROLE_MISSING', 'Không tìm thấy role customer');
      }

      const now = new Date();
      const [newUser] = await trx('users')
        .insert({
          email: identity.email,
          password_hash: await hashPassword(generateRandomToken()),
          full_name: identity.fullName,
          status: 'active',
          is_verified: true,
          verified_at: now,
          google_sub: identity.googleSub,
        })
        .returning(['id', 'email', 'cinema_id']);
      if (!newUser) {
        throw new AppError(500, 'USER_CREATION_FAILED', 'Không thể tạo tài khoản');
      }

      await trx('user_roles').insert({ user_id: newUser.id, role_id: role.id });
      return newUser as SessionUserRecord;
    });
  } catch (error) {
    if (isGoogleSubUniqueViolation(error)) {
      const concurrentlyLinkedUser = await db('users')
        .where({ google_sub: identity.googleSub, status: 'active', is_verified: true })
        .first();
      if (concurrentlyLinkedUser) {
        user = concurrentlyLinkedUser as SessionUserRecord;
      } else {
        throw new AppError(409, 'GOOGLE_ACCOUNT_CONFLICT', 'Tài khoản Google đã được liên kết');
      }
    } else if (isEmailUniqueViolation(error)) {
      throw new AppError(
        409,
        'GOOGLE_ACCOUNT_CONFLICT',
        'Email đã được liên kết với tài khoản khác',
      );
    } else {
      throw error;
    }
  }

  return createUserSession(db, user);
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
