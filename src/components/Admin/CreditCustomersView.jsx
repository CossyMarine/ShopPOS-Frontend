// src/components/Admin/CreditCustomersView.jsx
import { useState, useEffect, useCallback, useMemo } from 'react';
import { toast } from 'react-toastify';
import {
    Search, User, ChevronLeft, ChevronDown, ChevronUp,
    Phone, MessageCircle, Printer, AlertTriangle, Flame,
} from 'lucide-react';
import API from '../../api/axios';
import { createSocket } from '../../lib/socket';
import { formatKenyanDateTime } from '../../utils/formatDate';
import { lineLabel, lineQtyPrice } from '../../utils/packLine';
import CreditPayModal from '../Cashier/CreditPayModal';
import CreditHistoryPanel from '../Cashier/CreditHistoryPanel';

const round2 = (n) => Number(Number(n).toFixed(2));
const kes = (n) => `KES ${Number(n || 0).toLocaleString('en-KE')}`;
const bal = (r) => round2(r.amount - r.amountPaid);
const daysAgo = (d) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 864e5));
const isLate = (r) => r.dueDate && new Date(r.dueDate) < new Date();
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const waNumber = (phone) => {
    const d = String(phone || '').replace(/\D/g, '');
    if (!d) return null;
    if (d.startsWith('254')) return d;
    if (d.startsWith('0')) return `254${d.slice(1)}`;
    if (d.length === 9) return `254${d}`;
    return d;
};

const printStatement = (cust, records) => {
    const total = round2(records.reduce((s, r) => s + bal(r), 0));
    const rows = records.map((r) => `
        <tr>
            <td>${esc(r.billId)}</td>
            <td>${new Date(r.createdAt).toLocaleDateString('en-KE')}</td>
            <td>${r.dueDate ? new Date(r.dueDate).toLocaleDateString('en-KE') : '—'}</td>
            <td class="r">${r.amount.toLocaleString()}</td>
            <td class="r">${r.amountPaid.toLocaleString()}</td>
            <td class="r"><b>${bal(r).toLocaleString()}</b></td>
        </tr>`).join('');

    // Every payment received on the bills above, oldest first
    const pays = records
        .flatMap((r) => (r.settlements || []).map((s) => ({ ...s, billId: r.billId })))
        .sort((a, b) => new Date(a.paidAt) - new Date(b.paidAt));
    const payRows = pays.map((s) => `
        <tr>
            <td>${new Date(s.paidAt).toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' })}</td>
            <td>${esc(s.billId)}</td>
            <td>${esc(String(s.method).replace('_', ' '))}${s.reference ? ` · ${esc(s.reference)}` : ''}</td>
            <td>${esc(s.receivedByName || '—')}</td>
            <td class="r">${s.amount.toLocaleString()}</td>
        </tr>`).join('');

    const w = window.open('', '_blank', 'width=800,height=900');
    if (!w) return toast.error('Allow pop-ups to print the statement');
    w.document.write(`<!doctype html><html><head><title>Statement - ${esc(cust.name)}</title>
        <style>
            body{font-family:Arial,sans-serif;padding:28px;color:#111}
            h1{margin:0 0 4px;font-size:20px} p{margin:2px 0;color:#555;font-size:13px}
            h2{font-size:15px;margin:22px 0 0}
            table{width:100%;border-collapse:collapse;margin-top:18px;font-size:13px}
            th,td{padding:8px;border-bottom:1px solid #ddd;text-align:left}
            .r{text-align:right} .total{margin-top:16px;text-align:right;font-size:16px}
        </style></head><body>
        <h1>Credit Statement</h1>
        <p><b>${esc(cust.name)}</b>${cust.phone ? ` · ${esc(cust.phone)}` : ''}</p>
        <p>${esc(cust.branchName)} · Printed ${new Date().toLocaleString('en-KE')}</p>
        <table>
            <thead><tr><th>Bill</th><th>Date</th><th>Pay date</th><th class="r">Amount</th><th class="r">Paid</th><th class="r">Balance</th></tr></thead>
            <tbody>${rows}</tbody>
        </table>
        ${pays.length ? `<h2>Payments received</h2>
        <table>
            <thead><tr><th>Date</th><th>Bill</th><th>Method</th><th>Received by</th><th class="r">Amount</th></tr></thead>
            <tbody>${payRows}</tbody>
        </table>` : ''}
        <p class="total">Total owing: <b>KES ${total.toLocaleString()}</b></p>
        </body></html>`);
    w.document.close();
    w.focus();
    w.print();
};

export default function CreditCustomersView({ onChanged }) {
    const [customers, setCustomers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [q, setQ] = useState('');
    const [sort, setSort] = useState('owing'); // owing | oldest | overdue

    const [selected, setSelected] = useState(null);
    const [records, setRecords] = useState([]);
    const [recLoading, setRecLoading] = useState(false);
    const [expanded, setExpanded] = useState(null);
    const [paying, setPaying] = useState(null);
    const [showHistory, setShowHistory] = useState(false);

    const loadCustomers = useCallback(() => {
        setLoading(true);
        return API.get('/credits/customers')
            .then((r) => setCustomers(r.data.customers || []))
            .catch(() => toast.error("Couldn't load credit customers"))
            .finally(() => setLoading(false));
    }, []);

    const loadRecords = useCallback((c) => {
        setRecLoading(true);
        return API.get('/credits/customer', { params: { name: c.name, branch: c.branchId } })
            .then((r) => setRecords(r.data.credits || []))
            .catch(() => toast.error("Couldn't load this customer's bills"))
            .finally(() => setRecLoading(false));
    }, []);

    useEffect(() => { loadCustomers(); }, [loadCustomers]);

    // Live refresh when any bill is created or paid
    useEffect(() => {
        const socket = createSocket();
        const refresh = () => {
            loadCustomers();
            if (selected) loadRecords(selected);
        };
        socket.on('credit:created', refresh);
        socket.on('credit:updated', refresh);
        return () => socket.disconnect();
    }, [selected, loadCustomers, loadRecords]);

    const openCustomer = (c) => { setSelected(c); setExpanded(null); setShowHistory(false); loadRecords(c); };
    const closeCustomer = () => { setSelected(null); setRecords([]); setShowHistory(false); };

    const afterPay = async () => {
        setPaying(null);
        await loadCustomers();
        if (selected) await loadRecords(selected);
        onChanged?.();
    };

    const shown = useMemo(() => {
        const t = q.trim().toLowerCase();
        const list = customers.filter((c) =>
            !t || c.name.toLowerCase().includes(t) || (c.phone || '').includes(t));
        const sorters = {
            owing: (a, b) => b.owing - a.owing,
            oldest: (a, b) => new Date(a.oldestBillAt) - new Date(b.oldestBillAt),
            overdue: (a, b) => b.overdueAmount - a.overdueAmount,
        };
        return [...list].sort(sorters[sort]);
    }, [customers, q, sort]);

    const topDebtors = useMemo(
        () => [...customers].sort((a, b) => b.owing - a.owing).slice(0, 3),
        [customers]
    );
    const totalOwing = round2(customers.reduce((s, c) => s + c.owing, 0));
    const totalRecords = round2(records.reduce((s, r) => s + bal(r), 0));

    /* ---------------- One customer ---------------- */
    if (selected) {
        const wa = waNumber(selected.phone);
        const waText = encodeURIComponent(
            `Hello ${selected.name}, a friendly reminder that you have an outstanding balance of ${kes(totalRecords)} at ${selected.branchName}. Kindly settle at your earliest convenience. Thank you.`
        );

        return (
            <div className="space-y-4">
                <div className="flex items-center gap-2">
                    <button onClick={closeCustomer} className="p-1.5 rounded-lg bg-gray-100 hover:bg-gray-200">
                        <ChevronLeft size={18} />
                    </button>
                    <div className="min-w-0">
                        <h3 className="font-black text-gray-900 truncate">{selected.name}</h3>
                        <p className="text-xs text-gray-500 font-semibold">
                            {selected.branchName}{selected.phone ? ` · ${selected.phone}` : ''}
                        </p>
                    </div>
                </div>

                <div className="flex flex-wrap gap-2">
                    {selected.phone && (
                        <a href={`tel:${selected.phone}`}
                            className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-white border border-gray-200 text-gray-700 hover:text-orange-500">
                            <Phone size={14} /> Call
                        </a>
                    )}
                    {wa && (
                        <a href={`https://wa.me/${wa}?text=${waText}`} target="_blank" rel="noreferrer"
                            className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-green-50 border border-green-200 text-green-700 hover:bg-green-100">
                            <MessageCircle size={14} /> WhatsApp reminder
                        </a>
                    )}
                    <button onClick={() => printStatement(selected, records)} disabled={!records.length}
                        className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-2 rounded-lg bg-white border border-gray-200 text-gray-700 hover:text-orange-500 disabled:opacity-40">
                        <Printer size={14} /> Statement
                    </button>
                </div>

                <div className="bg-rose-50 border border-rose-100 rounded-xl p-4 flex items-center justify-between gap-3">
                    <div>
                        <p className="text-[11px] font-bold text-rose-600">Total owing</p>
                        <p className="text-xl font-black text-gray-900">{kes(totalRecords)}</p>
                        <p className="text-[10px] text-gray-500 font-semibold">{records.length} bill(s)</p>
                    </div>
                    <button onClick={() => setPaying({})} disabled={!records.length}
                        className="bg-green-600 hover:bg-green-700 text-white text-sm font-extrabold px-5 py-2.5 rounded-xl disabled:opacity-40">
                        Pay all
                    </button>
                </div>

                <div className="space-y-2">
                    {recLoading && <p className="text-center text-gray-400 text-xs py-8">Loading…</p>}
                    {!recLoading && records.length === 0 && (
                        <p className="text-center text-green-600 text-xs font-bold py-10">All cleared 🎉</p>
                    )}
                    {records.map((r) => {
                        const items = r.receipt?.items || [];
                        const open = expanded === r._id;
                        return (
                            <div key={r._id} className={`border rounded-xl p-3 bg-white ${isLate(r) ? 'border-red-200 bg-red-50/40' : 'border-gray-200'}`}>
                                <div className="flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-black text-gray-900">{r.billId}</p>
                                        <p className="text-[11px] text-gray-500 font-medium">
                                            {formatKenyanDateTime(r.createdAt)}
                                            {r.cashierName ? ` · by ${r.cashierName}` : ''}
                                        </p>
                                        <p className="text-[11px] font-semibold text-gray-600 mt-1">
                                            Total {kes(r.amount)}{r.amountPaid > 0 && ` · Paid ${kes(r.amountPaid)}`}
                                        </p>
                                        <p className="text-xs font-black text-rose-600">Balance {kes(bal(r))}</p>
                                        {r.dueDate && (
                                            <p className={`text-[11px] font-bold mt-0.5 inline-flex items-center gap-1 ${isLate(r) ? 'text-red-600' : 'text-gray-500'}`}>
                                                {isLate(r) && <AlertTriangle size={11} />}
                                                Pay date {new Date(r.dueDate).toLocaleDateString('en-KE')}
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex flex-col gap-1.5 shrink-0">
                                        <button onClick={() => setPaying({ single: r })}
                                            className="bg-green-600 hover:bg-green-700 text-white text-[11px] font-extrabold px-3 py-1.5 rounded-lg">
                                            Pay
                                        </button>
                                        <button onClick={() => setExpanded(open ? null : r._id)}
                                            className="flex items-center justify-center gap-1 text-[11px] font-bold text-gray-600 bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-lg">
                                            Items {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                        </button>
                                    </div>
                                </div>

                                {open && (
                                    <div className="mt-2.5 pt-2.5 border-t border-gray-100 space-y-1.5">
                                        {items.map((it, i) => {
                                            const l = lineQtyPrice(it);
                                            return (
                                                <div key={i} className="flex justify-between text-xs">
                                                    <span className="font-semibold text-gray-700">
                                                        {lineLabel(it)} <span className="text-gray-400">× {l.qty}</span>
                                                    </span>
                                                    <span className="font-bold text-gray-900">{kes(it.lineTotal)}</span>
                                                </div>
                                            );
                                        })}
                                        {r.settlements?.length > 0 && (
                                            <div className="pt-1.5 border-t border-dashed border-gray-200">
                                                {r.settlements.map((s, i) => (
                                                    <p key={i} className="text-[11px] text-green-700 font-semibold">
                                                        Paid {kes(s.amount)} ({s.method.replace('_', ' ')})
                                                        {s.receivedByName ? ` · ${s.receivedByName}` : ''} · {formatKenyanDateTime(s.paidAt)}
                                                    </p>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                {/* Full history for this customer, including bills that are already cleared */}
                <div>
                    <button onClick={() => setShowHistory((v) => !v)}
                        className="w-full text-xs font-bold px-3 py-2.5 rounded-lg bg-white border border-gray-200 text-gray-700 hover:text-orange-500">
                        {showHistory ? 'Hide' : 'Show'} full history (includes cleared bills)
                    </button>
                    {showHistory && (
                        <div className="mt-3">
                            <CreditHistoryPanel
                                endpoint="/credits/history"
                                exportEndpoint="/credits/history/export"
                                customer={selected.name}
                                branchId={selected.branchId}
                                defaultPreset="1y"
                                showPeople
                            />
                        </div>
                    )}
                </div>

                {paying && (
                    <CreditPayModal
                        customerName={selected.name}
                        records={records}
                        single={paying.single}
                        settleUrl="/credits/customer/settle"
                        extraBody={{ branch: selected.branchId }}
                        onClose={() => setPaying(null)}
                        onDone={afterPay}
                    />
                )}
            </div>
        );
    }

    /* ---------------- Customer list ---------------- */
    return (
        <div className="space-y-4">
            {topDebtors.length > 0 && !loading && (
                <div>
                    <p className="text-xs font-bold text-gray-500 uppercase mb-2 flex items-center gap-1.5">
                        <Flame size={13} className="text-rose-500" /> Top debtors
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {topDebtors.map((c, i) => (
                            <button key={`${c.branchId}-${c.name}`} onClick={() => openCustomer(c)}
                                className="text-left p-4 bg-white rounded-xl shadow-sm border border-gray-100 hover:border-orange-300">
                                <p className="text-[10px] font-black text-gray-400">#{i + 1}</p>
                                <p className="text-sm font-black text-gray-900 truncate">{c.name}</p>
                                <p className="text-lg font-black text-rose-600">{kes(c.owing)}</p>
                                <p className="text-[11px] text-gray-500 font-semibold">{c.branchName} · {c.billCount} bill(s)</p>
                            </button>
                        ))}
                    </div>
                </div>
            )}

            <div className="bg-white border border-gray-200 rounded-2xl p-4 flex flex-wrap gap-3 items-center shadow-sm">
                <div className="relative flex-1 min-w-[200px]">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customer or phone…"
                        className="w-full border border-gray-200 rounded-lg pl-8 pr-3 py-2 text-xs bg-gray-50 font-semibold text-gray-700 focus:outline-none focus:ring-1 focus:ring-orange-500" />
                </div>
                <select value={sort} onChange={(e) => setSort(e.target.value)}
                    className="border border-gray-200 rounded-lg px-3 py-2 text-xs bg-gray-50 font-semibold text-gray-700">
                    <option value="owing">Highest owing</option>
                    <option value="overdue">Most overdue</option>
                    <option value="oldest">Oldest debt</option>
                </select>
                <p className="text-xs font-bold text-gray-500">
                    {customers.length} customer(s) · <span className="text-rose-600">{kes(totalOwing)}</span>
                </p>
            </div>

            <div className="space-y-2">
                {loading && <p className="text-center text-gray-400 text-xs py-8">Loading…</p>}
                {!loading && shown.length === 0 && (
                    <p className="text-center text-gray-400 text-xs font-semibold py-10">No customers owing on credit</p>
                )}
                {shown.map((c) => (
                    <button key={`${c.branchId}-${c.name}`} onClick={() => openCustomer(c)}
                        className="w-full bg-white border border-gray-200 rounded-xl p-3 flex items-center justify-between gap-3 text-left hover:bg-gray-50">
                        <span className="flex items-center gap-2 min-w-0">
                            <User size={16} className="text-gray-400 shrink-0" />
                            <span className="min-w-0">
                                <span className="block text-sm font-black text-gray-900 truncate">{c.name}</span>
                                <span className="block text-[11px] text-gray-500 font-medium truncate">
                                    {c.branchName} · {c.billCount} bill(s) · {daysAgo(c.oldestBillAt)}d old{c.phone ? ` · ${c.phone}` : ''}
                                </span>
                                {c.overdueCount > 0 && (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-red-600 bg-red-50 border border-red-200 rounded-full px-2 py-0.5 mt-1">
                                        <AlertTriangle size={10} /> {kes(c.overdueAmount)} overdue
                                    </span>
                                )}
                            </span>
                        </span>
                        <span className="text-sm font-black text-rose-600 shrink-0">{kes(c.owing)}</span>
                    </button>
                ))}
            </div>
        </div>
    );
          }
