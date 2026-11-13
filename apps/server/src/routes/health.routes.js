import { Router } from 'express';
import {
  getHealth,
  getDatabaseHealth,
  getAiServiceHealth,
} from '../controllers/health.controller.js';

const router = Router();

router.get('/', getHealth);
router.get('/database', getDatabaseHealth);
router.get('/ai', getAiServiceHealth);

export default router;
