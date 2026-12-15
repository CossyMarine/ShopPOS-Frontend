// src/components/Cashier/CreditHistoryPanel.jsx
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { toast } from 'react-toastify';
import { Search, Download, ChevronLeft, ChevronRight, HandCoins, BookOpen, Ban } from 'lucide-react';
import API from '../../api/axios';
import { createSocket } from '../../lib/socket';
import { formatKenyanDateTime } from '../../utils/formatDate';

const kes = (n) => `KES ${Number(n || 0).toLocaleString('en-KE')}`;
const day = (back = 0) =>
    new Date(Date.now() - back * 864e5).toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });

const METHOD = { cash: 'Cash', manual_till: 'Till', mpesa_till: 'M-Pesa' };
const TYPE = {
    given:   { label: 'Credit given',     Icon: BookOpen,  tone: 'text-rose-600 bg-rose-50' },
    payment: { label: 'Payment received', Icon: HandCoins, tone: 'text-emerald-600 bg-emerald-50' },
    voided:  { label: 'Bill voided',      Icon: Ban,       tone: 'text-gray-500 bg-gray-100' },
};
const PRESETS = [
    { id: 'today', label: 'Today', back: 0 },
    { id: '7d', label: '7 days', back: 6 },
    { id: '30d', label: '30 days', back: 29 },
    { id: '1y', label: '1 year', back: 364 },
    { id: 'custom', label: 'Custom' },
];
const selectCls = 'border border-gray-200 rounded-lg px-3 py-2 text-xs bg-gray-50 font-semibold text-gray-700';

export default function CreditHistoryPanel({
    endpoint,
    exportEndpoint = null,
    customer = null,
    branchId = null,
    showPeople = false,   // admin: "done by" dropdown
    mineToggle = false,   // cashier: Everyone / Only me
    defaultPreset = 'today',
}) {
    const initBack = PRESETS.find((p) => p.id === defaultPreset)?.back ?? 0;
    const [preset, setPreset] = useState(defaultPreset);
    const [from, setFrom] = useState(day(initBack));
    const [to, setTo] = useState(day(0));
    const [q, setQ] = useState('');
    const [dq, setDq] = useState('');
    const [type, setType] = useState('');
    const [method, setMethod] = useState('');
    const [by, setBy] = useState('');
    const [page, setPage] = useState(1);
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        const t = setTimeout(() => { setDq(q.trim()); setPage(1); }, 300);
        return () => clearTimeout(t);
    }, [q]);

    const params = useMemo(() => {
        const p = { from, to };
        if (dq) p.q = dq;
        if (type) p.type = type;
        if (method) p.method = method;
        if (by) p.by = by;
        if (customer) p.customer = customer;
        if (branchId) p.branch = branchId;
        return p;
    }, [from, to, dq, type, method, by, customer, branchId]);

    const load = useCallback(async () => {
        setLoading(true);
        try {
            const r = await API.get(endpoint, { params: { ...params, page, limit: 20 } });
            setData(r.data);
        } catch {
            toast.error("Couldn't load credit history");
        }
        setLoading(false);
    }, [endpoint, params, page]);

    useEffect(() => { load(); }, [load]);

    // Live refresh without reconnecting the socket on every filter change
    const loadRef = useRef(load);
    loadRef.current = load;
    useEffect(() => {
        const socket = createSocket();
        const refresh = () => loadRef.current();
        socket.on('credit:created', refresh);
        socket.on('credit:updated', refresh);
        return () => socket.disconnect();
    }, []);

    const pickPreset = (p) => {
        setPreset(p.id);
        if (p.id !== 'custom') { setFrom(day(p.back)); setTo(day(0)); }
        setPage(1);
    };
    const onFilter = (setter) => (e) => { setter(e.target.value); setPage(1); };

    const exportCsv = async () => {
        try {
            const res = await API.get(exportEndpoint, { params, responseType: 'blob' });
            const url = URL.createObjectURL(res.data);
            const a = document.createElement('a');
            a.href = url;
            a.download = `credit-history-${from}_to_${to}.csv`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
        } catch {
            toast.error("Couldn't export history");
        }
    };

    const s = data?.summary;
    const events = data?.events || [];
    const cards = s ? [
        { t: 'Credit given', v: s.given, sub: `${s.givenCount} bill(s)`, c: 'text-rose-600' },
        { t: 'Collected', v: s.collected, sub: `${s.collectedCount} payment(s)`, c: 'text-emerald-600' },
        { t: 'Cash', v: s.cash, c: 'text-gray-900' },
        { t: 'Till', v: s.manual_till, c: 'text-gray-900' },
        { t: 'M-Pesa', v: s.mpesa_till, c: 'text-gray-900' },
    ] : [];

    return (
        <div className="space-y-3">
            <div className="flex flex-wrap gap-1.5">
                {PRESETS.map((p) => (
                    <button key={p.id} onClick={() => pickPreset(p)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                            preset === p.id ? 'bg-gray-900 text-white' : 'bg-white border border-gray-200 text-gray-600'}`}>
                        {p.label}
                    </button>
                ))}
            </div>

            {preset === 'custom' && (
                <div className="flex items-center gap-2">
                    <input type="date" value={from} max={to} onChange={onFilter(setFrom)} className={selectCls} />
                    <span className="text-xs text-gray-400 font-bold">to</span>
                    <input type="date" value={to} min={from} onChange={onFilter(setTo)} className={selectCls} />
                </div>
            )}

            <div className="flex flex-wrap gap-2 items-center">
                <div className="relative flex-1 min-w-[160px]">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input value={q} onChange={(e) => setQ(e.target.value)}
                        placeholder="Customer, bill, phone or code…"
                        className="w-full border border-gray-200 rounded-lg pl-8 pr-3 py-2 text-xs bg-gray-50 font-semibold text-gray-700 focus:outline-none focus:ring-1 focus:ring-orange-500" />
                </div>
                <select value={type} onChange={onFilter(setType)} className={selectCls}>
                    <option value="">All events</option>
                    <option value="given">Credit given</option>
                    <option value="payment">Payments</option>
                    <option value="voided">Voided</option>
                </select>
                <select value={method} onChange={onFilter(setMethod)} className={selectCls}>
                    <option value="">Any method</option>
                    <option value="cash">Cash</option>
                    <option value="manual_till">Till</option>
                    <option value="mpesa_till">M-Pesa</option>
                </select>
                {showPeople && (
                    <select value={by} onChange={onFilter(setBy)} className={selectCls}>
                        <option value="">Anyone</option>
                        {(data?.people || []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                )}
                {mineToggle && (
                    <select value={by} onChange={onFilter(setBy)} className={selectCls}>
                        <option value="">Everyone</option>
                        <option value="me">Only me</option>
                    </select>
                )}
                {exportEndpoint && (
                    <button onClick={exportCsv}
                        className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-white border border-gray-200 text-gray-700 hover:text-orange-500">
                        <Download size={14} /> CSV
                    </button>
                )}
            </div>

            {s && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {cards.map((c) => (
                        <div key={c.t} className="bg-white border border-gray-100 rounded-xl p-3 shadow-sm">
                            <p className="text-[10px] font-bold text-gray-400 uppercase">{c.t}</p>
                            <p className={`text-sm font-black ${c.c}`}>{kes(c.v)}</p>
                            {c.sub && <p className="text-[10px] text-gray-400 font-semibold">{c.sub}</p>}
                        </div>
                    ))}
                </div>
            )}

            <div className="space-y-2">
                {loading && !data && <p className="text-center text-gray-400 text-xs py-8">Loading…</p>}
                {data && events.length === 0 && (
                    <p className="text-center text-gray-400 text-xs font-semibold py-10">No credit activity in this period</p>
                )}
                {events.map((e) => {
                    const t = TYPE[e.type];
                    const voidedBill = e.creditStatus === 'voided' && e.type !== 'voided';
                    return (
                        <div key={e.id} className={`border border-gray-200 rounded-xl p-3 bg-white ${voidedBill ? 'opacity-60' : ''}`}>
                            <div className="flex items-start justify-between gap-3">
                                <div className="flex items-start gap-2.5 min-w-0">
                                    <span className={`p-2 rounded-lg shrink-0 ${t.tone}`}><t.Icon size={15} /></span>
                                    <div className="min-w-0">
                                        <p className="text-sm font-black text-gray-900 truncate">{t.label} · {e.customerName}</p>
                                        <p className="text-[11px] text-gray-500 font-medium">
                                            {formatKenyanDateTime(e.at)} · {e.billId}{e.branchName ? ` · ${e.branchName}` : ''}
                                        </p>
                                        <p className="text-[11px] text-gray-500 font-medium">
                                            By {e.byName || '—'}
                                            {e.method ? ` · ${METHOD[e.method]}` : ''}
                                            {e.reference ? ` · Ref ${e.reference}` : ''}
                                        </p>
                                    </div>
                                </div>
                                <div className="text-right shrink-0">
                                    <p className={`text-sm font-black ${
                                        e.type === 'payment' ? 'text-emerald-600' : e.type === 'given' ? 'text-rose-600' : 'text-gray-500'}`}>
                                        {e.type === 'payment' ? '+' : ''}{kes(e.amount)}
                                    </p>
                                    {e.balanceAfter != null && (
                                        <p className="text-[10px] text-gray-400 font-semibold">Balance {kes(e.balanceAfter)}</p>
                                    )}
                                </div>
                            </div>
                            {(e.batchId || voidedBill) && (
                                <p className="text-[10px] text-gray-400 font-semibold mt-1.5">
                                    {e.batchId ? `Payment ${e.batchId}` : ''}
                                    {e.batchId && voidedBill ? ' · ' : ''}
                                    {voidedBill ? 'Bill was later voided' : ''}
                                </p>
                            )}
                        </div>
                    );
                })}
            </div>

            {data && data.totalPages > 1 && (
                <div className="flex items-center justify-between pt-2">
                    <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1}
                        className="flex items-center gap-1 text-xs font-bold text-gray-500 disabled:opacity-30">
                        <ChevronLeft size={14} /> Prev
                    </button>
                    <span className="text-xs font-semibold text-gray-500">Page {data.page} of {data.totalPages} · {data.total} events</span>
                    <button onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))} disabled={page >= data.totalPages}
                        className="flex items-center gap-1 text-xs font-bold text-gray-500 disabled:opacity-30">
                        Next <ChevronRight size={14} />
                    </button>
                </div>
            )}
        </div>
    );
    }
