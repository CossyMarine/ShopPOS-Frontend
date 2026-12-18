import { useState, useEffect, useCallback } from 'react';
import { toast } from 'react-toastify';
import { Settings2, AlertTriangle, Info, Loader2 } from 'lucide-react';
import API from '../../../api/axios';
import { useAuth } from '../../../hooks/useAuth';
import { getSummary } from './api';
import { TAX_THEMES, fmt, monthLabel } from './utils';
import ConfigForm from './ConfigForm';
import MonthDetail from './MonthDetail';
import EtimsStatus from './EtimsStatus';
import './tax.css';

const Tile = ({ label, value, sub }) => (
    <div className="tp-card p-4">
        <p className="text-xs tp-muted">{label}</p>
        <p className="text-lg font-bold tp-num mt-1">{value}</p>
        {sub && <p className="text-[11px] tp-muted mt-1">{sub}</p>}
    </div>
);

export default function TaxPage({ branch }) {
    const { user, setUser } = useAuth();
    const saved = user?.dashboardPrefs?.taxTheme;
    const [theme, setTheme] = useState(TAX_THEMES[saved] ? saved : 'paper');
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [showCfg, setShowCfg] = useState(false);
    const [month, setMonth] = useState(null);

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
        setLoading(true);
        try {
            setData(await getSummary(branch));
            setError('');
        } catch (e) {
            setError(e.response?.data?.message || 'Could not load tax data');
        } finally {
            setLoading(false);
        }
    }, [branch]);
    useEffect(() => { load(); }, [load]);

    const cfg = data?.config;
    const cur = data?.months?.[0];
    const regime = cfg ? (cfg.vat.enabled ? 'VAT' : cfg.tot.enabled ? 'TOT' : 'Not registered') : '';
    const showBar = cfg && (cfg.tot.enabled || !cfg.vat.enabled);
    const used = cfg?.tot.enabled ? data.rolling.total : data?.rolling.taxable;
    const limit = cfg?.tot.enabled ? cfg.totCeiling : cfg?.vatThreshold;

    return (
        <div className="taxpage space-y-5" data-theme={theme}>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h1 className="text-xl font-extrabold">Tax</h1>
                    <p className="text-xs tp-muted">
                        {regime && <>Regime: <b>{regime}</b>{cfg.kraPin && <> · PIN {cfg.kraPin}</>}</>}
                    </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                    {Object.entries(TAX_THEMES).map(([k, label]) => (
                        <button key={k} className={theme === k ? 'tp-btn' : 'tp-btn2'} onClick={() => pickTheme(k)}>{label}</button>
                    ))}
                    <button className="tp-btn2 flex items-center gap-1" onClick={() => setShowCfg((v) => !v)}>
                        <Settings2 size={14} /> Settings
                    </button>
                </div>
            </div>

            {error && <div className="tp-card p-4 text-sm" style={{ color: 'var(--tp-bad)' }}>{error}</div>}
            {loading && !data && <div className="flex justify-center py-16"><Loader2 className="animate-spin" /></div>}

            {showCfg && cfg && <ConfigForm config={cfg} onSaved={() => { setShowCfg(false); load(); }} />}

            {month ? (
                <MonthDetail branch={branch} month={month} onBack={() => setMonth(null)} />
            ) : (
                data && (
                    <>
                        {data.alerts.map((a, i) => (
                            <div key={i} className="tp-card p-3 flex gap-2 text-sm"
                                style={{ borderColor: a.level === 'danger' ? 'var(--tp-bad)' : a.level === 'warn' ? 'var(--tp-warn)' : undefined }}>
                                {a.level === 'info' ? <Info size={16} className="shrink-0 mt-0.5" /> : <AlertTriangle size={16} className="shrink-0 mt-0.5" />}
                                <span>{a.text} <span className="tp-muted">Confirm the limits with KRA.</span></span>
                            </div>
                        ))}

                        {showBar && (
                            <div className="tp-card p-4">
                                <div className="flex justify-between text-xs tp-muted mb-2">
                                    <span>{cfg.tot.enabled ? 'Turnover vs TOT ceiling' : 'Taxable sales vs VAT threshold'} (last 12 months)</span>
                                    <span className="tp-num">{fmt(used)} / {fmt(limit)}</span>
                                </div>
                                <div className="tp-bar"><i style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} /></div>
                            </div>
                        )}

                        <EtimsStatus branch={branch} />

                        {cur ? (
                            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                                <Tile label={`Output VAT · ${monthLabel(cur.month)}`} value={fmt(cur.vat)} />
                                <Tile label="Input VAT claimable" value={fmt(cur.input.allowable)}
                                    sub={cur.input.blocked > 0 ? `${fmt(cur.input.blocked)} not claimable` : undefined} />
                                <Tile label={cur.payable >= 0 ? 'VAT payable' : 'VAT refundable'} value={fmt(Math.abs(cur.payable))} />
                                <Tile label="Turnover tax (TOT)" value={fmt(cur.tot)} />
                            </div>
                        ) : (
                            !loading && <div className="tp-card p-6 text-sm tp-muted">No sales yet.</div>
                        )}

                        {data.months.length > 0 && (
                            <div className="tp-card overflow-x-auto">
                                <table className="w-full text-sm">
                                    <thead>
                                        <tr className="text-left text-xs tp-muted">
                                            {['Month', 'Receipts', 'Net sales', 'Output VAT', 'Input VAT', 'Payable', 'TOT'].map((h, i) => (
                                                <th key={h} className={`p-3 font-semibold ${i ? 'text-right' : ''}`}>{h}</th>
                                            ))}
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {data.months.map((m) => (
                                            <tr key={m.month} className="tp-row cursor-pointer border-t" style={{ borderColor: 'var(--tp-rule)' }} onClick={() => setMonth(m.month)}>
                                                <td className="p-3 font-semibold">{monthLabel(m.month)}</td>
                                                <td className="p-3 text-right tp-num">{m.receipts.toLocaleString()}</td>
                                                <td className="p-3 text-right tp-num">{fmt(m.net)}</td>
                                                <td className="p-3 text-right tp-num">{fmt(m.vat)}</td>
                                                <td className="p-3 text-right tp-num">{fmt(m.input.allowable)}</td>
                                                <td className="p-3 text-right tp-num font-semibold">{fmt(m.payable)}</td>
                                                <td className="p-3 text-right tp-num">{fmt(m.tot)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </>
                )
            )}
        </div>
    );
                                    }
