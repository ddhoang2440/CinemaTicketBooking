import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../common/errors/AppError.js';
import { env } from '../../config/env.js';
import * as authService from './auth.service.js';

const REFRESH_COOKIE_PATH = '/api/v1/auth';
const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000;

const refreshCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict' as const,
  path: REFRESH_COOKIE_PATH,
  maxAge: REFRESH_COOKIE_MAX_AGE,
};

const refreshCookieClearOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict' as const,
  path: REFRESH_COOKIE_PATH,
};

export async function register(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const user = await authService.registerUser(req.body);
    res.status(201).json({
      data: { id: user.id, email: user.email, status: 'pending' },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
}

export async function verifyEmail(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await authService.verifyEmail(req.body.verificationCode);
    res.status(200).json({
      data: { message: 'Xác thực thành công' },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
}

export async function resendVerification(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await authService.resendVerificationEmail(req.body.email);
    res.status(200).json({
      data: {
        message: 'Nếu tài khoản cần xác thực tồn tại, mã xác thực sẽ được gửi đến email đó.',
      },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
}

export async function forgotPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await authService.requestPasswordReset(req.body.email);
    res.status(200).json({
      data: {
        message: 'Nếu tài khoản tồn tại, hướng dẫn đặt lại mật khẩu sẽ được gửi đến email đó.',
      },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
}

export async function resetPassword(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    await authService.resetPassword(req.body.token, req.body.password);
    res.status(200).json({
      data: { message: 'Mật khẩu đã được đặt lại. Vui lòng đăng nhập.' },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
}

export async function login(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { accessToken, rawRefreshToken, user } = await authService.loginUser(req.body);
    res.cookie(env.REFRESH_COOKIE_NAME, rawRefreshToken, refreshCookieOptions);

    res.status(200).json({
      data: { accessToken, expiresInSeconds: 900, user },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
}

export async function googleLogin(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const { accessToken, rawRefreshToken, user } = await authService.loginWithGoogle(
      req.body.idToken,
    );
    res.cookie(env.REFRESH_COOKIE_NAME, rawRefreshToken, refreshCookieOptions);

    res.status(200).json({
      data: { accessToken, expiresInSeconds: 900, user },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
}

export async function refresh(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const refreshToken = req.cookies[env.REFRESH_COOKIE_NAME];
    if (!refreshToken) {
      throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Thiếu refresh token');
    }

    const { accessToken, rawRefreshToken } = await authService.refreshSession(refreshToken);
    res.cookie(env.REFRESH_COOKIE_NAME, rawRefreshToken, refreshCookieOptions);

    res.status(200).json({
      data: { accessToken, expiresInSeconds: 900 },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
}

export async function logout(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const refreshToken = req.cookies[env.REFRESH_COOKIE_NAME];
    if (refreshToken) {
      await authService.revokeRefreshSession(refreshToken);
    }

    res.clearCookie(env.REFRESH_COOKIE_NAME, refreshCookieClearOptions);
    res.status(200).json({
      data: { message: 'Đã đăng xuất' },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
}
