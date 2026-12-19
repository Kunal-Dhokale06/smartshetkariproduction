import AsyncStorage from '@react-native-async-storage/async-storage';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Returns true when the given ID is a backend PostgreSQL UUID. */
export function isUuid(id?: string | null): boolean {
  return Boolean(id && UUID_REGEX.test(id));
}

/** Returns true when the given ID is an unsynced client-generated temporary ID. */
export function isLocalTempId(id?: string | null): boolean {
  return !isUuid(id);
}

interface QueueState<T> {
  updates: Record<string, Partial<T>>;
  deletes: string[];
}

/**
 * Lightweight per-user offline mutation queue persisted in AsyncStorage.
 * Ensures failed PUT/DELETE operations retry automatically on the next sync
 * and prevents stale server fetches from overwriting unpushed local edits.
 */
export class PendingSyncQueue<T extends { id: string }> {
  private prefix: string;
  private userId: string | null = null;
  private state: QueueState<T> = { updates: {}, deletes: [] };

  constructor(prefix: string) {
    this.prefix = prefix;
  }

  private getStorageKey(userId?: string | null): string {
    return userId
      ? `@smartshetkari_queue_${this.prefix}_${userId}`
      : `@smartshetkari_queue_${this.prefix}_guest`;
  }

  private persist(): void {
    const key = this.getStorageKey(this.userId);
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

  /**
   * Uploads any local items still carrying temporary IDs and returns the updated array.
   */
  async flushCreates(
    localItems: T[],
    createOnServer: (item: T) => Promise<T>
  ): Promise<T[]> {
    const tempItems = localItems.filter((item) => isLocalTempId(item.id));
    if (tempItems.length === 0) return localItems;

    let updated = [...localItems];
    for (const tempItem of tempItems) {
      try {
        const created = await createOnServer(tempItem);
        if (created && created.id) {
          updated = updated.map((it) => (it.id === tempItem.id ? created : it));
        }
      } catch {
        // Keep temp item locally; it will retry on next sync
      }
    }
    return updated;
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
      } catch {
        // Retry next sync
      }
    }

    const pendingUpdateIds = Object.keys(this.state.updates);
    for (const id of pendingUpdateIds) {
      const patch = this.state.updates[id];
      if (!patch) continue;
      try {
        await updateOnServer(id, patch);
        this.clearUpdate(id);
      } catch {
        // Retry next sync
      }
    }
  }

  /**
   * Merges remote items with any remaining unsynced temp-ID creates, pending updates,
   * and pending deletes so local edits are never lost on refresh.
   */
  mergeWithRemote(remoteItems: T[], localItems: T[]): T[] {
    const deletedSet = new Set(this.state.deletes);
    const unsyncedCreates = localItems.filter((item) => isLocalTempId(item.id));

    const mergedRemote = remoteItems
      .filter((item) => !deletedSet.has(item.id))
      .map((item) => {
        const pendingPatch = this.state.updates[item.id];
        return pendingPatch ? { ...item, ...pendingPatch } : item;
      });

    return [...unsyncedCreates, ...mergedRemote];
  }
}
