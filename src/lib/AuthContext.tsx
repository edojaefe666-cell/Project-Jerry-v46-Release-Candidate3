import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from 'react';
import {
  onAuthStateChanged, signInWithPopup, signInWithCredential,
  reauthenticateWithCredential, reauthenticateWithPopup,
  GoogleAuthProvider, signOut, type User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from './firebase';
import { apiJson } from './apiClient';
import { resumeJerryCloudExecution } from './encryptedMemoryApi';

declare global {
  interface Window {
    JerryNativeAuth?: { postMessage: (message: string) => void; onmessage: ((event: MessageEvent<string>) => void) | null; };
  }
}

interface AuthContextValue {
  user: User | null;
  idToken: string | null;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  reauthenticateWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null, idToken: null, loading: true, authError: null,
  signInWithGoogle: async () => {}, reauthenticateWithGoogle: async () => {}, signOutUser: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const pendingReauthentication = useRef<{ resolve: () => void; reject: (error: Error) => void } | null>(null);
  const reauthenticateRef = useRef<() => Promise<void>>(async () => { throw new Error('Owner reauthentication is not ready.'); });

  useEffect(() => {
    const handleNativeEmergencyStopRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ requestId?: string }>).detail;
      const requestId = detail?.requestId;
      if (!requestId || !/^[a-f0-9]{32}$/i.test(requestId)) return;
      void apiJson<{ executionBlocked?: boolean }>('/api/security/emergency-stop', {
        method: 'POST',
        body: JSON.stringify({
          action: 'stop',
          reason: 'Android native STOP JERRY control engaged',
        }),
      }).then((result) => {
        window.JerryNativeAuth?.postMessage(JSON.stringify({
          type: 'emergencyStopCloudResult',
          requestId,
          ok: result.executionBlocked === true,
          executionBlocked: result.executionBlocked === true,
        }));
      }).catch((cause: unknown) => {
        window.JerryNativeAuth?.postMessage(JSON.stringify({
          type: 'emergencyStopCloudResult',
          requestId,
          ok: false,
          error: cause instanceof Error ? cause.message.slice(0, 180) : 'Cloud emergency stop could not be confirmed.',
        }));
      });
    };
    const handleNativeEmergencyStopRecoveryRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ requestId?: string }>).detail;
      const requestId = detail?.requestId;
      if (!requestId || !/^[a-f0-9]{32}$/i.test(requestId)) return;
      void (async () => {
        try {
          if (!auth.currentUser) throw new Error('Sign in to Jerry before requesting cloud recovery.');
          await reauthenticateRef.current();
          const result = await resumeJerryCloudExecution(
            'Owner explicitly confirmed recovery of Jerry cloud execution from the Android recovery control',
          );
          window.JerryNativeAuth?.postMessage(JSON.stringify({
            type: 'emergencyStopCloudRecoveryResult',
            requestId,
            ok: true,
            executionBlocked: result.executionBlocked,
            epoch: result.sharedControl.epoch,
          }));
        } catch (cause: unknown) {
          window.JerryNativeAuth?.postMessage(JSON.stringify({
            type: 'emergencyStopCloudRecoveryResult',
            requestId,
            ok: false,
            error: cause instanceof Error ? cause.message.slice(0, 180) : 'Cloud emergency-stop recovery could not be confirmed.',
          }));
        }
      })();
    };
    const handleNativeLocalUnlockCloudCheckRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ requestId?: string }>).detail;
      const requestId = detail?.requestId;
      if (!requestId || !/^[a-f0-9]{32}$/i.test(requestId)) return;
      void (async () => {
        try {
          const currentUser = auth.currentUser;
          if (!currentUser) throw new Error('Sign in to the Jerry owner account before unlocking the device stop.');
          // Refresh the Firebase ID token immediately before reading authoritative cloud state.
          await currentUser.getIdToken(true);
          const status = await apiJson<{
            executionBlocked?: boolean;
            hardStop?: boolean;
            sharedControl?: { stopped?: boolean; epoch?: number };
          }>('/api/security/emergency-stop', { method: 'GET', cache: 'no-store' });
          const epoch = status.sharedControl?.epoch ?? 0;
          const verifiedClear = status.executionBlocked === false &&
            status.hardStop === false &&
            status.sharedControl?.stopped === false &&
            Number.isSafeInteger(epoch) && epoch > 0;
          window.JerryNativeAuth?.postMessage(JSON.stringify({
            type: 'emergencyStopLocalUnlockCloudCheckResult',
            requestId,
            ok: verifiedClear,
            executionBlocked: status.executionBlocked !== false,
            hardStop: status.hardStop === true,
            epoch,
            error: verifiedClear ? undefined : 'Cloud execution is still blocked or its status could not be verified.',
          }));
        } catch (cause: unknown) {
          window.JerryNativeAuth?.postMessage(JSON.stringify({
            type: 'emergencyStopLocalUnlockCloudCheckResult',
            requestId,
            ok: false,
            executionBlocked: true,
            hardStop: true,
            error: cause instanceof Error ? cause.message.slice(0, 180) : 'Cloud stop status could not be verified.',
          }));
        }
      })();
    };
    const handleNativeAuthResult = (event: Event) => {
      const detail = (event as CustomEvent<{ idToken?: string; mode?: string }>).detail;
      const idToken = detail?.idToken;
      if (!idToken) {
        const error = new Error('Android authentication did not return a valid Google identity token.');
        if (detail?.mode === 'reauthenticate') {
          const pending = pendingReauthentication.current;
          pendingReauthentication.current = null;
          pending?.reject(error);
        } else setAuthError(error.message);
        return;
      }
      if (detail?.mode === 'reauthenticate') {
        const currentUser = auth.currentUser;
        const pending = pendingReauthentication.current;
        if (!currentUser || !pending) {
          pendingReauthentication.current = null;
          pending?.reject(new Error('The signed-in Jerry account changed before reauthentication completed.'));
          return;
        }
        void reauthenticateWithCredential(currentUser, GoogleAuthProvider.credential(idToken))
          .then(async (result) => {
            const token = await result.user.getIdToken(true);
            setUser(result.user); setIdToken(token); setAuthError(null);
            if (pendingReauthentication.current === pending) pendingReauthentication.current = null;
            pending.resolve();
          })
          .catch((cause: unknown) => {
            const error = cause instanceof Error ? cause : new Error('Google reauthentication failed.');
            if (pendingReauthentication.current === pending) pendingReauthentication.current = null;
            pending.reject(error); setAuthError(error.message);
          });
        return;
      }
      void signInWithCredential(auth, GoogleAuthProvider.credential(idToken))
        .then(async (result) => { setUser(result.user); setIdToken(await result.user.getIdToken()); setAuthError(null); })
        .catch((cause: unknown) => setAuthError(cause instanceof Error ? cause.message : 'Google sign-in failed.'));
    };
    const handleNativeAuthError = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string; mode?: string }>).detail;
      const message = detail?.message || 'Google authentication was cancelled or unavailable.';
      if (detail?.mode === 'reauthenticate') {
        const pending = pendingReauthentication.current;
        pendingReauthentication.current = null;
        pending?.reject(new Error(message));
      } else setAuthError(message);
    };
    window.addEventListener('jerry-native-emergency-stop-request', handleNativeEmergencyStopRequest);
    window.addEventListener('jerry-native-emergency-stop-recovery-request', handleNativeEmergencyStopRecoveryRequest);
    window.addEventListener('jerry-native-local-unlock-cloud-check-request', handleNativeLocalUnlockCloudCheckRequest);
    window.addEventListener('jerry-native-auth-result', handleNativeAuthResult);
    window.addEventListener('jerry-native-auth-error', handleNativeAuthError);
    return () => {
      window.removeEventListener('jerry-native-emergency-stop-request', handleNativeEmergencyStopRequest);
      window.removeEventListener('jerry-native-emergency-stop-recovery-request', handleNativeEmergencyStopRecoveryRequest);
      window.removeEventListener('jerry-native-local-unlock-cloud-check-request', handleNativeLocalUnlockCloudCheckRequest);
      window.removeEventListener('jerry-native-auth-result', handleNativeAuthResult);
      window.removeEventListener('jerry-native-auth-error', handleNativeAuthError);
      const pending = pendingReauthentication.current;
      pendingReauthentication.current = null;
      pending?.reject(new Error('Authentication screen closed before reauthentication completed.'));
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) { try { setIdToken(await nextUser.getIdToken()); } catch { setIdToken(null); } }
      else setIdToken(null);
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    if (window.JerryNativeAuth?.postMessage) {
      try { window.JerryNativeAuth.postMessage('signInWithGoogle'); }
      catch { setAuthError('Android Google sign-in could not be started.'); }
      return;
    }
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      setUser(result.user); setIdToken(await result.user.getIdToken());
    } catch (cause: unknown) {
      setAuthError(cause instanceof Error ? cause.message : 'Google sign-in was cancelled or blocked.');
    }
  }, []);

  const reauthenticateWithGoogle = useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Sign in to Jerry before confirming your identity.');
    setAuthError(null);
    if (window.JerryNativeAuth?.postMessage) {
      if (pendingReauthentication.current) throw new Error('A Google reauthentication request is already in progress.');
      await new Promise<void>((resolve, reject) => {
        pendingReauthentication.current = { resolve, reject };
        try { window.JerryNativeAuth?.postMessage('reauthenticateWithGoogle'); }
        catch (cause) {
          pendingReauthentication.current = null;
          reject(cause instanceof Error ? cause : new Error('Android Google reauthentication could not be started.'));
        }
      });
      return;
    }
    try {
      const result = await reauthenticateWithPopup(currentUser, googleAuthProvider);
      setUser(result.user); setIdToken(await result.user.getIdToken(true));
    } catch (cause: unknown) {
      const error = cause instanceof Error ? cause : new Error('Google reauthentication failed.');
      setAuthError(error.message); throw error;
    }
  }, []);

  reauthenticateRef.current = reauthenticateWithGoogle;

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    const pending = pendingReauthentication.current;
    pendingReauthentication.current = null;
    pending?.reject(new Error('Signed out before reauthentication completed.'));
    await signOut(auth); setUser(null); setIdToken(null);
  }, []);

  return <AuthContext.Provider value={{ user, idToken, loading, authError, signInWithGoogle, reauthenticateWithGoogle, signOutUser }}>{children}</AuthContext.Provider>;
}

export function useAuth() { return useContext(AuthContext); }
