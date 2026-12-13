import {
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  type User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from './firebase';

declare global {
  interface Window {
    JerryNativeAuth?: { postMessage: (message: string) => void };
  }
}

function requestNativeGoogleReauthentication(): Promise<string> {
  return new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => {
      cleanup();
      reject(new Error('Android Google reauthentication timed out. No approval decision was sent.'));
    }, 90_000);
    const onResult = (event: Event) => {
      const idToken = (event as CustomEvent<{ idToken?: string }>).detail?.idToken;
      cleanup();
      if (typeof idToken !== 'string' || !idToken.trim()) {
        reject(new Error('Android reauthentication did not return a Google identity token.'));
        return;
      }
      resolve(idToken);
    };
    const onError = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message;
      cleanup();
      reject(new Error(message || 'Android Google reauthentication was cancelled or unavailable.'));
    };
    const cleanup = () => {
      window.clearTimeout(timeout);
      window.removeEventListener('jerry-native-reauth-result', onResult);
      window.removeEventListener('jerry-native-reauth-error', onError);
    };
    window.addEventListener('jerry-native-reauth-result', onResult, { once: true });
    window.addEventListener('jerry-native-reauth-error', onError, { once: true });
    try {
      window.JerryNativeAuth?.postMessage('reauthenticateWithGoogle');
    } catch {
      cleanup();
      reject(new Error('Android Google reauthentication could not be started.'));
    }
  });
}

/** Reauthenticate the existing Firebase user; never sign in or switch accounts. */
export async function reauthenticateApprovalOwner(user: User): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== user.uid) {
    throw new Error('The signed-in Jerry owner changed. Sign in again before deciding this approval.');
  }

  if (typeof window !== 'undefined' && window.JerryNativeAuth?.postMessage) {
    const idToken = await requestNativeGoogleReauthentication();
    const credential = GoogleAuthProvider.credential(idToken);
    await reauthenticateWithCredential(user, credential);
  } else if (user.providerData.some((provider) => provider.providerId === 'google.com')) {
    await reauthenticateWithPopup(user, googleAuthProvider);
  } else if (user.providerData.some((provider) => provider.providerId === 'password')) {
    const password = window.prompt('Enter your current Jerry account password to confirm this approval decision.');
    if (password === null || password.length === 0) {
      throw new Error('Reauthentication was cancelled. No approval decision was sent.');
    }
    await reauthenticateWithCredential(
      user,
      EmailAuthProvider.credential(user.email ?? '', password),
    );
  } else {
    throw new Error('This account has no supported reauthentication provider. No approval decision was sent.');
  }

  if (auth.currentUser?.uid !== user.uid) {
    throw new Error('Reauthentication did not preserve the current Jerry owner identity.');
  }
  await user.getIdToken(true);
  if (auth.currentUser?.uid !== user.uid) {
    throw new Error('The Jerry owner identity changed after reauthentication. No approval decision was sent.');
  }
}
