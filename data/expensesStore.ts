import { useState, useEffect, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Expense } from '../types';
import { api, isRetryableApiError } from '../services/api';
import {
  getDeletedCropNames,
  getDeletedCropIds,
  getAllCropsRaw,
  subscribeToCrops,
} from './cropsStore';
import {
  PendingSyncQueue,
  isLocalTempId,
  isUuid,
  generateClientRequestId,
  registerAutoSyncRunner,
} from './syncUtils';

const expenseSyncQueue = new PendingSyncQueue<Expense>('expenses');

let currentUserId: string | null = null;
let globalExpenses: Expense[] = [];
let globalLoading = false;
let globalError: string | null = null;
const listeners = new Set<() => void>();

export function notifyExpensesListeners() {
  listeners.forEach((listener) => listener());
}

// Auto-subscribe to cropsStore so whenever a crop is deleted/restored, expenses re-filter immediately!
subscribeToCrops(() => {
  notifyExpensesListeners();
});

function getStorageKey(userId?: string | null): string {
  return userId ? `@smartshetkari_expenses_${userId}` : '@smartshetkari_expenses_guest';
}

function persistExpenses() {
  const key = getStorageKey(currentUserId);
  AsyncStorage.setItem(key, JSON.stringify(globalExpenses)).catch((err) =>
    console.error('Error persisting expenses:', err)
  );
}

let lastSyncTime = 0;
const SYNC_THROTTLE_MS = 30 * 1000; // 30s throttle

/** Allow external callers (e.g. cropsStore restore) to reset throttle so next sync is immediate */
export function resetExpenseSyncThrottle() {
  lastSyncTime = 0;
}

export async function resetExpensesForUser(userId?: string | null, clearAll = false): Promise<void> {
  currentUserId = userId || null;
  const key = getStorageKey(currentUserId);

  if (clearAll) {
    await expenseSyncQueue.setUser(currentUserId, true);
    if (currentUserId) {
      await AsyncStorage.removeItem(key).catch(() => {});
    }
    globalExpenses = [];
    globalLoading = false;
    notifyExpensesListeners();
    return;
  }

  await expenseSyncQueue.setUser(currentUserId, false);

  // 1. Read cached expenses immediately (fast cache-first, works for both user and guest)
  try {
    const saved = await AsyncStorage.getItem(key);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        globalExpenses = parsed;
      }
    }
  } catch (err) {
    console.warn('Error reading expenses cache:', err);
  } finally {
    globalLoading = false;
    notifyExpensesListeners();
  }

  // 2. Fetch fresh user expenses from backend in background if user is logged in
  if (currentUserId) {
    syncWithBackend().catch(() => {});
  }
}

export async function syncWithBackend(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastSyncTime < SYNC_THROTTLE_MS && globalExpenses.length > 0) {
    return;
  }

  try {
    if (globalExpenses.length === 0) {
      globalLoading = true;
      notifyExpensesListeners();
    }

    if (currentUserId) {
      globalExpenses = await expenseSyncQueue.flushCreates(globalExpenses, async (temp) => {
        const {
          id: _id,
          syncStatus: _ss,
          syncError: _se,
          clientRequestId,
          ...payload
        } = temp;
        let resolvedCropId = payload.cropId && isUuid(payload.cropId) ? payload.cropId : undefined;
        if (!resolvedCropId && payload.crop) {
          const match = getAllCropsRaw().find(
            (c) =>
              !c.isDeleted &&
              isUuid(c.id) &&
              c.name.trim().toLowerCase() === payload.crop!.trim().toLowerCase()
          );
          if (match) resolvedCropId = match.id;
        }
        const created = await api.createExpense(
          { ...payload, cropId: resolvedCropId },
          clientRequestId
        );
        return { ...created, syncStatus: 'synced' };
      });
      await expenseSyncQueue.flushMutations(
        (id, patch) => api.updateExpense(id, patch),
        (id) => api.deleteExpense(id)
      );
      persistExpenses();
    }

    const result = await api.getExpenses();
    if (result && Array.isArray(result.items)) {
      lastSyncTime = Date.now();
      globalExpenses = expenseSyncQueue.mergeWithRemote(result.items, globalExpenses);
      persistExpenses();
      globalError = null;
    }
  } catch (err: any) {
    console.warn('Expenses backend sync deferred:', err?.message || err);
  } finally {
    globalLoading = false;
    notifyExpensesListeners();
  }
}

/**
 * Filter out expenses that belong to soft-deleted crops.
 * Preserves general farm expenses (crop is null/undefined or 'General').
 */
export function getActiveExpenses(allExpenses = globalExpenses): Expense[] {
  const deletedNames = getDeletedCropNames();
  const deletedIds = getDeletedCropIds();

  return allExpenses.filter((e) => {
    // If expense has a cropId and it matches a deleted crop, exclude it
    if (e.cropId && deletedIds.has(e.cropId)) {
      return false;
    }
    // If expense has a crop name (other than general) and matches a deleted crop name, exclude it
    const cName = (e.crop || (e as any).cropName || '').trim().toLowerCase();
    if (cName && cName !== 'general' && deletedNames.has(cName)) {
      return false;
    }
    return true;
  });
}

export function getExpenses(): Expense[] {
  return getActiveExpenses();
}

export function getAllExpensesRaw(): Expense[] {
  return globalExpenses;
}

/**
 * Permanently purge expenses associated with a permanently deleted crop
 */
export function purgeExpensesForCrop(cropId?: string, cropName?: string) {
  const cName = cropName?.trim().toLowerCase();
  globalExpenses = globalExpenses.filter((e) => {
    if (cropId && e.cropId === cropId) return false;
    const name = (e.crop || (e as any).cropName || '').trim().toLowerCase();
    if (cName && name && name !== 'general' && name === cName) return false;
    return true;
  });
  persistExpenses();
  notifyExpensesListeners();
}

/**
 * Adds an expense already created on the backend (e.g. via bill OCR save)
 * directly to the local store without triggering a duplicate POST /expenses call.
 */
export function ingestSyncedExpense(serverExpense: Expense): void {
  if (!serverExpense?.id) return;
  const exists = globalExpenses.some((e) => e.id === serverExpense.id);
  globalExpenses = exists
    ? globalExpenses.map((e) => (e.id === serverExpense.id ? serverExpense : e))
    : [serverExpense, ...globalExpenses];
  persistExpenses();
  notifyExpensesListeners();
}

export function hasPendingExpenses(): boolean {
  return (
    Boolean(currentUserId) &&
    (globalExpenses.some(
      (e) => isLocalTempId(e.id) || e.syncStatus === 'pending' || e.syncStatus === 'failed'
    ) ||
      expenseSyncQueue.hasPendingMutations())
  );
}

registerAutoSyncRunner(
  'expenses',
  2,
  async (force = true) => {
    if (currentUserId) await syncWithBackend(force);
  },
  hasPendingExpenses
);

export async function addExpense(newExpense: Omit<Expense, 'id'>): Promise<Expense> {
  const tempId = `e_${Date.now()}`;
  const clientRequestId = generateClientRequestId('exp');
  const localExpense: Expense = {
    ...newExpense,
    id: tempId,
    clientRequestId,
    syncStatus: 'pending',
    syncError: currentUserId ? undefined : 'Sign in required to save to cloud database',
  };

  // 1. Optimistic local insert while syncing
  globalExpenses = [localExpense, ...globalExpenses];
  persistExpenses();
  notifyExpensesListeners();

  if (!currentUserId) {
    return localExpense;
  }

  // 2. Sync to backend database (guarded against concurrent flushCreates)
  expenseSyncQueue.markCreateInFlight(tempId);
  try {
    const serverExpense = await api.createExpense(newExpense, clientRequestId);
    const synced: Expense = {
      ...serverExpense,
      id: serverExpense.id,
      syncStatus: 'synced',
      syncError: undefined,
    };
    globalExpenses = globalExpenses
      .filter((e) => e.id !== synced.id || e.id === tempId)
      .map((e) => (e.id === tempId ? synced : e));
    globalError = null;
    persistExpenses();
    notifyExpensesListeners();
    return synced;
  } catch (err: any) {
    if (!isRetryableApiError(err)) {
      globalExpenses = globalExpenses.filter((e) => e.id !== tempId);
      globalError = err?.message || 'Failed to save expense';
      persistExpenses();
      notifyExpensesListeners();
      throw err;
    }

    const pendingExpense: Expense = {
      ...localExpense,
      syncStatus: 'pending',
      syncError: err?.message || 'Pending sync with database',
    };
    globalExpenses = globalExpenses.map((e) => (e.id === tempId ? pendingExpense : e));
    globalError = pendingExpense.syncError || null;
    persistExpenses();
    notifyExpensesListeners();
    console.warn('Backend expense creation queued for retry:', err?.message || err);
    return pendingExpense;
  } finally {
    expenseSyncQueue.unmarkCreateInFlight(tempId);
  }
}

export function updateExpense(id: string, updates: Partial<Expense>) {
  // 1. Optimistic local update
  globalExpenses = globalExpenses.map((e) => (e.id === id ? { ...e, ...updates } : e));
  persistExpenses();
  notifyExpensesListeners();

  if (isLocalTempId(id)) {
    return;
  }

  // 2. Sync to backend (queue for retry if offline)
  api.updateExpense(id, updates)
    .then(() => expenseSyncQueue.clearUpdate(id))
    .catch((err) => {
      expenseSyncQueue.recordUpdate(id, updates);
      console.warn('Backend expense update queued for retry:', err?.message || err);
    });
}

export function deleteExpense(id: string) {
  // 1. Optimistic local update
  globalExpenses = globalExpenses.filter((e) => e.id !== id);
  persistExpenses();
  notifyExpensesListeners();

  if (isLocalTempId(id)) {
    return;
  }

  // 2. Sync to backend (queue for retry if offline)
  api.deleteExpense(id)
    .then(() => expenseSyncQueue.clearDelete(id))
    .catch((err) => {
      expenseSyncQueue.recordDelete(id);
      console.warn('Backend expense deletion queued for retry:', err?.message || err);
    });
}

export function useExpensesStore() {
  const [activeExpenses, setActiveExpenses] = useState<Expense[]>(() => getActiveExpenses());
  const [isLoading, setIsLoading] = useState<boolean>(globalLoading);
  const [error, setError] = useState<string | null>(globalError);

  useEffect(() => {
    const handleUpdate = () => {
      setActiveExpenses(getActiveExpenses());
      setIsLoading(globalLoading);
      setError(globalError);
    };

    listeners.add(handleUpdate);
    return () => {
      listeners.delete(handleUpdate);
    };
  }, []);

  const totalExpense = useMemo(
    () => activeExpenses.reduce((sum, item) => sum + (Number(item.amount) || 0), 0),
    [activeExpenses]
  );

  const pendingCount = useMemo(
    () =>
      activeExpenses.filter(
        (e) => isLocalTempId(e.id) || e.syncStatus === 'pending' || e.syncStatus === 'failed'
      ).length,
    [activeExpenses]
  );

  return {
    expenses: activeExpenses,
    totalExpense,
    pendingCount,
    isLoading,
    error,
    addExpense,
    updateExpense,
    deleteExpense,
    purgeExpensesForCrop,
    refreshExpenses: syncWithBackend,
  };
}
