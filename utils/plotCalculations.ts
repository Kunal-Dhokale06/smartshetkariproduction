import { Crop, Expense, Sale } from '../types';

export interface PlotOption {
  plotKey: string;
  plotId?: string | null;
  plotNo: string;
}

export interface PlotFinancialSummary extends PlotOption {
  cropsCount: number;
  cropNames: string[];
  totalExpenses: number;
  totalSales: number;
  netProfit: number;
  profitMargin: number;
}

/**
 * Returns a normalized key identifying a crop's plot.
 * Uses plotNo lowercased (so offline temp crops and synced DB plots share one key),
 * falling back to plotId if only plotId is present.
 */
export function getCropPlotKey(crop: { plotId?: string | null; plotNo?: string | null }): string {
  const no = (crop.plotNo || '').trim().toLowerCase();
  if (no) return `plot:${no}`;
  if (crop.plotId) return `id:${crop.plotId}`;
  return '';
}

/**
 * Extracts unique plots from active crops, sorted naturally by plot number.
 */
export function getUniquePlots(crops: Crop[]): PlotOption[] {
  const map = new Map<string, PlotOption>();

  for (const c of crops) {
    if (c.isDeleted) continue;
    const key = getCropPlotKey(c);
    if (!key) continue;

    const existing = map.get(key);
    const label = (c.plotNo || '').trim() || `Plot ${c.plotId?.slice(0, 6) || ''}`;
    if (!existing) {
      map.set(key, {
        plotKey: key,
        plotId: c.plotId || null,
        plotNo: label,
      });
    } else if (!existing.plotId && c.plotId) {
      existing.plotId = c.plotId;
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    a.plotNo.localeCompare(b.plotNo, undefined, { numeric: true, sensitivity: 'base' })
  );
}

/**
 * Resolves the plotKey for an Expense or Sale using direct plot fields,
 * then linked cropId, then unique cropName fallback.
 */
export function resolvePlotKeyForRecord(
  record: { cropId?: string; crop?: string; cropName?: string; plotId?: string | null; plotNo?: string | null },
  crops: Crop[]
): string {
  const direct = getCropPlotKey(record);
  if (direct) return direct;

  if (record.cropId) {
    const byId = crops.find((c) => c.id === record.cropId);
    if (byId) return getCropPlotKey(byId);
  }

  const name = (record.cropName || record.crop || '').trim().toLowerCase();
  if (name && name !== 'general') {
    const matches = crops.filter((c) => !c.isDeleted && c.name.trim().toLowerCase() === name);
    if (matches.length === 1) {
      return getCropPlotKey(matches[0]);
    }
    // If multiple plots grow the same crop and no cropId was set, link only if all share the same plot
    if (matches.length > 1) {
      const keys = new Set(matches.map(getCropPlotKey).filter(Boolean));
      if (keys.size === 1) return Array.from(keys)[0];
    }
  }

  return '';
}

/**
 * Filters crops by selectedPlotKey ('ALL' returns all crops).
 */
export function filterCropsByPlot(crops: Crop[], selectedPlotKey: string): Crop[] {
  if (!selectedPlotKey || selectedPlotKey === 'ALL') return crops;
  return crops.filter((c) => getCropPlotKey(c) === selectedPlotKey);
}

/**
 * Filters expenses or sales belonging to selectedPlotKey ('ALL' returns all records).
 */
export function filterRecordsByPlot<
  T extends { cropId?: string; crop?: string; cropName?: string; plotId?: string | null; plotNo?: string | null }
>(records: T[], crops: Crop[], selectedPlotKey: string): T[] {
  if (!selectedPlotKey || selectedPlotKey === 'ALL') return records;
  return records.filter((rec) => resolvePlotKeyForRecord(rec, crops) === selectedPlotKey);
}

/**
 * Computes separate financial totals (expenses, sales, net profit, margin) per plot.
 */
export function computePlotSummaries(
  crops: Crop[],
  expenses: Expense[],
  sales: Sale[]
): PlotFinancialSummary[] {
  const plots = getUniquePlots(crops);
  return plots.map((plot) => {
    const plotCrops = filterCropsByPlot(crops, plot.plotKey);
    const plotExpenses = filterRecordsByPlot(expenses, crops, plot.plotKey);
    const plotSales = filterRecordsByPlot(sales, crops, plot.plotKey);

    const totalExpenses = plotExpenses.reduce((sum, e) => sum + (Number(e.amount) || 0), 0);
    const totalSales = plotSales.reduce((sum, s) => sum + (Number(s.totalAmount) || 0), 0);
    const netProfit = totalSales - totalExpenses;
    const profitMargin = totalSales > 0 ? Math.round((netProfit / totalSales) * 100) : 0;

    return {
      ...plot,
      cropsCount: plotCrops.length,
      cropNames: Array.from(new Set(plotCrops.map((c) => c.name))),
      totalExpenses,
      totalSales,
      netProfit,
      profitMargin,
    };
  });
}
