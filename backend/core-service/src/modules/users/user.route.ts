import { Router } from 'express';
import { AppError } from '../../common/errors/AppError.js';
import { authenticate } from '../../common/middleware/auth.middleware.js';

const router = Router();

router.get('/me', authenticate, (req, res, next) => {
  if (!req.user) {
    next(new AppError(401, 'UNAUTHORIZED', 'A valid access token is required'));
    return;
  }

  res.json({ data: { user: req.user }, meta: { requestId: req.requestId } });
});

export default router;
