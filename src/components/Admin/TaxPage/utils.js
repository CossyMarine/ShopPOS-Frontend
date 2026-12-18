export const THEMES = [['clay', 'Clay'], ['neumo', 'Neumo'], ['paper', 'Paper'], ['slate', 'Slate'], ['sage', 'Sage'], ['ocean', 'Ocean']];

export const fmt = (n) => {
    n = Number(n) || 0;
    const c = !Number.isInteger(n);
    return 'KES ' + n.toLocaleString('en-KE', { minimumFractionDigits: c ? 2 : 0, maximumFractionDigits: c ? 2 : 0 });
};
export const monthLabel = (k) =>
    new Date(+k.slice(0, 4), +k.slice(5) - 1, 1).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });
export const todayKE = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Nairobi' });
export const PIN_RE = /^[A-Z]\d{9}[A-Z]$/i;
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Cells that start with = + - @ can run as formulas in Excel, so prefix them
const safe = (v) => (/^[=+\-@]/.test(String(v ?? '')) ? `'${v}` : v);
export const toCsv = (head, rows) =>
    [head, ...rows].map((r) => r.map((v) => `"${String(safe(v) ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
export const saveFile = (name, text, mime = 'text/csv;charset=utf-8') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\uFEFF' + text], { type: mime }));
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
