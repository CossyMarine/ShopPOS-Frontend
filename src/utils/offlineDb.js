// utils/offlineDb.js
// Thin promise-based wrapper around IndexedDB — no dependency needed. Stores:
//   - "saleQueue"    queued offline sales, keyed by clientSaleId
//   - "productCache" last-known product catalog
//   - "meta"         small key/value cache (e.g. whether credit is allowed)
const DB_NAME = 'shoppos-offline';
const DB_VERSION = 2;

function openDb() {
    return new Promise((resolve, reject) => {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains('saleQueue')) {
                db.createObjectStore('saleQueue', { keyPath: 'clientSaleId' });
            }
            if (!db.objectStoreNames.contains('productCache')) {
                db.createObjectStore('productCache', { keyPath: '_id' });
            }
            if (!db.objectStoreNames.contains('meta')) {
                db.createObjectStore('meta', { keyPath: 'key' });
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function getStore(storeName, mode) {
    const db = await openDb();
    return db.transaction(storeName, mode).objectStore(storeName);
}

function reqToPromise(req) {
    return new Promise((resolve, reject) => {
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

// ---- Sale queue ----
export const putQueuedSale = async (sale) => {
    const store = await getStore('saleQueue', 'readwrite');
    return reqToPromise(store.put(sale));
};

export const getQueuedSales = async () => {
    const store = await getStore('saleQueue', 'readonly');
    return reqToPromise(store.getAll());
};

export const deleteQueuedSale = async (clientSaleId) => {
    const store = await getStore('saleQueue', 'readwrite');
    return reqToPromise(store.delete(clientSaleId));
};

export const getQueuedSaleCount = async () => (await getQueuedSales()).length;

// ---- Product cache — overwritten wholesale on every successful online fetch ----
export const cacheProducts = async (products) => {
    const store = await getStore('productCache', 'readwrite');
    await Promise.all(products.map((p) => reqToPromise(store.put(p))));
};

export const getCachedProducts = async () => {
    const store = await getStore('productCache', 'readonly');
    return reqToPromise(store.getAll());
};

// ---- Meta (small values we need while offline) ----
export const setMeta = async (key, value) => {
    const store = await getStore('meta', 'readwrite');
    return reqToPromise(store.put({ key, value }));
};

export const getMeta = async (key) => {
    const store = await getStore('meta', 'readonly');
    const row = await reqToPromise(store.get(key));
    return row ? row.value : undefined;
};
