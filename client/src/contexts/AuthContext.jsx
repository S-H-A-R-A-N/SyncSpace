import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  browserLocalPersistence,
  browserSessionPersistence,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
} from 'firebase/auth';
import {
  auth,
  firebaseConfigError,
  googleProvider,
  isFirebaseConfigured,
} from '../firebase/config';
import {
  ensureDefaultWorkspace,
  setUserOnlineStatus,
  upsertUserProfile,
} from '../services/firestoreService';
import { getFirebaseAuthErrorMessage } from '../utils/formatters';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userProfile, setUserProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return undefined;
    }

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setCurrentUser(user);
      if (user) {
        try {
          const profile = await upsertUserProfile(user);
          setUserProfile(profile);
          await ensureDefaultWorkspace(user);
        } catch (err) {
          console.warn('[SyncSpace] Profile sync warning:', err.message);
        }
      } else {
        setUserProfile(null);
      }
      setLoading(false);
    });

    const handleBeforeUnload = () => {
      if (auth.currentUser?.uid) {
        setUserOnlineStatus(auth.currentUser.uid, false);
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);

    return () => {
      unsubscribe();
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  const ensureConfigured = () => {
    if (!isFirebaseConfigured || !auth) {
      throw new Error(firebaseConfigError || 'Firebase is not configured.');
    }
  };

  const register = useCallback(async ({ fullName, email, password }) => {
    ensureConfigured();
    setAuthError(null);
    try {
      await setPersistence(auth, browserLocalPersistence);
      const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
      await updateProfile(cred.user, { displayName: fullName.trim() });
      const profile = await upsertUserProfile(cred.user, {
        displayName: fullName.trim(),
      });
      setUserProfile(profile);
      await ensureDefaultWorkspace({ ...cred.user, displayName: fullName.trim() });
      setCurrentUser({ ...cred.user, displayName: fullName.trim() });
      return cred.user;
    } catch (err) {
      const msg = getFirebaseAuthErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const login = useCallback(async ({ email, password, rememberMe = true }) => {
    ensureConfigured();
    setAuthError(null);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const profile = await upsertUserProfile(cred.user);
      setUserProfile(profile);
      return cred.user;
    } catch (err) {
      const msg = getFirebaseAuthErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const loginWithGoogle = useCallback(async (rememberMe = true) => {
    ensureConfigured();
    setAuthError(null);
    try {
      await setPersistence(
        auth,
        rememberMe ? browserLocalPersistence : browserSessionPersistence
      );
      const cred = await signInWithPopup(auth, googleProvider);
      const profile = await upsertUserProfile(cred.user);
      setUserProfile(profile);
      await ensureDefaultWorkspace(cred.user);
      return cred.user;
    } catch (err) {
      const msg = getFirebaseAuthErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const resetPassword = useCallback(async (email) => {
    ensureConfigured();
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (err) {
      const msg = getFirebaseAuthErrorMessage(err);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const logout = useCallback(async () => {
    ensureConfigured();
    if (auth.currentUser?.uid) {
      await setUserOnlineStatus(auth.currentUser.uid, false);
    }
    await signOut(auth);
    setCurrentUser(null);
    setUserProfile(null);
  }, []);

  const updateUserProfile = useCallback(async ({ displayName, photoURL }) => {
    ensureConfigured();
    if (!auth.currentUser) throw new Error('Not signed in');
    await updateProfile(auth.currentUser, {
      displayName: displayName ?? auth.currentUser.displayName,
      photoURL: photoURL ?? auth.currentUser.photoURL,
    });
    const updated = await upsertUserProfile(auth.currentUser, {
      displayName: displayName ?? auth.currentUser.displayName,
      photoURL: photoURL ?? auth.currentUser.photoURL,
    });
    setUserProfile(updated);
    setCurrentUser({ ...auth.currentUser });
    return updated;
  }, []);

  const getIdToken = useCallback(async (forceRefresh = false) => {
    if (!auth?.currentUser) return null;
    return auth.currentUser.getIdToken(forceRefresh);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        userProfile,
        loading,
        authError,
        isFirebaseConfigured,
        firebaseConfigError,
        register,
        login,
        loginWithGoogle,
        resetPassword,
        logout,
        updateUserProfile,
        getIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
