import { useState, useEffect, useCallback, useRef } from 'react';
import { toast } from 'react-toastify';
import { packPromoPrice, portionPromoPrice, unitQtyOf } from '../../../utils/packLine';

const HOLD_MS = 60 * 60 * 1000;   // a held sale lives 1 hour
const GRACE_MS = 15 * 60 * 1000;  // then stays restorable for 15 more minutes
const WARN_MS = 5 * 60 * 1000;    // "expiring soon" toast
const MAX_HELD = 5;

const read = (key) => {
    try { const a = JSON.parse(localStorage.getItem(key)); return Array.isArray(a) ? a : []; }
    catch { return []; }
};
const write = (key, list) => {
    try { localStorage.setItem(key, JSON.stringify(list)); return true; }
    catch { return false; }
};
const stamp = (t) => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function useHeldSales({ branch, shiftId }) {
    // Scoped to branch + shift, so drafts never leak to another cashier or the next shift
    const key = shiftId ? `heldSales:${branch}:${shiftId}` : null;
    const [held, setHeld] = useState([]);
    const [now, setNow] = useState(Date.now());
    const warned = useRef(new Set());

    useEffect(() => { setHeld(key ? read(key) : []); }, [key]);

    // localStorage is the source of truth. Always write first, only then update state.
    const commit = useCallback((next) => {
        if (!key) return false;
        if (!write(key, next)) {
            toast.error('Could not save the held sale (browser storage full or blocked). Cart kept.');
            return false;
        }
        setHeld(next);
        return true;
    }, [key]);

    // Expiry uses timestamps (not setTimeout) so it survives refreshes.
    useEffect(() => {
        if (!key) return;
        const tick = () => {
            const t = Date.now();
            setNow(t);
            const list = read(key);
            const kept = list.filter((h) => t < h.expiresAt + GRACE_MS); // purge after grace
            if (kept.length !== list.length) { write(key, kept); setHeld(kept); }
            kept.forEach((h) => {
                const left = h.expiresAt - t;
                if (left > 0 && left <= WARN_MS && !warned.current.has(h.id)) {
                    warned.current.add(h.id);
                    toast.warning(`"${h.label}" expires in ${Math.ceil(left / 60000)} min`);
                }
            });
        };
        tick();
        const id = setInterval(tick, 15000);
        const onVisible = () => { if (document.visibilityState === 'visible') tick(); };
        const onStorage = (e) => { if (e.key === key) setHeld(read(key)); };
        document.addEventListener('visibilitychange', onVisible);
        window.addEventListener('storage', onStorage);
        return () => {
            clearInterval(id);
            document.removeEventListener('visibilitychange', onVisible);
            window.removeEventListener('storage', onStorage);
        };
    }, [key]);

    // ---- Hold the current cart. Returns true if saved. ----
    const hold = (cart, label) => {
        if (!cart.length) { toast.error('Nothing to hold'); return false; }
        const t = Date.now();
        const list = read(key).filter((h) => t < h.expiresAt + GRACE_MS);
        if (list.filter((h) => t < h.expiresAt).length >= MAX_HELD) {
            toast.error(`Maximum ${MAX_HELD} held sales. Resume or cancel one first.`);
            return false;
        }
        return commit([...list, {
            id: crypto.randomUUID(),
            label: label || `Held ${stamp(t)}`,
            cart, heldAt: t, expiresAt: t + HOLD_MS,
        }]);
    };

    // ---- Take a draft out of storage. If the till already has items, they are
    // swapped into a new draft in the same write, so nothing is ever lost. ----
    const resume = (id, currentCart = []) => {
        const list = read(key);
        const draft = list.find((h) => h.id === id);
        if (!draft) return null;
        const next = list.filter((h) => h.id !== id);
        if (currentCart.length) {
            const t = Date.now();
            next.push({ id: crypto.randomUUID(), label: `Held ${stamp(t)}`, cart: currentCart, heldAt: t, expiresAt: t + HOLD_MS });
        }
        return commit(next) ? draft : null;
    };

    // ---- Cancel (discard) a draft ----
    const cancel = (id) => commit(read(key).filter((h) => h.id !== id));

    // ---- Shift closed: drop everything ----
    const clearAll = () => { try { if (key) localStorage.removeItem(key); } catch { /* ignore */ } setHeld([]); };

    const active = held.filter((h) => now < h.expiresAt);
    const expired = held.filter((h) => now >= h.expiresAt && now < h.expiresAt + GRACE_MS);

    return { active, expired, now, hold, resume, cancel, clearAll, count: active.length + expired.length };
}

// ---- Re-check a draft against the live catalog before it goes back in the cart ----
// Drops removed products, caps quantity to current stock (online only), refreshes prices.
// NOTE: assumes products expose `packs` and `portions` arrays. Rename if yours differ.
export function rebuildLines(lines, products, isOnline) {
    const out = [], notes = [], used = {};
    for (const l of lines) {
        const p = products.find((x) => x._id === l.productId);
        if (!p) { notes.push(`${l.displayName}: no longer available, removed`); continue; }

        let unitPrice = l.unitPrice;
        if (l.packId) { const k = p.packs?.find((k) => k._id === l.packId); if (k) unitPrice = packPromoPrice(p, k); }
        else if (l.portionId) { const k = p.portions?.find((k) => k._id === l.portionId); if (k) unitPrice = portionPromoPrice(p, k); }
        else unitPrice = p.activePromotion?.effectivePrice ?? p.sellingPrice;

        let qty = l.quantity;
        const size = unitQtyOf(l);
        if (isOnline) {
            const free = (p.currentStock ?? 0) - (used[p._id] || 0);
            const maxQty = Math.floor(Number((free / size).toFixed(3)));
            if (maxQty <= 0) { notes.push(`${l.displayName}: out of stock, removed`); continue; }
            if (qty > maxQty) { notes.push(`${l.displayName}: only ${maxQty} left, reduced`); qty = maxQty; }
        }
        used[p._id] = (used[p._id] || 0) + qty * size;

        if (Number(unitPrice) !== Number(l.unitPrice)) notes.push(`${l.displayName}: price changed to ${unitPrice}`);
        out.push({ ...l, unitPrice, originalPrice: l.originalPrice, quantity: qty, lineTotal: unitPrice * qty });
    }
    return { lines: out, notes };
}
