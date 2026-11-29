import { useState, useEffect } from 'react';
import { toast } from 'react-toastify';
import { Lock, X, AlertTriangle, WifiOff, Clock } from 'lucide-react';
import API from '../../api/axios';

// "29 Nov 2026, 08:00 am" — Nairobi time, same as the receipts
const fmtDateTime = (d) =>
    new Date(d).toLocaleString('en-KE', {
        timeZone: 'Africa/Nairobi',
        day: '2-digit', month: 'short', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
    });

// 8 hours · 8 hours 12 minutes · 45 minutes
const fmtDuration = (ms) => {
    const totalMin = Math.max(Math.floor(ms / 60000), 0);
    const h = Math.floor(totalMin / 60);
    const m = totalMin % 60;
    const parts = [];
    if (h > 0) parts.push(`${h} hour${h !== 1 ? 's' : ''}`);
    if (m > 0 || h === 0) parts.push(`${m} minute${m !== 1 ? 's' : ''}`);
    return parts.join(' ');
};

export default function CloseShiftModal({ open, shiftId, openedAt, onClose, onClosed, isOnline = true, pendingCount = 0, onSyncNow }) {
    const [summary, setSummary] = useState(null);
    const [closingCashCount, setClosingCashCount] = useState('');
    const [notes, setNotes] = useState('');
    const [closing, setClosing] = useState(false);
    const [now, setNow] = useState(Date.now());

    // The Z-report is built on the server from synced sales, so it can only be
    // trusted when we're online AND every offline sale has been uploaded.
    const blocked = !isOnline || pendingCount > 0;

    useEffect(() => {
        if (open && shiftId && isOnline) {
            API.get(`/shifts/${shiftId}/summary`).then((res) => setSummary(res.data)).catch(() => {});
        }
    }, [open, shiftId, isOnline, pendingCount]);

    // Keep "open for …" and the end time current while the modal is showing
    useEffect(() => {
        if (!open) return;
        setNow(Date.now());
        const id = setInterval(() => setNow(Date.now()), 30000);
        return () => clearInterval(id);
    }, [open]);

    if (!open) return null;

    const handleClose = async () => {
        if (blocked) return;
        if (closingCashCount === '' || isNaN(closingCashCount)) return toast.error('Enter the counted cash amount');
        setClosing(true);
        try {
            await API.post(`/shifts/${shiftId}/close`, { closingCashCount: Number(closingCashCount), notes });
            toast.success('Shift closed');
            onClosed();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to close shift');
        }
        setClosing(false);
    };

    const hasCredit = summary && (summary.creditGiven > 0 || summary.creditCollected > 0);

    // Prefer the shift we already have on the till (works offline), else the server summary
    const started = openedAt || summary?.openedAt;

    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-gray-200 max-h-[95vh] overflow-y-auto">
                <div className="flex justify-between items-center mb-4">
                    <h3 className="text-base font-black text-gray-800 flex items-center gap-2">
                        <Lock size={18} className="text-orange-500" /> Close Shift (Z-Report)
                    </h3>
                    <button onClick={onClose} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
                </div>

                {started && (
                    <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 mb-4 flex items-start gap-2.5">
                        <Clock size={15} className="text-blue-500 mt-0.5 shrink-0" />
                        <div className="text-xs text-blue-900 space-y-0.5">
                            <p className="font-bold">
                                This shift has been open for {fmtDuration(now - new Date(started).getTime())}
                            </p>
                            <p>From: <span className="font-semibold">{fmtDateTime(started)}</span></p>
                            <p>To: <span className="font-semibold">{fmtDateTime(now)}</span></p>
                        </div>
                    </div>
                )}

                {blocked && (
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-4 flex items-start gap-2">
                        <WifiOff size={14} className="text-amber-600 mt-0.5 shrink-0" />
                        <div className="text-xs text-amber-800">
                            {!isOnline ? (
                                <p>You're offline. Reconnect to close your shift, so the Z-report includes every sale.</p>
                            ) : (
                                <>
                                    <p>{pendingCount} offline sale{pendingCount !== 1 ? 's' : ''} still waiting to sync. Sync first so the Z-report is correct.</p>
                                    {onSyncNow && (
                                        <button onClick={onSyncNow} className="mt-1.5 font-bold underline">Sync now</button>
                                    )}
                                    <p className="mt-1 text-amber-700">If it won't sync, ask your manager.</p>
                                </>
                            )}
                        </div>
                    </div>
                )}

                {summary && isOnline ? (
                    <div className="bg-gray-50 rounded-xl p-3.5 mb-4 space-y-1.5 text-xs">
                        <Row label="Cash Sales" value={summary.cashSales} />
                        <Row label="Till Sales" value={summary.tillSales} />
                        <Row label="Prompt (STK)" value={summary.promptSales} />
                        <Row label="Reward Payments" value={summary.rewardSales} />
                        <Row label="Petty Cash Out" value={-summary.pettyCashOut} />

                        {hasCredit && (
                            <div className="pt-1.5 mt-1.5 border-t border-gray-200 space-y-1.5">
                                <Row label="Given on Credit (not cash)" value={summary.creditGiven} rose />
                                {summary.creditCollected > 0 && (
                                    <Row label="Credit paid back (in cash/till above)" value={summary.creditCollected} />
                                )}
                                <Row label="Total Sales (incl. credit)" value={summary.salesTotal} bold />
                            </div>
                        )}

                        <div className="pt-1.5 border-t border-gray-200 flex justify-between font-black text-gray-900">
                            <span>Expected Cash in Drawer</span>
                            <span>KES {summary.expectedCash.toLocaleString()}</span>
                        </div>
                        <div className="flex justify-between text-gray-500">
                            <span>Today's Sales / Voids</span>
                            <span>{summary.ordersCount} / {summary.voidCount}</span>
                        </div>
                    </div>
                ) : (
                    <p className="text-xs text-gray-400 mb-4">{isOnline ? 'Loading summary…' : 'Summary needs a connection.'}</p>
                )}

                <label className="text-xs font-semibold text-gray-400 mb-1 block">Counted Cash (KES)</label>
                <input type="number" autoFocus value={closingCashCount} onChange={(e) => setClosingCashCount(e.target.value)}
                    placeholder="Physically count the drawer" disabled={blocked}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-bold text-center focus:outline-none focus:border-orange-500 mb-3 disabled:opacity-50" />

                {summary && !blocked && closingCashCount !== '' && !isNaN(closingCashCount) && Number(closingCashCount) !== summary.expectedCash && (
                    <p className="flex items-center gap-1.5 text-xs font-bold text-amber-600 bg-amber-50 px-2.5 py-1.5 rounded-lg mb-3">
                        <AlertTriangle size={13} />
                        Variance: KES {(Number(closingCashCount) - summary.expectedCash).toLocaleString()}
                    </p>
                )}

                <textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)"
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2 text-xs mb-4" rows={2} />

                <button onClick={handleClose} disabled={closing || blocked}
                    className="w-full bg-red-500 hover:bg-red-600 text-white py-2.5 rounded-xl text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed">
                    {closing ? 'Closing…' : 'Close Shift & Print Z-Report'}
                </button>
            </div>
        </div>
    );
}

function Row({ label, value, rose, bold }) {
    return (
        <div className={`flex justify-between ${rose ? 'text-rose-600' : 'text-gray-600'}`}>
            <span className={bold ? 'font-bold' : ''}>{label}</span>
            <span className={`font-bold ${rose ? 'text-rose-600' : 'text-gray-800'}`}>KES {Number(value).toLocaleString()}</span>
        </div>
    );
}
