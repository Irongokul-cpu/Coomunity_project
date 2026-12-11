import { initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type Auth } from 'firebase/auth';
import appletConfig from '../../../firebase-applet-config.json';

export interface FirebaseClientConfig {
  projectId: string;
  appId: string;
  apiKey: string;
  authDomain: string;
  messagingSenderId: string;
}

export const firebaseConfig: FirebaseClientConfig = {
  projectId:
    import.meta.env.VITE_FIREBASE_PROJECT_ID?.trim() || appletConfig.projectId,
  appId: import.meta.env.VITE_FIREBASE_APP_ID?.trim() || appletConfig.appId,
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY?.trim() || appletConfig.apiKey,
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN?.trim() || appletConfig.authDomain,
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim() ||
    appletConfig.messagingSenderId,
};

export const firebaseApp: FirebaseApp = initializeApp(firebaseConfig);
export const auth: Auth = getAuth(firebaseApp);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({ prompt: 'select_account' });
