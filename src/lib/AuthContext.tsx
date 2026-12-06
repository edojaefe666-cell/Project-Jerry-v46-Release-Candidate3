import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from './firebase';
import { apiJson } from './apiClient';

declare global {
  interface Window {
    JerryNativeAuth?: {
      postMessage: (message: string) => void;
      onmessage: ((event: MessageEvent<string>) => void) | null;
    };
  }
}

interface AuthContextValue {
  user: User | null;
  idToken: string | null;
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signOutUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  idToken: null,
  loading: true,
  authError: null,
  signInWithGoogle: async () => {},
  signOutUser: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [pendingNativeStopReason, setPendingNativeStopReason] = useState<string | null>(null);

  useEffect(() => {
    const handleNativeAuthResult = (event: Event) => {
      const idToken = (event as CustomEvent<{ idToken?: string }>).detail?.idToken;
      if (!idToken) {
        setAuthError('Android sign-in did not return a valid Google identity token.');
        return;
      }
      void signInWithCredential(auth, GoogleAuthProvider.credential(idToken))
        .then(async (result) => {
          setUser(result.user);
          setIdToken(await result.user.getIdToken());
          setAuthError(null);
        })
        .catch((error: unknown) => {
          setAuthError(error instanceof Error ? error.message : 'Google sign-in failed.');
        });
    };
    const handleNativeAuthError = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message;
      setAuthError(message || 'Google sign-in was cancelled or unavailable.');
    };
    window.addEventListener('jerry-native-auth-result', handleNativeAuthResult);
    window.addEventListener('jerry-native-auth-error', handleNativeAuthError);
    return () => {
      window.removeEventListener('jerry-native-auth-result', handleNativeAuthResult);
      window.removeEventListener('jerry-native-auth-error', handleNativeAuthError);
    };
  }, []);

  const postNativeSyncAck = useCallback((type: string, ok: boolean, error?: string) => {
    try {
      window.JerryNativeAuth?.postMessage(JSON.stringify({
        type, requestId: 'sync-' + Date.now(), ok,
        ...(error ? { error: error.slice(0, 240) } : {}),
      }));
    } catch { /* Missing acknowledgement never clears the native stop latch. */ }
  }, []);

  const synchronizeNativeStop = useCallback(async (reason: string) => {
    if (!auth.currentUser) { setPendingNativeStopReason(reason); return; }
    try {
      await apiJson('/api/security/emergency-stop', { method: 'POST', body: JSON.stringify({ action: 'stop', reason }) });
      setPendingNativeStopReason(null);
      postNativeSyncAck('ackEmergencyStopStopSync', true);
    } catch {
      // Keep the native durable pending marker; authentication/network events retry.
      setPendingNativeStopReason(reason);
    }
  }, [postNativeSyncAck]);

  const requestNativeResume = useCallback(async () => {
    if (!auth.currentUser) { postNativeSyncAck('ackEmergencyStopResume', false, 'Owner authentication is required.'); return; }
    try {
      await apiJson('/api/security/emergency-stop', {
        method: 'POST',
        body: JSON.stringify({ action: 'resume', reason: 'Owner confirmed resume in the native Android emergency-stop dialog', confirmation: 'RESUME_JERRY_EXECUTION' }),
      });
      postNativeSyncAck('ackEmergencyStopResume', true);
    } catch (error) {
      postNativeSyncAck('ackEmergencyStopResume', false, error instanceof Error ? error.message : 'Server resume was not confirmed.');
    }
  }, [postNativeSyncAck]);

  useEffect(() => {
    const onStopSyncRequest = (event: Event) => {
      const reason = (event as CustomEvent<{ reason?: string }>).detail?.reason?.trim();
      if (reason) { setPendingNativeStopReason(reason); void synchronizeNativeStop(reason); }
    };
    const onResumeRequest = () => { void requestNativeResume(); };
    window.addEventListener('jerry-native-emergency-stop-sync-request', onStopSyncRequest);
    window.addEventListener('jerry-native-emergency-stop-resume-request', onResumeRequest);
    return () => {
      window.removeEventListener('jerry-native-emergency-stop-sync-request', onStopSyncRequest);
      window.removeEventListener('jerry-native-emergency-stop-resume-request', onResumeRequest);
    };
  }, [requestNativeResume, synchronizeNativeStop]);
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          const token = await nextUser.getIdToken();
          setIdToken(token);
        } catch {
          setIdToken(null);
        }
      } else {
        setIdToken(null);
      }
      setLoading(false);
      if (nextUser && pendingNativeStopReason) void synchronizeNativeStop(pendingNativeStopReason);
    });
    return () => unsubscribe();
  }, [pendingNativeStopReason, synchronizeNativeStop]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    if (window.JerryNativeAuth?.postMessage) {
      try {
        window.JerryNativeAuth.postMessage('signInWithGoogle');
      } catch {
        setAuthError('Android Google sign-in could not be started.');
      }
      return;
    }
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      const token = await result.user.getIdToken();
      setUser(result.user);
      setIdToken(token);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Google sign-in was cancelled or blocked.';
      setAuthError(message);
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
    setUser(null);
    setIdToken(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, idToken, loading, authError, signInWithGoogle, signOutUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
