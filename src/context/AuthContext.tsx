import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import {
  auth,
  clearCachedWorkspaceAccessToken,
  db,
  FOUNDER_EMAIL,
  getCachedWorkspaceAccessToken,
  signInWithBasicGoogle,
  signInWithGoogleWorkspace,
} from '../lib/firebase';

import type { AppRole } from '../types/linecheck';

type PreviewableRole = 'system_admin' | 'user_admin' | 'normal_user' | null;

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  actualRole: AppRole;
  effectiveRole: AppRole;
  previewRole: PreviewableRole;
  isPreviewingRole: boolean;
  isSystemAdmin: boolean;
  isUserAdmin: boolean;
  isFounder: boolean;
  signingIn: boolean;
  authError: string | null;
  workspaceToken: string | null;
  setPreviewRole: (role: PreviewableRole) => void;
  signInWithGoogle: () => Promise<void>;
  connectGoogleWorkspace: (forceConsent?: boolean) => Promise<void>;
  clearWorkspaceToken: () => void;
  signOutUser: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [actualRole, setActualRole] = useState<AppRole>('guest');
  const [previewRole, setPreviewRoleState] = useState<PreviewableRole>(null);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [workspaceToken, setWorkspaceToken] = useState<string | null>(() =>
    getCachedWorkspaceAccessToken()
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        clearCachedWorkspaceAccessToken();
        setWorkspaceToken(null);
        setActualRole('guest');
        setPreviewRoleState(null);
        setAuthReady(true);
        return;
      }

      if (!nextUser.emailVerified) {
        setActualRole('guest');
        setPreviewRoleState(null);
        setAuthReady(true);
        return;
      }

      if (nextUser.email?.toLowerCase() === FOUNDER_EMAIL) {
        setActualRole('system_admin');
        setAuthReady(true);
        return;
      }

      // Check /admins/{uid} RBAC directory for System Admin ('founder') or User Admin ('admin')
      try {
        const adminSnap = await getDoc(doc(db, 'admins', nextUser.uid));
        if (adminSnap.exists()) {
          const role = adminSnap.data()?.role;
          setActualRole(
            role === 'founder' ? 'system_admin' : role === 'admin' ? 'user_admin' : 'normal_user'
          );
        } else {
          setActualRole('normal_user');
          setPreviewRoleState(null);
        }
      } catch {
        setActualRole('normal_user');
        setPreviewRoleState(null);
      } finally {
        setAuthReady(true);
      }
    });

    return unsubscribe;
  }, []);

  const setPreviewRole = useCallback(
    (role: PreviewableRole) => {
      if (actualRole !== 'system_admin') {
        setPreviewRoleState(null);
        return;
      }
      setPreviewRoleState(role === 'system_admin' ? null : role);
    },
    [actualRole]
  );

  const effectiveRole: AppRole =
    actualRole === 'system_admin' && previewRole ? previewRole : actualRole;
  const isSystemAdmin = effectiveRole === 'system_admin';
  const isUserAdmin = effectiveRole === 'user_admin';
  const isFounder = effectiveRole === 'system_admin' || effectiveRole === 'user_admin';
  const isPreviewingRole =
    actualRole === 'system_admin' && previewRole !== null && previewRole !== 'system_admin';

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithBasicGoogle();
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to complete Google sign-in.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(
          'Sign-in could not be completed. Please allow popups and try again.'
        );
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const connectGoogleWorkspace = useCallback(async (forceConsent = false) => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const { accessToken } = await signInWithGoogleWorkspace(forceConsent);
      if (accessToken) {
        setWorkspaceToken(accessToken);
      }
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : 'Unable to complete Google Workspace sign-in.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(
          'Workspace connection could not be completed. Please allow popups and try again.'
        );
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const clearWorkspaceToken = useCallback(() => {
    clearCachedWorkspaceAccessToken();
    setWorkspaceToken(null);
  }, []);

  const signOutUser = useCallback(async () => {
    setAuthError(null);
    try {
      clearCachedWorkspaceAccessToken();
      setWorkspaceToken(null);
      setPreviewRoleState(null);
      await signOut(auth);
    } catch {
      setAuthError('Could not sign out right now. Please try again.');
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        actualRole,
        effectiveRole,
        previewRole,
        isPreviewingRole,
        isSystemAdmin,
        isUserAdmin,
        isFounder,
        signingIn,
        authError,
        workspaceToken,
        setPreviewRole,
        signInWithGoogle,
        connectGoogleWorkspace,
        clearWorkspaceToken,
        signOutUser,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
