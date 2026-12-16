import { useState } from 'react';
import { toast } from 'react-toastify';
import { saveConfig } from './api';

const PIN_RE = /^[AP]\d{9}[A-Z]$/;
const pick = (c) => ({
    vat: { enabled: c.vat.enabled, rate: c.vat.rate, from: c.vat.from, priceMode: c.vat.priceMode },
    tot: { enabled: c.tot.enabled, rate: c.tot.rate, from: c.tot.from, base: c.tot.base },
    kraPin: c.kraPin || '', cuSerial: c.cuSerial || '',
    vatThreshold: c.vatThreshold, totFloor: c.totFloor, totCeiling: c.totCeiling, rounding: c.rounding,
});

const Toggle = ({ on, onChange, label }) => (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex items-center gap-2 text-sm font-semibold">
        <span className="tp-toggle" data-on={on}><i /></span>{label}
    </button>
);
const Field = ({ label, children }) => (
    <label className="block"><span className="text-xs tp-muted">{label}</span>{children}</label>
);

export default function ConfigForm({ config, onSaved }) {
    const [f, setF] = useState(() => pick(config));
    const [saving, setSaving] = useState(false);

    const set = (path, v) => setF((p) => {
        const n = structuredClone(p);
        const [a, b] = path.split('.');
        if (b) n[a][b] = v; else n[a] = v;
        return n;
    });
    // VAT and TOT are mutually exclusive
    const toggleReg = (k, on) => setF((p) => {
        const n = structuredClone(p);
        n[k].enabled = on;
        if (on) n[k === 'vat' ? 'tot' : 'vat'].enabled = false;
        return n;
    });

    const save = async () => {
        const pin = f.kraPin.trim().toUpperCase();
        if (pin && !PIN_RE.test(pin)) return toast.error('KRA PIN must look like P051842910K');
        setSaving(true);
        try {
            await saveConfig({ ...f, kraPin: pin });
            toast.success('Saved. These rules apply from today; earlier sales keep theirs.');
            onSaved();
        } catch (e) {
            toast.error(e.response?.data?.message || 'Could not save');
        } finally {
            setSaving(false);
        }
    };

    return (
        <div className="tp-card p-5 space-y-5">
            <p className="text-xs tp-muted">Changes start today. Past sales and reports keep the rules in force when they were made.</p>

            <div className="grid md:grid-cols-2 gap-5">
                <div className="space-y-3">
                    <Toggle on={f.vat.enabled} onChange={(v) => toggleReg('vat', v)} label="VAT registered" />
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Rate %"><input className="tp-input" type="number" step="0.01" value={f.vat.rate} onChange={(e) => set('vat.rate', e.target.value)} /></Field>
                        <Field label="Official from"><input className="tp-input" type="date" value={f.vat.from} onChange={(e) => set('vat.from', e.target.value)} /></Field>
                    </div>
                    <Field label="Shop prices">
                        <select className="tp-input" value={f.vat.priceMode} onChange={(e) => set('vat.priceMode', e.target.value)}>
                            <option value="exclusive">Exclude VAT (added at checkout)</option>
                            <option value="inclusive">Include VAT</option>
                        </select>
                    </Field>
                </div>

                <div className="space-y-3">
                    <Toggle on={f.tot.enabled} onChange={(v) => toggleReg('tot', v)} label="Turnover Tax (TOT)" />
                    <div className="grid grid-cols-2 gap-3">
                        <Field label="Rate %"><input className="tp-input" type="number" step="0.01" value={f.tot.rate} onChange={(e) => set('tot.rate', e.target.value)} /></Field>
                        <Field label="Applies from"><input className="tp-input" type="date" value={f.tot.from} onChange={(e) => set('tot.from', e.target.value)} /></Field>
                    </div>
                    <Field label="TOT charged on">
                        <select className="tp-input" value={f.tot.base} onChange={(e) => set('tot.base', e.target.value)}>
                            <option value="excl">Sales excluding VAT</option>
                            <option value="incl">Sales including VAT</option>
                        </select>
                    </Field>
                </div>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <Field label="Business KRA PIN"><input className="tp-input uppercase" value={f.kraPin} onChange={(e) => set('kraPin', e.target.value)} placeholder="P051842910K" /></Field>
                <Field label="CU serial no."><input className="tp-input" value={f.cuSerial} onChange={(e) => set('cuSerial', e.target.value)} /></Field>
                <Field label="VAT threshold (KES)"><input className="tp-input" type="number" value={f.vatThreshold} onChange={(e) => set('vatThreshold', e.target.value)} /></Field>
                <Field label="Rounding">
                    <select className="tp-input" value={f.rounding} onChange={(e) => set('rounding', e.target.value)}>
                        <option value="two_decimals">2 decimals</option>
                        <option value="nearest_kes">Nearest shilling</option>
                        <option value="floor_kes">Down to shilling</option>
                    </select>
                </Field>
                <Field label="TOT lower limit (KES)"><input className="tp-input" type="number" value={f.totFloor} onChange={(e) => set('totFloor', e.target.value)} /></Field>
                <Field label="TOT ceiling (KES)"><input className="tp-input" type="number" value={f.totCeiling} onChange={(e) => set('totCeiling', e.target.value)} /></Field>
            </div>

            <p className="text-[11px] tp-muted">Confirm the TOT rate and the threshold and ceiling figures with KRA or your accountant before relying on the alerts.</p>
            <button className="tp-btn" disabled={saving} onClick={save}>{saving ? 'Saving…' : 'Save tax settings'}</button>
        </div>
    );
              }
