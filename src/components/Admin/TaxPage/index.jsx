import { useState, useEffect, useCallback, useMemo } from 'react';
import { toast } from 'react-toastify';
import { Scale, Percent, RefreshCw, ChartPie, History, ChevronRight, Loader2, Landmark } from 'lucide-react';
import API from '../../../api/axios';
import { useAuth } from '../../../hooks/useAuth';
import { getSummary, previewSummary, saveConfig, getAudit } from './api';
import { fmt, monthLabel, todayKE, PIN_RE, clone } from './utils';
import { ThemeSwitch } from './parts';
import EtimsStatus from './EtimsStatus';
import MonthDetail from './MonthDetail';
import Expenses from './Expenses';
import './tax.css';

const TAX = {
    vat: ['Value Added Tax (VAT)', Percent, 'Output VAT on standard-rated lines. Zero-rated lines count towards the threshold but carry no output VAT.'],
    tot: ['Turnover Tax (TOT)', RefreshCw, 'Simple tax on gross sales, normally charged instead of Income Tax.'],
    inc: ['Income Tax', Landmark, 'Tax on profit: net sales minus cost of goods, salaries, petty cash, write-offs and recorded expenses.'],
};
const LABEL = {
    'vat.priceMode': 'Product prices', 'tot.base': 'TOT calculated on', rounding: 'Rounding',
    vatThreshold: 'VAT threshold', totCeiling: 'TOT ceiling', totFloor: 'TOT lower limit', kraPin: 'KRA PIN', cuSerial: 'eTIMS CU serial',
};
const pick = (c) => ({
    vat: { enabled: c.vat.enabled, rate: c.vat.rate, from: c.vat.from, priceMode: c.vat.priceMode },
    tot: { enabled: c.tot.enabled, rate: c.tot.rate, from: c.tot.from, base: c.tot.base },
    inc: { enabled: !!c.inc?.enabled, rate: c.inc?.rate ?? 30, from: c.inc?.from || '2000-01-01' },
    kraPin: c.kraPin || '', cuSerial: c.cuSerial || '', vatThreshold: c.vatThreshold,
    totFloor: c.totFloor, totCeiling: c.totCeiling, rounding: c.rounding,
});
const regime = (s) => [s.vat.enabled && 'VAT', s.tot.enabled && 'TOT', s.inc.enabled && 'Income Tax'].filter(Boolean).join(' + ') || 'Not registered';
const differs = (a, b) => String(a) !== String(b);
function diff(a, b) {
    const o = [];
    for (const k of Object.keys(TAX)) {
        const n = TAX[k][0];
        if (a[k].enabled !== b[k].enabled) o.push(`${n}: ${a[k].enabled ? 'On' : 'Off'} → ${b[k].enabled ? 'On' : 'Off'}`);
        if (differs(a[k].rate, b[k].rate)) o.push(`${n} rate: ${a[k].rate}% → ${b[k].rate}%`);
        if (a[k].from !== b[k].from) o.push(`${n} effective: ${a[k].from} → ${b[k].from}`);
    }
    if (a.vat.priceMode !== b.vat.priceMode) o.push(`${LABEL['vat.priceMode']}: ${a.vat.priceMode} → ${b.vat.priceMode}`);
    if (a.tot.base !== b.tot.base) o.push(`${LABEL['tot.base']}: ${a.tot.base} → ${b.tot.base}`);
    ['vatThreshold', 'totCeiling', 'totFloor', 'kraPin', 'cuSerial', 'rounding'].forEach((f) => {
        if (differs(a[f], b[f])) o.push(`${LABEL[f]}: ${a[f] || '—'} → ${b[f] || '—'}`);
    });
    return o;
}

const Cell = ({ o, t }) => (
    <td className={`px-3 py-3 text-right num ${o ? 'font-bold' : 'italic text-ink-3'}`}>
        {fmt(o || t)}
        {o > 0 && t > 0 && <div className="text-[11px] italic font-normal text-ink-3">+{fmt(t)} tracked</div>}
    </td>
);
const Field = ({ label, className = '', children }) => (
    <label className={`block text-xs font-bold uppercase text-ink-2 ${className}`}>{label}{children}</label>
);

export default function TaxPage({ branch }) {
    const { user, setUser } = useAuth();
    const savedTheme = user?.dashboardPrefs?.taxTheme;
    const [theme, setTheme] = useState(['clay', 'neumo', 'paper', 'slate', 'sage', 'ocean'].includes(savedTheme) ? savedTheme : 'paper');
    const [data, setData] = useState(null);
    const [saved, setSaved] = useState(null);
    const [draft, setDraft] = useState(null);
    const [prev, setPrev] = useState(null);
    const [audit, setAudit] = useState([]);
    const [period, setPeriod] = useState(12);
    const [confirm, setConfirm] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState('');
    const [month, setMonth] = useState(null);
    const TODAY = todayKE();

    const pickTheme = async (t) => {
        if (t === theme) return;
        setTheme(t);
        try {
            const res = await API.patch('/auth/dashboard-prefs', { taxTheme: t });
            setUser?.(res.data.user);
        } catch {
            toast.error('Could not save your theme');
        }
    };

    const load = useCallback(async () => {
        try {
            const [d, a] = await Promise.all([getSummary(branch), getAudit().catch(() => [])]);
            const f = pick(d.config);
            setData(d); setAudit(a); setSaved(f); setDraft(clone(f)); setPrev(null); setError('');
        } catch (e) {
            setError(e.response?.data?.message || 'Could not load tax data');
        }
    }, [branch]);
    useEffect(() => { load(); }, [load]);

    // Refresh the numbers without discarding unsaved tax toggles
    const refreshData = useCallback(() => getSummary(branch).then(setData).catch(() => {}), [branch]);

    const changes = useMemo(() => (saved && draft ? diff(saved, draft) : []), [saved, draft]);
    const changed = changes.length > 0;

    // What-if: the server applies the unsaved draft to every month. Nothing is saved.
    useEffect(() => {
        if (!changed) { setPrev(null); return undefined; }
        let off = false;
        const t = setTimeout(() => {
            previewSummary(draft, branch).then((v) => !off && setPrev(v)).catch(() => {});
        }, 450);
        return () => { off = true; clearTimeout(t); };
    }, [draft, changed, branch]);

    const set = (path, v) => setDraft((d) => {
        const n = clone(d);
        const [a, b] = path.split('.');
        if (b) n[a][b] = v; else n[a] = v;
        return n;
    });
    const toggle = (k) => setDraft((d) => {
        const n = clone(d);
        n[k].enabled = !n[k].enabled;
        if (n[k].enabled) n[k].from = TODAY;
        return n;
    });
    const doSave = async () => {
        setSaving(true);
        try {
            await saveConfig({ ...draft, kraPin: String(draft.kraPin).trim().toUpperCase() });
            toast.success('Tax configuration saved');
            setConfirm(false);
            await load();
        } catch (e) {
            toast.error(e.response?.data?.message || 'Could not save');
        } finally {
            setSaving(false);
        }
    };

    const view = changed && prev ? prev : data;
    const pin = String(draft?.kraPin || '').trim();
    const alerts = view ? [...view.alerts] : [];
    if (draft && !PIN_RE.test(pin)) {
        alerts.push({ level: 'warn', title: 'KRA PIN format', text: `"${pin || 'empty'}" is not a standard 11-character PIN.` });
    }

    const body = () => {
        if (error) return <div className="bad px-5 py-3 text-sm">{error}</div>;
        if (!data || !draft) return <div className="flex justify-center py-24"><Loader2 className="animate-spin" /></div>;

        const sums = { vat: [0, 0], tot: [0, 0], inc: [0, 0] };
        let profit = 0;
        view.months.slice(0, period).forEach((m) => {
            sums.vat[0] += m.vat; sums.vat[1] += m.vatT;
            sums.tot[0] += m.tot; sums.tot[1] += m.totT;
            profit += m.profit || 0;
        });
        const incTax = Math.round((Math.max(0, profit) * (Number(draft.inc.rate) || 0)) / 100); // losses offset gains across the period
        sums.inc = draft.inc.enabled ? [incTax, 0] : [0, incTax];
        const r = view.rolling, thr = Number(draft.vatThreshold) || 1, p = r.vt / thr;
        const nowKey = TODAY.slice(0, 7);

        return (
            <>
                <div id="alerts" className="space-y-3 mb-6">
                    {alerts.map((a, i) => (
                        <div key={i} className={`${a.level} px-5 py-3 text-sm`}><b>{a.title}:</b> {a.text}</div>
                    ))}
                </div>

                <EtimsStatus branch={branch} />

                <section className="card overflow-hidden">
                    <div className="hidden md:grid md:grid-cols-[minmax(0,1.8fr)_auto_6rem_10rem_8.5rem] gap-4 px-6 py-3 text-xs font-extrabold uppercase tracking-wider text-brand-900 tint">
                        <div>Tax</div><div>Official</div><div>Rate %</div><div>Effective from</div><div>Status</div>
                    </div>
                    <div className="dv">
                        {Object.entries(TAX).map(([k, [name, Icon, desc]]) => {
                            const x = draft[k];
                            const st = !x.enabled ? <span className="chip border border-dashed text-ink-3">Shadow only</span>
                                : x.from > TODAY ? <span className="chip warn">Scheduled</span> : <span className="chip ok">Official</span>;
                            return (
                                <div key={k} className="grid md:grid-cols-[minmax(0,1.8fr)_auto_6rem_10rem_8.5rem] gap-4 items-center px-6 py-5">
                                    <div className="flex gap-3">
                                        <div className="ic h-11 w-11 shrink-0"><Icon size={18} /></div>
                                        <div><div className="font-extrabold">{name}</div><div className="text-xs text-ink-3">{desc}</div></div>
                                    </div>
                                    <button className="tg" role="switch" aria-label={name} aria-checked={x.enabled} onClick={() => toggle(k)}><i /></button>
                                    <input type="number" min="0" max="100" step="0.1" value={x.rate} onChange={(e) => set(`${k}.rate`, e.target.value)} className="inp w-full" aria-label={`${name} rate`} />
                                    <input type="date" value={x.from} onChange={(e) => set(`${k}.from`, e.target.value)} className="inp w-full" aria-label={`${name} effective from`} />
                                    <div>{st}</div>
                                </div>
                            );
                        })}
                    </div>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 px-6 py-5 tint border-t" style={{ borderColor: 'var(--rule)' }}>
                        <Field label="Product prices">
                            <select value={draft.vat.priceMode} onChange={(e) => set('vat.priceMode', e.target.value)} className="inp w-full mt-1">
                                <option value="inclusive">Inclusive of VAT</option><option value="exclusive">Exclusive of VAT</option>
                            </select>
                        </Field>
                        <Field label="TOT calculated on">
                            <select value={draft.tot.base} onChange={(e) => set('tot.base', e.target.value)} className="inp w-full mt-1">
                                <option value="excl">Sales excluding VAT</option><option value="incl">Sales including VAT</option>
                            </select>
                        </Field>
                        <Field label="Rounding">
                            <select value={draft.rounding} onChange={(e) => set('rounding', e.target.value)} className="inp w-full mt-1">
                                <option value="nearest_kes">Nearest KES</option><option value="two_decimals">2 decimals</option><option value="floor_kes">Floor to KES</option>
                            </select>
                        </Field>
                        <Field label="VAT threshold (KES/yr)"><input type="number" min="0" step="100000" value={draft.vatThreshold} onChange={(e) => set('vatThreshold', e.target.value)} className="inp w-full mt-1" /></Field>
                        <Field label="TOT ceiling (KES/yr)"><input type="number" min="0" step="1000000" value={draft.totCeiling} onChange={(e) => set('totCeiling', e.target.value)} className="inp w-full mt-1" /></Field>
                        <Field label="TOT lower limit (KES/yr)"><input type="number" min="0" step="100000" value={draft.totFloor} onChange={(e) => set('totFloor', e.target.value)} className="inp w-full mt-1" /></Field>
                        <Field label="KRA PIN"><input maxLength={11} value={draft.kraPin} onChange={(e) => set('kraPin', e.target.value.toUpperCase())} className="inp w-full mt-1 uppercase" /></Field>
                        <Field label="eTIMS CU serial"><input value={draft.cuSerial} onChange={(e) => set('cuSerial', e.target.value.toUpperCase())} className="inp w-full mt-1 uppercase" /></Field>
                    </div>
                </section>

                <section className="mt-9">
                    <div className="flex flex-wrap items-end justify-between gap-4 mb-4">
                        <h2 className="fd text-xl font-extrabold">
                            <ChartPie size={20} className="inline text-brand-500 mr-2 -mt-1" />Liability Preview
                            {changed && <span className="chip warn ml-2 align-middle">What-if: unsaved changes applied to all months</span>}
                        </h2>
                        <div className="flex flex-wrap items-center gap-3">
                            <div className="sub px-3 py-1.5 text-xs font-bold text-ink-2" title="Each product line carries a tax class: S standard, Z zero-rated, E exempt">VAT per product class (S / Z / E)</div>
                            <div className="flex gap-1">
                                {[[1, '1M'], [3, '3M'], [6, '6M'], [12, '12M']].map(([n, l]) => (
                                    <button key={n} onClick={() => setPeriod(n)} className={`px-3 py-1.5 text-xs ${period === n ? 'btn' : 'btn2'}`}>{l}</button>
                                ))}
                            </div>
                        </div>
                    </div>
                    <div className="grid gap-5 lg:grid-cols-4">
                        <div className="lg:col-span-3 grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                            {Object.keys(TAX).map((k) => {
                                const [o, t] = sums[k], all = o + t;
                                return (
                                    <div key={k} className="card p-5">
                                        <div className="flex justify-between items-center">
                                            <span className="text-xs font-extrabold uppercase text-ink-2">{k}</span>
                                            <span className={`chip ${draft[k].enabled ? 'ok' : 'border text-ink-3'}`}>{draft[k].enabled ? 'OFFICIAL' : 'SHADOW'}</span>
                                        </div>
                                        <div className="num text-2xl font-extrabold mt-3">{fmt(all)}</div>
                                        <div className="bar mt-4"><i style={{ width: `${all ? (o / all) * 100 : 0}%` }} /></div>
                                        <div className="flex justify-between text-[11px] font-bold text-ink-3 mt-2">
                                            <span className="text-brand-600">{fmt(o)} official</span><span>{fmt(t)} tracked</span>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                        <div className="card p-5">
                            <div className="text-xs font-extrabold uppercase text-brand-700">VAT threshold</div>
                            <div className="text-xs text-ink-3">Taxable supplies, {r.from} → {r.to}</div>
                            <div className="num text-2xl font-extrabold mt-3">{fmt(r.vt)}</div>
                            <div className="bar mt-4"><i style={{ width: `${Math.min(p * 100, 100)}%` }} /></div>
                            <div className="text-xs font-bold mt-2"><span className="text-brand-600">{Math.round(p * 100)}%</span> of {fmt(thr)}</div>
                            <div className="text-[11px] text-ink-3 mt-3 space-y-0.5">
                                <div>Standard-rated {fmt(r.vnS)}</div><div>Zero-rated {fmt(r.vnZ)}</div>
                                <div className="italic">Exempt (excluded) {fmt(r.vnE)}</div><div>Projected 12M {fmt(r.proj)}</div>
                            </div>
                        </div>
                    </div>

                    <div className="card overflow-hidden mt-5">
                        <div className="px-5 py-3 text-xs text-ink-3 font-semibold tint">Latest month first · tap a month for daily totals &amp; every invoice</div>
                        <div className="overflow-auto" style={{ maxHeight: 'calc(12*3.6rem + 3rem)' }}>
                            <table className="w-full text-sm min-w-[920px]">
                                <thead className="sticky top-0 tint text-xs font-extrabold uppercase tracking-wider text-brand-900">
                                    <tr>
                                        <th className="px-5 py-3 text-left">Month</th><th className="px-3 text-right">Receipts</th><th className="px-3 text-right">Gross sales</th>
                                        <th className="px-3 text-right">VAT</th><th className="px-3 text-right">Input VAT</th><th className="px-3 text-right">TOT</th>
                                        <th className="px-3 text-right">Net profit</th><th className="px-3 text-right">Income Tax</th><th className="w-8" />
                                    </tr>
                                </thead>
                                <tbody className="dv">
                                    {view.months.length === 0 && <tr><td colSpan={9} className="px-5 py-8 text-center text-ink-3">No sales yet.</td></tr>}
                                    {view.months.map((m) => (
                                        <tr key={m.month} className="cursor-pointer hover:opacity-80" tabIndex={0} role="link"
                                            onClick={() => setMonth(m.month)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setMonth(m.month); } }}>
                                            <td className="px-5 py-3 font-bold">{monthLabel(m.month)}{m.month === nowKey && <span className="chip bg-brand-100 text-brand-700 ml-1">MTD</span>}</td>
                                            <td className="px-3 text-right num">{m.receipts}</td>
                                            <td className="px-3 text-right num font-semibold">{fmt(m.sub)}</td>
                                            <Cell o={m.vat} t={m.vatT} />
                                            <td className="px-3 text-right num">{fmt(m.input.allowable)}</td>
                                            <Cell o={m.tot} t={m.totT} />
                                            <td className="px-3 text-right num" title={`Net sales ${fmt(m.net)} − costs ${fmt(m.expenses?.total)} (goods ${fmt(m.expenses?.cogs)}, salaries ${fmt(m.expenses?.salaries)}, petty ${fmt(m.expenses?.petty)}, write-offs ${fmt(m.expenses?.writeOff)}, other ${fmt(m.expenses?.other)})`}>{fmt(m.profit)}</td>
                                            <Cell o={m.inc} t={m.incT} />
                                            <td className="pr-3 text-ink-3"><ChevronRight size={14} /></td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                        <div className="px-5 py-3 text-xs font-semibold text-ink-2 tint flex flex-wrap gap-5">
                            <span><b>Bold</b> = official</span>
                            <span className="text-ink-3"><i>Italic = shadow / tracked only</i></span>
                            <span className="text-ink-3">Input VAT = claimable VAT from stock received</span>
                        </div>
                    </div>
                </section>

                <Expenses branch={branch} onChange={refreshData} />

                <section className="mt-9">
                    <h2 className="fd text-xl font-extrabold mb-3"><History size={20} className="inline text-brand-500 mr-2 -mt-1" />Audit Log</h2>
                    <ol className="space-y-3">
                        {audit.length === 0 && <li className="card px-5 py-3 text-sm text-ink-3">No changes recorded yet.</li>}
                        {audit.map((h) => (
                            <li key={h.id} className="card px-5 py-3 flex flex-wrap justify-between gap-2">
                                <div><b className="text-sm">{h.reg}</b><div className="text-xs text-ink-3">{h.note}</div></div>
                                <span className="chip bg-brand-100 text-brand-700 self-center">{h.when} · {h.by}</span>
                            </li>
                        ))}
                    </ol>
                </section>

                {changed && (
                    <div className="sticky bottom-4 z-30 mt-8">
                        <div className="card px-6 py-4 flex flex-wrap items-center justify-between gap-3 bg-surface">
                            <b>Unsaved tax adjustments <span className="chip bg-brand-100 text-brand-700 ml-1">{changes.length} change{changes.length > 1 ? 's' : ''}</span></b>
                            <div className="flex gap-3">
                                <button className="btn2 px-4 py-2 text-sm" onClick={() => { setDraft(clone(saved)); toast.info('Changes discarded'); }}>Discard</button>
                                <button className="btn px-5 py-2 text-sm" onClick={() => setConfirm(true)}>Review &amp; Save</button>
                            </div>
                        </div>
                    </div>
                )}

                {confirm && (
                    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4" onClick={(e) => { if (e.target === e.currentTarget) setConfirm(false); }}>
                        <div className="card w-full max-w-md p-6 bg-surface">
                            <h3 className="fd text-lg font-extrabold mb-1">Confirm tax changes</h3>
                            <p className="text-sm text-ink-2">New sales use these rules from today (or each tax's effective date). Past receipts keep the rules they were issued under.</p>
                            <ul className="sub mt-3 p-3 space-y-1.5 text-sm font-medium max-h-48 overflow-y-auto">
                                {changes.map((c) => <li key={c}>• {c}</li>)}
                            </ul>
                            <p className="mt-3 text-sm">Resulting regime: <b className="text-brand-600">{regime(draft)}</b></p>
                            <div className="mt-5 flex justify-end gap-3">
                                <button className="btn2 px-4 py-2 text-sm" onClick={() => setConfirm(false)}>Cancel</button>
                                <button className="btn px-5 py-2 text-sm" disabled={saving} onClick={doSave}>{saving ? 'Saving…' : 'Save & apply'}</button>
                            </div>
                        </div>
                    </div>
                )}
            </>
        );
    };

    return (
        <div className="taxpage text-ink" data-theme={theme}>
            <div className="mx-auto max-w-6xl">
                {month ? (
                    <MonthDetail branch={branch} month={month} theme={theme} onTheme={pickTheme} onBack={() => setMonth(null)} />
                ) : (
                    <>
                        <div className="flex justify-end mb-4"><ThemeSwitch theme={theme} onPick={pickTheme} /></div>
                        <header className="card masthead p-6 mb-6 flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-start gap-4">
                                <div className="ic h-12 w-12 shrink-0"><Scale size={22} /></div>
                                <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                        <h1 className="fd text-2xl font-extrabold">Tax Configuration</h1>
                                        {draft && <span className="chip ok uppercase">{regime(draft)}</span>}
                                    </div>
                                    <p className="text-sm text-ink-2 mt-1 max-w-2xl">
                                        Switch a tax on to make it <b className="text-brand-600">official</b> on receipts. Off or future-dated taxes stay in shadow mode for forecasting. Every save starts a new rule version, so past receipts keep the tax they were issued with.
                                    </p>
                                </div>
                            </div>
                        </header>
                        {body()}
                    </>
                )}
            </div>
        </div>
    );
}
