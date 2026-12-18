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
        return <div className="tp-card p-4 text-xs tp-muted">eTIMS sync is not set up yet. Set ETIMS_PROVIDER and ETIMS_GO_LIVE on the server.</div>;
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
        <div className="tp-card p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold">eTIMS sync <span className="tp-muted font-normal">· {d.provider} · since {d.goLive}</span></h3>
                <button className="tp-btn2 flex items-center gap-1" disabled={busy} onClick={runNow}><RefreshCw size={13} /> Sync now</button>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold">
                {['sent', 'pending', 'failed', 'rejected'].map((k) => (
                    <span key={k} className="tp-btn2" style={{ cursor: 'default' }}>{k}: {d.counts[k] || 0}</span>
                ))}
            </div>
            {d.attention.length > 0 && (
                <div className="divide-y" style={{ borderColor: 'var(--tp-rule)' }}>
                    {d.attention.map((a) => (
                        <div key={`${a.kind}-${a.id}`} className="py-2 flex flex-wrap items-start justify-between gap-2 text-xs" style={{ borderColor: 'var(--tp-rule)' }}>
                            <div>
                                <p className="font-semibold">{a.billId} <span className="tp-muted font-normal">· {KIND[a.kind]} · {a.status}{a.attempts ? ` · ${a.attempts} tries` : ''}</span></p>
                                {a.error && <p style={{ color: 'var(--tp-bad)' }}>{a.error}</p>}
                            </div>
                            {a.kind !== 'changed' && <button className="tp-btn2" onClick={() => retry(a)}>Retry</button>}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
