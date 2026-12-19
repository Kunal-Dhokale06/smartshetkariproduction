import { z } from 'zod';

const SEASONS = ['KHARIF', 'RABI', 'ZAID', 'YEAR_ROUND'] as const;

const nonNegNumber = z
  .union([z.number(), z.string()])
  .transform((v) => (typeof v === 'string' ? parseFloat(v) : v))
  .refine((v) => !isNaN(v) && v >= 0, { message: 'Amount must be a non-negative number' });

export const upsertBudgetSchema = z.object({
  body: z.object({
    season: z
      .string()
      .transform((val) => {
        const up = val.toUpperCase().replace(/[\s-]/g, '_');
        return (SEASONS as readonly string[]).includes(up)
          ? (up as (typeof SEASONS)[number])
          : 'KHARIF';
      })
      .default('KHARIF'),
    year: z
      .union([z.number(), z.string()])
      .transform((v) => (typeof v === 'string' ? parseInt(v, 10) : v))
      .default(new Date().getFullYear()),
    cropId: z.string().uuid().optional().nullable(),
    totalBudget: nonNegNumber,
    fertilizerAlloc: nonNegNumber.optional().default(0),
    seedsAlloc: nonNegNumber.optional().default(0),
    pesticideAlloc: nonNegNumber.optional().default(0),
    laborAlloc: nonNegNumber.optional().default(0),
    machineryAlloc: nonNegNumber.optional().default(0),
    irrigationAlloc: nonNegNumber.optional().default(0),
    otherAlloc: nonNegNumber.optional().default(0),
    notes: z.string().optional().nullable(),
  }),
});
