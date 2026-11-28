import { useState, useEffect, useCallback } from 'react';
import { toast } from 'react-toastify';
import API from '../../../api/axios';
import { syncOfflineQueue, getQueuedSaleCount } from '../../../utils/offlineSync';
import { getMeta, setMeta } from '../../../utils/offlineDb';

// ---- Offline queue: keep the pending count current, and sync
// automatically the moment the connection is verified real (not just
// navigator.onLine flipping true, which can lag or false-positive).
// Also keeps a cached copy of "is credit allowed for this branch" so the
// Credit option still works with no connection. ----
export default function useOfflineSync({ isOnline, fetchProducts, branch }) {
    const [pendingSyncCount, setPendingSyncCount] = useState(0);
    const [syncing, setSyncing] = useState(false);
    const [allowCredit, setAllowCredit] = useState(false);

    const refreshPendingCount = useCallback(() => {
        getQueuedSaleCount().then(setPendingSyncCount).catch(() => {});
    }, []);

    useEffect(() => { refreshPendingCount(); }, [refreshPendingCount]);

    // Last known value first (works offline), then refresh whenever we're online.
    const creditKey = `allowCredit:${branch || 'none'}`;
    useEffect(() => {
        getMeta(creditKey).then((v) => setAllowCredit(!!v)).catch(() => {});
    }, [creditKey]);

    useEffect(() => {
        if (!isOnline) return;
        API.get('/branches/mine')
            .then((r) => {
                const v = !!r.data?.allowCredit;
                setAllowCredit(v);
                setMeta(creditKey, v).catch(() => {});
            })
            .catch(() => {});
    }, [isOnline, creditKey]);

    const runSync = useCallback(async () => {
        setSyncing(true);
        try {
            const result = await syncOfflineQueue();
            if (result.synced > 0) {
                toast.success(`Synced ${result.synced} offline sale${result.synced !== 1 ? 's' : ''}`);
                fetchProducts(); // stock counts may have shifted from the sync
            }
            if (result.discrepancies > 0) {
                toast.warn(`${result.discrepancies} synced sale(s) had a stock mismatch — check with your manager`);
            }
            // Reward shortfalls, missing customers, credit disabled since, etc.
            (result.warnings || []).slice(0, 3).forEach((w) => toast.warn(w, { autoClose: 10000 }));
            if ((result.warnings || []).length > 3) {
                toast.warn(`${result.warnings.length - 3} more sync warning(s) — check with your manager`);
            }
            if (result.failures?.length > 0) {
                const reason = result.failures[0]?.error;
                toast.error(`${result.failures.length} sale(s) failed to sync — still saved on this device${reason ? `: ${reason}` : ''}`);
            }
        } catch {
            // Sync failed outright (e.g. connection dropped again mid-sync) —
            // everything stays safely queued for the next attempt, silently.
        }
        refreshPendingCount();
        setSyncing(false);
    }, [fetchProducts, refreshPendingCount]);

    useEffect(() => {
        if (isOnline) runSync();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOnline]);

    return { pendingSyncCount, syncing, runSync, refreshPendingCount, allowCredit };
}
