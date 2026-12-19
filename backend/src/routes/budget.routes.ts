import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware';
import { validateRequest } from '../middleware/validate.middleware';
import { upsertBudgetSchema } from '../validators/budget.validator';
import { BudgetController } from '../controllers/budget.controller';

const router = Router();

router.use(requireAuth);

router.get('/', BudgetController.list);
router.put('/', validateRequest(upsertBudgetSchema), BudgetController.upsert);

export const budgetRoutes = router;
