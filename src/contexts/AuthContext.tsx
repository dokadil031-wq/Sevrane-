import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Address, CurrencyCode, UserProfile } from '../types/commerce';

const BOOTSTRAP_SUPER_ADMIN_EMAIL = 'dokadil031@gmail.com';

interface AuthContextValue {
  authReady: boolean;
  user: User | null;
  profile: UserProfile | null;
  isAdmin: boolean;
  emailVerified: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (params: {
    email: string;
    password: string;
    displayName: string;
    preferredCurrency: CurrencyCode;
    preferredCountry: string;
  }) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<void>;
  confirmPasswordResetCode: (oobCode: string, newPassword: string) => Promise<void>;
  logout: () => Promise<void>;
  updateCustomerProfile: (updates: {
    displayName?: string;
    phone?: string;
    preferredCurrency?: CurrencyCode;
    preferredCountry?: string;
    defaultAddress?: Address;
  }) => Promise<void>;
  requestAccountDeletion: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);

  const loadUserContext = useCallback(async (firebaseUser: User | null) => {
    if (!firebaseUser) {
      setProfile(null);
      setIsAdmin(false);
      return;
    }

    const emailMatchesBootstrap =
      firebaseUser.emailVerified &&
      (firebaseUser.email || '').toLowerCase() === BOOTSTRAP_SUPER_ADMIN_EMAIL;

    let adminDocExists = false;
    if (firebaseUser.emailVerified) {
      try {
        const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
        adminDocExists = adminSnap.exists();
      } catch {
        adminDocExists = false;
      }
    }

    setIsAdmin(emailMatchesBootstrap || adminDocExists);

    const userPath = `users/${firebaseUser.uid}`;
    try {
      const snap = await getDoc(doc(db, 'users', firebaseUser.uid));
      if (snap.exists()) {
        setProfile(snap.data() as UserProfile);
      } else {
        const newProfile: Omit<UserProfile, 'createdAt' | 'updatedAt'> & {
          createdAt: unknown;
          updatedAt: unknown;
        } = {
          uid: firebaseUser.uid,
          email: firebaseUser.email || '',
          displayName: firebaseUser.displayName || 'SEVRANE Client',
          preferredCurrency: 'INR',
          preferredCountry: 'IN',
          deletionRequested: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'users', firebaseUser.uid), newProfile);
        const createdSnap = await getDoc(doc(db, 'users', firebaseUser.uid));
        if (createdSnap.exists()) {
          setProfile(createdSnap.data() as UserProfile);
        }
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, userPath);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      try {
        await loadUserContext(firebaseUser);
      } catch (err) {
        console.error('Auth context sync error:', err);
      } finally {
        setAuthReady(true);
      }
    });
    return unsubscribe;
  }, [loadUserContext]);

  const signInWithGoogle = async () => {
    const provider = new GoogleAuthProvider();
    await signInWithPopup(auth, provider);
  };

  const signInWithEmail = async (email: string, password: string) => {
    await signInWithEmailAndPassword(auth, email.trim(), password);
  };

  const registerWithEmail = async (params: {
    email: string;
    password: string;
    displayName: string;
    preferredCurrency: CurrencyCode;
    preferredCountry: string;
  }) => {
    const cred = await createUserWithEmailAndPassword(auth, params.email.trim(), params.password);
    await updateProfile(cred.user, { displayName: params.displayName.trim() });
    await sendEmailVerification(cred.user);

    const userPath = `users/${cred.user.uid}`;
    try {
      await setDoc(doc(db, 'users', cred.user.uid), {
        uid: cred.user.uid,
        email: cred.user.email || params.email.trim(),
        displayName: params.displayName.trim(),
        preferredCurrency: params.preferredCurrency,
        preferredCountry: params.preferredCountry,
        deletionRequested: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, userPath);
    }
  };

  const resendVerificationEmail = async () => {
    if (!auth.currentUser) return;
    await sendEmailVerification(auth.currentUser);
  };

  const requestPasswordReset = async (email: string) => {
    await sendPasswordResetEmail(auth, email.trim());
  };

  const confirmPasswordResetCode = async (oobCode: string, newPassword: string) => {
    await confirmPasswordReset(auth, oobCode.trim(), newPassword);
  };

  const logout = async () => {
    await signOut(auth);
  };

  const updateCustomerProfile = async (updates: {
    displayName?: string;
    phone?: string;
    preferredCurrency?: CurrencyCode;
    preferredCountry?: string;
    defaultAddress?: Address;
  }) => {
    if (!auth.currentUser || !profile) return;
    const userPath = `users/${auth.currentUser.uid}`;
    try {
      await updateDoc(doc(db, 'users', auth.currentUser.uid), {
        ...profile,
        ...updates,
        uid: profile.uid,
        email: profile.email,
        createdAt: profile.createdAt,
        updatedAt: serverTimestamp(),
      });
      await loadUserContext(auth.currentUser);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  };

  const requestAccountDeletion = async () => {
    if (!auth.currentUser || !profile) return;
    const userPath = `users/${auth.currentUser.uid}`;
    try {
      await updateDoc(doc(db, 'users', auth.currentUser.uid), {
        ...profile,
        deletionRequested: true,
        deletionRequestedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await loadUserContext(auth.currentUser);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, userPath);
    }
  };

  const refreshProfile = async () => {
    if (auth.currentUser) {
      await auth.currentUser.reload();
      setUser(auth.currentUser);
      await loadUserContext(auth.currentUser);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        authReady,
        user,
        profile,
        isAdmin,
        emailVerified: Boolean(user?.emailVerified),
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        resendVerificationEmail,
        requestPasswordReset,
        confirmPasswordResetCode,
        logout,
        updateCustomerProfile,
        requestAccountDeletion,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
