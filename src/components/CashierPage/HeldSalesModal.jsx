import { useState } from 'react';
import { X, Play, Trash2 } from 'lucide-react';

const minsLeft = (ms) => Math.max(0, Math.ceil(ms / 60000));

function Row({ h, now, currency, isExpired, onResume, onCancel }) {
    const [confirming, setConfirming] = useState(false);
    const items = h.cart.reduce((s, i) => s + i.quantity, 0);
    const total = h.cart.reduce((s, i) => s + i.lineTotal, 0);
    const left = minsLeft(h.expiresAt - now);
    const tone = isExpired ? 'text-red-600' : left <= 2 ? 'text-red-600' : left <= 10 ? 'text-amber-600' : 'text-gray-500';

    return (
        <div className={`p-3 rounded-xl border ${isExpired ? 'border-red-200 bg-red-50' : 'border-gray-200 bg-white'}`}>
            <div className="flex justify-between items-start gap-2">
                <div className="min-w-0">
                    <p className="font-extrabold text-sm text-gray-900 truncate">{h.label}</p>
                    <p className="text-xs text-gray-500">{items} items · {total.toLocaleString()} {currency}</p>
                    <p className={`text-xs font-bold mt-0.5 ${tone}`}>
                        {isExpired ? 'Expired — restore it now or it is deleted' : `${left} min left`}
                    </p>
                </div>
                <div className="flex gap-2 shrink-0">
                    <button onClick={() => onResume(h.id)}
                        className="px-3 py-2 bg-brand-orange text-white rounded-lg text-xs font-extrabold flex items-center gap-1">
                        <Play size={12} /> {isExpired ? 'Restore' : 'Resume'}
                    </button>
                    {confirming ? (
                        <button onClick={() => onCancel(h.id)} onBlur={() => setConfirming(false)} autoFocus
                            className="px-3 py-2 bg-red-600 text-white rounded-lg text-xs font-extrabold">
                            Confirm
                        </button>
                    ) : (
                        <button onClick={() => setConfirming(true)}
                            className="px-3 py-2 bg-red-50 text-red-500 rounded-lg text-xs font-bold flex items-center gap-1">
                            <Trash2 size={12} /> Cancel
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}

export default function HeldSalesModal({ open, onClose, active, expired, now, currency, onResume, onCancel }) {
    if (!open) return null;
    const empty = active.length === 0 && expired.length === 0;
    return (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
            <div className="bg-gray-50 rounded-2xl w-full max-w-md max-h-[80vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
                <div className="p-4 flex items-center justify-between border-b border-gray-200">
                    <h2 className="font-extrabold text-gray-900">Held sales</h2>
                    <button onClick={onClose}><X size={18} /></button>
                </div>
                <div className="p-3 space-y-2 overflow-y-auto">
                    {empty && <p className="text-center text-gray-400 text-xs py-8">No held sales</p>}
                    {active.map((h) => (
                        <Row key={h.id} h={h} now={now} currency={currency} onResume={onResume} onCancel={onCancel} />
                    ))}
                    {expired.map((h) => (
                        <Row key={h.id} h={h} now={now} currency={currency} isExpired onResume={onResume} onCancel={onCancel} />
                    ))}
                </div>
            </div>
        </div>
    );
}
