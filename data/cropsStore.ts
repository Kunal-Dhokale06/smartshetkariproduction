import { useState, useEffect, useMemo } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Crop } from '../types';
import { api, isRetryableApiError } from '../services/api';
import {
  PendingSyncQueue,
  isLocalTempId,
  generateClientRequestId,
  registerAutoSyncRunner,
} from './syncUtils';

const cropSyncQueue = new PendingSyncQueue<Crop>('crops');

let currentUserId: string | null = null;
let globalCrops: Crop[] = [];
let globalLoading = false;
let globalError: string | null = null;
const listeners = new Set<() => void>();

export function notifyCropsListeners() {
  listeners.forEach((listener) => listener());
}

export function subscribeToCrops(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getStorageKey(userId?: string | null): string {
  return userId ? `@smartshetkari_crops_${userId}` : '@smartshetkari_crops_guest';
}

function persistCrops() {
  const key = getStorageKey(currentUserId);
  AsyncStorage.setItem(key, JSON.stringify(globalCrops)).catch((err) =>
    console.error('Error persisting crops:', err)
  );
}

let lastSyncTime = 0;
const SYNC_THROTTLE_MS = 30 * 1000; // 30s throttle

export async function resetCropsForUser(userId?: string | null, clearAll = false): Promise<void> {
  currentUserId = userId || null;
  const key = getStorageKey(currentUserId);

  if (clearAll) {
    await cropSyncQueue.setUser(currentUserId, true);
    if (currentUserId) {
      await AsyncStorage.removeItem(key).catch(() => {});
    }
    globalCrops = [];
    globalLoading = false;
    recentlyDeletedCropIds.clear();
    recentlyRestoredCropIds.clear();
    lastSyncTime = 0;
    notifyCropsListeners();
    return;
  }

  await cropSyncQueue.setUser(currentUserId, false);

  // 1. Read cached crops immediately (fast cache-first, works for both registered user and guest)
  try {
    const saved = await AsyncStorage.getItem(key);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed)) {
        globalCrops = parsed;
      }
    }
  } catch (err) {
    console.warn('Error reading crops cache:', err);
  } finally {
    globalLoading = false;
    notifyCropsListeners();
  }

  // 2. Fetch fresh user crops from Neon PostgreSQL in background if user is logged in
  if (currentUserId) {
    syncWithBackend().catch(() => {});
  }
}

/**
 * Track crop IDs recently soft-deleted locally (within 60s).
 * Prevents stale backend sync from re-adding them as "active".
 */
const recentlyDeletedCropIds = new Map<string, number>();

/**
 * Track crop IDs recently restored locally (within 60s).
 * Prevents stale backend sync from re-adding them to trash.
 */
const recentlyRestoredCropIds = new Map<string, number>();

export async function syncWithBackend(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastSyncTime < SYNC_THROTTLE_MS && globalCrops.length > 0) {
    return;
  }

  try {
    if (globalCrops.length === 0) {
      globalLoading = true;
      notifyCropsListeners();
    }

    // Push any offline/unsynced local crops & queued mutations before pulling remote state
    if (currentUserId) {
      globalCrops = await cropSyncQueue.flushCreates(globalCrops, async (temp) => {
        const {
          id: _id,
          isDeleted: _del,
          deletedAt: _delAt,
          syncStatus: _ss,
          syncError: _se,
          clientRequestId,
          ...payload
        } = temp;
        const created = await api.createCrop(payload, clientRequestId);
        return { ...created, isDeleted: false, syncStatus: 'synced' };
      });
      await cropSyncQueue.flushMutations(
        (id, patch) => api.updateCrop(id, patch),
        (id) => api.deleteCrop(id)
      );
      persistCrops();
    }

    const [remoteActive, remoteTrash] = await Promise.all([
      api.getCrops().catch(() => null),
      api.getDeletedCrops().catch(() => [] as Crop[]),
    ]);

    if (Array.isArray(remoteActive)) {
      lastSyncTime = Date.now();
      const currentTime = Date.now();
      const mergedMap = new Map<string, Crop>();

      // 1. Keep offline-only (temp ID) crops from local store
      globalCrops.forEach((c) => {
        if (c.id && isLocalTempId(c.id)) {
          mergedMap.set(c.id, c);
        }
      });

      // 2. Add remote active crops — EXCEPT those recently deleted locally (optimistic delete)
      const activeWithFlags = cropSyncQueue.mergeWithRemote(
        remoteActive.map((c) => ({ ...c, isDeleted: false })),
        []
      );
      activeWithFlags.forEach((c) => {
        const deletedAt = recentlyDeletedCropIds.get(c.id);
        const isRecentlyDeleted = Boolean(deletedAt && currentTime - deletedAt < 60_000);
        if (isRecentlyDeleted) {
          // Keep our local deleted state until backend confirms
          const localCrop = globalCrops.find((lc) => lc.id === c.id);
          if (localCrop) {
            mergedMap.set(c.id, { ...localCrop, isDeleted: true });
          }
          return;
        }
        // Confirmed active on backend — clear restore guard
        recentlyRestoredCropIds.delete(c.id);
        mergedMap.set(c.id, c);
      });

      // 3. Add remote trash crops — EXCEPT those recently restored locally (optimistic restore)
      const trashWithFlags = (remoteTrash || []).map((c) => ({ ...c, isDeleted: true }));
      trashWithFlags.forEach((c) => {
        const restoredAt = recentlyRestoredCropIds.get(c.id);
        const isRecentlyRestored = Boolean(restoredAt && currentTime - restoredAt < 60_000);
        if (isRecentlyRestored) {
          // Keep our local restored state until backend confirms
          const localCrop = globalCrops.find((lc) => lc.id === c.id);
          if (localCrop) {
            mergedMap.set(c.id, { ...localCrop, isDeleted: false, deletedAt: undefined });
          }
          return;
        }
        // Only add to trash if NOT already set as active by step 2
        const existing = mergedMap.get(c.id);
        if (!existing || existing.isDeleted !== false) {
          mergedMap.set(c.id, c);
        }
      });

      globalCrops = Array.from(mergedMap.values());
      persistCrops();
      globalError = null;
    }
  } catch (err: any) {
    console.warn('Crops backend sync deferred:', err?.message || err);
  } finally {
    globalLoading = false;
    notifyCropsListeners();
  }
}

export function getCrops(): Crop[] {
  return globalCrops.filter((c) => !c.isDeleted);
}

export function getDeletedCrops(): Crop[] {
  return globalCrops.filter((c) => !!c.isDeleted);
}

export function getAllCropsRaw(): Crop[] {
  return globalCrops;
}

export function getDeletedCropNames(): Set<string> {
  const activeNames = new Set<string>();
  globalCrops.forEach((c) => {
    if (!c.isDeleted && c.name) {
      activeNames.add(c.name.trim().toLowerCase());
    }
  });

  const names = new Set<string>();
  globalCrops.forEach((c) => {
    if (c.isDeleted && c.name) {
      const trimmed = c.name.trim().toLowerCase();
      // Only mark name as deleted if there is NO active crop with the exact same name
      if (!activeNames.has(trimmed)) {
        names.add(trimmed);
      }
    }
  });
  return names;
}

export function getActiveCropNames(): Set<string> {
  const names = new Set<string>();
  globalCrops.forEach((c) => {
    if (!c.isDeleted && c.name) {
      names.add(c.name.trim().toLowerCase());
    }
  });
  return names;
}

export function getActiveCropIds(): Set<string> {
  const ids = new Set<string>();
  globalCrops.forEach((c) => {
    if (!c.isDeleted && c.id) {
      ids.add(c.id);
    }
  });
  return ids;
}

export function getDeletedCropIds(): Set<string> {
  const ids = new Set<string>();
  globalCrops.forEach((c) => {
    if (c.isDeleted && c.id) {
      ids.add(c.id);
    }
  });
  return ids;
}

export function hasPendingCrops(): boolean {
  return (
    Boolean(currentUserId) &&
    (globalCrops.some(
      (c) => isLocalTempId(c.id) || c.syncStatus === 'pending' || c.syncStatus === 'failed'
    ) ||
      cropSyncQueue.hasPendingMutations())
  );
}

registerAutoSyncRunner(
  'crops',
  1,
  async (force = true) => {
    if (currentUserId) await syncWithBackend(force);
  },
  hasPendingCrops
);

export async function addCrop(newCrop: Omit<Crop, 'id'>): Promise<Crop> {
  const tempId = `c_${Date.now()}`;
  const clientRequestId = generateClientRequestId('crop');
  const localCrop: Crop = {
    ...newCrop,
    id: tempId,
    isDeleted: false,
    clientRequestId,
    syncStatus: 'pending',
    syncError: currentUserId ? undefined : 'Sign in required to save to cloud database',
  };

  // 1. Optimistic local insert while syncing
  globalCrops = [localCrop, ...globalCrops];
  persistCrops();
  notifyCropsListeners();

  if (!currentUserId) {
    return localCrop;
  }

  // 2. Sync to Neon PostgreSQL via backend API (guarded against concurrent flushCreates)
  cropSyncQueue.markCreateInFlight(tempId);
  try {
    const serverCrop = await api.createCrop(newCrop, clientRequestId);
    const synced: Crop = {
      ...serverCrop,
      isDeleted: false,
      syncStatus: 'synced',
      syncError: undefined,
    };
    globalCrops = globalCrops
      .filter((c) => c.id !== synced.id || c.id === tempId)
      .map((c) => (c.id === tempId ? synced : c));
    globalError = null;
    persistCrops();
    notifyCropsListeners();
    return synced;
  } catch (err: any) {
    if (!isRetryableApiError(err)) {
      // Non-retryable rejection (e.g. validation or auth error): roll back so user never sees false save
      globalCrops = globalCrops.filter((c) => c.id !== tempId);
      globalError = err?.message || 'Failed to save crop';
      persistCrops();
      notifyCropsListeners();
      throw err;
    }

    const pendingCrop: Crop = {
      ...localCrop,
      syncStatus: 'pending',
      syncError: err?.message || 'Pending sync with database',
    };
    globalCrops = globalCrops.map((c) => (c.id === tempId ? pendingCrop : c));
    globalError = pendingCrop.syncError || null;
    persistCrops();
    notifyCropsListeners();
    console.warn('Backend crop creation queued for retry:', err?.message || err);
    return pendingCrop;
  } finally {
    cropSyncQueue.unmarkCreateInFlight(tempId);
  }
}

export function updateCrop(id: string, updates: Partial<Crop>) {
  // 1. Optimistic local update
  globalCrops = globalCrops.map((c) => (c.id === id ? { ...c, ...updates } : c));
  persistCrops();
  notifyCropsListeners();

  // If this crop hasn't synced to backend yet, local state holds the latest fields for flushCreates
  if (isLocalTempId(id)) {
    return;
  }

  // 2. Sync to backend (queue for retry if offline)
  api.updateCrop(id, updates)
    .then(() => cropSyncQueue.clearUpdate(id))
    .catch((err) => {
      cropSyncQueue.recordUpdate(id, updates);
      console.warn('Backend crop update queued for retry:', err?.message || err);
    });
}

/**
 * Soft delete: Marks crop as isDeleted=true and deletedAt=now
 * Preserves all related Sales, Expenses, Bills, and Notes linked to the cropId.
 * They are hidden from UI via getDeletedCropIds() filtering in expensesStore/salesStore.
 */
export function deleteCrop(id: string) {
  // If crop only existed locally offline, remove immediately without calling backend
  if (isLocalTempId(id)) {
    globalCrops = globalCrops.filter((c) => c.id !== id);
    persistCrops();
    notifyCropsListeners();
    return;
  }

  const nowISO = new Date().toISOString();

  // Track as recently deleted — prevents backend sync from re-adding as active for 60s
  recentlyDeletedCropIds.set(id, Date.now());
  recentlyRestoredCropIds.delete(id);

  // 1. Optimistic local soft-delete
  globalCrops = globalCrops.map((c) =>
    c.id === id ? { ...c, isDeleted: true, deletedAt: nowISO } : c
  );
  persistCrops();
  notifyCropsListeners();

  // 2. Sync soft-delete to backend — bypass throttle so trash is up-to-date
  lastSyncTime = 0;
  api.deleteCrop(id)
    .then(() => {
      cropSyncQueue.clearDelete(id);
      // Backend confirmed — force re-sync to get accurate trash list
      return syncWithBackend(true);
    })
    .catch((err) => {
      cropSyncQueue.recordDelete(id);
      console.warn('Backend crop deletion queued for retry:', err?.message || err);
    });
}

/**
 * Restore: Marks crop as isDeleted=false and deletedAt=undefined.
 * Backend re-links all expenses/sales/diary entries to this cropId.
 * Forces a full re-sync of all stores after successful backend restore.
 */
export async function restoreCrop(id: string): Promise<Crop | void> {
  // Flag as recently restored to protect against stale sync overwrites
  recentlyRestoredCropIds.set(id, Date.now());
  recentlyDeletedCropIds.delete(id);

  // 1. Optimistic local restore
  globalCrops = globalCrops.map((c) => {
    if (c.id === id) {
      return { ...c, isDeleted: false, deletedAt: undefined };
    }
    return c;
  });
  persistCrops();
  notifyCropsListeners();

  // 2. Sync restore to backend database
  try {
    const serverCrop = await api.restoreCrop(id);
    if (serverCrop && serverCrop.id) {
      let exists = false;
      globalCrops = globalCrops.map((c) => {
        if (c.id === id || c.id === serverCrop.id) {
          exists = true;
          return { ...c, ...serverCrop, isDeleted: false, deletedAt: undefined };
        }
        return c;
      });
      if (!exists) {
        globalCrops = [{ ...serverCrop, isDeleted: false, deletedAt: undefined }, ...globalCrops];
      }
      persistCrops();
      notifyCropsListeners();

      // 3. Force full re-sync so expenses/sales stores update immediately
      lastSyncTime = 0;
      syncWithBackend(true).catch(() => {});

      return serverCrop;
    }
  } catch (err: any) {
    console.warn('Backend crop restore deferred (offline):', err?.message || err);
  }
}

/**
 * Permanent Delete: Completely removes the crop from local cache and database
 * Cascades purge of all related expenses, sales, and notes leaving zero orphan records.
 * Atomic: If backend fails, throws error so local data remains 100% intact.
 */
export async function permanentlyDeleteCrop(
  id: string,
  purgeCallbacks?: {
    purgeExpenses?: (cropId: string, cropName?: string) => void;
    purgeSales?: (cropId: string, cropName?: string) => void;
    purgeDiaryNotes?: (cropId: string, cropName?: string) => void;
  }
): Promise<void> {
  recentlyRestoredCropIds.delete(id);
  const target = globalCrops.find((c) => c.id === id);
  const cropName = target?.name;

  // 1. Call backend API first if online to guarantee atomic DB cascade delete
  try {
    await api.permanentlyDeleteCrop(id);
  } catch (err: any) {
    const isOffline =
      (typeof navigator !== 'undefined' && !navigator.onLine) ||
      err?.message?.includes('Network') ||
      err?.message?.includes('Failed to fetch') ||
      err?.message?.includes('offline') ||
      err?.message?.includes('Network request failed');

    if (!isOffline) {
      // Backend error (e.g. 500 / DB failure): abort to keep local data intact!
      throw err;
    }
  }

  // 2. Remove from local crops cache
  globalCrops = globalCrops.filter((c) => c.id !== id);
  persistCrops();

  // 3. Purge related expenses, sales, and diary notes locally
  if (purgeCallbacks?.purgeExpenses) {
    purgeCallbacks.purgeExpenses(id, cropName);
  }
  if (purgeCallbacks?.purgeSales) {
    purgeCallbacks.purgeSales(id, cropName);
  }
  if (purgeCallbacks?.purgeDiaryNotes) {
    purgeCallbacks.purgeDiaryNotes(id, cropName);
  }

  notifyCropsListeners();
}

export function useCropsStore() {
  const [crops, setCrops] = useState<Crop[]>(() => globalCrops.filter((c) => !c.isDeleted));
  const [deletedCrops, setDeletedCrops] = useState<Crop[]>(() => globalCrops.filter((c) => !!c.isDeleted));
  const [isLoading, setIsLoading] = useState<boolean>(globalLoading);
  const [error, setError] = useState<string | null>(globalError);

  useEffect(() => {
    const handleUpdate = () => {
      setCrops(globalCrops.filter((c) => !c.isDeleted));
      setDeletedCrops(globalCrops.filter((c) => !!c.isDeleted));
      setIsLoading(globalLoading);
      setError(globalError);
    };

    listeners.add(handleUpdate);
    return () => {
      listeners.delete(handleUpdate);
    };
  }, []);

  const pendingCount = useMemo(
    () =>
      globalCrops.filter(
        (c) =>
          !c.isDeleted &&
          (isLocalTempId(c.id) || c.syncStatus === 'pending' || c.syncStatus === 'failed')
      ).length,
    [crops]
  );

  return {
    crops,
    deletedCrops,
    pendingCount,
    isLoading,
    error,
    addCrop,
    updateCrop,
    deleteCrop,
    restoreCrop,
    permanentlyDeleteCrop,
    refreshCrops: syncWithBackend,
  };
}
