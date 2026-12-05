import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors/AppError.js';
import { authenticate } from '../../common/middleware/auth.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';
import { getDb } from '../../config/database.js';

const router = Router();
const updateProfileSchema = z.object({
  body: z
    .object({
      fullName: z.string().trim().min(1).max(100),
    })
    .strict(),
});

router.get('/me', authenticate, async (req, res, next) => {
  if (!req.user) {
    next(new AppError(401, 'UNAUTHORIZED', 'A valid access token is required'));
    return;
  }

  try {
    const user = await getDb()('users')
      .select('id', 'email', 'full_name', 'is_verified')
      .where({ id: req.user.id })
      .first();
    if (!user) {
      next(new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản'));
      return;
    }

    res.json({
      data: {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          isVerified: user.is_verified,
          role: req.user.role,
          cinemaId: req.user.cinemaId ?? null,
        },
      },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
});

router.patch('/me', authenticate, validate(updateProfileSchema), async (req, res, next) => {
  if (!req.user) {
    next(new AppError(401, 'UNAUTHORIZED', 'A valid access token is required'));
    return;
  }

  try {
    const [user] = await getDb()('users')
      .where({ id: req.user.id })
      .update(
        { full_name: req.body.fullName.trim(), updated_at: new Date() },
        ['id', 'email', 'full_name', 'is_verified'],
      );
    if (!user) {
      next(new AppError(404, 'USER_NOT_FOUND', 'Không tìm thấy tài khoản'));
      return;
    }

    res.json({
      data: {
        id: user.id,
        email: user.email,
        fullName: user.full_name,
        isVerified: user.is_verified,
        role: req.user.role,
        cinemaId: req.user.cinemaId ?? null,
      },
      meta: { requestId: req.requestId },
    });
  } catch (error) {
    next(error);
  }
});

export default router;
