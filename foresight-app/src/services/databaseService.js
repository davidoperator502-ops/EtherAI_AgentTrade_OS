const DB_NAME = 'ChronosArchiveDB';
const DB_VERSION = 1;

let db = null;

function openDB() {
  return new Promise((resolve, reject) => {
    if (db) {
      resolve(db);
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onerror = () => reject(request.error);

    request.onsuccess = () => {
      db = request.result;
      resolve(db);
    };

    request.onupgradeneeded = (event) => {
      const database = event.target.result;

      if (!database.objectStoreNames.contains('historicalData')) {
        const historicalStore = database.createObjectStore('historicalData', { keyPath: 'id' });
        historicalStore.createIndex('asset', 'asset', { unique: false });
        historicalStore.createIndex('timestamp', 'timestamp', { unique: false });
      }

      if (!database.objectStoreNames.contains('signals')) {
        const signalsStore = database.createObjectStore('signals', { keyPath: 'id' });
        signalsStore.createIndex('asset', 'asset', { unique: false });
        signalsStore.createIndex('timestamp', 'timestamp', { unique: false });
        signalsStore.createIndex('type', 'type', { unique: false });
      }

      if (!database.objectStoreNames.contains('portfolio')) {
        database.createObjectStore('portfolio', { keyPath: 'id' });
      }

      if (!database.objectStoreNames.contains('backtests')) {
        const backtestsStore = database.createObjectStore('backtests', { keyPath: 'id' });
        backtestsStore.createIndex('asset', 'asset', { unique: false });
        backtestsStore.createIndex('date', 'date', { unique: false });
      }

      if (!database.objectStoreNames.contains('settings')) {
        database.createObjectStore('settings', { keyPath: 'key' });
      }
    };
  });
}

export async function saveHistoricalData(asset, data) {
  const database = await openDB();
  const id = `${asset}_${Date.now()}`;
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['historicalData'], 'readwrite');
    const store = transaction.objectStore('historicalData');
    
    const record = {
      id,
      asset,
      data,
      timestamp: Date.now(),
      date: new Date().toISOString().split('T')[0]
    };
    
    const request = store.add(record);
    request.onsuccess = () => resolve(record);
    request.onerror = () => reject(request.error);
  });
}

export async function getHistoricalData(asset, limit = 10) {
  const database = await openDB();
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['historicalData'], 'readonly');
    const store = transaction.objectStore('historicalData');
    const index = store.index('asset');
    const request = index.getAll(IDBKeyRange.only(asset), limit);
    
    request.onsuccess = () => resolve(request.result.reverse());
    request.onerror = () => reject(request.error);
  });
}

export async function saveSignal(signal) {
  const database = await openDB();
  const id = `${signal.asset}_${signal.timestamp}_${Math.random().toString(36).substr(2, 9)}`;
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['signals'], 'readwrite');
    const store = transaction.objectStore('signals');
    
    const record = {
      ...signal,
      id,
      timestamp: Date.now()
    };
    
    const request = store.add(record);
    request.onsuccess = () => resolve(record);
    request.onerror = () => reject(request.error);
  });
}

export async function getSignals(asset, limit = 50) {
  const database = await openDB();
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['signals'], 'readonly');
    const store = transaction.objectStore('signals');
    const index = store.index('asset');
    const request = index.getAll(IDBKeyRange.only(asset), limit);
    
    request.onsuccess = () => resolve(request.result.reverse());
    request.onerror = () => reject(request.error);
  });
}

export async function saveBacktest(backtest) {
  const database = await openDB();
  const id = `${backtest.asset}_${backtest.date}_${Date.now()}`;
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['backtests'], 'readwrite');
    const store = transaction.objectStore('backtests');
    
    const record = {
      ...backtest,
      id,
      timestamp: Date.now()
    };
    
    const request = store.add(record);
    request.onsuccess = () => resolve(record);
    request.onerror = () => reject(request.error);
  });
}

export async function getBacktests(asset, limit = 20) {
  const database = await openDB();
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['backtests'], 'readonly');
    const store = transaction.objectStore('backtests');
    const index = store.index('asset');
    const request = index.getAll(IDBKeyRange.only(asset), limit);
    
    request.onsuccess = () => resolve(request.result.reverse());
    request.onerror = () => reject(request.error);
  });
}

export async function saveSetting(key, value) {
  const database = await openDB();
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['settings'], 'readwrite');
    const store = transaction.objectStore('settings');
    
    const record = { key, value, timestamp: Date.now() };
    const request = store.put(record);
    
    request.onsuccess = () => resolve(record);
    request.onerror = () => reject(request.error);
  });
}

export async function getSetting(key, defaultValue = null) {
  const database = await openDB();
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(['settings'], 'readonly');
    const store = transaction.objectStore('settings');
    const request = store.get(key);
    
    request.onsuccess = () => resolve(request.result?.value ?? defaultValue);
    request.onerror = () => reject(request.error);
  });
}

export async function clearAllData() {
  const database = await openDB();
  const stores = ['historicalData', 'signals', 'portfolio', 'backtests', 'settings'];
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(stores, 'readwrite');
    
    stores.forEach(storeName => {
      transaction.objectStore(storeName).clear();
    });
    
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
  });
}

export async function exportDatabase() {
  const database = await openDB();
  const data = {};
  
  const stores = ['historicalData', 'signals', 'portfolio', 'backtests', 'settings'];
  
  return new Promise((resolve, reject) => {
    const transaction = database.transaction(stores, 'readonly');
    
    let completed = 0;
    stores.forEach(storeName => {
      const store = transaction.objectStore(storeName);
      const request = store.getAll();
      
      request.onsuccess = () => {
        data[storeName] = request.result;
        completed++;
        if (completed === stores.length) {
          const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `chronos_archive_backup_${new Date().toISOString().split('T')[0]}.json`;
          a.click();
          URL.revokeObjectURL(url);
          resolve(data);
        }
      };
      
      request.onerror = () => reject(request.error);
    });
  });
}

export async function importDatabase(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const data = JSON.parse(e.target.result);
        const database = await openDB();
        
        const stores = ['historicalData', 'signals', 'portfolio', 'backtests', 'settings'];
        
        const transaction = database.transaction(stores, 'readwrite');
        
        stores.forEach(storeName => {
          if (data[storeName]) {
            const store = transaction.objectStore(storeName);
            data[storeName].forEach(record => {
              store.put(record);
            });
          }
        });
        
        transaction.oncomplete = () => resolve(data);
        transaction.onerror = () => reject(transaction.error);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = reject;
    reader.readAsText(file);
  });
}

export default {
  saveHistoricalData,
  getHistoricalData,
  saveSignal,
  getSignals,
  saveBacktest,
  getBacktests,
  saveSetting,
  getSetting,
  clearAllData,
  exportDatabase,
  importDatabase
};
