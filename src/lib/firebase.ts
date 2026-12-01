import { type FirebaseApp, getApp, getApps, initializeApp } from "firebase/app";
import { type Auth, getAuth } from "firebase/auth";
import { type Firestore, getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() ?? "",
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() ?? "",
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() ?? "",
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET?.trim() ?? "",
  messagingSenderId:
    process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID?.trim() ?? "",
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID?.trim() ?? "",
};

function isUsableValue(value: string): boolean {
  return (
    value.length > 0 &&
    !/^(your_|ci-placeholder|replace_with_)/i.test(value)
  );
}

export const isFirebaseConfigured = Boolean(
  isUsableValue(firebaseConfig.apiKey) && isUsableValue(firebaseConfig.projectId)
);

// Initialize Firebase only in the browser when real config is present so SSR and builds never crash.
const app: FirebaseApp | null =
  typeof window !== "undefined" && isFirebaseConfigured
    ? getApps().length > 0
      ? getApp()
      : initializeApp(firebaseConfig)
    : null;

const auth: Auth | null = app ? getAuth(app) : null;
if (typeof window !== "undefined" && auth) {
  auth.useDeviceLanguage();
}

const db: Firestore | null = app ? getFirestore(app) : null;

export { app, auth, db };
