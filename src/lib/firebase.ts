import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

let authInstance: Auth | null = null;
let providerInstance: GoogleAuthProvider | null = null;

try {
  if (firebaseConfig && firebaseConfig.apiKey) {
    const app = initializeApp(firebaseConfig);
    authInstance = getAuth(app);
    providerInstance = new GoogleAuthProvider();
  }
} catch (err) {
  console.warn('Firebase Auth initialization skipped:', err);
}

export const auth = authInstance;
export const googleAuthProvider = providerInstance;
