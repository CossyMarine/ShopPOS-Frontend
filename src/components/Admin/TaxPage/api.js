import API from '../../../api/axios';

const p = (branch, extra = {}) => ({ ...(branch ? { branch } : {}), ...extra });
export const getConfig = () => API.get('/tax/config').then((r) => r.data);
export const saveConfig = (body) => API.put('/tax/config', body).then((r) => r.data);
export const getSummary = (branch) => API.get('/tax/summary', { params: p(branch) }).then((r) => r.data);
export const getMonth = (branch, month) => API.get('/tax/month', { params: p(branch, { month }) }).then((r) => r.data);
export const getDay = (branch, date) => API.get('/tax/day', { params: p(branch, { date }) }).then((r) => r.data);
export const getEtims = (branch) => API.get('/etims/status', { params: p(branch) }).then((r) => r.data);
export const retryEtims = (id, kind) => API.post(`/etims/retry/${id}`, { kind }).then((r) => r.data);
export const runEtims = () => API.post('/etims/run').then((r) => r.data);

export async function downloadExport(branch, month, level) {
    const res = await API.get('/tax/export', { params: p(branch, { month, level }), responseType: 'blob' });
    const url = URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url; a.download = `tax-${level}-${month}.csv`;
    document.body.append(a); a.click(); a.remove();
    URL.revokeObjectURL(url);
}
