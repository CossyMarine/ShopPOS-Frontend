import { useState, useEffect, Fragment } from 'react';
import { toast } from 'react-toastify';
import { ArrowLeft, Download, ChevronDown, ChevronRight } from 'lucide-react';
import { getMonth, getDay, downloadExport } from './api';
import { fmt, monthLabel, ISSUE_LABELS } from './utils';

export default function MonthDetail({ branch, month, onBack }) {
    const [data, setData] = useState(null);
    const [openDay, setOpenDay] = useState(null);
    const [receipts, setReceipts] = useState({});
    const [busy, setBusy] = useState('');

    useEffect(() => {
        let off = false;
        getMonth(branch, month)
            .then((d) => !off && setData(d))
            .catch((e) => toast.error(e.response?.data?.message || 'Could not load month'));
        return () => { off = true; };
    }, [branch, month]);

    const toggleDay = async (date) => {
        if (openDay === date) return setOpenDay(null);
        setOpenDay(date);
        if (receipts[date]) return;
        try {
            const d = await getDay(branch, date);
            setReceipts((r) => ({ ...r, [date]: d.receipts }));
        } catch {
            toast.error('Could not load receipts');
        }
    };
    const exp = async (level) => {
        setBusy(level);
        try { await downloadExport(branch, month, level); }
        catch { toast.error('Export failed'); }
        finally { setBusy(''); }
    };

    const s = data?.summary;
    const issues = Object.entries(s?.input?.issues || {});

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <button className="tp-btn2 flex items-center gap-1" onClick={onBack}><ArrowLeft size={14} /> All months</button>
                <h2 className="font-extrabold">{monthLabel(month)}</h2>
                <div className="flex gap-2">
                    <button className="tp-btn2 flex items-center gap-1" disabled={!!busy} onClick={() => exp('day')}><Download size={14} /> Daily CSV</button>
                    <button className="tp-btn2 flex items-center gap-1" disabled={!!busy} onClick={() => exp('receipt')}><Download size={14} /> Reconciliation CSV</button>
                </div>
            </div>

            {s && (
                <>
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                        {[['Net sales', s.net], ['Output VAT', s.vat], ['Input VAT claimable', s.input.allowable], [s.payable >= 0 ? 'VAT payable' : 'VAT refundable', Math.abs(s.payable)]].map(([l, v]) => (
                            <div key={l} className="tp-card p-4"><p className="text-xs tp-muted">{l}</p><p className="font-bold tp-num mt-1">{fmt(v)}</p></div>
                        ))}
                    </div>
                    <p className="text-xs tp-muted">
                        Supplies: standard {fmt(s.std)} · zero-rated {fmt(s.zero)} · exempt {fmt(s.exempt)}. Mixed-use purchases are claimed at {(s.share * 100).toFixed(1)}% (taxable ÷ total supplies).
                    </p>
                    {issues.length > 0 && (
                        <div className="tp-card p-3 text-xs" style={{ borderColor: 'var(--tp-warn)' }}>
                            Input VAT not claimable on {issues.map(([k, n]) => `${n} deliver${n === 1 ? 'y' : 'ies'} ${ISSUE_LABELS[k]}`).join(', ')}. Fix eTIMS numbers and supplier PINs in Receipt History.
                        </div>
                    )}
                </>
            )}

            {data && (
                <div className="tp-card overflow-x-auto">
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-xs tp-muted">
                                {['Day', 'Receipts', 'Net sales', 'VAT', 'TOT', 'Total'].map((h, i) => <th key={h} className={`p-3 font-semibold ${i ? 'text-right' : ''}`}>{h}</th>)}
                            </tr>
                        </thead>
                        <tbody>
                            {data.days.length === 0 && <tr><td colSpan={6} className="p-6 text-center tp-muted">No sales this month.</td></tr>}
                            {data.days.map((d) => (
                                <Fragment key={d.date}>
                                    <tr className="tp-row cursor-pointer border-t" style={{ borderColor: 'var(--tp-rule)' }} onClick={() => toggleDay(d.date)}>
                                        <td className="p-3 font-semibold flex items-center gap-1">
                                            {openDay === d.date ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                                            {new Date(d.date).toLocaleDateString('en-KE', { weekday: 'short', day: 'numeric', month: 'short' })}
                                        </td>
                                        <td className="p-3 text-right tp-num">{d.receipts}</td>
                                        <td className="p-3 text-right tp-num">{fmt(d.net)}</td>
                                        <td className="p-3 text-right tp-num">{fmt(d.vat)}</td>
                                        <td className="p-3 text-right tp-num">{fmt(d.tot)}</td>
                                        <td className="p-3 text-right tp-num">{fmt(d.gross)}</td>
                                    </tr>
                                    {openDay === d.date && (
                                        <tr>
                                            <td colSpan={6} className="p-0">
                                                <div className="px-4 py-2" style={{ background: 'var(--tp-soft)' }}>
                                                    {!receipts[d.date] && <p className="text-xs tp-muted py-2">Loading…</p>}
                                                    {receipts[d.date]?.map((r) => (
                                                        <div key={r.id} className="flex flex-wrap justify-between gap-2 py-1.5 text-xs border-b last:border-0" style={{ borderColor: 'var(--tp-rule)' }}>
                                                            <span className="font-semibold">{r.billId} <span className="tp-muted font-normal">{r.time} · {r.method}{r.status === 'credit' ? ' · credit' : ''}</span></span>
                                                            <span className="tp-num">net {fmt(r.net)} · VAT {fmt(r.vat)} · <b>{fmt(r.paid)}</b></span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </td>
                                        </tr>
                                    )}
                                </Fragment>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
