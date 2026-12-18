import { useState, useEffect, useMemo, Fragment } from 'react';
import { toast } from 'react-toastify';
import {
    ArrowLeft, FileSpreadsheet, ShieldCheck, Printer, Search, User, CalendarDays, LayoutGrid, List,
    ChevronRight, ChevronDown, ChevronUp, ChevronLeft, ChevronsUp, ChevronsDown, ExternalLink, Banknote,
    Smartphone, CreditCard, HandCoins, Receipt, Download, X, Loader2,
} from 'lucide-react';
import { getMonth, getReceipt, downloadExport } from './api';
import { fmt, monthLabel, todayKE, esc, toCsv, saveFile } from './utils';
import { ThemeSwitch } from './parts';

const PAY = {
    Cash: { Icon: Banknote, color: '#10b981' },
    'M-Pesa': { Icon: Smartphone, color: '#22c55e' },
    Card: { Icon: CreditCard, color: '#3b82f6' },
    Credit: { Icon: HandCoins, color: '#f59e0b' },
    Other: { Icon: Receipt, color: '#64748b' },
};
const PAY_KEY = { Cash: 'cash', 'M-Pesa': 'mpesa', Card: 'card', Credit: 'credit', Other: 'other' };
const Dash = () => <span className="text-ink-3">—</span>;
const kb = (fn) => (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); } };
const syncChip = (s) => (s === 'Synced' ? 'ok' : s === 'Pending' ? 'warn' : 'border text-ink-3');
const dayLbl = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' });
const dayFull = (d) => new Date(`${d}T00:00:00`).toLocaleDateString('en-KE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

function groupDays(list) {
    const m = new Map();
    for (const r of list) {
        let g = m.get(r.date);
        if (!g) m.set(r.date, g = { d: r.date, rs: [], gross: 0, net: 0, vat: 0, pend: 0, tracked: false, pay: { Cash: 0, 'M-Pesa': 0, Card: 0, Credit: 0, Other: 0 }, hours: Array(24).fill(0), cashiers: new Set() });
        g.rs.push(r);
        g.gross += r.sub; g.net += r.net; g.vat += r.vat;
        g.pay[r.method] += r.total;
        if (r.sync === 'Pending') g.pend++;
        if (r.sync !== '—') g.tracked = true;
        const hr = parseInt(r.time.slice(0, 2), 10);
        if (!Number.isNaN(hr)) g.hours[hr] += r.total;
        g.cashiers.add(r.cashier);
    }
    return [...m.values()];
}

const invBody = (r) => `<div style="font:13px/1.5 system-ui,sans-serif;color:#111;max-width:420px;margin:auto">
  <div style="display:flex;justify-content:space-between;align-items:center">
    <h2 style="margin:0;font-size:16px;font-weight:800">${r.vat > 0 ? 'TAX INVOICE' : 'SALES RECEIPT'}</h2>
    <span style="font-size:11px;font-weight:700;padding:2px 8px;border-radius:99px;background:${r.sync === 'Synced' ? '#dcfce7;color:#166534' : '#fef3c7;color:#92400e'}">${esc(r.sync)}</span>
  </div>
  <div style="font-size:12px;color:#555;margin-top:2px">KRA PIN ${esc(r.kraPin)} · CU ${esc(r.cuSerial || r.cfgCuSerial)}</div><hr style="margin:10px 0;border-color:#e5e7eb">
  <div style="font-size:12px"><b>${esc(r.no)}</b><br>CU invoice no: ${esc(r.cu || 'pending')}<br>${esc(r.date)} ${esc(r.time)} · ${esc(r.cashier)} · ${esc(r.method)}${r.method === 'Credit' ? `<br>Customer: ${esc(r.cust)} · ${r.settled ? 'Paid' : 'Unpaid'}` : ''}</div>
  <table style="width:100%;margin:10px 0;border-collapse:collapse;font-size:12px">
    <thead><tr style="border-bottom:1px solid #e5e7eb;color:#666;font-size:11px"><th align="left" style="padding-bottom:4px">Item</th><th align="right" style="padding-bottom:4px">Amount</th></tr></thead>
    <tbody>${r.lines.map((i) => `<tr><td style="padding:4px 0">${esc(i.n)} × ${esc(i.q)} <small style="color:#666">[${i.cls}]</small></td><td align="right" style="padding:4px 0">${fmt(i.t)}</td></tr>`).join('')}</tbody>
  </table><hr style="margin:10px 0;border-color:#e5e7eb">
  <div style="text-align:right;font-size:12px">Net ${fmt(r.net)}<br>${r.vat > 0 ? `VAT ${esc(r.vatRate)}% ${fmt(r.vat)}<br>` : ''}<b style="font-size:14px">Total ${fmt(r.total)}</b></div><hr style="margin:10px 0;border-color:#e5e7eb">
  <small style="color:#666;display:block;line-height:1.4">Tax class: S standard · Z zero-rated · E exempt<br>SCU signature: <span style="font-family:monospace">${esc(r.sig || '—')}</span><br>eTIMS status: ${esc(r.sync)}<br>Reference copy only. The official record is the KRA eTIMS portal.</small></div>`;
const invDoc = (r) => `<!doctype html><meta charset="utf-8"><title>${esc(r.no)}</title><body style="padding:24px">${invBody(r)}</body>`;

function DayDrawer({ g, ds, setDs, onClose, onOpen }) {
    const totalTakings = Object.values(g.pay).reduce((a, b) => a + b, 0) || 1;
    const avgBasket = g.rs.length ? Math.round(g.gross / g.rs.length) : 0;
    const synced = g.rs.length - g.pend;

    let peakHr = 7, peakVal = 0;
    for (let h = 6; h <= 22; h++) if (g.hours[h] > peakVal) { peakVal = g.hours[h]; peakHr = h; }
    const active = []; for (let h = 7; h <= 21; h++) active.push({ h, val: g.hours[h] });
    const maxHr = Math.max(...active.map((x) => x.val), 1);

    let rs = g.rs.filter((r) => !ds.cashier || r.cashier === ds.cashier);
    if (ds.sort === 'time_asc') rs = [...rs].reverse();
    else if (ds.sort === 'amt_desc') rs = [...rs].sort((a, b) => b.total - a.total);
    else if (ds.sort === 'amt_asc') rs = [...rs].sort((a, b) => a.total - b.total);

    const dayCsv = () => saveFile(`receipts-${g.d}.csv`, toCsv(
        ['Invoice', 'Date', 'Time', 'Cashier', 'Payment', 'Customer', 'Credit status', 'Net', 'VAT', 'Total', 'eTIMS'],
        g.rs.map((r) => [r.no, r.date, r.time, r.cashier, r.method, r.cust || '', r.method === 'Credit' ? (r.settled ? 'Paid' : 'Unpaid') : '', r.net, r.vat, r.total, r.sync])));

    return (
        <div className="day-panel p-4 sm:p-5 border-t border-b" style={{ borderColor: 'var(--rule)', background: 'rgb(var(--b500) / 0.03)' }}>
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-2.5">
                    <div className="ic h-9 w-9"><CalendarDays size={16} /></div>
                    <div>
                        <div className="font-extrabold text-sm">{dayFull(g.d)}</div>
                        <div className="text-xs text-ink-3">{g.rs.length} transactions · Peak trading around <b className="text-ink-2">{String(peakHr).padStart(2, '0')}:00</b></div>
                    </div>
                </div>
                <div className="np flex flex-wrap items-center gap-2">
                    <button onClick={dayCsv} className="btn2 px-3 py-1.5 text-xs inline-flex items-center gap-1"><FileSpreadsheet size={13} />Day CSV</button>
                    <button onClick={onClose} className="btn2 px-3 py-1.5 text-xs inline-flex items-center gap-1"><ChevronUp size={13} />Collapse</button>
                </div>
            </div>

            <div className="grid gap-3 lg:grid-cols-12 mb-4">
                <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="card p-3"><div className="text-[10px] font-extrabold uppercase text-ink-3">Avg Basket</div><div className="num font-extrabold text-sm mt-0.5">{fmt(avgBasket)}</div><div className="text-[10px] text-ink-3">{g.rs.length} receipts</div></div>
                    <div className="card p-3"><div className="text-[10px] font-extrabold uppercase text-ink-3">Net Sales</div><div className="num font-extrabold text-sm mt-0.5">{fmt(g.net)}</div><div className="text-[10px] text-ink-3">Gross {fmt(g.gross)}</div></div>
                    <div className="card p-3"><div className="text-[10px] font-extrabold uppercase text-ink-3">Official VAT</div><div className="num font-extrabold text-sm mt-0.5">{fmt(g.vat)}</div><div className="text-[10px] text-ink-3">Net {fmt(g.net)}</div></div>
                    <div className="card p-3">
                        <div className="text-[10px] font-extrabold uppercase text-ink-3">eTIMS Queue</div>
                        {g.tracked ? (<>
                            <div className="num font-extrabold text-sm mt-0.5">{synced}/{g.rs.length}</div>
                            <div className={`text-[10px] ${g.pend ? 'text-amber-600 font-bold' : 'text-ink-3'}`}>{g.pend ? `${g.pend} pending sync` : '100% synced'}</div>
                        </>) : (<><div className="num font-extrabold text-sm mt-0.5">—</div><div className="text-[10px] text-ink-3">before go-live</div></>)}
                    </div>
                </div>
                <div className="lg:col-span-5 card p-3 flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-1">
                        <span className="text-[10px] font-extrabold uppercase text-ink-3">Hourly Sales Pulse (07:00 – 21:00)</span>
                        <span className="text-[10px] font-bold text-brand-600 num">Peak: {fmt(peakVal)}</span>
                    </div>
                    <div className="flex items-end gap-1 pt-1">
                        {active.map(({ h, val }) => {
                            const pct = val ? Math.max(12, Math.round((val / maxHr) * 100)) : 4, isPeak = val > 0 && h === peakHr;
                            return (
                                <div key={h} className="flex-1 flex flex-col items-center gap-1" title={`${String(h).padStart(2, '0')}:00 — ${fmt(val)}`}>
                                    <div className="w-full h-10 flex items-end justify-center">
                                        <div className="w-full max-w-[14px] rounded-t" style={{ height: `${pct}%`, background: isPeak ? 'rgb(var(--b500))' : val ? 'rgb(var(--b400) / .5)' : 'rgb(var(--b200) / .3)' }} />
                                    </div>
                                    <span className="text-[9px] num text-ink-3">{h % 3 === 1 ? `${String(h).padStart(2, '0')}h` : ''}</span>
                                </div>
                            );
                        })}
                    </div>
                </div>
            </div>

            <div className="card p-3 mb-4">
                <div className="seg-bar mb-2">
                    {Object.entries(g.pay).filter(([, v]) => v > 0).map(([m, v]) => (
                        <div key={m} style={{ width: `${((v / totalTakings) * 100).toFixed(1)}%`, background: PAY[m].color }} title={`${m}: ${fmt(v)}`} />
                    ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    {Object.entries(g.pay).filter(([m, v]) => v > 0 || m !== 'Other').map(([m, v]) => (
                        <div key={m} className="flex items-center gap-1.5 text-xs">
                            <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: PAY[m].color }} />
                            <span className="text-ink-2 font-semibold">{m}</span>
                            <span className="num font-bold">{fmt(v)}</span>
                            <span className="text-ink-3 text-[11px]">({Math.round((v / totalTakings) * 100)}%)</span>
                        </div>
                    ))}
                </div>
            </div>

            <div className="np flex flex-wrap items-center justify-between gap-2 mb-3">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-extrabold uppercase text-ink-3 mr-1">Cashier:</span>
                    <button onClick={() => setDs({ cashier: '' })} className={`px-2.5 py-1 text-xs rounded-full font-bold ${!ds.cashier ? 'btn' : 'btn2'}`}>All ({g.rs.length})</button>
                    {[...g.cashiers].map((c) => (
                        <button key={c} onClick={() => setDs({ cashier: c })} className={`px-2.5 py-1 text-xs rounded-full font-bold ${ds.cashier === c ? 'btn' : 'btn2'}`}>{c || '—'} ({g.rs.filter((r) => r.cashier === c).length})</button>
                    ))}
                </div>
                <div className="flex items-center gap-2">
                    <select value={ds.sort} onChange={(e) => setDs({ sort: e.target.value })} className="inp !py-1 !px-2.5 !text-xs">
                        <option value="time_desc">Newest first</option><option value="time_asc">Oldest first</option>
                        <option value="amt_desc">Highest amount</option><option value="amt_asc">Lowest amount</option>
                    </select>
                    <div className="inline-flex rounded-lg overflow-hidden border" style={{ borderColor: 'var(--rule)' }}>
                        <button onClick={() => setDs({ view: 'cards' })} title="Card grid view" className={`px-2.5 py-1 text-xs font-bold ${ds.view === 'cards' ? 'btn !rounded-none' : 'btn2 !rounded-none !border-0'}`}><LayoutGrid size={13} /></button>
                        <button onClick={() => setDs({ view: 'table' })} title="Compact table view" className={`px-2.5 py-1 text-xs font-bold ${ds.view === 'table' ? 'btn !rounded-none' : 'btn2 !rounded-none !border-0'}`}><List size={13} /></button>
                    </div>
                </div>
            </div>

            {rs.length === 0 ? (
                <div className="card p-6 text-center text-xs text-ink-3">No receipts match this cashier filter.</div>
            ) : ds.view === 'cards' ? (
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                    {rs.map((r) => {
                        const pm = PAY[r.method] || PAY.Other, PIcon = pm.Icon;
                        return (
                            <div key={r.id} className="inv-card card p-3.5 cursor-pointer flex flex-col justify-between gap-2.5" tabIndex={0} role="button" onClick={() => onOpen(r)} onKeyDown={kb(() => onOpen(r))}>
                                <div className="flex items-start justify-between gap-2">
                                    <div>
                                        <div className="flex items-center gap-1.5"><span className="font-extrabold text-xs num text-brand-700">{r.no}</span><span className="text-[11px] text-ink-3 num">· {r.time.slice(0, 5)}</span></div>
                                        <div className="text-[11px] text-ink-2 mt-0.5"><User size={11} className="inline mr-1 text-ink-3" />{r.cashier} · {r.count} item{r.count > 1 ? 's' : ''}</div>
                                    </div>
                                    <span className={`chip ${syncChip(r.sync)}`}>{r.sync}</span>
                                </div>
                                <div className="text-[11px] text-ink-3 truncate bg-black/[0.02] rounded px-2 py-1">
                                    {r.preview.map((l) => `${l.n} ×${l.q}`).join(', ')}{r.count > 2 ? ` +${r.count - 2} more` : ''}
                                </div>
                                <div className="flex items-center justify-between pt-1 border-t" style={{ borderColor: 'var(--rule)' }}>
                                    <div className="flex items-center gap-1.5 text-xs font-bold">
                                        <PIcon size={13} style={{ color: pm.color }} /><span>{r.method}</span>
                                        {r.method === 'Credit' && <span className={`chip ${r.settled ? 'ok' : 'warn'}`}>{r.settled ? 'Paid' : 'Unpaid'}</span>}
                                    </div>
                                    <div className="text-right">
                                        <div className="num font-extrabold text-sm">{fmt(r.total)}</div>
                                        {r.vat > 0 && <div className="text-[10px] text-ink-3 num">VAT {fmt(r.vat)}</div>}
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            ) : (
                <div className="card overflow-hidden"><div className="overflow-x-auto">
                    <table className="w-full text-xs min-w-[740px]">
                        <thead className="tint text-[11px] font-extrabold uppercase tracking-wider text-ink-3">
                            <tr><th className="px-4 py-2.5 text-left">Invoice</th><th className="px-2 text-left">Time</th><th className="px-2 text-left">Cashier</th><th className="px-2 text-left">Items</th><th className="px-2 text-left">Payment</th>
                                <th className="px-2 text-right">Net</th><th className="px-2 text-right">VAT</th><th className="px-2 text-right">Total</th><th className="px-3 text-left">eTIMS</th><th className="w-8" /></tr>
                        </thead>
                        <tbody className="dv">
                            {rs.map((r) => (
                                <tr key={r.id} className="cursor-pointer hover:bg-black/[0.03]" tabIndex={0} role="button" onClick={() => onOpen(r)} onKeyDown={kb(() => onOpen(r))}>
                                    <td className="px-4 py-2.5 font-bold num text-brand-700">{r.no}</td>
                                    <td className="px-2 num">{r.time}</td><td className="px-2">{r.cashier}</td>
                                    <td className="px-2 text-ink-3">{r.count} item{r.count > 1 ? 's' : ''}</td>
                                    <td className="px-2">{r.method}{r.method === 'Credit' && <span className={`chip ml-1 ${r.settled ? 'ok' : 'warn'}`}>{r.settled ? 'Paid' : 'Unpaid'}</span>}</td>
                                    <td className="px-2 text-right num">{fmt(r.net)}</td><td className="px-2 text-right num">{r.vat > 0 ? fmt(r.vat) : '—'}</td>
                                    <td className="px-2 text-right num font-extrabold">{fmt(r.total)}</td>
                                    <td className="px-3"><span className={`chip ${syncChip(r.sync)}`}>{r.sync}</span></td>
                                    <td className="pr-3 text-ink-3"><ExternalLink size={13} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div></div>
            )}
        </div>
    );
}

export default function MonthDetail({ branch, month, theme, onTheme, onBack }) {
    const [data, setData] = useState(null);
    const [error, setError] = useState('');
    const [q, setQ] = useState('');
    const [fm, setFm] = useState('');
    const [fs, setFs] = useState('');
    const [open, setOpen] = useState(() => new Set());
    const [dayState, setDayState] = useState({});
    const [cur, setCur] = useState(null);
    const [detail, setDetail] = useState(null);
    const [busy, setBusy] = useState('');
    const today = todayKE();

    useEffect(() => {
        let off = false;
        setData(null);
        getMonth(branch, month)
            .then((d) => !off && setData(d))
            .catch((e) => !off && setError(e.response?.data?.message || 'Could not load this month'));
        return () => { off = true; };
    }, [branch, month]);

    const all = data?.receipts;
    const list = useMemo(() => {
        if (!all) return [];
        const s = q.trim().toLowerCase();
        return all
            .filter((r) => (!fm || r.method === fm) && (!fs || r.sync === fs) && (!s || (r.no + r.cu + r.cashier + r.sig + (r.cust || '')).toLowerCase().includes(s)))
            .reverse();
    }, [all, q, fm, fs]);
    const groups = useMemo(() => groupDays(list), [list]);

    const refilter = (nq, nfm, nfs) => {
        if (!(nq || nfm || nfs)) return setOpen(new Set());
        const s = nq.trim().toLowerCase();
        const dates = new Set(all.filter((r) => (!nfm || r.method === nfm) && (!nfs || r.sync === nfs) && (!s || (r.no + r.cu + r.cashier + r.sig + (r.cust || '')).toLowerCase().includes(s))).map((r) => r.date));
        setOpen(dates);
    };
    const toggleDay = (d) => setOpen((o) => { const n = new Set(o); if (n.has(d)) n.delete(d); else n.add(d); return n; });
    const dsOf = (d) => dayState[d] || { view: 'cards', cashier: '', sort: 'time_desc' };
    const setDs = (d, patch) => setDayState((s) => ({ ...s, [d]: { ...dsOf(d), ...patch } }));

    const idx = cur ? list.findIndex((r) => r.id === cur.id) : -1;
    const openReceipt = (r) => {
        setCur(r); setDetail(null);
        getReceipt(r.id).then(setDetail).catch(() => toast.error('Could not load the receipt'));
    };
    const step = (n) => { const r = list[idx + n]; if (r) openReceipt(r); };
    const closeModal = () => { setCur(null); setDetail(null); };

    useEffect(() => {
        if (!cur) return undefined;
        const h = (e) => {
            if (e.key === 'Escape') closeModal();
            if (e.key === 'ArrowLeft') step(-1);
            if (e.key === 'ArrowRight') step(1);
        };
        window.addEventListener('keydown', h);
        return () => window.removeEventListener('keydown', h);
    });

    const exp = async (level) => {
        setBusy(level);
        try { await downloadExport(branch, month, level); } catch { toast.error('Export failed'); } finally { setBusy(''); }
    };
    const printAll = () => { setOpen(new Set(groups.map((g) => g.d))); setTimeout(() => window.print(), 200); };

    const s = data?.summary, cfg = data?.config;
    const lastDate = all?.length ? all[all.length - 1].date : `${month}-01`;
    const pct = s && s.receipts ? Math.round((s.synced / s.receipts) * 100) : 0;
    const takings = s ? Object.values(s.pay).reduce((a, b) => a + b, 0) || 1 : 1;

    return (
        <>
            <div className="np flex flex-wrap items-center justify-between gap-3 mb-4">
                <button onClick={onBack} className="btn2 px-4 py-2 text-sm inline-flex items-center gap-1.5"><ArrowLeft size={15} />Tax configuration</button>
                <ThemeSwitch theme={theme} onPick={onTheme} />
            </div>

            <header className="card masthead p-6 mb-6">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h1 className="fd text-2xl font-extrabold">{monthLabel(month)} — Sales &amp; eTIMS reference</h1>
                        <p className="text-sm text-ink-2 mt-1 num">{cfg ? `KRA PIN ${cfg.kraPin || '—'} · CU serial ${cfg.cuSerial || '—'} · ` : ''}{month}-01 to {lastDate}</p>
                        <p className="text-xs text-ink-3 mt-1">Reference copy only. The official proof of submission is the KRA eTIMS portal.</p>
                    </div>
                    <div className="np flex flex-wrap gap-2">
                        <button disabled={!!busy} onClick={() => exp('receipt')} className="btn px-4 py-2 text-xs inline-flex items-center gap-1"><FileSpreadsheet size={13} />Receipts CSV</button>
                        <button disabled={!!busy} onClick={() => exp('etims')} className="btn px-4 py-2 text-xs inline-flex items-center gap-1"><ShieldCheck size={13} />eTIMS reconciliation CSV</button>
                        <button onClick={printAll} className="btn2 px-4 py-2 text-xs inline-flex items-center gap-1"><Printer size={13} />Print / PDF</button>
                    </div>
                </div>
            </header>

            {error && <div className="bad px-5 py-3 text-sm mb-6">{error}</div>}
            {!data && !error && <div className="flex justify-center py-24"><Loader2 className="animate-spin" /></div>}

            {data && s && (
                <>
                    <div className="grid gap-4 grid-cols-2 lg:grid-cols-3 mb-4">
                        {[
                            ['Receipts', s.receipts, `${new Set(all.map((r) => r.date)).size} trading days`],
                            ['Gross sales', fmt(s.sub), ''],
                            ['VAT', fmt(s.vat), s.vatT ? `+${fmt(s.vatT)} tracked (not official)` : ''],
                            ['TOT', fmt(s.tot), s.totT ? `+${fmt(s.totT)} tracked (not official)` : ''],
                            ['Input VAT claimable', fmt(s.input.allowable), s.input.total ? `${fmt(s.input.blocked)} not claimable · net VAT payable ${fmt(s.payable)}` : ''],
                            ['eTIMS synced', s.tracked ? `${pct}%` : '—', s.tracked ? `${s.pend} pending` : 'before go-live'],
                        ].map(([t, v, sub]) => (
                            <div key={t} className="card p-4">
                                <div className="text-[11px] font-extrabold uppercase text-ink-3">{t}</div>
                                <div className="num text-lg font-extrabold mt-1">{v}</div>
                                <div className="text-[11px] text-ink-3">{sub}</div>
                            </div>
                        ))}
                    </div>

                    <div className="card p-5 mb-6">
                        <div className="text-[11px] font-extrabold uppercase text-ink-3 mb-3">Payments this month</div>
                        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
                            {Object.entries(s.pay).filter(([k, v]) => v > 0 || k !== 'other').map(([k, v]) => {
                                const name = Object.keys(PAY_KEY).find((n) => PAY_KEY[n] === k);
                                return (
                                    <div key={k}><div className="text-xs font-bold text-ink-2">{name}</div><div className="num font-extrabold">{fmt(v)}</div><div className="text-[11px] text-ink-3">{Math.round((v / takings) * 100)}% of takings</div></div>
                                );
                            })}
                            <div><div className="text-xs font-bold text-ink-2">Credit outstanding</div><div className="num font-extrabold">{fmt(s.owed)}</div><div className="text-[11px] text-ink-3">sold on credit, not yet paid</div></div>
                        </div>
                    </div>
                </>
            )}
            {data && !s && <div className="card p-6 mb-6 text-sm text-ink-3">No sales in this month.</div>}

            {data && (
                <section className="card overflow-hidden">
                    <div className="np flex flex-wrap items-center gap-3 p-4 tint border-b" style={{ borderColor: 'var(--rule)' }}>
                        <div className="relative flex-1 min-w-[220px]">
                            <Search size={13} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-3" />
                            <input value={q} onChange={(e) => { setQ(e.target.value); refilter(e.target.value, fm, fs); }} placeholder="Search invoice, CU no, cashier, customer…" className="inp w-full !pl-9" />
                        </div>
                        <select value={fm} onChange={(e) => { setFm(e.target.value); refilter(q, e.target.value, fs); }} className="inp">
                            <option value="">All payments</option><option>Cash</option><option>M-Pesa</option><option>Card</option><option>Credit</option><option>Other</option>
                        </select>
                        <select value={fs} onChange={(e) => { setFs(e.target.value); refilter(q, fm, e.target.value); }} className="inp">
                            <option value="">All eTIMS status</option><option value="Synced">Synced</option><option value="Pending">Pending</option>
                        </select>
                        <button onClick={() => setOpen(open.size ? new Set() : new Set(groups.map((g) => g.d)))} className="btn2 px-3 py-2 text-xs inline-flex items-center gap-1">
                            {open.size ? <><ChevronsUp size={13} />Collapse all</> : <><ChevronsDown size={13} />Expand all</>}
                        </button>
                        <span className="text-xs font-bold text-ink-3">{list.length} of {all.length} receipts · {groups.length} days</span>
                    </div>
                    <div className="np px-4 py-2 text-xs text-ink-3 font-semibold flex flex-wrap items-center justify-between gap-2">
                        <span>Newest day first · tap a day to inspect daily breakdown, hourly pulse &amp; receipts</span>
                        <span className="hidden sm:inline text-[11px]">Tip: click any receipt card or row to view the full tax receipt</span>
                    </div>
                    <div className="overflow-x-auto">
                        <table className="w-full text-sm min-w-[900px]">
                            <thead className="tint text-xs font-extrabold uppercase tracking-wider text-brand-900">
                                <tr><th className="px-4 py-3 text-left">Day</th><th className="px-3 text-right">Receipts</th><th className="px-3 text-right">Gross</th><th className="px-3 text-right">VAT</th>
                                    <th className="px-3 text-right">Cash</th><th className="px-3 text-right">M-Pesa</th><th className="px-3 text-right">Card</th><th className="px-3 text-right">Credit</th><th className="px-3 text-left">eTIMS</th><th className="w-10" /></tr>
                            </thead>
                            <tbody className="dv">
                                {groups.length === 0 && <tr><td colSpan={10} className="px-4 py-10 text-center text-ink-3">No receipts match.</td></tr>}
                                {groups.map((g) => {
                                    const o = open.has(g.d), pc = (m) => (g.pay[m] ? fmt(g.pay[m]) : <Dash />);
                                    return (
                                        <Fragment key={g.d}>
                                            <tr className="day-row cursor-pointer" tabIndex={0} role="button" aria-expanded={o} onClick={() => toggleDay(g.d)} onKeyDown={kb(() => toggleDay(g.d))}>
                                                <td className="px-4 py-3.5 font-bold">
                                                    <div className="flex items-center gap-2">
                                                        <span className={`w-5 h-5 rounded-full inline-grid place-items-center ${o ? 'bg-brand-500 text-white' : 'bg-brand-100 text-brand-700'}`}>{o ? <ChevronDown size={11} /> : <ChevronRight size={11} />}</span>
                                                        <span>{dayLbl(g.d)}</span>
                                                        {g.d === today && <span className="chip bg-brand-100 text-brand-700">Today</span>}
                                                    </div>
                                                </td>
                                                <td className="px-3 text-right num font-semibold">{g.rs.length}</td>
                                                <td className="px-3 text-right num font-extrabold">{fmt(g.gross)}</td>
                                                <td className="px-3 text-right num">{g.vat ? fmt(g.vat) : <Dash />}</td>
                                                <td className="px-3 text-right num">{pc('Cash')}</td><td className="px-3 text-right num">{pc('M-Pesa')}</td>
                                                <td className="px-3 text-right num">{pc('Card')}</td><td className="px-3 text-right num">{pc('Credit')}</td>
                                                <td className="px-3">{!g.tracked ? <Dash /> : g.pend ? <span className="chip warn">{g.pend} pending</span> : <span className="chip ok">Synced</span>}</td>
                                                <td className="pr-4 text-right text-xs font-bold text-brand-600 np">{o ? 'Open' : 'Inspect'}</td>
                                            </tr>
                                            {o && (
                                                <tr><td colSpan={10} className="p-0">
                                                    <DayDrawer g={g} ds={dsOf(g.d)} setDs={(p) => setDs(g.d, p)} onClose={() => toggleDay(g.d)} onOpen={openReceipt} />
                                                </td></tr>
                                            )}
                                        </Fragment>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {cur && (
                <div className="np fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4 backdrop-blur-[2px]" onClick={(e) => { if (e.target === e.currentTarget) closeModal(); }}>
                    <div className="card w-full max-w-lg p-5 shadow-2xl bg-surface">
                        <div className="flex items-center justify-between pb-3 mb-3 border-b" style={{ borderColor: 'var(--rule)' }}>
                            <div className="flex items-center gap-2">
                                <span className="ic h-8 w-8"><Receipt size={14} /></span>
                                <div>
                                    <div className="font-extrabold text-sm leading-tight">{cur.no} · {cur.method}</div>
                                    <div className="text-[11px] text-ink-3 num">{cur.date} {cur.time} · {cur.cashier}</div>
                                </div>
                            </div>
                            <div className="flex items-center gap-1">
                                <button disabled={idx <= 0} onClick={() => step(-1)} className="btn2 px-2.5 py-1.5 text-xs" title="Previous receipt"><ChevronLeft size={13} /></button>
                                <button disabled={idx < 0 || idx >= list.length - 1} onClick={() => step(1)} className="btn2 px-2.5 py-1.5 text-xs" title="Next receipt"><ChevronRight size={13} /></button>
                                <button onClick={closeModal} className="btn2 px-2.5 py-1.5 text-xs ml-1" aria-label="Close"><X size={13} /></button>
                            </div>
                        </div>
                        <div className="rounded-xl p-4 bg-white overflow-auto border border-stone-200" style={{ maxHeight: '62vh' }}>
                            {detail ? <div dangerouslySetInnerHTML={{ __html: invBody(detail) }} /> : <div className="flex justify-center py-10"><Loader2 className="animate-spin text-stone-400" /></div>}
                        </div>
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-bold text-ink-3 num">{idx >= 0 ? `Receipt ${idx + 1} of ${list.length}` : ''}</span>
                            <div className="flex gap-2">
                                <button disabled={!detail} onClick={() => saveFile(`${detail.no}.html`, invDoc(detail), 'text/html;charset=utf-8')} className="btn px-4 py-2 text-xs inline-flex items-center gap-1.5"><Download size={13} />Download HTML</button>
                                <button disabled={!detail} onClick={() => { const w = window.open('', '_blank'); if (w) { w.document.write(invDoc(detail)); w.document.close(); w.print(); } }} className="btn2 px-4 py-2 text-xs inline-flex items-center gap-1.5"><Printer size={13} />Print</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </>
    );
                                                                                                                                                                      }
