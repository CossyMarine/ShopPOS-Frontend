import { useState } from 'react';
import { Lock, WifiOff } from 'lucide-react';
import OpenShiftModal from '../Cashier/OpenShiftModal';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

// ---- Shift gate: cashier can't sell without an open shift ----
// Opening a shift is created on the server, so it needs a connection.
export default function ShiftGate({ onOpened }) {
    const [showOpenShift, setShowOpenShift] = useState(false);
    const { isOnline } = useOnlineStatus();

    return (
        <div className="h-screen flex flex-col items-center justify-center bg-gray-50 gap-4 px-6 text-center">
            <Lock size={32} className="text-brand-orange" />
            <p className="text-gray-600 font-semibold">Open your shift to start selling</p>

            {!isOnline && (
                <p className="flex items-center gap-2 text-xs font-semibold text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 max-w-xs">
                    <WifiOff size={14} className="shrink-0" />
                    You're offline. Connect to the internet to open a shift.
                </p>
            )}

            <button
                onClick={() => setShowOpenShift(true)}
                disabled={!isOnline}
                className="bg-brand-orange hover:bg-brand-orange-hover text-white px-6 py-2.5 rounded-xl text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed"
            >
                Open Shift
            </button>
            <OpenShiftModal
                open={showOpenShift}
                onClose={() => setShowOpenShift(false)}
                onOpened={() => { setShowOpenShift(false); onOpened(); }}
            />
        </div>
    );
}
