import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { useAuth } from '../hooks/useAuth';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import useStoreInfo from '../hooks/useStoreInfo';
import API from '../api/axios';
import PaymentModal from '../components/Cashier/PaymentModal';
import OfflineCashPaymentModal from '../components/Cashier/OfflineCashPaymentModal';
import OfflineBanner from '../components/Cashier/OfflineBanner';
import CloseShiftModal from '../components/Cashier/CloseShiftModal';
import VoidRequestModal from '../components/Cashier/VoidRequestModal';
import HistoryModal from '../components/Cashier/HistoryModal';
import DisplayPinModal from '../components/Cashier/DisplayPinModal';

import ShiftGate from '../components/CashierPage/ShiftGate';
import CashierHeader from '../components/CashierPage/CashierHeader';
import CatalogPanel from '../components/CashierPage/CatalogPanel';
import CartPanel from '../components/CashierPage/CartPanel';
import HeldSalesModal from '../components/CashierPage/HeldSalesModal';
import useShift from '../components/CashierPage/hooks/useShift';
import useProducts from '../components/CashierPage/hooks/useProducts';
import useVatSettings from '../components/CashierPage/hooks/useVatSettings';
import useCart from '../components/CashierPage/hooks/useCart';
import useCashierSocket from '../components/CashierPage/hooks/useCashierSocket';
import useOfflineSync from '../components/CashierPage/hooks/useOfflineSync';
import useCheckout from '../components/CashierPage/hooks/useCheckout';
import useDisplayBroadcast from '../components/CashierPage/hooks/useDisplayBroadcast';
import useHeldSales, { rebuildLines } from '../components/CashierPage/hooks/useHeldSales';

// Sends the Customer Display back to its Welcome screen (it stays signed in).
// Must run BEFORE logout(), which clears the session this call needs.
const resetDisplay = () => API.post('/display/cart', { items: [] }).catch(() => {});

export default function CashierPage() {
    const navigate = useNavigate();
    const { user, logout } = useAuth();
    const { isOnline } = useOnlineStatus();
    const { storeName, currency } = useStoreInfo();

    // Staff work in their own branch; an admin working the till uses the branch he has selected.
    const branch = user.isAdmin ? user.selectedBranch : user.branch;

    const [showCloseShift, setShowCloseShift] = useState(false);
    const [showVoid, setShowVoid] = useState(false);
    const [showHistory, setShowHistory] = useState(false);
    const [showDisplay, setShowDisplay] = useState(false);
    const [showHeld, setShowHeld] = useState(false);

    // The open shift is cached on-device, so a reload while offline keeps selling
    const { shift, shiftLoading, fetchShift, forgetShift } =
        useShift({ isOnline, userId: user._id || user.id });
    const { products, fetchProducts } = useProducts(branch);
    const vatSettings = useVatSettings();

    const {
        cart, stockOf, addToCart, updateQty, removeItem, clearCart, loadCart,
        totalQty, vatEnabled, vatAmount, netSubtotal, totalDue,
    } = useCart({ products, isOnline, vatSettings });

    // Held sales live in localStorage, scoped to this branch + shift, and expire after 1 hour
    const heldSales = useHeldSales({ branch, shiftId: shift?._id });

    useDisplayBroadcast(cart);

    useCashierSocket({ branch, onCatalogChange: fetchProducts });

    // allowCredit is cached on-device so the Credit option still works offline
    const { pendingSyncCount, syncing, runSync, refreshPendingCount, allowCredit } =
        useOfflineSync({ isOnline, fetchProducts, branch });

    const {
        receipt, showPayment, checkingOut, showOfflinePayment, setShowOfflinePayment,
        handleCheckout, handleOfflineCashConfirm, handlePaymentComplete, handleCancelCheckout,
    } = useCheckout({
        cart, clearCart, shift, isOnline, stockOf,
        netSubtotal, totalDue, vatEnabled, vatAmount, vatRate: vatSettings?.rate,
        branch, cashierName: user.fullName, fetchProducts, refreshPendingCount,
    });

    // ---- Held sales ----
    const handleHold = () => {
        if (showPayment || receipt) return toast.error('Finish or close the payment first');
        if (heldSales.hold(cart)) {
            clearCart();
            toast.success('Sale held for 1 hour');
        }
    };

    // Hold from inside the payment popup: save the draft FIRST (if storage fails the
    // payment screen stays open and nothing is lost), then release the unpaid bill's stock.
    const handleHoldFromPayment = async () => {
        if (!heldSales.hold(cart)) return;
        await handleCancelCheckout(true);   // restocks, closes the popup, refreshes counts
        clearCart();
        toast.success('Sale held for 1 hour');
    };

    const handleResumeHeld = (id) => {
        const hadItems = cart.length > 0;
        const draft = heldSales.resume(id, cart);   // items already on the till are auto-held, never lost
        if (!draft) return;
        const { lines, notes } = rebuildLines(draft.cart, products, isOnline);
        loadCart(lines);
        setShowHeld(false);
        notes.forEach((n) => toast.warning(n));
        if (hadItems) toast.info('Your previous items were put on hold');
    };

    const handleCancelHeld = (id) => {
        if (heldSales.cancel(id)) toast.info('Held sale cancelled');
    };

    const handleLogout = async () => {
        await resetDisplay();
        await logout();
        navigate('/login');
    };

    // Admin has to pick a branch (in the admin dashboard) before working the till
    if (user.isAdmin && !branch) return <Navigate to="/admin" replace />;

    if (shiftLoading) return <div className="h-screen flex items-center justify-center text-gray-400 text-sm">Loading…</div>;

    // ---- Shift gate: cashier can't sell without an open shift ----
    if (!shift) return <ShiftGate onOpened={fetchShift} />;

    return (
        <div className="h-screen flex flex-col bg-gray-100">
            <OfflineBanner
                isOnline={isOnline}
                pendingCount={pendingSyncCount}
                syncing={syncing}
                onSyncNow={runSync}
            />

            <CashierHeader
                storeName={storeName}
                user={user}
                onOpenDisplay={() => setShowDisplay(true)}
                onOpenHistory={() => setShowHistory(true)}
                onOpenVoid={() => setShowVoid(true)}
                isAdmin={user.isAdmin}
                onBackToAdmin={() => navigate('/admin')}
                onGoToDashboard={() => navigate('/home')}
                onLogout={handleLogout}
                onOpenCloseShift={() => {
                    if (heldSales.count > 0 &&
                        !window.confirm(`${heldSales.count} held sale(s) will be lost when the shift closes. Continue?`)) return;
                    setShowCloseShift(true);
                }}
            />

            <div className="flex-1 flex overflow-hidden">
                <CatalogPanel
                    branch={branch}
                    products={products}
                    cart={cart}
                    isOnline={isOnline}
                    currency={currency}
                    onAddToCart={addToCart}
                />
                <CartPanel
                    cart={cart}
                    currency={currency}
                    totalQty={totalQty}
                    vatEnabled={vatEnabled}
                    vatRate={vatSettings?.rate}
                    vatAmount={vatAmount}
                    netSubtotal={netSubtotal}
                    totalDue={totalDue}
                    checkingOut={checkingOut}
                    onClear={clearCart}
                    onUpdateQty={updateQty}
                    onRemove={removeItem}
                    onCheckout={handleCheckout}
                    onHold={handleHold}
                    heldCount={heldSales.count}
                    onOpenHeld={() => setShowHeld(true)}
                />
            </div>

            {showPayment && receipt && (
                <PaymentModal
                    receipt={receipt}
                    onClose={handleCancelCheckout}
                    onComplete={handlePaymentComplete}
                    onHold={handleHoldFromPayment}
                />
            )}
            <OfflineCashPaymentModal
                open={showOfflinePayment}
                onClose={() => setShowOfflinePayment(false)}
                totalDue={totalDue}
                allowCredit={allowCredit}
                onConfirm={handleOfflineCashConfirm}
            />
            <CloseShiftModal
                open={showCloseShift}
                shiftId={shift?._id}
                isOnline={isOnline}
                pendingCount={pendingSyncCount}
                onSyncNow={runSync}
                onClose={() => setShowCloseShift(false)}
                onClosed={async () => {
                    setShowCloseShift(false);
                    forgetShift();          // a closed shift must never come back from the offline cache
                    heldSales.clearAll();   // held sales belong to this shift only
                    // Admin goes back to his dashboard; staff are logged out as before
                    if (user.isAdmin) { navigate('/admin'); return; }
                    await resetDisplay();
                    navigate('/login');
                    logout();
                }}
            />
            <VoidRequestModal open={showVoid} branch={branch} onClose={() => setShowVoid(false)} />
            <HistoryModal open={showHistory} branch={branch} onClose={() => setShowHistory(false)} />
            {showDisplay && <DisplayPinModal onClose={() => setShowDisplay(false)} />}
            <HeldSalesModal
                open={showHeld}
                onClose={() => setShowHeld(false)}
                active={heldSales.active}
                expired={heldSales.expired}
                now={heldSales.now}
                currency={currency}
                onResume={handleResumeHeld}
                onCancel={handleCancelHeld}
            />
        </div>
    );
    }
