import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../../common/errors/AppError.js';
import { authenticate } from '../../common/middleware/auth.middleware.js';
import { validate } from '../../common/middleware/validate.middleware.js';
import { authorize } from '../../common/middleware/authorize.js';
import { getDb } from '../../config/database.js';

const router = Router();
const updateProfileSchema = z.object({
  body: z
    .object({
      fullName: z.string().trim().min(1).max(100),
    })
    .strict(),
});

const staffQuerySchema = z.object({
  cinemaId: z.string().uuid().optional(),
});

const staffStatusBodySchema = z.object({
  status: z.enum(['active', 'disabled', 'locked']),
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

/**
 * TV5 (OP-03) — List staff accounts scoped by cinemaId for Managers (or all for Admins).
 */
router.get('/staff', authorize('manager', 'admin'), async (req, res, next) => {
  try {
    const parsed = staffQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid staff query parameters.');
    }

    const userRoles = req.user?.roles ?? (req.user?.role ? [req.user.role] : []);
    const isAdmin = userRoles.includes('admin');
    const targetCinemaId = isAdmin ? parsed.data.cinemaId : req.user?.cinemaId;

    if (!isAdmin && !targetCinemaId) {
      throw new AppError(403, 'FORBIDDEN', 'Manager account is not assigned to any cinema.');
    }
    if (!isAdmin && parsed.data.cinemaId && parsed.data.cinemaId !== targetCinemaId) {
      throw new AppError(403, 'FORBIDDEN', 'You can only view staff in your assigned cinema.');
    }

    const db = getDb();
    let query = db('core.users as u')
      .join('core.user_roles as ur', 'ur.user_id', 'u.id')
      .join('core.roles as r', 'r.id', 'ur.role_id')
      .leftJoin('core.cinemas as c', 'c.id', 'ur.cinema_id')
      .whereIn('r.code', ['staff', 'manager'])
      .select(
        'u.id',
        'u.email',
        'u.full_name as fullName',
        'u.phone',
        'u.status',
        'r.code as role',
        'ur.cinema_id as cinemaId',
        'c.name as cinemaName',
        'u.created_at as createdAt',
      )
      .orderBy('u.created_at', 'desc');

    if (targetCinemaId) {
      query = query.where('ur.cinema_id', targetCinemaId);
    }

    const rows = await query;
    res.json({ data: rows, meta: { requestId: req.requestId } });
  } catch (err) {
    next(err);
  }
});

/**
 * TV5 (OP-03) — Update staff status within Manager's assigned cinema (or Admin globally).
 */
router.patch('/staff/:userId/status', authorize('manager', 'admin'), async (req, res, next) => {
  try {
    const userId = z.string().uuid().safeParse(req.params['userId']);
    if (!userId.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid userId parameter.');
    }

    const body = staffStatusBodySchema.safeParse(req.body);
    if (!body.success) {
      throw new AppError(400, 'VALIDATION_ERROR', 'Invalid status payload.');
    }

    const userRoles = req.user?.roles ?? (req.user?.role ? [req.user.role] : []);
    const isAdmin = userRoles.includes('admin');
    const db = getDb();

    const target = await db('core.users as u')
      .join('core.user_roles as ur', 'ur.user_id', 'u.id')
      .join('core.roles as r', 'r.id', 'ur.role_id')
      .where('u.id', userId.data)
      .whereIn('r.code', ['staff', 'manager'])
      .select('u.id', 'ur.cinema_id', 'r.code as role')
      .first();

    if (!target) {
      throw new AppError(404, 'STAFF_NOT_FOUND', 'Staff member not found.');
    }

    if (!isAdmin && (!req.user?.cinemaId || target.cinema_id !== req.user.cinemaId)) {
      throw new AppError(403, 'FORBIDDEN', 'You can only manage staff in your assigned cinema.');
    }

    if (!isAdmin && target.role === 'manager' && target.id !== req.user?.id) {
      throw new AppError(403, 'FORBIDDEN', 'Managers cannot modify other manager accounts.');
    }

    await db('core.users').where({ id: userId.data }).update({
      status: body.data.status,
      updated_at: db.fn.now(),
    });

    res.json({
      data: { id: userId.data, status: body.data.status },
      meta: { requestId: req.requestId },
    });
  } catch (err) {
    next(err);
  }
});

export default router;
