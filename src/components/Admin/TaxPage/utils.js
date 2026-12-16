export const TAX_THEMES = { paper: 'Paper', clay: 'Clay', neumo: 'Neumo', slate: 'Slate', sage: 'Sage', ocean: 'Ocean' };
export const fmt = (n) =>
    `${Number(n || 0) < 0 ? '-' : ''}KES ${Math.abs(Number(n || 0)).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const monthLabel = (k) =>
    new Date(+k.slice(0, 4), +k.slice(5) - 1, 1).toLocaleDateString('en-KE', { month: 'long', year: 'numeric' });
export const ISSUE_LABELS = {
    no_etims: 'missing eTIMS invoice no.',
    bad_pin: 'missing or invalid supplier PIN',
    not_recoverable: 'marked not recoverable',
    use_exempt: 'bought for exempt sales',
    use_blocked: 'marked not allowable',
    vat_not_official: 'before the VAT start date',
};
