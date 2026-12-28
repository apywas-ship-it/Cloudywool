// Firebase setup. The config is public by design; access is controlled by the
// Firestore security rules (allowed emails + roles).
import { initializeApp } from 'firebase/app';
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, connectAuthEmulator } from 'firebase/auth';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, memoryLocalCache,
  connectFirestoreEmulator,
} from 'firebase/firestore';

export const firebaseConfig = {
  apiKey: 'AIzaSyBY_fFCbygFnZjPlgzSyCiRYm4zNtwMNUw',
  authDomain: 'cloudywool-stock.firebaseapp.com',
  projectId: 'cloudywool-stock',
  storageBucket: 'cloudywool-stock.firebasestorage.app',
  messagingSenderId: '612317691553',
  appId: '1:612317691553:web:bcad6bbd3ce0887805bae0',
};

// Local testing only: http://localhost/...?emu=1 talks to the local emulators.
export const EMU = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) &&
  new URLSearchParams(location.search).has('emu');

export const app = initializeApp(EMU ? { ...firebaseConfig, projectId: 'demo-cw' } : firebaseConfig);
// Email and password only: no Google sign-in pop-ups, so no outside scripts are loaded.
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
auth.languageCode = 'ar';
if (EMU) connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });

// Keep a copy on the device so the app opens fast and works with a weak signal.
let firestore;
try {
  firestore = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
} catch (e) {
  firestore = initializeFirestore(app, { localCache: memoryLocalCache() });
}
if (EMU) connectFirestoreEmulator(firestore, '127.0.0.1', 8085);
export const db = firestore;

// Where links in Firebase emails (verify, reset password) send people back to.
export const APP_URL = EMU ? location.origin + location.pathname + '?emu=1' : 'https://cloudywool.net/stock/';
