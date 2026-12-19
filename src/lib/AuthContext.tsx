import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInWithCredential,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  GoogleAuthProvider,
  signOut,
  type User,
} from 'firebase/auth';
import { auth, googleAuthProvider } from './firebase';
import { getIdentityBoundIdToken } from './authIdentity';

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
  user: null,
  idToken: null,
  loading: true,
  authError: null,
  signInWithGoogle: async () => {},
  reauthenticateWithGoogle: async () => {},
  signOutUser: async () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [idToken, setIdToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const pendingReauthentication = useRef<{
    uid: string;
    resolve: () => void;
    reject: (error: Error) => void;
    timeout: ReturnType<typeof setTimeout>;
  } | null>(null);

  const rejectPendingReauthentication = useCallback((message: string) => {
    const pending = pendingReauthentication.current;
    pendingReauthentication.current = null;
    if (pending) {
      clearTimeout(pending.timeout);
      pending.reject(new Error(message));
    }
  }, []);

  useEffect(() => {
    const handleNativeAuthResult = (event: Event) => {
      const detail = (event as CustomEvent<{ idToken?: string; mode?: string }>).detail;
      const token = detail?.idToken;
      if (detail?.mode === 'reauthenticate') {
        const pending = pendingReauthentication.current;
        const currentUser = auth.currentUser;
        if (!pending || !currentUser || currentUser.uid !== pending.uid || !token) {
          rejectPendingReauthentication('The signed-in owner changed or native reauthentication did not return a valid identity token.');
          return;
        }
        void reauthenticateWithCredential(currentUser, GoogleAuthProvider.credential(token))
          .then(async (result) => {
            if (auth.currentUser?.uid !== pending.uid || result.user.uid !== pending.uid) {
              throw new Error('The signed-in owner changed during reauthentication.');
            }
            const refreshedToken = await getIdentityBoundIdToken(result.user, () => auth.currentUser?.uid, true);
            if (auth.currentUser?.uid !== pending.uid) {
              throw new Error('The signed-in owner changed during token refresh.');
            }
            setUser(result.user);
            setIdToken(refreshedToken);
            setAuthError(null);
            if (pendingReauthentication.current === pending) pendingReauthentication.current = null;
            clearTimeout(pending.timeout);
            pending.resolve();
          })
          .catch((cause: unknown) => {
            if (pendingReauthentication.current === pending) pendingReauthentication.current = null;
            clearTimeout(pending.timeout);
            pending.reject(cause instanceof Error ? cause : new Error('Google reauthentication failed.'));
          });
        return;
      }
      if (!token) {
        setAuthError('Android sign-in did not return a valid Google identity token.');
        return;
      }
      void signInWithCredential(auth, GoogleAuthProvider.credential(token))
        .then(async (result) => {
          const token = await getIdentityBoundIdToken(result.user, () => auth.currentUser?.uid);
          setUser(result.user);
          setIdToken(token);
          setAuthError(null);
        })
        .catch((cause: unknown) => {
          setAuthError(cause instanceof Error ? cause.message : 'Google sign-in failed.');
        });
    };
    const handleNativeAuthError = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: string; mode?: string }>).detail;
      const message = detail?.message || 'Google sign-in was cancelled or unavailable.';
      if (detail?.mode === 'reauthenticate') {
        rejectPendingReauthentication(message);
      } else setAuthError(message);
    };
    window.addEventListener('jerry-native-auth-result', handleNativeAuthResult);
    window.addEventListener('jerry-native-auth-error', handleNativeAuthError);
    return () => {
      window.removeEventListener('jerry-native-auth-result', handleNativeAuthResult);
      window.removeEventListener('jerry-native-auth-error', handleNativeAuthError);
      rejectPendingReauthentication('Authentication screen closed before reauthentication completed.');
    };
  }, [rejectPendingReauthentication]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      const pending = pendingReauthentication.current;
      if (pending && nextUser?.uid !== pending.uid) {
        rejectPendingReauthentication('The signed-in owner changed before reauthentication completed.');
      }
      setUser(nextUser);
      if (nextUser) {
        try {
          const token = await getIdentityBoundIdToken(nextUser, () => auth.currentUser?.uid);
          setIdToken(token);
        } catch {
          if (auth.currentUser?.uid === nextUser.uid) setIdToken(null);
        }
      } else {
        setIdToken(null);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [rejectPendingReauthentication]);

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
      const token = await getIdentityBoundIdToken(result.user, () => auth.currentUser?.uid);
      setUser(result.user);
      setIdToken(token);
    } catch (error: unknown) {
      const message =
        error instanceof Error ? error.message : 'Google sign-in was cancelled or blocked.';
      setAuthError(message);
    }
  }, []);

  const reauthenticateWithGoogle = useCallback(async () => {
    const initiatingUser = auth.currentUser;
    if (!initiatingUser) throw new Error('Sign in to Jerry before confirming your identity.');
    const initiatingUid = initiatingUser.uid;
    setAuthError(null);
    if (window.JerryNativeAuth?.postMessage) {
      if (pendingReauthentication.current) {
        throw new Error('A Google reauthentication request is already in progress.');
      }
      await new Promise<void>((resolve, reject) => {
        let pending: {
          uid: string;
          resolve: () => void;
          reject: (error: Error) => void;
          timeout: ReturnType<typeof setTimeout>;
        };
        const timeout = setTimeout(() => {
          if (pendingReauthentication.current === pending) pendingReauthentication.current = null;
          pending.reject(new Error('Google reauthentication timed out.'));
        }, 60_000);
        pending = {
          uid: initiatingUid,
          resolve: () => { clearTimeout(timeout); resolve(); },
          reject: (error: Error) => { clearTimeout(timeout); reject(error); },
          timeout,
        };
        pendingReauthentication.current = pending;
        try {
          window.JerryNativeAuth?.postMessage('reauthenticateWithGoogle');
        } catch (cause) {
          if (pendingReauthentication.current === pending) pendingReauthentication.current = null;
          reject(cause instanceof Error ? cause : new Error('Android Google reauthentication could not be started.'));
        }
      });
      return;
    }
    try {
      const result = await reauthenticateWithPopup(initiatingUser, googleAuthProvider);
      if (auth.currentUser?.uid !== initiatingUid || result.user.uid !== initiatingUid) {
        throw new Error('The signed-in owner changed during reauthentication.');
      }
      const refreshedToken = await getIdentityBoundIdToken(result.user, () => auth.currentUser?.uid, true);
      if (auth.currentUser?.uid !== initiatingUid) {
        throw new Error('The signed-in owner changed during token refresh.');
      }
      setUser(result.user);
      setIdToken(refreshedToken);
    } catch (cause) {
      const error = cause instanceof Error ? cause : new Error('Google reauthentication failed.');
      setAuthError(error.message);
      throw error;
    }
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    rejectPendingReauthentication('Signed out before reauthentication completed.');
    await signOut(auth);
    setUser(null);
    setIdToken(null);
  }, [rejectPendingReauthentication]);

  return (
    <AuthContext.Provider
      value={{ user, idToken, loading, authError, signInWithGoogle, reauthenticateWithGoogle, signOutUser }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
