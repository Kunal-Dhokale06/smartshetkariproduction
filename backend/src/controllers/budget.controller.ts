import { Response } from 'express';
import { prisma } from '../services/prisma.service';
import { AppResponse } from '../utils/apiResponse';
import { AuthRequest } from '../types/auth.types';

function formatBudget(b: any) {
  return {
    id: b.id,
    cropId: b.cropId,
    season: b.season,
    year: b.year,
    totalBudget: Number(b.totalBudget),
    fertilizerAlloc: Number(b.fertilizerAlloc),
    seedsAlloc: Number(b.seedsAlloc),
    pesticideAlloc: Number(b.pesticideAlloc),
    laborAlloc: Number(b.laborAlloc),
    machineryAlloc: Number(b.machineryAlloc),
    irrigationAlloc: Number(b.irrigationAlloc),
    otherAlloc: Number(b.otherAlloc),
    notes: b.notes,
    createdAt: b.createdAt,
    updatedAt: b.updatedAt,
  };
}

export class BudgetController {
  /**
   * List budgets for the authenticated farmer (optionally filtered by year & season).
   * GET /api/v1/budgets
   */
  static async list(req: AuthRequest, res: Response): Promise<any> {
    try {
      const userId = req.user!.id;
      const year = req.query.year ? parseInt(String(req.query.year), 10) : undefined;
      const season = req.query.season ? String(req.query.season).toUpperCase() : undefined;

      const where: any = { userId };
      if (year && !isNaN(year)) where.year = year;
      if (season && ['KHARIF', 'RABI', 'ZAID', 'YEAR_ROUND'].includes(season)) {
        where.season = season;
      }

      const budgets = await prisma.budget.findMany({
        where,
        orderBy: [{ year: 'desc' }, { updatedAt: 'desc' }],
      });

      return AppResponse.success(
        req,
        res,
        budgets.map(formatBudget),
        'Budgets retrieved successfully'
      );
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to fetch budgets', 500, error?.message);
    }
  }

  /**
   * Create or update a seasonal/crop budget for the authenticated farmer.
   * PUT /api/v1/budgets
   */
  static async upsert(req: AuthRequest, res: Response): Promise<any> {
    try {
      const userId = req.user!.id;
      const {
        season,
        year,
        cropId,
        totalBudget,
        fertilizerAlloc,
        seedsAlloc,
        pesticideAlloc,
        laborAlloc,
        machineryAlloc,
        irrigationAlloc,
        otherAlloc,
        notes,
      } = req.body;

      // Use findFirst instead of composite upsert so cropId = null matches reliably in PostgreSQL
      const existing = await prisma.budget.findFirst({
        where: {
          userId,
          year,
          season,
          cropId: cropId || null,
        },
      });

      const payload = {
        totalBudget,
        fertilizerAlloc,
        seedsAlloc,
        pesticideAlloc,
        laborAlloc,
        machineryAlloc,
        irrigationAlloc,
        otherAlloc,
        notes: notes?.trim() || null,
      };

      const saved = existing
        ? await prisma.budget.update({
            where: { id: existing.id },
            data: payload,
          })
        : await prisma.budget.create({
            data: {
              userId,
              year,
              season,
              cropId: cropId || null,
              ...payload,
            },
          });

      return AppResponse.success(
        req,
        res,
        formatBudget(saved),
        existing ? 'Budget updated successfully' : 'Budget created successfully'
      );
    } catch (error: any) {
      return AppResponse.error(req, res, 'Failed to save budget', 500, error?.message);
    }
  }
}
