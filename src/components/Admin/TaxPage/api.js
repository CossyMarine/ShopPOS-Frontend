import API from '../../../api/axios';

const p = (branch, extra = {}) => ({ ...(branch ? { branch } : {}), ...extra });

export const getSummary = (branch) => API.get('/tax/summary', { params: p(branch) }).then((r) => r.data);
export const previewSummary = (draft, branch) => API.post('/tax/preview', draft, { params: p(branch) }).then((r) => r.data);
export const saveConfig = (body) => API.put('/tax/config', body).then((r) => r.data);
export const getAudit = () => API.get('/tax/audit').then((r) => r.data);
export const getMonth = (branch, month) => API.get('/tax/month', { params: p(branch, { month }) }).then((r) => r.data);
export const getReceipt = (id) => API.get(`/tax/receipt/${id}`).then((r) => r.data);

export async function downloadExport(branch, month, level) {
    const res = await API.get('/tax/export', { params: p(branch, { month, level }), responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tax-${level}-${month}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const getEtims = (branch) => API.get('/etims/status', { params: p(branch) }).then((r) => r.data);
export const retryEtims = (id, kind) => API.post(`/etims/retry/${id}`, { kind }).then((r) => r.data);
export const runEtims = () => API.post('/etims/run').then((r) => r.data);
export const listExpenses = (branch, month) => API.get('/tax/expenses', { params: p(branch, { month }) }).then((r) => r.data);
export const saveExpense = ({ id, ...body }, branch) =>
    (id ? API.put(`/tax/expenses/${id}`, body) : API.post('/tax/expenses', { ...body, ...(branch ? { branch } : {}) })).then((r) => r.data);
export const deleteExpense = (id) => API.delete(`/tax/expenses/${id}`).then((r) => r.data);
