/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { 
  onSnapshot, 
  doc, 
  collection, 
  setDoc, 
  deleteDoc,
  getDocs,
  writeBatch
} from 'firebase/firestore';
import { getFirestoreDb, handleFirestoreError, OperationType, withTimeout } from './firebase';
import { safeStorage } from './safeStorage';

const MAX_FIRESTORE_IMAGE_CHARS = 850_000; // Keep below Firestore 1MB per-document limit
const BATCH_CHUNK_SIZE = 40; // Safe batch size for both normal items and items with compressed images

/** Normalize store license key so phone & computer always share the exact same Firestore path */
export function normalizeStoreKey(licenseKey: string): string {
  return String(licenseKey || '').trim().toUpperCase();
}

/** Ensure document ID matches firestore.rules: ^[a-zA-Z0-9_-]{1,128}$ */
export function sanitizeFirestoreDocId(rawId: string, fallbackPrefix = 'item', index = 0): string {
  const cleaned = String(rawId || '')
    .trim()
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
  if (cleaned) return cleaned;
  return `${fallbackPrefix}-${Date.now()}-${index}`;
}

/**
 * Recursively strips `undefined` values, replaces NaN/Infinity with 0,
 * and drops oversized base64 imageUrl (>850KB) so Firestore setDoc/writeBatch never rejects a document.
 */
export function sanitizeForFirestore<T = any>(value: T): T {
  if (value === null || value === undefined) {
    return null as T;
  }
  if (typeof value === 'number') {
    return (Number.isFinite(value) ? value : 0) as T;
  }
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => sanitizeForFirestore(item)) as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(value as Record<string, any>)) {
      if (v === undefined) continue;
      if (k === 'imageUrl' && typeof v === 'string' && v.length > MAX_FIRESTORE_IMAGE_CHARS) {
        console.warn(`[firebaseSync] Dropping oversized imageUrl (${v.length} chars) so product still syncs.`);
        continue;
      }
      if (k === 'proofImage' && typeof v === 'string' && v.length > MAX_FIRESTORE_IMAGE_CHARS) {
        console.warn(`[firebaseSync] Dropping oversized proofImage (${v.length} chars) so record still syncs.`);
        continue;
      }
      out[k] = sanitizeForFirestore(v);
    }
    return out as T;
  }
  return value;
}

export interface BatchSyncResult {
  savedCount: number;
  failedCount: number;
  deletedCount: number;
  synced: boolean;
}

// Helper to save a single document in a subcollection under a store (Multi-tenant Cloud Sync)
export async function saveStoreDocument(
  licenseKey: string,
  collectionName: string,
  docId: string,
  data: any
): Promise<boolean> {
  const cleanKey = normalizeStoreKey(licenseKey);
  const cleanCol = String(collectionName || '').trim();
  const cleanDocId = sanitizeFirestoreDocId(docId, cleanCol);
  if (!cleanKey || !cleanCol || !cleanDocId) return false;

  const db = getFirestoreDb();
  if (!db) return false;
  const path = `stores/${cleanKey}/${cleanCol}/${cleanDocId}`;
  try {
    const cleanData = sanitizeForFirestore({ ...data, id: cleanDocId });
    const docRef = doc(db, 'stores', cleanKey, cleanCol, cleanDocId);
    await withTimeout(setDoc(docRef, cleanData), 10000);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return false;
  }
}

/**
 * Reliable chunked Firestore batch sync for restoring/importing collections (e.g., products backup).
 * - Strips all `undefined` fields so setDoc/writeBatch never fails silently.
 * - Writes in small batches (with per-doc fallback if a batch fails).
 * - When `replaceAll` is true, removes stale cloud documents ONLY after all new writes succeed.
 */
export async function syncRestoreCollectionBatch<T extends { id: string }>(
  licenseKey: string,
  collectionName: string,
  items: T[],
  replaceAll = false
): Promise<BatchSyncResult> {
  const cleanKey = normalizeStoreKey(licenseKey);
  const cleanCol = String(collectionName || '').trim();
  if (!cleanKey || !cleanCol) {
    return { savedCount: 0, failedCount: items.length, deletedCount: 0, synced: false };
  }

  const db = getFirestoreDb();
  if (!db) {
    return { savedCount: 0, failedCount: items.length, deletedCount: 0, synced: false };
  }

  const preparedItems = items.map((item, idx) => {
    const docId = sanitizeFirestoreDocId(item.id, cleanCol, idx);
    return {
      docId,
      data: sanitizeForFirestore({ ...item, id: docId }),
    };
  });

  const keepIds = new Set(preparedItems.map((entry) => entry.docId));
  let savedCount = 0;
  let failedCount = 0;
  let deletedCount = 0;

  for (let i = 0; i < preparedItems.length; i += BATCH_CHUNK_SIZE) {
    const chunk = preparedItems.slice(i, i + BATCH_CHUNK_SIZE);
    try {
      const batch = writeBatch(db);
      for (const entry of chunk) {
        const docRef = doc(db, 'stores', cleanKey, cleanCol, entry.docId);
        batch.set(docRef, entry.data);
      }
      await withTimeout(batch.commit(), 15000);
      savedCount += chunk.length;
    } catch (batchErr) {
      console.warn(`[firebaseSync] Batch commit failed for ${cleanCol} chunk ${i}, retrying individually:`, batchErr);
      for (const entry of chunk) {
        const ok = await saveStoreDocument(cleanKey, cleanCol, entry.docId, entry.data);
        if (ok) savedCount++;
        else failedCount++;
      }
    }
  }

  // Only purge old stale docs when doing a full replace AND new items uploaded cleanly
  if (replaceAll && failedCount === 0 && preparedItems.length > 0) {
    try {
      const colRef = collection(db, 'stores', cleanKey, cleanCol);
      const snap = await withTimeout(getDocs(colRef), 10000);
      const staleIds: string[] = [];
      snap.forEach((docSnap) => {
        if (!keepIds.has(docSnap.id) && docSnap.id !== '__reset_sentinel__') {
          staleIds.push(docSnap.id);
        }
      });

      for (let i = 0; i < staleIds.length; i += BATCH_CHUNK_SIZE) {
        const chunk = staleIds.slice(i, i + BATCH_CHUNK_SIZE);
        try {
          const delBatch = writeBatch(db);
          for (const staleId of chunk) {
            delBatch.delete(doc(db, 'stores', cleanKey, cleanCol, staleId));
          }
          await withTimeout(delBatch.commit(), 12000);
          deletedCount += chunk.length;
        } catch {
          await Promise.allSettled(
            chunk.map((staleId) =>
              withTimeout(deleteDoc(doc(db, 'stores', cleanKey, cleanCol, staleId)), 6000)
            )
          );
          deletedCount += chunk.length;
        }
      }
    } catch (cleanErr) {
      console.warn(`[firebaseSync] Could not clean stale docs in ${cleanCol}:`, cleanErr);
    }
  }

  return {
    savedCount,
    failedCount,
    deletedCount,
    synced: failedCount === 0 && savedCount === preparedItems.length,
  };
}

// Helper to delete a single document in a subcollection under a store
export async function deleteStoreDocument(licenseKey: string, collectionName: string, docId: string): Promise<boolean> {
  const cleanKey = normalizeStoreKey(licenseKey);
  const cleanCol = String(collectionName || '').trim();
  const cleanDocId = sanitizeFirestoreDocId(docId, cleanCol);
  if (!cleanKey || !cleanCol || !cleanDocId) return false;

  const db = getFirestoreDb();
  if (!db) return false;
  const path = `stores/${cleanKey}/${cleanCol}/${cleanDocId}`;
  try {
    const docRef = doc(db, 'stores', cleanKey, cleanCol, cleanDocId);
    await withTimeout(deleteDoc(docRef), 10000);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
    return false;
  }
}

// Helper to save store settings document
export async function saveStoreSettings(licenseKey: string, settings: any): Promise<boolean> {
  const cleanKey = normalizeStoreKey(licenseKey);
  if (!cleanKey || !settings) return false;

  const db = getFirestoreDb();
  if (!db) return false;
  const path = `stores/${cleanKey}/config/settings`;
  try {
    const docRef = doc(db, 'stores', cleanKey, 'config', 'settings');
    await withTimeout(setDoc(docRef, sanitizeForFirestore(settings)), 10000);
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return false;
  }
}

// Real-time synchronization helper for collections with anti-resurrection and ghost-record purging
export function syncStoreCollection<T extends { id: string }>(
  licenseKey: string,
  collectionName: string,
  onUpdate: (data: T[]) => void,
  _defaultSeed: T[]
): () => void {
  const cleanKey = normalizeStoreKey(licenseKey);
  const cleanCol = String(collectionName || '').trim();
  if (!cleanKey || !cleanCol) {
    return () => {};
  }

  const db = getFirestoreDb();
  if (!db) {
    return () => {};
  }

  try {
    const colRef = collection(db, 'stores', cleanKey, cleanCol);
    const path = `stores/${cleanKey}/${cleanCol}`;
    const seedFlagKey = `store_seeded_${cleanKey}_${cleanCol}`;

    // Always mark seeded as true so empty collections NEVER re-upload demo seed data
    localStorage.setItem(seedFlagKey, 'true');

    // Set up real-time onSnapshot listener
    const unsubscribe = onSnapshot(colRef, (snapshot) => {
      if (snapshot.empty) {
        // Protect local data from being wiped by an empty offline cache snapshot on startup
        if (snapshot.metadata.fromCache) {
          return;
        }
        onUpdate([]);
      } else {
        localStorage.setItem(seedFlagKey, 'true');
        const items: T[] = [];
        snapshot.forEach((docSnap) => {
          const rawData = docSnap.data() as any;
          if (!rawData) return;

          // Automatically hard-delete soft-deleted ghost records from Firestore
          // so older desktop installations (1-month-old versions) never see deleted customers/debts/products
          if (rawData.isDeleted === true || (cleanCol === 'customers' && rawData.isActive === false)) {
            const ghostId = String(docSnap.id || rawData.id || '').trim();
            if (ghostId) {
              deleteDoc(doc(db, 'stores', cleanKey, cleanCol, ghostId)).catch(() => {});
            }
            return;
          }

          if (docSnap.id === '__reset_sentinel__' || rawData.isResetSentinel === true) {
            return;
          }

          items.push({ ...rawData, id: rawData.id || docSnap.id } as T);
        });
        onUpdate(items);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    });

    return unsubscribe;
  } catch {
    return () => {};
  }
}

// Real-time synchronization helper for the single settings document
export function syncStoreSettings(
  licenseKey: string,
  onUpdate: (settings: any) => void,
  defaultSettings: any,
  onCloudResetDetected?: (resetTimestamp: string) => void
): () => void {
  const cleanKey = normalizeStoreKey(licenseKey);
  if (!cleanKey) {
    return () => {};
  }

  const db = getFirestoreDb();
  if (!db) {
    return () => {};
  }

  try {
    const docRef = doc(db, 'stores', cleanKey, 'config', 'settings');
    const path = `stores/${cleanKey}/config/settings`;

    const unsubscribe = onSnapshot(docRef, (docSnap) => {
      if (!docSnap.exists()) {
        setDoc(docRef, sanitizeForFirestore(defaultSettings)).catch(() => {});
        onUpdate(defaultSettings);
      } else {
        const cloudSettings = docSnap.data();
        if (cloudSettings?.lastCloudResetAt) {
          const localLastReset = localStorage.getItem('sanad_last_cloud_reset_at') || '';
          if (cloudSettings.lastCloudResetAt > localLastReset) {
            localStorage.setItem('sanad_last_cloud_reset_at', cloudSettings.lastCloudResetAt);
            localStorage.setItem('sanad_cloud_reset_lock', 'true');
            if (onCloudResetDetected) {
              onCloudResetDetected(cloudSettings.lastCloudResetAt);
            }
          }
        }
        onUpdate(cloudSettings);
      }
    }, (error) => {
      handleFirestoreError(error, OperationType.GET, path);
    });

    return unsubscribe;
  } catch {
    return () => {};
  }
}

// Comprehensive Cloud + Local Wipe for a Store (Preserves License & Store Settings)
export async function wipeStoreCloudAndLocalData(
  licenseKey: string,
  hwid?: string,
  knownIds?: {
    products?: string[];
    customers?: string[];
    invoices?: string[];
    payments?: string[];
    transactions?: string[];
    maintenanceOrders?: string[];
  },
  currentSettings?: any,
  onProgress?: (stepLabel: string, deletedCount: number) => void
): Promise<{ success: boolean; deletedCount: number; resetTimestamp: string }> {
  const resetTimestamp = new Date().toISOString();
  let deletedCount = 0;

  const collectionsToWipe = [
    'products',
    'customers',
    'invoices',
    'payments',
    'transactions',
    'maintenanceOrders',
    'sales',
    'purchases',
    'suppliers',
    'maintenance'
  ];

  // 1. Set anti-resurrection lock & seed flags in localStorage immediately
  localStorage.setItem('sanad_cloud_reset_lock', 'true');
  localStorage.setItem('sanad_last_cloud_reset_at', resetTimestamp);

  const normalizedKey = normalizeStoreKey(licenseKey);
  const storeIds = Array.from(
    new Set([normalizedKey, licenseKey, hwid].map(s => String(s || '').trim()).filter(Boolean))
  );

  for (const sid of storeIds) {
    for (const col of collectionsToWipe) {
      localStorage.setItem(`store_seeded_${sid}_${col}`, 'true');
    }
  }

  // 2. Wipe localStorage data keys (Set to empty arrays '[]' so initializers never load SEED_* data)
  safeStorage.setItem('smart_accounting_products', '[]');
  safeStorage.setItem('smart_accounting_customers', '[]');
  safeStorage.setItem('smart_accounting_invoices', '[]');
  safeStorage.setItem('smart_accounting_payments', '[]');
  safeStorage.setItem('smart_accounting_transactions', '[]');
  safeStorage.setItem('smart_accounting_maintenance', '[]');

  const db = getFirestoreDb();
  if (db) {
    // Known IDs + Default Seed IDs to explicitly delete even if getDocs is cached
    const explicitIdsByCol: Record<string, Set<string>> = {
      products: new Set(['p1', 'p2', 'p3', 'p4', 'p5', 'p6', ...(knownIds?.products || [])]),
      customers: new Set(['c1', 'c2', 'c3', ...(knownIds?.customers || [])]),
      invoices: new Set(['inv-1001', 'inv-1002', ...(knownIds?.invoices || [])]),
      payments: new Set(['pay-1', ...(knownIds?.payments || [])]),
      transactions: new Set(['t1', 't2', 't3', 't4', 't5', ...(knownIds?.transactions || [])]),
      maintenanceOrders: new Set([...(knownIds?.maintenanceOrders || [])])
    };

    for (const storeId of storeIds) {
      for (const colName of collectionsToWipe) {
        if (onProgress) {
          onProgress(`جاري مسح سجل (${colName}) من السحابة...`, deletedCount);
        }

        const idsToDelete = new Set<string>(explicitIdsByCol[colName] || []);

        try {
          const subColRef = collection(db, 'stores', storeId, colName);
          const snap = await withTimeout(getDocs(subColRef), 4000);
          snap.docs.forEach(d => {
            if (d.id) idsToDelete.add(d.id);
          });
        } catch {
          // Proceed with explicit IDs even if getDocs timed out
        }

        const idArray = Array.from(idsToDelete).filter(Boolean);
        // Delete in parallel batches of 15 for high speed
        for (let i = 0; i < idArray.length; i += 15) {
          const batch = idArray.slice(i, i + 15);
          await Promise.allSettled(
            batch.map(docId =>
              withTimeout(deleteDoc(doc(db, 'stores', storeId, colName, docId)), 2500)
            )
          );
          deletedCount += batch.length;
          if (onProgress) {
            onProgress(`تم تطهير (${colName}) من السحابة...`, deletedCount);
          }
        }
      }
    }

    // Also save the reset timestamp into cloud store settings so other devices detect the reset
    if (normalizedKey && currentSettings) {
      try {
        const updatedSettings = sanitizeForFirestore({
          ...currentSettings,
          lastCloudResetAt: resetTimestamp
        });
        safeStorage.setItem('smart_accounting_settings', JSON.stringify(updatedSettings));
        await withTimeout(
          setDoc(doc(db, 'stores', normalizedKey, 'config', 'settings'), updatedSettings),
          4000
        );
      } catch {
        // Ignore offline setting write error
      }
    }
  }

  return { success: true, deletedCount, resetTimestamp };
}
