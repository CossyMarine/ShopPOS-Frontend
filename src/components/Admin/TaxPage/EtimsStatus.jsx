import { useState, useEffect, useCallback } from 'react';
import { toast } from 'react-toastify';
import { RefreshCw } from 'lucide-react';
import { getEtims, retryEtims, runEtims } from './api';

const KIND = { sale: 'Sale', credit_note: 'Credit note', changed: 'Changed after sending' };

export default function EtimsStatus({ branch }) {
    const [d, setD] = useState(null);
    const [busy, setBusy] = useState(false);

    const load = useCallback(() => {
        getEtims(branch).then(setD).catch(() => toast.error('Could not load eTIMS status'));
    }, [branch]);
    useEffect(() => { load(); }, [load]);

    if (!d) return null;
    if (!d.configured) {
        return (
            <div className="sub px-5 py-3 text-xs text-ink-3 mb-6">
                eTIMS sync is not set up yet. Set ETIMS_PROVIDER and ETIMS_GO_LIVE on the server.
            </div>
        );
    }

    const retry = async (a) => {
        try { await retryEtims(a.id, a.kind); toast.success('Queued for retry'); load(); }
        catch (e) { toast.error(e.response?.data?.message || 'Could not retry'); }
    };
    const runNow = async () => {
        setBusy(true);
        try { await runEtims(); load(); } catch { toast.error('Run failed'); } finally { setBusy(false); }
    };

    return (
        <section className="card p-5 mb-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="fd text-lg font-extrabold">
                    eTIMS sync <span className="text-xs font-semibold text-ink-3">· {d.provider} · since {d.goLive}</span>
                </h2>
                <button className="btn2 px-3 py-2 text-xs inline-flex items-center gap-1" disabled={busy} onClick={runNow}>
                    <RefreshCw size={13} /> Sync now
                </button>
            </div>
            <div className="flex flex-wrap gap-2 mt-3">
                <span className="chip ok">sent {d.counts.sent || 0}</span>
                <span className="chip border text-ink-3">pending {d.counts.pending || 0}</span>
                <span className={`chip ${d.counts.failed ? 'warn' : 'border text-ink-3'}`}>failed {d.counts.failed || 0}</span>
                <span className={`chip ${d.counts.rejected ? 'bad' : 'border text-ink-3'}`}>rejected {d.counts.rejected || 0}</span>
            </div>
            {d.attention.length > 0 && (
                <div className="dv mt-3">
                    {d.attention.map((a) => (
                        <div key={`${a.kind}-${a.id}`} className="py-2.5 flex flex-wrap items-start justify-between gap-2 text-xs">
                            <div>
                                <p className="font-bold">
                                    {a.billId} <span className="text-ink-3 font-semibold">· {KIND[a.kind]} · {a.status}{a.attempts ? ` · ${a.attempts} tries` : ''}</span>
                                </p>
                                {a.error && <p className="text-ink-2 mt-0.5">{a.error}</p>}
                            </div>
                            {a.kind !== 'changed' && <button className="btn2 px-3 py-1.5" onClick={() => retry(a)}>Retry</button>}
                        </div>
                    ))}
                </div>
            )}
        </section>
    );
}
