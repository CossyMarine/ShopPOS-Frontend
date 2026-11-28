// utils/offlineSync.js
import API from '../api/axios';
import { getQueuedSales, deleteQueuedSale, putQueuedSale, getQueuedSaleCount } from './offlineDb';
import { toSaleItem, unitQtyOf } from './packLine';

const r2 = (n) => Number(Number(n).toFixed(2));
const clamp = (n, lo, hi) => Math.min(Math.max(Number(n) || 0, lo), hi);
const sumLines = (items = []) => items.reduce((s, i) => s + (Number(i.lineTotal) || 0), 0);

// Builds the local record for one offline sale — everything finalizeSale
// needs on the server, captured NOW while it's still accurate, since the
// device may not reconnect for hours.
//
// payment = {
//   method: 'cash' | 'till' | 'both' | 'reward' | 'credit',
//   cashReceived, tillAmount, rewardAmount, rewardIdentifier,  // paid sales
//   earnIdentifier,                                            // customer to earn points
//   credit: { customerName, customerPhone, dueDate },          // credit sales
// }
export function buildOfflineSale({ cart, branch, customerId, customerName, shiftId, totalDue, payment = {} }) {
    const total = r2(Number(totalDue) || sumLines(cart));

    const base = {
        clientSaleId: crypto.randomUUID(),
        items: cart.map((c) => ({
            ...toSaleItem(c),
            promotionName: c.promotionName || null,
            originalUnitPrice: (c.originalPrice ?? c.unitPrice) / unitQtyOf(c),
        })),
        branch,
        customer: customerId || null,
        customerName: customerName || null,
        soldAt: new Date().toISOString(),
        shiftId,
        queuedAt: new Date().toISOString(),
    };

    // ---- Credit: goods leave, nothing collected ----
    if (payment.method === 'credit') {
        const name = String(payment.credit?.customerName || '').trim();
        return {
            ...base,
            customerName: name || base.customerName,
            credit: {
                customerName: name,
                customerPhone: String(payment.credit?.customerPhone || '').trim() || null,
                dueDate: payment.credit?.dueDate || null,
            },
        };
    }

    // ---- Paid: reward leg, then till leg, the rest is cash ----
    const reward = r2(clamp(payment.rewardAmount, 0, total));
    const till = r2(clamp(payment.tillAmount, 0, total - reward));
    const cash = r2(total - reward - till);
    const cashReceived = cash > 0 ? r2(Math.max(Number(payment.cashReceived) || cash, cash)) : 0;

    return {
        ...base,
        rewardIdentifier: String(payment.earnIdentifier || '').trim() || null,
        cashPayment: {
            // amountPaid stays as the full total so an older backend still accepts it
            amountPaid: total,
            cashAmount: cash,
            tillAmount: till,
            cashReceived,
            rewardAmount: reward,
            rewardIdentifier: reward > 0 ? String(payment.rewardIdentifier || '').trim() || null : null,
        },
    };
}

// A receipt-shaped object so <PrintReceipt> can print an offline sale. The
// real bill number is only assigned when the sale syncs, so this one carries
// a temporary OFFLINE-xxxxxx reference.
export function buildOfflineReceipt(sale, { totals, cashierName, branchName }) {
    const credit = sale.credit;
    const cp = sale.cashPayment || {};
    const total = r2(totals.totalDue);
    const changeGiven = !credit && cp.cashAmount > 0 ? r2(Math.max((cp.cashReceived || 0) - cp.cashAmount, 0)) : 0;

    const legs = [cp.cashAmount > 0 && 'cash', cp.tillAmount > 0 && 'manual_till', cp.rewardAmount > 0 && 'reward'].filter(Boolean);

    return {
        billId: `OFFLINE-${sale.clientSaleId.slice(0, 6).toUpperCase()}`,
        createdAt: sale.soldAt,
        cashierName: cashierName || '',
        branch: { name: branchName || '' },
        items: sale.items,
        subtotal: totals.netSubtotal,
        vatEnabled: !!totals.vatEnabled,
        vatRate: totals.vatRate,
        vatAmount: totals.vatAmount,
        totalDue: total,
        status: credit ? 'credit' : 'paid',
        amountPaid: credit ? 0 : total,
        changeGiven,
        paymentMethod: credit ? 'credit' : legs.length === 1 ? legs[0] : 'both',
        payments: credit ? [{ method: 'credit', amount: total, reference: `Credit — ${credit.customerName}` }] : [],
        creditCustomerName: credit?.customerName || null,
        creditCustomerPhone: credit?.customerPhone || null,
    };
}

export async function queueOfflineSale(sale) {
    await putQueuedSale(sale);
    return sale;
}

export { getQueuedSaleCount };

// Repairs sales queued by the old buggy build (amountPaid saved as NaN).
// Credit sales carry no cash payment, so they pass through untouched.
const withValidPayment = (s) => {
    if (s.credit) return s;
    if (Number(s.cashPayment?.amountPaid) > 0) return s;
    return { ...s, cashPayment: { ...(s.cashPayment || {}), amountPaid: sumLines(s.items) } };
};

// Sends every queued sale to the server in one request. Each one is
// resolved independently server-side, so a single bad line never blocks
// the rest of the backlog. Successes and duplicates are cleared from the
// local queue; failures stay queued for the next attempt.
export async function syncOfflineQueue() {
    const queued = await getQueuedSales();
    if (queued.length === 0) return { synced: 0, duplicate: 0, failed: 0, discrepancies: 0, warnings: [], failures: [] };

    // Oldest first — sells in the order they actually happened (FIFO stock).
    const sales = queued.map(withValidPayment).sort((a, b) => new Date(a.soldAt) - new Date(b.soldAt));

    const res = await API.post('/orders/sync-batch', { sales });
    const { results, summary } = res.data;

    await Promise.all(
        results
            .filter((r) => r.status === 'synced' || r.status === 'duplicate')
            .map((r) => deleteQueuedSale(r.clientSaleId))
    );

    const failures = results.filter((r) => r.status === 'failed');
    return { ...summary, warnings: summary.warnings || [], failures };
}
