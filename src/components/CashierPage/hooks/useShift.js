import { useState, useEffect, useCallback } from 'react';
import API from '../../../api/axios';
import { getMeta, setMeta } from '../../../utils/offlineDb';

const cacheKey = (userId) => `currentShift:${userId}`;

// ---- Shift gate ----
// The open shift is cached on the device. If /shifts/current fails with NO
// response (device offline), the cached shift is used so the cashier can keep
// selling. A real server answer (open or none) always wins and updates the cache.
export default function useShift({ isOnline = true, userId } = {}) {
    const [shift, setShift] = useState(null);
    const [shiftLoading, setShiftLoading] = useState(true);
    const [shiftCached, setShiftCached] = useState(false); // true = running on the cached copy

    const fetchShift = useCallback(async ({ silent = false } = {}) => {
        if (!silent) setShiftLoading(true);
        try {
            const res = await API.get('/shifts/current');
            setShift(res.data);
            setShiftCached(false);
            if (userId) setMeta(cacheKey(userId), res.data || null).catch(() => {});
        } catch (err) {
            if (!err.response) {
                // Offline. A silent re-check keeps whatever we already have.
                if (!silent && userId) {
                    const cached = await getMeta(cacheKey(userId)).catch(() => null);
                    const mine = cached && String(cached.openedBy?._id || cached.openedBy) === String(userId);
                    if (cached && cached.status === 'open' && mine) {
                        setShift(cached);
                        setShiftCached(true);
                    } else {
                        setShift(null);
                    }
                }
            } else {
                setShift(null);
                setShiftCached(false);
                if (userId) setMeta(cacheKey(userId), null).catch(() => {});
            }
        }
        if (!silent) setShiftLoading(false);
    }, [userId]);

    useEffect(() => { fetchShift(); }, [fetchShift]);

    // Back online while running on the cached shift: confirm it is still open.
    useEffect(() => {
        if (isOnline && shiftCached) fetchShift({ silent: true });
    }, [isOnline, shiftCached, fetchShift]);

    // Call after a successful close so a closed shift can never come back from the cache.
    const forgetShift = useCallback(() => {
        if (userId) setMeta(cacheKey(userId), null).catch(() => {});
    }, [userId]);

    return { shift, shiftLoading, shiftCached, fetchShift, forgetShift };
}
