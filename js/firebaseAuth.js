/**
 * Moduł logowania Google (Firebase Auth) dla Panelu Koordynatora.
 */

import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-app.js';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.4.0/firebase-auth.js';
import { FIREBASE_CONFIG } from './config.js';

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: 'select_account' });

export function onCoordinatorAuthChange(callback) {
  return onAuthStateChanged(auth, callback);
}

export async function signInCoordinatorWithGoogle() {
  const result = await signInWithPopup(auth, provider);
  return result.user;
}

export async function signOutCoordinator() {
  await signOut(auth);
}

export function getCurrentFirebaseUser() {
  return auth.currentUser;
}

export async function getCoordinatorIdToken() {
  const user = auth.currentUser;
  if (!user) return null;
  return user.getIdToken();
}
