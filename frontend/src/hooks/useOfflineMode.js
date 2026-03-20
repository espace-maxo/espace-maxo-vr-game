import { useState, useEffect, useCallback } from 'react';

const DB_NAME = 'FiscusOffline';
const DB_VERSION = 1;

// Open IndexedDB
const openDB = () => {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
    
    request.onupgradeneeded = (event) => {
      const db = event.target.result;
      
      // Store for pending transactions (to sync when online)
      if (!db.objectStoreNames.contains('pendingTransactions')) {
        db.createObjectStore('pendingTransactions', { keyPath: 'id', autoIncrement: true });
      }
      
      // Store for cached data
      if (!db.objectStoreNames.contains('cachedData')) {
        db.createObjectStore('cachedData', { keyPath: 'key' });
      }
    };
  });
};

// Save data to IndexedDB
const saveToCache = async (key, data) => {
  try {
    const db = await openDB();
    const tx = db.transaction('cachedData', 'readwrite');
    const store = tx.objectStore('cachedData');
    await store.put({ key, data, timestamp: Date.now() });
    db.close();
  } catch (error) {
    console.error('[Offline] Failed to save cache:', error);
  }
};

// Get data from IndexedDB
const getFromCache = async (key) => {
  try {
    const db = await openDB();
    const tx = db.transaction('cachedData', 'readonly');
    const store = tx.objectStore('cachedData');
    
    return new Promise((resolve, reject) => {
      const request = store.get(key);
      request.onsuccess = () => {
        db.close();
        resolve(request.result?.data);
      };
      request.onerror = () => {
        db.close();
        reject(request.error);
      };
    });
  } catch (error) {
    console.error('[Offline] Failed to get cache:', error);
    return null;
  }
};

// Add pending transaction
const addPendingTransaction = async (url, method, data) => {
  try {
    const db = await openDB();
    const tx = db.transaction('pendingTransactions', 'readwrite');
    const store = tx.objectStore('pendingTransactions');
    await store.add({ url, method, data, createdAt: Date.now() });
    db.close();
    return true;
  } catch (error) {
    console.error('[Offline] Failed to add pending:', error);
    return false;
  }
};

// Get pending transactions count
const getPendingCount = async () => {
  try {
    const db = await openDB();
    const tx = db.transaction('pendingTransactions', 'readonly');
    const store = tx.objectStore('pendingTransactions');
    
    return new Promise((resolve) => {
      const request = store.count();
      request.onsuccess = () => {
        db.close();
        resolve(request.result);
      };
      request.onerror = () => {
        db.close();
        resolve(0);
      };
    });
  } catch (error) {
    return 0;
  }
};

// Clear pending transactions
const clearPending = async () => {
  try {
    const db = await openDB();
    const tx = db.transaction('pendingTransactions', 'readwrite');
    const store = tx.objectStore('pendingTransactions');
    await store.clear();
    db.close();
  } catch (error) {
    console.error('[Offline] Failed to clear pending:', error);
  }
};

// Hook for offline mode
export const useOfflineMode = () => {
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [pendingCount, setPendingCount] = useState(0);

  useEffect(() => {
    const handleOnline = () => {
      setIsOnline(true);
      // Trigger sync
      if ('serviceWorker' in navigator && 'sync' in window.registration) {
        navigator.serviceWorker.ready.then((registration) => {
          registration.sync.register('sync-transactions');
        });
      }
    };
    
    const handleOffline = () => setIsOnline(false);
    
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    
    // Check pending count
    getPendingCount().then(setPendingCount);
    
    // Listen for sync complete
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'SYNC_COMPLETE') {
          getPendingCount().then(setPendingCount);
        }
      });
    }
    
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  const saveCache = useCallback(saveToCache, []);
  const getCache = useCallback(getFromCache, []);
  const addPending = useCallback(async (url, method, data) => {
    const result = await addPendingTransaction(url, method, data);
    if (result) {
      const count = await getPendingCount();
      setPendingCount(count);
    }
    return result;
  }, []);

  return { 
    isOnline, 
    pendingCount, 
    saveCache, 
    getCache, 
    addPending,
    clearPending
  };
};

export default useOfflineMode;
