import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  useRef,
  type ReactNode,
} from 'react';
import {
  onIdTokenChanged,
  signInWithPopup,
  signInWithCredential,
  GoogleAuthProvider,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from './firebase';
import { isCurrentAuthTokenResult } from './authTokenPolicy';
import { nativeStopDispatchKey, shouldDispatchNativeStopDelivery, shouldDispatchPendingNativeStop } from './nativeStopDispatchPolicy';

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
  const [pendingNativeStopRequestId, setPendingNativeStopRequestId] = useState<string | null>(null);
  const observedAuthUidRef = useRef<string | null>(null);
  const pendingNativeStopDispatchKeyRef = useRef<string | null>(null);
  const nativeStopTokenDispatchInFlightRef = useRef(new Set<string>());
  const nativeStopLastDeliveryAtRef = useRef(new Map<string, number>());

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

  const sendNativeStopSyncToken = useCallback(async (action: 'stop' | 'resume', reason: string, requestId: string) => {
    if (action === 'stop') {
      const ownerUid = auth.currentUser?.uid ?? 'signed-out';
      const dispatchKey = nativeStopDispatchKey(ownerUid, requestId);
      if (nativeStopTokenDispatchInFlightRef.current.has(dispatchKey)) return;
      const now = Date.now();
      const lastAttemptAt = nativeStopLastDeliveryAtRef.current.get(dispatchKey) ?? null;
      if (!shouldDispatchNativeStopDelivery(lastAttemptAt, now)) return;
      nativeStopLastDeliveryAtRef.current.set(dispatchKey, now);
      nativeStopTokenDispatchInFlightRef.current.add(dispatchKey);
    }
    try {
      const owner = auth.currentUser;
      if (!owner) {
        if (action === 'stop') {
          setPendingNativeStopReason(reason);
          setPendingNativeStopRequestId(requestId);
        }
        window.JerryNativeAuth?.postMessage(JSON.stringify({ type: 'emergencyStopSyncUnavailable', requestId, action }));
        return;
      }
      try {
        const idToken = await owner.getIdToken(true);
        if (auth.currentUser?.uid !== owner.uid) {
          window.JerryNativeAuth?.postMessage(JSON.stringify({ type: 'emergencyStopSyncUnavailable', requestId, action }));
          return;
        }
        window.JerryNativeAuth?.postMessage(JSON.stringify({
          type: 'submitEmergencyStopSyncToken', requestId, action, reason, idToken,
        }));
      } catch {
        if (action === 'stop') {
          setPendingNativeStopReason(reason);
          setPendingNativeStopRequestId(requestId);
        }
        window.JerryNativeAuth?.postMessage(JSON.stringify({ type: 'emergencyStopSyncUnavailable', requestId, action }));
      }
    } finally {
      if (action === 'stop') {
        const ownerUid = auth.currentUser?.uid ?? 'signed-out';
        nativeStopTokenDispatchInFlightRef.current.delete(nativeStopDispatchKey(ownerUid, requestId));
      }
    }
  }, []);

  useEffect(() => {
    const onStopSyncRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ reason?: string; requestId?: string }>).detail;
      const reason = detail?.reason?.trim();
      const requestId = detail?.requestId?.trim();
      if (reason && requestId) {
        const ownerUid = auth.currentUser?.uid ?? 'signed-out';
        pendingNativeStopDispatchKeyRef.current = nativeStopDispatchKey(ownerUid, requestId);
        setPendingNativeStopReason(reason);
        setPendingNativeStopRequestId(requestId);
        void sendNativeStopSyncToken('stop', reason, requestId);
      }
    };
    const onResumeRequest = (event: Event) => {
      const requestId = (event as CustomEvent<{ requestId?: string }>).detail?.requestId?.trim();
      if (requestId) void sendNativeStopSyncToken('resume', 'Owner confirmed native emergency-stop resume', requestId);
    };
    const onStopSyncComplete = () => {
      pendingNativeStopDispatchKeyRef.current = null;
      setPendingNativeStopReason(null);
      setPendingNativeStopRequestId(null);
    };
    window.addEventListener('jerry-native-emergency-stop-sync-request', onStopSyncRequest);
    window.addEventListener('jerry-native-emergency-stop-resume-request', onResumeRequest);
    window.addEventListener('jerry-native-emergency-stop-sync-complete', onStopSyncComplete);
    // Tell the native host that the STOP/RESUME event listeners are now installed.
    window.JerryNativeAuth?.postMessage(JSON.stringify({
      type: 'emergencyStopBridgeReady',
      requestId: 'bridge-ready-00000001',
    }));
    return () => {
      window.removeEventListener('jerry-native-emergency-stop-sync-request', onStopSyncRequest);
      window.removeEventListener('jerry-native-emergency-stop-resume-request', onResumeRequest);
      window.removeEventListener('jerry-native-emergency-stop-sync-complete', onStopSyncComplete);
    };
  }, [sendNativeStopSyncToken]);
  useEffect(() => {
    let active = true;
    let observerGeneration = 0;
    const unsubscribe = onIdTokenChanged(auth, async (nextUser) => {
      const generation = ++observerGeneration;
      const nextUid = nextUser?.uid ?? null;
      if (observedAuthUidRef.current !== nextUid) {
        observedAuthUidRef.current = nextUid;
        setIdToken(null);
      }
      setUser(nextUser);
      if (nextUser) {
        try {
          const token = await nextUser.getIdToken();
          if (isCurrentAuthTokenResult({ active, generation, currentGeneration: observerGeneration, expectedUid: nextUser.uid, currentUid: auth.currentUser?.uid ?? null })) {
            setIdToken(token);
          }
        } catch {
          if (isCurrentAuthTokenResult({ active, generation, currentGeneration: observerGeneration, expectedUid: nextUser.uid, currentUid: auth.currentUser?.uid ?? null })) {
            setIdToken(null);
          }
        }
      } else if (isCurrentAuthTokenResult({ active, generation, currentGeneration: observerGeneration, expectedUid: null, currentUid: auth.currentUser?.uid ?? null })) {
        setIdToken(null);
      }
      if (active && generation === observerGeneration) setLoading(false);
      if (active && generation === observerGeneration && nextUser && pendingNativeStopReason && pendingNativeStopRequestId) {
        if (shouldDispatchPendingNativeStop(pendingNativeStopDispatchKeyRef.current, nextUser.uid, pendingNativeStopRequestId)) {
          pendingNativeStopDispatchKeyRef.current = nativeStopDispatchKey(nextUser.uid, pendingNativeStopRequestId);
          void sendNativeStopSyncToken('stop', pendingNativeStopReason, pendingNativeStopRequestId);
        }
      }
    });
    return () => {
      active = false;
      observerGeneration += 1;
      unsubscribe();
    };
  }, [pendingNativeStopReason, pendingNativeStopRequestId, sendNativeStopSyncToken]);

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
