import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import { getDatabase, Database } from 'firebase/database';

const firebaseConfig = {
  apiKey:
    (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) ||
    'PASTE_YOUR_API_KEY',
  authDomain:
    (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ||
    'PASTE_YOUR_AUTH_DOMAIN',
  databaseURL:
    (import.meta.env.VITE_FIREBASE_DATABASE_URL as string | undefined) ||
    'PASTE_YOUR_DATABASE_URL',
  projectId:
    (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) ||
    'PASTE_YOUR_PROJECT_ID',
  storageBucket:
    (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined) ||
    'PASTE_YOUR_STORAGE_BUCKET',
  messagingSenderId:
    (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined) ||
    'PASTE_YOUR_SENDER_ID',
  appId:
    (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined) ||
    'PASTE_YOUR_APP_ID',
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey &&
    !firebaseConfig.apiKey.startsWith('PASTE_YOUR_') &&
    firebaseConfig.databaseURL &&
    !firebaseConfig.databaseURL.startsWith('PASTE_YOUR_') &&
    firebaseConfig.projectId &&
    !firebaseConfig.projectId.startsWith('PASTE_YOUR_')
);

let appInstance: FirebaseApp | null = null;
let databaseInstance: Database | null = null;

if (isFirebaseConfigured) {
  try {
    appInstance = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
    databaseInstance = getDatabase(appInstance);
  } catch {
    appInstance = null;
    databaseInstance = null;
  }
}

export const firebaseApp = appInstance;
export const rtdb = databaseInstance;
export { firebaseConfig };
