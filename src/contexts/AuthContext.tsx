import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  deleteUser,
  fetchSignInMethodsForEmail,
  linkWithCredential,
  OAuthProvider,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type AuthCredential,
  type AuthProvider as FirebaseAuthProvider,
  type User,
} from 'firebase/auth';
import {
  appleAuthProvider,
  auth,
  githubAuthProvider,
  googleAuthProvider,
} from '../lib/firebase';
import { getFreshIdToken } from '../utils/apiFetch';

export type SocialAuthProviderId = 'google' | 'apple' | 'github';

export interface PendingAccountLink {
  email: string;
  attemptedProviderId: SocialAuthProviderId;
  attemptedProviderLabel: string;
  existingMethods: string[];
}

function normalizeEmailAddress(email?: string | null): string {
  return (email ?? '').trim().toLowerCase();
}

function isAppleRelayEmail(email?: string | null): boolean {
  const norm = normalizeEmailAddress(email);
  return (
    norm.endsWith('@privaterelay.appleid.com') ||
    norm.endsWith('@privaterelay.icloud.com')
  );
}

interface AuthContextValue {
  user: User | null;
  authLoading: boolean;
  signingIn: boolean;
  authError: string | null;
  authNotice: string | null;
  pendingLink: PendingAccountLink | null;
  clearAuthError: () => void;
  clearAuthNotice: () => void;
  clearPendingLink: () => void;
  signInWithGoogle: () => Promise<boolean>;
  signInWithApple: () => Promise<boolean>;
  signInWithGithub: () => Promise<boolean>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (params: {
    email: string;
    password: string;
    displayName?: string;
  }) => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<boolean>;
  resendVerificationEmail: () => Promise<boolean>;
  signOutUser: () => Promise<void>;
  deleteCurrentAuthUser: () => Promise<void>;
  getIdToken: (forceRefresh?: boolean) => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapFirebaseAuthError(err: unknown, fallbackLabel = 'вход'): string {
  const code =
    err && typeof err === 'object' && 'code' in err
      ? String((err as { code: unknown }).code)
      : '';
  switch (code) {
    case 'auth/popup-closed-by-user':
      return 'Окно входа было закрыто до завершения авторизации. Попробуйте снова.';
    case 'auth/popup-blocked':
      return 'Браузер заблокировал всплывающее окно авторизации. Разрешите всплывающие окна для сайта и повторите вход.';
    case 'auth/cancelled-popup-request':
      return 'Запрос авторизации был отменён. Нажмите кнопку входа ещё раз.';
    case 'auth/network-request-failed':
      return 'Проблема с сетью при подключении к сервису авторизации. Проверьте интернет-соединение.';
    case 'auth/unauthorized-domain':
      return 'Текущий домен ещё не добавлен в разрешённые домены Firebase Authentication.';
    case 'auth/operation-not-allowed':
      return 'Этот способ входа ещё не активирован в Firebase Console (Authentication → Sign-in method).';
    case 'auth/account-exists-with-different-credential':
      return 'Аккаунт с этим email уже создан через другой способ входа. Войдите через исходный способ, чтобы безопасно связать профили.';
    case 'auth/invalid-email':
      return 'Введите корректный email-адрес.';
    case 'auth/user-disabled':
      return 'Этот аккаунт отключён администратором.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Неверный email или пароль. Проверьте данные или воспользуйтесь восстановлением пароля.';
    case 'auth/email-already-in-use':
      return 'Этот email уже зарегистрирован. Войдите в существующий аккаунт или сбросьте пароль.';
    case 'auth/weak-password':
      return 'Пароль слишком простой — укажите минимум 6 символов.';
    case 'auth/too-many-requests':
      return 'Слишком много попыток входа. Подождите пару минут и попробуйте снова.';
    default:
      return err instanceof Error && err.message
        ? err.message
        : `Не удалось выполнить ${fallbackLabel}. Попробуйте ещё раз.`;
  }
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(auth.currentUser);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [signingIn, setSigningIn] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<PendingAccountLink | null>(null);
  const pendingCredentialRef = useRef<AuthCredential | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const clearPendingLink = () => {
    pendingCredentialRef.current = null;
    setPendingLink(null);
  };

  /**
   * Security invariant for multi-provider account linking:
   * Never allow an untrusted or unverified external identity to take over or claim
   * privileges of an existing account via email matching:
   * 1. GitHub accounts may carry unverified emails, and GitHub sign-in cannot be used
   *    to auto-merge onto an existing account unless the target account is already signed
   *    in with a verified email AND GitHub itself is verified.
   * 2. Apple Private Relay addresses (@privaterelay.appleid.com / @privaterelay.icloud.com)
   *    are opaque per-Apple-ID forwarding aliases and MUST NEVER be auto-linked to
   *    another provider's account or elevated to staff/admin roles.
   * 3. Actual linkWithCredential() only executes AFTER the owner completes login on
   *    their primary verified provider (emailVerified === true and exact email match).
   */
  const tryCompletePendingLink = async (signedInUser: User | null): Promise<void> => {
    const cred = pendingCredentialRef.current;
    const linkMeta = pendingLink;
    if (!cred || !linkMeta || !signedInUser) return;

    const currentEmail = normalizeEmailAddress(signedInUser.email);
    const targetEmail = normalizeEmailAddress(linkMeta.email);

    try {
      if (!signedInUser.emailVerified) {
        setAuthError(
          'Связывание аккаунтов отклонено: сначала подтвердите email в основном аккаунте по ссылке из письма.'
        );
        return;
      }
      if (isAppleRelayEmail(currentEmail) || isAppleRelayEmail(targetEmail)) {
        setAuthError(
          'Связывание аккаунтов недоступно для анонимных Apple Private Relay адресов.'
        );
        return;
      }
      if (!currentEmail || currentEmail !== targetEmail) {
        setAuthError(
          'Email текущего входа не совпадает с конфликтующим провайдером — связывание отменено.'
        );
        return;
      }
      if (linkMeta.attemptedProviderId === 'github') {
        setAuthError(
          'Связывание с GitHub отключено в целях защиты прав доступа. Используйте исходный подтверждённый способ входа.'
        );
        return;
      }

      await linkWithCredential(signedInUser, cred);
      setAuthNotice(
        `Способ входа (${linkMeta.attemptedProviderLabel}) безопасно привязан к вашему подтверждённому аккаунту.`
      );
    } catch (linkErr) {
      setAuthError(mapFirebaseAuthError(linkErr, 'привязку способа входа'));
    } finally {
      pendingCredentialRef.current = null;
      setPendingLink(null);
    }
  };

  const signInWithPopupProvider = async (
    providerId: SocialAuthProviderId,
    provider: FirebaseAuthProvider,
    label: string
  ): Promise<boolean> => {
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const credResult = await signInWithPopup(auth, provider);
      await tryCompletePendingLink(credResult.user);
      return true;
    } catch (err) {
      const code =
        err && typeof err === 'object' && 'code' in err
          ? String((err as { code: unknown }).code)
          : '';
      if (code === 'auth/account-exists-with-different-credential') {
        const customEmail =
          err &&
          typeof err === 'object' &&
          'customData' in err &&
          err.customData &&
          typeof (err.customData as { email?: unknown }).email === 'string'
            ? (err.customData as { email: string }).email
            : '';
        const oauthCred = OAuthProvider.credentialFromError(err as never);

        // Block automatic linking for GitHub (potentially unverified email) and Apple Private Relay addresses.
        if (providerId === 'github' || isAppleRelayEmail(customEmail)) {
          clearPendingLink();
          setAuthError(
            providerId === 'github'
              ? 'Вход через GitHub заблокирован для автоматического связывания, чтобы исключить получение чужих прав через неподтверждённый email. Войдите исходным подтверждённым способом (Google или Email).'
              : 'Аккаунты с анонимным Apple Relay-адресом нельзя автоматически связывать с существующим аккаунтом. Войдите исходным способом.'
          );
          return false;
        }

        if (customEmail && oauthCred) {
          const methods = await fetchSignInMethodsForEmail(auth, customEmail).catch(
            () => [] as string[]
          );
          pendingCredentialRef.current = oauthCred;
          setPendingLink({
            email: customEmail,
            attemptedProviderId: providerId,
            attemptedProviderLabel: label,
            existingMethods: methods,
          });
        }
      }
      setAuthError(mapFirebaseAuthError(err, label));
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const signInWithGoogle = () =>
    signInWithPopupProvider('google', googleAuthProvider, 'Google');
  const signInWithApple = () =>
    signInWithPopupProvider('apple', appleAuthProvider, 'Apple');
  const signInWithGithub = () =>
    signInWithPopupProvider('github', githubAuthProvider, 'GitHub');

  const signInWithEmail = async (email: string, password: string): Promise<boolean> => {
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setAuthError('Введите email и пароль.');
      return false;
    }
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const credResult = await signInWithEmailAndPassword(auth, cleanEmail, password);
      await tryCompletePendingLink(credResult.user);
      return true;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, 'вход по email'));
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const signUpWithEmail = async (params: {
    email: string;
    password: string;
    displayName?: string;
  }): Promise<boolean> => {
    const cleanEmail = params.email.trim();
    const cleanName = params.displayName?.trim() || '';
    if (!cleanEmail || !params.password) {
      setAuthError('Заполните email и пароль.');
      return false;
    }
    if (params.password.length < 6) {
      setAuthError('Пароль должен содержать минимум 6 символов.');
      return false;
    }
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      const cred = await createUserWithEmailAndPassword(auth, cleanEmail, params.password);
      if (cleanName) {
        await updateProfile(cred.user, { displayName: cleanName }).catch(() => undefined);
      }
      try {
        await sendEmailVerification(cred.user);
        setAuthNotice(
          `Аккаунт создан! Письмо для подтверждения отправлено на ${cleanEmail}. Перейдите по ссылке из письма, чтобы подтвердить адрес.`
        );
      } catch {
        setAuthNotice(
          'Аккаунт создан, но не удалось сразу отправить письмо подтверждения. Вы можете повторить отправку в шапке платформы.'
        );
      }
      return true;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, 'регистрацию по email'));
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const resendVerificationEmail = async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setAuthNotice(
        `Письмо для подтверждения отправлено повторно на ${auth.currentUser.email || 'ваш email'}.`
      );
      return true;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, 'повторную отправку письма подтверждения'));
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const sendPasswordReset = async (email: string): Promise<boolean> => {
    const cleanEmail = email.trim();
    if (!cleanEmail) {
      setAuthError('Введите ваш email, чтобы получить ссылку для сброса пароля.');
      return false;
    }
    setSigningIn(true);
    setAuthError(null);
    setAuthNotice(null);
    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setAuthNotice(`Письмо для сброса пароля отправлено на ${cleanEmail}. Проверьте «Входящие» и «Спам».`);
      return true;
    } catch (err) {
      setAuthError(mapFirebaseAuthError(err, 'сброс пароля'));
      return false;
    } finally {
      setSigningIn(false);
    }
  };

  const signOutUser = async (): Promise<void> => {
    setAuthError(null);
    setAuthNotice(null);
    clearPendingLink();
    await signOut(auth);
  };

  const deleteCurrentAuthUser = async (): Promise<void> => {
    setAuthError(null);
    setAuthNotice(null);
    clearPendingLink();
    if (auth.currentUser) {
      await deleteUser(auth.currentUser);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        authLoading,
        signingIn,
        authError,
        authNotice,
        pendingLink,
        clearAuthError: () => setAuthError(null),
        clearAuthNotice: () => setAuthNotice(null),
        clearPendingLink,
        signInWithGoogle,
        signInWithApple,
        signInWithGithub,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        signOutUser,
        deleteCurrentAuthUser,
        getIdToken: getFreshIdToken,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}
