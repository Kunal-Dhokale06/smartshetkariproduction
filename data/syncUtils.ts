import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, Platform } from 'react-native';
import { SyncStatus } from '../types';
import { isRetryableApiError } from '../services/api';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returns true when the given ID is a backend PostgreSQL UUID. */
export function isUuid(id?: string | null): boolean {
  return Boolean(id && UUID_REGEX.test(id));
}

/** Returns true when the given ID is an unsynced client-generated temporary ID. */
export function isLocalTempId(id?: string | null): boolean {
  return !isUuid(id);
}

/** Generates a stable idempotency key for safe client-side retries without duplicate rows. */
export function generateClientRequestId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export interface SyncableRecord {
  id: string;
  syncStatus?: SyncStatus;
  syncError?: string;
  clientRequestId?: string;
}

interface QueueState<T> {
  updates: Record<string, Partial<T>>;
  deletes: string[];
}

/**
 * Persistent per-user offline mutation queue with serialization mutex, idempotency
 * deduplication, and automatic retry coordination.
 */
export class PendingSyncQueue<T extends SyncableRecord> {
  private prefix: string;
  private userId: string | null = null;
  private state: QueueState<T> = { updates: {}, deletes: [] };
  private flushLock: Promise<any> | null = null;
  private inFlightCreateIds = new Set<string>();

  constructor(prefix: string) {
    this.prefix = prefix;
  }

  private getStorageKey(userId?: string | null): string {
    return userId
      ? `@smartshetkari_queue_${this.prefix}_${userId}`
      : `@smartshetkari_queue_${this.prefix}_guest`;
  }

  private persist(): void {
    const key = getStorageKeyOrFallback(this.getStorageKey(this.userId));
    AsyncStorage.setItem(key, JSON.stringify(this.state)).catch((err) =>
      console.warn(`[syncQueue:${this.prefix}] Failed to persist queue:`, err)
    );
  }

  async setUser(userId?: string | null, clearAll = false): Promise<void> {
    this.userId = userId || null;
    const key = this.getStorageKey(this.userId);

    if (clearAll) {
      this.state = { updates: {}, deletes: [] };
      if (this.userId) {
        await AsyncStorage.removeItem(key).catch(() => {});
      }
      return;
    }

    try {
      const saved = await AsyncStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        this.state = {
          updates: parsed?.updates && typeof parsed.updates === 'object' ? parsed.updates : {},
          deletes: Array.isArray(parsed?.deletes) ? parsed.deletes : [],
        };
      } else {
        this.state = { updates: {}, deletes: [] };
      }
    } catch {
      this.state = { updates: {}, deletes: [] };
    }
  }

  recordUpdate(id: string, patch: Partial<T>): void {
    if (isLocalTempId(id)) return;
    this.state.updates[id] = { ...(this.state.updates[id] || {}), ...patch };
    this.persist();
  }

  clearUpdate(id: string): void {
    if (this.state.updates[id]) {
      delete this.state.updates[id];
      this.persist();
    }
  }

  recordDelete(id: string): void {
    if (isLocalTempId(id)) return;
    delete this.state.updates[id];
    if (!this.state.deletes.includes(id)) {
      this.state.deletes.push(id);
    }
    this.persist();
  }

  clearDelete(id: string): void {
    const idx = this.state.deletes.indexOf(id);
    if (idx !== -1) {
      this.state.deletes.splice(idx, 1);
      this.persist();
    }
  }

  hasPendingMutations(): boolean {
    return this.state.deletes.length > 0 || Object.keys(this.state.updates).length > 0;
  }

  markCreateInFlight(id: string): void {
    this.inFlightCreateIds.add(id);
  }

  unmarkCreateInFlight(id: string): void {
    this.inFlightCreateIds.delete(id);
  }

  /**
   * Serializes pending temp-ID uploads and returns the updated array without duplicate POSTs.
   */
  async flushCreates(
    localItems: T[],
    createOnServer: (item: T) => Promise<T>
  ): Promise<T[]> {
    if (this.flushLock) {
      await this.flushLock.catch(() => {});
    }

    const run = async () => {
      const tempItems = localItems.filter(
        (item) =>
          isLocalTempId(item.id) &&
          item.syncStatus !== 'failed' &&
          !this.inFlightCreateIds.has(item.id)
      );
      if (tempItems.length === 0) return localItems;

      let updated = [...localItems];
      const processedRequestIds = new Set<string>();

      for (const tempItem of tempItems) {
        if (tempItem.clientRequestId && processedRequestIds.has(tempItem.clientRequestId)) {
          continue;
        }
        if (tempItem.clientRequestId) {
          processedRequestIds.add(tempItem.clientRequestId);
        }

        try {
          const created = await createOnServer(tempItem);
          if (created && created.id) {
            updated = updated
              .filter((it) => it.id !== created.id || it.id === tempItem.id)
              .map((it) =>
                it.id === tempItem.id
                  ? { ...created, syncStatus: 'synced' as SyncStatus, syncError: undefined }
                  : it
              );
          }
        } catch (err: any) {
          const retryable = isRetryableApiError(err);
          updated = updated.map((it) =>
            it.id === tempItem.id
              ? {
                  ...it,
                  syncStatus: (retryable ? 'pending' : 'failed') as SyncStatus,
                  syncError: err?.message || 'Sync failed',
                }
              : it
          );
        }
      }
      return updated;
    };

    const p = run();
    this.flushLock = p;
    try {
      return await p;
    } finally {
      if (this.flushLock === p) this.flushLock = null;
    }
  }

  /**
   * Retries queued deletes and updates against the backend.
   */
  async flushMutations(
    updateOnServer: (id: string, patch: Partial<T>) => Promise<any>,
    deleteOnServer: (id: string) => Promise<any>
  ): Promise<void> {
    const pendingDeletes = [...this.state.deletes];
    for (const id of pendingDeletes) {
      try {
        await deleteOnServer(id);
        this.clearDelete(id);
      } catch (err) {
        if (!isRetryableApiError(err)) {
          this.clearDelete(id);
        }
      }
    }

    const pendingUpdateIds = Object.keys(this.state.updates);
    for (const id of pendingUpdateIds) {
      const patch = this.state.updates[id];
      if (!patch) continue;
      try {
        await updateOnServer(id, patch);
        this.clearUpdate(id);
      } catch (err) {
        if (!isRetryableApiError(err)) {
          this.clearUpdate(id);
        }
      }
    }
  }

  /**
   * Merges remote items with any remaining unsynced temp-ID creates, pending updates,
   * and pending deletes without duplicating records.
   */
  mergeWithRemote(remoteItems: T[], localItems: T[]): T[] {
    const deletedSet = new Set(this.state.deletes);
    const remoteIds = new Set(remoteItems.map((r) => r.id));
    const seenClientIds = new Set<string>();

    const unsyncedCreates = localItems.filter((item) => {
      if (!isLocalTempId(item.id)) return false;
      if (remoteIds.has(item.id)) return false;
      if (item.clientRequestId) {
        if (seenClientIds.has(item.clientRequestId)) return false;
        seenClientIds.add(item.clientRequestId);
      }
      return true;
    });

    const mergedRemote = remoteItems
      .filter((item) => !deletedSet.has(item.id))
      .map((item) => {
        const pendingPatch = this.state.updates[item.id];
        return pendingPatch
          ? { ...item, ...pendingPatch, syncStatus: 'pending' as SyncStatus }
          : { ...item, syncStatus: 'synced' as SyncStatus, syncError: undefined };
      });

    return [...unsyncedCreates, ...mergedRemote];
  }
}

function getStorageKeyOrFallback(k: string): string {
  return k;
}

// ---------------------------------------------------------------------------
// Global ordered background auto-sync coordinator
// ---------------------------------------------------------------------------
type SyncRunnerEntry = {
  order: number;
  sync: (force?: boolean) => Promise<void>;
  hasPending: () => boolean;
};

const syncRunners = new Map<string, SyncRunnerEntry>();
let autoSyncStarted = false;
let isGlobalSyncing = false;

export function registerAutoSyncRunner(
  key: string,
  order: number,
  sync: (force?: boolean) => Promise<void>,
  hasPending: () => boolean
) {
  syncRunners.set(key, { order, sync, hasPending });
  startAutoSyncMonitor();
}

export async function flushAllPendingSync(force = true): Promise<void> {
  if (isGlobalSyncing) return;
  isGlobalSyncing = true;
  try {
    const ordered = Array.from(syncRunners.values()).sort((a, b) => a.order - b.order);
    for (const runner of ordered) {
      await runner.sync(force).catch(() => {});
    }
  } finally {
    isGlobalSyncing = false;
  }
}

function hasAnyPendingSync(): boolean {
  for (const runner of syncRunners.values()) {
    if (runner.hasPending()) return true;
  }
  return false;
}

export function startAutoSyncMonitor() {
  if (autoSyncStarted) return;
  autoSyncStarted = true;

  if (Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('online', () => {
      flushAllPendingSync(true).catch(() => {});
    });
  }

  AppState.addEventListener('change', (nextState) => {
    if (nextState === 'active' && hasAnyPendingSync()) {
      flushAllPendingSync(true).catch(() => {});
    }
  });

  setInterval(() => {
    if (hasAnyPendingSync()) {
      flushAllPendingSync(true).catch(() => {});
    }
  }, 45000);
}
