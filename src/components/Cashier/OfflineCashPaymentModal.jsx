import { useState } from 'react';
import { X, WifiOff, Banknote, Landmark, Layers, Smartphone, Gift, BookOpen, CheckCircle2, Printer } from 'lucide-react';
import { toast } from 'react-toastify';
import PrintReceipt from '../PrintReceipt';

const NOTES = [100, 200, 500, 1000, 2000, 5000];
const LABEL = 'text-[10px] font-bold text-gray-500 uppercase tracking-wide mb-1 block';
const INPUT = 'w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm font-bold text-center focus:outline-none focus:border-orange-500';
const TEXT = 'w-full bg-gray-50 border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-orange-500';
const BTN = 'w-full text-white py-3 rounded-xl text-sm font-extrabold disabled:opacity-50';
const CHIP = 'px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-xs font-bold text-gray-800';

const num = (v) => parseFloat(v) || 0;
const r2 = (n) => Number(Number(n).toFixed(2));
const money = (n) => Number(n || 0).toLocaleString();

const BASE_METHODS = [
    { id: 'cash', label: 'Cash', icon: Banknote },
    { id: 'till', label: 'Till', icon: Landmark },
    { id: 'both', label: 'Both', icon: Layers },
    { id: 'reward', label: 'Reward', icon: Gift },
    { id: 'prompt', label: 'M-Pesa', icon: Smartphone, needsNet: true },
];
const CREDIT_METHOD = { id: 'credit', label: 'Credit', icon: BookOpen };

// Offline stand-in for PaymentModal. Everything that can be recorded with no
// connection is here: Cash (with change), Till, Both (till + reward + cash),
// Reward and Credit. M-Pesa needs a live STK push, so it is shown but disabled.
//
// onConfirm(payment) must resolve to { receipt, changeDue, onCredit } once the
// sale is saved on the device.
export default function OfflineCashPaymentModal({ open, onClose, totalDue, allowCredit, onConfirm }) {
    const [method, setMethod] = useState('cash');
    const [cashReceived, setCashReceived] = useState('');
    const [till, setTill] = useState('');
    const [reward, setReward] = useState('');
    const [rewardId, setRewardId] = useState('');
    const [earnId, setEarnId] = useState('');
    const [creditName, setCreditName] = useState('');
    const [creditPhone, setCreditPhone] = useState('');
    const [creditDue, setCreditDue] = useState('');
    const [confirming, setConfirming] = useState(false);
    const [done, setDone] = useState(null);          // { receipt, changeDue, onCredit }
    const [printTarget, setPrintTarget] = useState(null);

    if (!open) return null;

    const methods = allowCredit ? [...BASE_METHODS, CREDIT_METHOD] : BASE_METHODS;

    // ---- numbers ----
    const cashNum = num(cashReceived);
    const cashChange = r2(cashNum - totalDue);
    const cashValid = cashNum > 0 && cashChange >= 0;

    const tillNum = num(till);
    const rewardNum = num(reward);
    const bothCash = r2(totalDue - tillNum - rewardNum);        // what's left to collect in cash
    const bothChange = bothCash > 0 && cashNum > 0 ? Math.max(r2(cashNum - bothCash), 0) : 0;

    const reset = () => {
        setMethod('cash'); setCashReceived(''); setTill(''); setReward(''); setRewardId('');
        setEarnId(''); setCreditName(''); setCreditPhone(''); setCreditDue('');
        setDone(null); setPrintTarget(null); setConfirming(false);
    };

    const finish = () => { reset(); onClose(); };

    const submit = async (payment) => {
        setConfirming(true);
        try {
            const result = await onConfirm({ ...payment, earnIdentifier: payment.method === 'credit' ? null : earnId.trim() || null });
            setDone(result);
        } catch {
            toast.error('Could not save this sale locally — try again');
        }
        setConfirming(false);
    };

    // ---- handlers ----
    const handleCash = () => {
        if (!cashValid) return toast.error('Enter the amount the customer gave');
        submit({ method: 'cash', cashReceived: cashNum, tillAmount: 0, rewardAmount: 0 });
    };

    const handleTill = () => submit({ method: 'till', tillAmount: totalDue, rewardAmount: 0 });

    const handleBoth = () => {
        if (!(tillNum > 0 || rewardNum > 0)) return toast.error('Enter a till or reward amount');
        if (bothCash <= 0) return toast.error('Till + reward must be less than the total — use Till or Reward alone');
        if (rewardNum > 0 && !rewardId.trim()) return toast.error("Enter the customer's email or phone to redeem points");
        submit({
            method: 'both',
            tillAmount: tillNum,
            rewardAmount: rewardNum,
            rewardIdentifier: rewardId.trim(),
            cashReceived: cashNum || bothCash,
        });
    };

    const handleReward = () => {
        if (!rewardId.trim()) return toast.error("Enter the customer's email or phone");
        submit({ method: 'reward', tillAmount: 0, rewardAmount: totalDue, rewardIdentifier: rewardId.trim() });
    };

    const handleCredit = () => {
        if (!creditName.trim()) return toast.error("Enter the customer's name");
        submit({
            method: 'credit',
            credit: { customerName: creditName.trim(), customerPhone: creditPhone.trim(), dueDate: creditDue || null },
        });
    };

    const handlePrint = async () => {
        setPrintTarget(done.receipt);
        await new Promise((r) => setTimeout(r, 200)); // let <PrintReceipt> mount
        try { window.print(); } catch { toast.error('Could not print — the sale is still saved'); }
    };

    // ================= Saved screen =================
    if (done) {
        return (
            <>
                <PrintReceipt receipt={printTarget} />
                <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-gray-200 p-6 text-center">
                        <CheckCircle2 size={48} className="text-green-500 mx-auto mb-2" />
                        <h3 className="text-xl font-black text-gray-900">{done.onCredit ? 'Credit Saved' : 'Sale Saved'}</h3>
                        <p className="text-xs text-gray-500 mt-1">{done.receipt.billId} · syncs automatically when you're back online</p>

                        {done.onCredit && (
                            <p className="text-sm font-bold text-amber-600 mt-3">
                                KES {money(done.receipt.totalDue)} owed by {done.receipt.creditCustomerName}
                            </p>
                        )}

                        {done.changeDue > 0 && (
                            <div className="bg-emerald-50 border-2 border-emerald-200 rounded-2xl py-3 my-4">
                                <p className="text-xs font-bold text-emerald-800 uppercase tracking-wide">Change to give</p>
                                <p className="text-3xl font-black text-emerald-600">KES {money(done.changeDue)}</p>
                            </div>
                        )}

                        <div className="space-y-2 mt-4">
                            <button onClick={handlePrint} className={`${BTN} bg-gray-800 hover:bg-gray-900 flex items-center justify-center gap-2`}>
                                <Printer size={16} /> Print Receipt
                            </button>
                            <button onClick={finish} className={`${BTN} bg-green-600 hover:bg-green-700`}>Done</button>
                        </div>
                    </div>
                </div>
            </>
        );
    }

    // ================= Payment screen =================
    return (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-gray-200 max-h-[95vh] overflow-y-auto">
                <div className="flex justify-between items-center px-6 py-4 border-b border-gray-100">
                    <h3 className="text-base font-black text-gray-800 flex items-center gap-2">
                        <WifiOff size={18} className="text-amber-500" /> Offline Sale
                    </h3>
                    <button onClick={finish} className="text-gray-400 hover:text-gray-600"><X size={18} /></button>
                </div>

                <div className="p-6 space-y-4">
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 flex items-start gap-2">
                        <WifiOff size={14} className="text-amber-600 mt-0.5 shrink-0" />
                        <p className="text-xs text-amber-700">
                            No connection right now. This sale saves on this device and syncs automatically once you're back online.
                        </p>
                    </div>

                    <div className="text-center">
                        <p className="text-xs text-gray-500 font-semibold">Amount Due</p>
                        <p className="text-3xl font-black text-gray-900">KES {money(totalDue)}</p>
                    </div>

                    <div className="grid grid-cols-3 gap-2">
                        {methods.map((m) => (
                            <button key={m.id} onClick={() => !m.needsNet && setMethod(m.id)} disabled={m.needsNet}
                                title={m.needsNet ? 'Needs internet' : undefined}
                                className={`p-2.5 rounded-xl border-2 flex flex-col items-center gap-1 text-xs font-bold transition ${
                                    m.needsNet ? 'border-gray-100 text-gray-300 cursor-not-allowed'
                                        : method === m.id ? 'border-orange-500 bg-orange-50 text-orange-600' : 'border-gray-200 text-gray-500'
                                }`}>
                                <m.icon size={18} /> {m.label}
                                {m.needsNet && <span className="text-[9px] font-semibold">needs internet</span>}
                            </button>
                        ))}
                    </div>

                    {/* ---- CASH ---- */}
                    {method === 'cash' && (
                        <div className="space-y-3">
                            <div>
                                <label className={LABEL}>Cash received</label>
                                <input type="number" inputMode="decimal" value={cashReceived} onChange={(e) => setCashReceived(e.target.value)}
                                    placeholder="0" className={INPUT} />
                            </div>
                            <div className="flex flex-wrap gap-2">
                                <button onClick={() => setCashReceived(String(totalDue))} className={CHIP}>Exact</button>
                                {NOTES.map((n) => (
                                    <button key={n} onClick={() => setCashReceived(String(n))} className={CHIP}>{n.toLocaleString()}</button>
                                ))}
                            </div>
                            <p className={`text-sm font-bold text-center ${cashNum > 0 && cashChange < 0 ? 'text-red-500' : 'text-emerald-600'}`}>
                                {cashNum <= 0 ? 'Enter the amount the customer gave'
                                    : cashChange < 0 ? `Short by KES ${money(Math.abs(cashChange))}`
                                    : `Change: KES ${money(cashChange)}`}
                            </p>
                            <button onClick={handleCash} disabled={confirming || !cashValid} className={`${BTN} bg-green-600 hover:bg-green-700`}>
                                {confirming ? 'Saving…' : `Confirm Cash Payment · KES ${money(totalDue)}`}
                            </button>
                        </div>
                    )}

                    {/* ---- TILL ---- */}
                    {method === 'till' && (
                        <div className="space-y-3">
                            <p className="text-xs text-gray-500 text-center">Confirm the customer has already paid to the till/paybill in person.</p>
                            <button onClick={handleTill} disabled={confirming} className={`${BTN} bg-blue-600 hover:bg-blue-700`}>
                                {confirming ? 'Saving…' : `Confirm Till Payment · KES ${money(totalDue)}`}
                            </button>
                        </div>
                    )}

                    {/* ---- BOTH: till + reward + cash remainder ---- */}
                    {method === 'both' && (
                        <div className="space-y-3">
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className={LABEL}>Paid to till</label>
                                    <input type="number" inputMode="decimal" value={till} onChange={(e) => setTill(e.target.value)} placeholder="0" className={INPUT} />
                                </div>
                                <div>
                                    <label className={LABEL}>Reward points (KES)</label>
                                    <input type="number" inputMode="decimal" value={reward} onChange={(e) => setReward(e.target.value)} placeholder="0" className={INPUT} />
                                </div>
                            </div>
                            {rewardNum > 0 && (
                                <div>
                                    <label className={LABEL}>Customer email or phone</label>
                                    <input value={rewardId} onChange={(e) => setRewardId(e.target.value)} placeholder="Registered email or phone" className={TEXT} />
                                    <p className="text-[10px] text-amber-600 mt-1">
                                        Points can't be checked offline. If the customer has fewer points, the shortfall is flagged for a manager when this syncs.
                                    </p>
                                </div>
                            )}
                            <p className={`text-xs font-bold text-center ${bothCash <= 0 ? 'text-red-500' : 'text-gray-600'}`}>
                                {bothCash <= 0 ? 'Till + reward must be less than the total' : `Cash to collect: KES ${money(bothCash)}`}
                            </p>
                            {bothCash > 0 && (
                                <div>
                                    <label className={LABEL}>Cash received (optional — for change)</label>
                                    <input type="number" inputMode="decimal" value={cashReceived} onChange={(e) => setCashReceived(e.target.value)}
                                        placeholder={String(bothCash)} className={INPUT} />
                                    {bothChange > 0 && <p className="text-xs font-bold text-emerald-600 text-center mt-1">Change: KES {money(bothChange)}</p>}
                                </div>
                            )}
                            <button onClick={handleBoth} disabled={confirming || bothCash <= 0} className={`${BTN} bg-purple-600 hover:bg-purple-700`}>
                                {confirming ? 'Saving…' : 'Confirm Payment'}
                            </button>
                        </div>
                    )}

                    {/* ---- REWARD (full amount) ---- */}
                    {method === 'reward' && (
                        <div className="space-y-3">
                            <div>
                                <label className={LABEL}>Customer email or phone</label>
                                <input value={rewardId} onChange={(e) => setRewardId(e.target.value)} placeholder="Registered email or phone" className={TEXT} />
                            </div>
                            <p className="text-[10px] text-amber-600">
                                Pays the full bill with points. Points can't be checked offline — any shortfall is flagged for a manager on sync.
                                For a partial reward, use Both.
                            </p>
                            <button onClick={handleReward} disabled={confirming} className={`${BTN} bg-pink-600 hover:bg-pink-700`}>
                                {confirming ? 'Saving…' : `Confirm Reward Payment · KES ${money(totalDue)}`}
                            </button>
                        </div>
                    )}

                    {/* ---- CREDIT ---- */}
                    {method === 'credit' && (
                        <div className="space-y-3">
                            <div>
                                <label className={LABEL}>Customer name *</label>
                                <input value={creditName} onChange={(e) => setCreditName(e.target.value)} placeholder="Full name" className={TEXT} />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                                <div>
                                    <label className={LABEL}>Phone (optional)</label>
                                    <input value={creditPhone} onChange={(e) => setCreditPhone(e.target.value)} placeholder="07…" className={TEXT} />
                                </div>
                                <div>
                                    <label className={LABEL}>Pay date (optional)</label>
                                    <input type="date" value={creditDue} onChange={(e) => setCreditDue(e.target.value)} className={TEXT} />
                                </div>
                            </div>
                            <button onClick={handleCredit} disabled={confirming} className={`${BTN} bg-amber-600 hover:bg-amber-700`}>
                                {confirming ? 'Saving…' : `Put on Credit · KES ${money(totalDue)}`}
                            </button>
                        </div>
                    )}

                    {/* ---- Earn points (paid sales only) ---- */}
                    {method !== 'credit' && method !== 'prompt' && (
                        <div className="pt-3 border-t border-gray-100">
                            <label className={LABEL}>Reward points for a customer (optional)</label>
                            <input value={earnId} onChange={(e) => setEarnId(e.target.value)} placeholder="Customer email or phone" className={TEXT} />
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
    }
