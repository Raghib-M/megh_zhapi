import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { AuthSession } from '../types/cloud';
import {
  changePin as apiChangePin,
  fetchPublicConfig,
  logoutSession,
  openAutoSession,
  pinLogin,
} from '../services/vaultApi';

interface AuthContextValue {
  session: AuthSession | null;
  authReady: boolean;
  pinLockEnabled: boolean;
  authError: string | null;
  signingIn: boolean;
  signInWithPin: (pin: string) => Promise<boolean>;
  retryAutoSession: () => Promise<void>;
  lockOrLogout: () => Promise<void>;
  changePin: (currentPin: string, newPin: string) => Promise<void>;
  updateDisplayNameLocally: (name: string) => void;
  clearError: () => void;
  forceExpireSession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Session Bearer token lives STRICTLY in React memory (never localStorage/sessionStorage)
  const [session, setSession] = useState<AuthSession | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [pinLockEnabled, setPinLockEnabled] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const bootstrapSession = useCallback(async () => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const cfg = await fetchPublicConfig();
      const lockOn = cfg.pinLockEnabled === true || cfg.authMode === 'pin';
      setPinLockEnabled(lockOn);
      if (!lockOn) {
        const nextSession = await openAutoSession();
        setSession(nextSession);
      }
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : 'সার্ভারের সাথে সংযোগ করা যায়নি। আবার চেষ্টা করুন।'
      );
    } finally {
      setSigningIn(false);
      setAuthReady(true);
    }
  }, []);

  useEffect(() => {
    void bootstrapSession();
  }, [bootstrapSession]);

  const signInWithPin = useCallback(async (pin: string): Promise<boolean> => {
    setAuthError(null);
    setSigningIn(true);
    try {
      const nextSession = await pinLogin(pin);
      setSession(nextSession);
      return true;
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : 'প্রবেশ করা যায়নি। সিকিউরিটি পিন আবার যাচাই করুন।'
      );
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const lockOrLogout = useCallback(async (): Promise<void> => {
    setAuthError(null);
    const token = session?.token;
    setSession(null);
    if (token) {
      await logoutSession(token);
    }
    if (!pinLockEnabled) {
      await bootstrapSession();
    }
  }, [bootstrapSession, pinLockEnabled, session?.token]);

  const changePin = useCallback(
    async (currentPin: string, newPin: string): Promise<void> => {
      if (!session?.token) {
        throw new Error('পিন পরিবর্তনের জন্য আবার লগইন করুন।');
      }
      await apiChangePin(session.token, currentPin, newPin);
    },
    [session?.token]
  );

  const updateDisplayNameLocally = useCallback((name: string) => {
    setSession((prev) => (prev ? { ...prev, displayName: name } : prev));
  }, []);

  const forceExpireSession = useCallback(() => {
    setSession(null);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        session,
        authReady,
        pinLockEnabled,
        authError,
        signingIn,
        signInWithPin,
        retryAutoSession: bootstrapSession,
        lockOrLogout,
        changePin,
        updateDisplayNameLocally,
        clearError: () => setAuthError(null),
        forceExpireSession,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
