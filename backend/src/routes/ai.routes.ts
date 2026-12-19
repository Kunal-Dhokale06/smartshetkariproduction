import { Router } from 'express';
import { AiController } from '../controllers/ai.controller';
import { requireAuth } from '../middleware/auth.middleware';

const router = Router();

// POST /api/v1/ai/chat
router.post('/chat', AiController.chat);

// Authenticated conversation history endpoints
router.get('/history', requireAuth, AiController.history);
router.delete('/history', requireAuth, AiController.clearHistory);

export const aiRoutes = router;
