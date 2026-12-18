import { useState, useEffect, useCallback } from 'react';
import { toast } from 'react-toastify';
import { Wallet, Pencil, Trash2, Loader2 } from 'lucide-react';
import { listExpenses, saveExpense, deleteExpense } from './api';
import { fmt, todayKE } from './utils';

const CATS = [['rent', 'Rent'], ['utilities', 'Utilities'], ['transport', 'Transport'], ['marketing', 'Marketing'],
    ['licenses', 'Licenses & permits'], ['repairs', 'Repairs'], ['bank_charges', 'Bank charges'], ['other', 'Other']];
const NAME = Object.fromEntries(CATS);
const blank = () => ({ date: todayKE(), category: 'rent', description: '', amount: '', deductible: true });

export default function Expenses({ branch, onChange }) {
    const [month, setMonth] = useState(todayKE().slice(0, 7));
    const [data, setData] = useState(null);
    const [form, setForm] = useState(blank());
    const [editId, setEditId] = useState(null);
    const [saving, setSaving] = useState(false);

    const load = useCallback(() => listExpenses(branch, month).then(setData)
        .catch((e) => toast.error(e.response?.data?.message || 'Could not load expenses')), [branch, month]);
    useEffect(() => { load(); }, [load]);

    const f = (k, v) => setForm((x) => ({ ...x, [k]: v }));
    const reset = () => { setForm(blank()); setEditId(null); };
    const refresh = async () => { await load(); onChange?.(); };

    const submit = async () => {
        if (!(Number(form.amount) > 0)) return toast.error('Enter an amount above 0');
        setSaving(true);
        try {
            await saveExpense({ ...form, amount: Number(form.amount), id: editId }, branch);
            toast.success(editId ? 'Expense updated' : 'Expense added');
            reset(); await refresh();
        } catch (e) {
            toast.error(e.response?.data?.message || 'Could not save');
        } finally { setSaving(false); }
    };
    const edit = (e) => {
        setEditId(e.id);
        setForm({ date: e.date, category: e.category, description: e.description, amount: e.amount, deductible: e.deductible });
        window.scrollTo({ top: document.getElementById('expenses')?.offsetTop - 20, behavior: 'smooth' });
    };
    const remove = async (e) => {
        if (!window.confirm(`Delete ${fmt(e.amount)} ${NAME[e.category]} expense?`)) return;
        try { await deleteExpense(e.id); toast.success('Expense deleted'); await refresh(); }
        catch (err) { toast.error(err.response?.data?.message || 'Could not delete'); }
    };

    return (
        <section id="expenses" className="mt-9">
            <div className="flex flex-wrap items-end justify-between gap-3 mb-4">
                <h2 className="fd text-xl font-extrabold"><Wallet size={20} className="inline text-brand-500 mr-2 -mt-1" />Expenses</h2>
                <input type="month" value={month} max={todayKE().slice(0, 7)} onChange={(e) => e.target.value && setMonth(e.target.value)} className="inp" aria-label="Month" />
            </div>

            <div className="card p-5">
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <input type="date" value={form.date} max={todayKE()} onChange={(e) => f('date', e.target.value)} className="inp w-full" aria-label="Date" />
                    <select value={form.category} onChange={(e) => f('category', e.target.value)} className="inp w-full" aria-label="Category">
                        {CATS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                    <input type="number" min="0" step="0.01" placeholder="Amount (KES)" value={form.amount} onChange={(e) => f('amount', e.target.value)} className="inp w-full" aria-label="Amount" />
                    <input maxLength={200} placeholder="Description" value={form.description} onChange={(e) => f('description', e.target.value)} className="inp w-full lg:col-span-2" aria-label="Description" />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 mt-4">
                    <label className="text-sm font-semibold flex items-center gap-2">
                        <input type="checkbox" checked={form.deductible} onChange={(e) => f('deductible', e.target.checked)} />
                        Tax-deductible
                    </label>
                    <div className="flex gap-3">
                        {editId && <button className="btn2 px-4 py-2 text-sm" onClick={reset}>Cancel</button>}
                        <button className="btn px-5 py-2 text-sm" disabled={saving} onClick={submit}>{saving ? 'Saving…' : editId ? 'Update expense' : 'Add expense'}</button>
                    </div>
                </div>
            </div>

            <div className="card overflow-hidden mt-5">
                {!data ? <div className="flex justify-center py-10"><Loader2 className="animate-spin" /></div> : (
                    <>
                        <div className="px-5 py-3 tint text-xs font-semibold text-ink-2 flex flex-wrap justify-between gap-2">
                            <span>Deductible this month: <b className="num">{fmt(data.total)}</b></span>
                            <span className="text-ink-3">{Object.entries(data.byCategory).map(([k, v]) => `${NAME[k]} ${fmt(v)}`).join(' · ') || 'Nothing recorded'}</span>
                        </div>
                        <ul className="dv">
                            {data.expenses.length === 0 && <li className="px-5 py-8 text-center text-sm text-ink-3">No expenses recorded for this month.</li>}
                            {data.expenses.map((e) => (
                                <li key={e.id} className="px-5 py-3 flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <div className="font-bold text-sm">{NAME[e.category]} {!e.deductible && <span className="chip border text-ink-3 ml-1">Not deductible</span>}</div>
                                        <div className="text-xs text-ink-3 truncate">{e.date}{e.branch ? ` · ${e.branch}` : ''}{e.description ? ` · ${e.description}` : ''}</div>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <span className="num font-bold">{fmt(e.amount)}</span>
                                        <button className="btn2 p-2" aria-label="Edit" onClick={() => edit(e)}><Pencil size={14} /></button>
                                        <button className="btn2 p-2" aria-label="Delete" onClick={() => remove(e)}><Trash2 size={14} /></button>
                                    </div>
                                </li>
                            ))}
                        </ul>
                    </>
                )}
            </div>
        </section>
    );
                      }
