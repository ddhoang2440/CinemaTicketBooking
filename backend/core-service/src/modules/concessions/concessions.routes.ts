import { Router } from 'express';
import { listConcessionsHandler } from './concessions.controller.js';

export const concessionsRouter = Router();

concessionsRouter.get('/', listConcessionsHandler);
