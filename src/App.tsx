import { useEffect, useState, type FormEvent } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { Eye, EyeOff } from 'lucide-react';
import { api, ApiError, setToken } from './api';
import { auth } from './firebase';
import {
  signInWithGoogle,
  signOutFirebase,
  syncFirebaseUserProfile,
} from './cloudStore';
import Shop from './components/Shop';
import campus from './assets/campus.jpg';
import type { User } from './types';

type AuthView = 'login' | 'register' | 'forgot' | 'reset' | 'verify';

function parseAuthLink(): { kind: 'verify' | 'reset' | ''; token: string } {
  // Prefer query params (?reset=... / ?verify=...) for reliable mobile email handling
  const params = new URLSearchParams(location.search);
  const qReset = params.get('reset');
  if (qReset) return { kind: 'reset', token: qReset.trim() };
  const qVerify = params.get('verify');
  if (qVerify) return { kind: 'verify', token: qVerify.trim() };

  // Fallback to hash fragments (#reset=... / #verify=...)
  const rawHash = location.hash.startsWith('#') ? location.hash.slice(1) : '';
  const eqIdx = rawHash.indexOf('=');
  if (eqIdx !== -1) {
    const kind = rawHash.slice(0, eqIdx).trim().toLowerCase();
    const token = decodeURIComponent(rawHash.slice(eqIdx + 1)).trim();
    if ((kind === 'reset' || kind === 'verify') && token) {
      return { kind, token };
    }
  }
  return { kind: '', token: '' };
}

let bootStarted = false;

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [view, setView] = useState<AuthView>('login');
  const [linkToken, setLinkToken] = useState<string>('');
  const [challengeToken, setChallengeToken] = useState<string>('');
  const [pendingEmail, setPendingEmail] = useState<string>('');
  const [msg, setMsg] = useState('');
  const [msgTone, setMsgTone] = useState<'info' | 'error' | 'success'>('info');
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);
  const [showPass, setShowPass] = useState(false);
  const [needsVerifyEmail, setNeedsVerifyEmail] = useState<string>('');

  const showMessage = (text: string, tone: 'info' | 'error' | 'success' = 'info') => {
    setMsg(text);
    setMsgTone(tone);
  };

  const applyParsedLink = async (parsed: { kind: 'verify' | 'reset' | ''; token: string }) => {
    if (!parsed.kind || !parsed.token) return false;
    history.replaceState(null, '', '/');
    if (parsed.kind === 'reset') {
      setLinkToken(parsed.token);
      setView('reset');
      showMessage('Enter your new password below.', 'info');
      return true;
    }
    if (parsed.kind === 'verify') {
      setBusy(true);
      try {
        const d = await api<{ message?: string; accessToken?: string; user?: User }>(
          '/auth/verify',
          'POST',
          { token: parsed.token }
        );
        if (d.accessToken && d.user) {
          setToken(d.accessToken);
          setUser(d.user);
          showMessage('');
        } else {
          setView('login');
          showMessage(d.message || 'Email verified. Log in.', 'success');
        }
      } catch (e) {
        setView('verify');
        showMessage(e instanceof Error ? e.message : 'Verification link expired. Request a new 6-digit code.', 'error');
      } finally {
        setBusy(false);
      }
      return true;
    }
    return false;
  };

  useEffect(() => {
    let checkedLegacy = false;
    const unsubAuth = onAuthStateChanged(auth, fbUser => {
      if (fbUser && fbUser.email && fbUser.emailVerified) {
        checkedLegacy = true;
        // Clear any leftover local-only session so Google cloud sync always wins
        api('/auth/logout', 'POST').catch(() => {});
        syncFirebaseUserProfile(fbUser)
          .then(cloudUser => {
            setUser(cloudUser);
          })
          .catch(err => {
            showMessage(parseGoogleError(err), 'error');
          });
        return;
      }

      if (!bootStarted) {
        bootStarted = true;
        const parsed = parseAuthLink();
        if (parsed.kind) {
          void applyParsedLink(parsed);
          return;
        }
      }

      // Restore previous session after Firebase confirms no Google user is active.
      if (!checkedLegacy) {
        checkedLegacy = true;
        api<{ accessToken: string; user?: User }>('/auth/refresh', 'POST')
          .then(async d => {
            if (!auth.currentUser) {
              setToken(d.accessToken);
              setUser(d.user || (await api<User>('/me')));
            }
          })
          .catch(() => {});
      }
    });

    const onHashChange = () => {
      const parsed = parseAuthLink();
      if (parsed.kind) void applyParsedLink(parsed);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => {
      unsubAuth();
      window.removeEventListener('hashchange', onHashChange);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function parseGoogleError(err: unknown): string {
    const code = (err as { code?: string })?.code || '';
    const msgText = err instanceof Error ? err.message : String(err || 'Google sign-in failed. Please try again.');
    const combined = `${code} ${msgText}`;

    if (combined.includes('popup-closed-by-user')) {
      return 'Sign-in window was closed. Please click "Continue with Google" again.';
    }
    if (combined.includes('popup-blocked')) {
      return 'Your browser blocked the Google sign-in popup. Please allow popups and try again.';
    }
    if (combined.includes('unauthorized-domain')) {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Domain "${host}" is not added under Firebase Authentication → Settings → Authorized domains.`;
    }
    if (combined.includes('operation-not-allowed')) {
      return 'Please enable the Google sign-in provider in Firebase Console → Authentication → Sign-in method.';
    }
    if (combined.includes('operation-not-supported-in-this-environment') || combined.includes('web-storage-unsupported')) {
      return 'Google sign-in popups are not supported in this browser or in-app view. Please open in Chrome or Safari and try again.';
    }
    if (combined.includes('network-request-failed')) {
      return 'Network error. Please check your internet connection and try again.';
    }
    if (combined.includes('too-many-requests')) {
      return 'Too many attempts. Please wait a few minutes and try again.';
    }
    if (combined.includes('account-exists-with-different-credential')) {
      return 'This email is already registered with a different sign-in method. Please sign in using that method.';
    }
    if (combined.includes('internal-error')) {
      return 'Temporary Firebase error during Google Sign-In. Please refresh the page and try again in Chrome.';
    }
    if (combined.includes('Missing or insufficient permissions') || combined.includes('permission-denied')) {
      return 'Firebase permission error. Please refresh the page and sign in with Google again.';
    }
    try {
      const parsed = JSON.parse(msgText) as { error?: string };
      if (parsed?.error) return parsed.error;
    } catch {
      // Plain text message
    }
    return msgText || 'Google sign-in failed. Please try again.';
  }

  async function handleGoogleLogin() {
    setGoogleBusy(true);
    setMsg('');
    try {
      const cloudUser = await signInWithGoogle();
      setUser(cloudUser);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const raw = err instanceof Error ? err.message : '';
      if (code === 'auth/cancelled-popup-request' || raw.includes('cancelled-popup-request')) {
        return;
      }
      showMessage(parseGoogleError(err), 'error');
    } finally {
      setGoogleBusy(false);
    }
  }

  const switchView = (next: AuthView, emailOverride?: string) => {
    setView(next);
    setMsg('');
    setNeedsVerifyEmail('');
    setShowPass(false);
    if (next !== 'reset') setLinkToken('');
    if (emailOverride !== undefined) setPendingEmail(emailOverride);
  };

  async function resendCode(kind: 'verify' | 'reset', emailValue: string) {
    const email = emailValue.trim();
    if (!email) {
      showMessage('Enter your email address first.', 'error');
      return;
    }
    setBusy(true);
    try {
      const endpoint = kind === 'verify' ? '/auth/resend-verification' : '/auth/forgot';
      const d = await api<{ message?: string; challenge?: string }>(endpoint, 'POST', { email });
      setPendingEmail(email);
      if (d.challenge) setChallengeToken(d.challenge);
      showMessage(d.message || 'A fresh 6-digit code has been sent to your email.', 'success');
    } catch (e) {
      showMessage(e instanceof Error ? e.message : 'Could not resend code.', 'error');
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setNeedsVerifyEmail('');

    const formData = new FormData(e.currentTarget);
    const body: Record<string, string> = {};
    for (const [k, v] of formData.entries()) {
      body[k] = String(v).trim();
    }

    try {
      if (view === 'login') {
        const d = await api<{ accessToken?: string; user?: User }>('/auth/login', 'POST', body);
        if (d.accessToken) {
          setToken(d.accessToken);
          setUser(d.user || (await api<User>('/me')));
          setMsg('');
        }
        return;
      }

      if (view === 'register') {
        if (body.password !== body.confirmPassword) {
          showMessage('Passwords do not match.', 'error');
          return;
        }
        const d = await api<{ message?: string; needsVerification?: boolean; email?: string; challenge?: string }>(
          '/auth/register',
          'POST',
          body
        );
        const email = d.email || body.email || '';
        setPendingEmail(email);
        if (d.challenge) setChallengeToken(d.challenge);
        if (d.needsVerification) {
          setView('verify');
          showMessage(d.message || 'Enter the 6-digit code sent to your email.', 'success');
        } else {
          setView('login');
          showMessage(d.message || 'Account created! You can now log in.', 'success');
        }
        return;
      }

      if (view === 'forgot') {
        const d = await api<{ message?: string; email?: string; challenge?: string }>('/auth/forgot', 'POST', body);
        const email = d.email || body.email || '';
        setPendingEmail(email);
        if (d.challenge) setChallengeToken(d.challenge);
        setLinkToken('');
        setView('reset');
        showMessage(
          d.message || 'Check your email for the 6-digit reset code and enter it below.',
          'success'
        );
        return;
      }

      if (view === 'verify') {
        const d = await api<{ message?: string; accessToken?: string; user?: User }>(
          '/auth/verify',
          'POST',
          { email: body.email || pendingEmail, otp: body.otp, challenge: challengeToken || undefined }
        );
        setChallengeToken('');
        if (d.accessToken && d.user) {
          setToken(d.accessToken);
          setUser(d.user);
          setMsg('');
        } else {
          setView('login');
          showMessage(d.message || 'Email verified! Please log in.', 'success');
        }
        return;
      }

      if (view === 'reset') {
        if (body.password !== body.confirmPassword) {
          showMessage('Passwords do not match.', 'error');
          return;
        }
        const payload = linkToken
          ? { token: linkToken, password: body.password }
          : {
              email: body.email || pendingEmail,
              otp: body.otp,
              password: body.password,
              challenge: challengeToken || undefined,
            };
        const d = await api<{ message?: string; email?: string }>('/auth/reset', 'POST', payload);
        if (d.email) setPendingEmail(d.email);
        setChallengeToken('');
        setLinkToken('');
        setView('login');
        showMessage(d.message || 'Password changed! Log in with your new password.', 'success');
      }
    } catch (err) {
      if (err instanceof ApiError && err.code === 'EMAIL_NOT_VERIFIED' && err.email) {
        setNeedsVerifyEmail(err.email);
        setPendingEmail(err.email);
      }
      showMessage(err instanceof Error ? err.message : 'Something went wrong', 'error');
    } finally {
      setBusy(false);
    }
  }

  if (user) {
    return (
      <Shop
        user={user}
        onUserChange={setUser}
        logout={async () => {
          try {
            await signOutFirebase();
          } catch {
            // Clear session regardless
          }
          try {
            await api('/auth/logout', 'POST');
          } catch {
            // Clear local session regardless
          }
          setToken(null);
          setUser(null);
          setView('login');
          setMsg('');
        }}
      />
    );
  }

  const titleMap: Record<AuthView, string> = {
    login: 'Sign in',
    register: 'Create new account',
    forgot: 'Reset password',
    reset: linkToken ? 'Set new password' : 'Enter reset code',
    verify: 'Verify your email',
  };

  const submitLabel: Record<AuthView, string> = {
    login: 'Log in',
    register: 'Create account',
    forgot: 'Send reset code',
    reset: 'Set new password',
    verify: 'Verify & continue',
  };

  const msgColor =
    msgTone === 'error'
      ? 'bg-red-50/90 text-red-800 border border-red-200'
      : msgTone === 'success'
        ? 'bg-green-50/90 text-green-800 border border-green-200'
        : 'bg-white/85 text-[#6e1f35] border border-white';

  const renderPasswordInput = (name: string, placeholder: string, autoComplete: string) => (
    <div className="relative">
      <input
        name={name}
        placeholder={placeholder}
        aria-label={placeholder}
        required
        minLength={8}
        autoComplete={autoComplete}
        type={showPass ? 'text' : 'password'}
        className="pr-11"
      />
      <button
        type="button"
        onClick={() => setShowPass(s => !s)}
        aria-label={showPass ? 'Hide password' : 'Show password'}
        className="absolute right-1 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center !bg-transparent !p-0 !text-[#6e1f35] hover:!text-[#561729]"
      >
        {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );

  return (
    <main className="relative grid min-h-dvh place-items-center px-4 py-8 sm:p-6">
      <img
        src={campus}
        alt="Campus buildings and lawn"
        className="fixed inset-0 h-full w-full object-cover"
      />
      <div className="fixed inset-0 bg-gradient-to-br from-rose-300/60 via-pink-200/30 to-purple-400/60" />
      <div className="relative w-full max-w-[400px] text-center text-black">
        <h1 className="font-serif text-4xl font-bold tracking-tight sm:text-5xl">Campus Cart</h1>
        <p className="mb-5 mt-1.5 text-sm font-semibold sm:text-base">For students of every university</p>
        <div className="glass rounded-3xl border border-white/60 bg-white/65 p-5 text-left text-slate-800 shadow-2xl backdrop-blur-xl sm:p-7">
          <h2 className="mb-4 text-xl font-bold text-indigo-950 sm:text-2xl">{titleMap[view]}</h2>

          {msg && (
            <p
              role="status"
              className={`mb-3 break-words overflow-hidden rounded-xl px-3 py-2 text-sm font-medium ${msgColor}`}
            >
              {msg}
            </p>
          )}

          {needsVerifyEmail && view === 'login' && (
            <button
              type="button"
              onClick={() => {
                setView('verify');
                setMsg('Enter the 6-digit code from your email or tap Resend code.');
                setMsgTone('info');
              }}
              className="mb-3 w-full !border !border-[#6e1f35] !bg-white/90 text-sm !text-[#6e1f35] hover:!bg-white"
            >
              Verify with 6-digit code
            </button>
          )}

          {(view === 'login' || view === 'register') && (
            <>
              <button
                type="button"
                disabled={googleBusy || busy}
                onClick={() => void handleGoogleLogin()}
                className="mb-3 flex min-h-[46px] w-full items-center justify-center gap-2.5 !border !border-[#eadcd8] !bg-white text-sm font-semibold !text-[#2b2628] shadow-sm hover:!bg-[#fdf5f2]"
              >
                <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.49 12.27c0-.85-.08-1.67-.22-2.46H12v4.65h6.45a5.52 5.52 0 0 1-2.39 3.62v3h3.87c2.26-2.08 3.56-5.15 3.56-8.81Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.11A12 12 0 0 0 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.29a7.2 7.2 0 0 1 0-4.58V6.6H1.28a12 12 0 0 0 0 10.8l4-3.11Z" />
                  <path fill="#EA4335" d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.6l4 3.11c.95-2.84 3.6-4.95 6.72-4.95Z" />
                </svg>
                {googleBusy ? 'Signing in...' : 'Continue with Google'}
              </button>
              <div className="mb-3 flex items-center gap-2 text-xs font-medium text-[#6b5c60]">
                <span className="h-px flex-1 bg-[#d8c7c2]" />
                <span>or with email</span>
                <span className="h-px flex-1 bg-[#d8c7c2]" />
              </div>
            </>
          )}

          <form key={view + (linkToken ? '-link' : '')} onSubmit={submit} className="grid gap-3">
            {view === 'register' && (
              <input name="fullName" placeholder="Full name" aria-label="Full name" required autoComplete="name" />
            )}

            {(view === 'login' || view === 'register' || view === 'forgot' || view === 'verify' || (view === 'reset' && !linkToken)) && (
              <input
                name="email"
                type="email"
                inputMode="email"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="email"
                defaultValue={pendingEmail}
                onChange={e => setPendingEmail(e.target.value)}
                placeholder="Email"
                aria-label="Email"
                required
              />
            )}

            {(view === 'verify' || (view === 'reset' && !linkToken)) && (
              <input
                name="otp"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="6-digit code from email"
                aria-label="6-digit code from email"
                required
                className="text-center font-mono text-lg font-bold tracking-[0.25em]"
              />
            )}

            {view === 'login' && renderPasswordInput('password', 'Password', 'current-password')}
            {view === 'register' && (
              <>
                {renderPasswordInput('password', 'Password (8+ characters)', 'new-password')}
                <input
                  name="confirmPassword"
                  type={showPass ? 'text' : 'password'}
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Confirm password"
                  aria-label="Confirm password"
                  required
                />
                <input name="college" placeholder="College name" aria-label="College name" required />
                <input
                  name="phone"
                  type="tel"
                  inputMode="numeric"
                  placeholder="Phone (optional)"
                  aria-label="Phone (optional)"
                />
              </>
            )}

            {view === 'reset' && (
              <>
                {renderPasswordInput('password', 'New password (8+ characters)', 'new-password')}
                <input
                  name="confirmPassword"
                  type={showPass ? 'text' : 'password'}
                  minLength={8}
                  autoComplete="new-password"
                  placeholder="Confirm new password"
                  aria-label="Confirm new password"
                  required
                />
              </>
            )}

            <button type="submit" disabled={busy}>
              {busy ? 'Please wait...' : submitLabel[view]}
            </button>
          </form>

          {(view === 'verify' || (view === 'reset' && !linkToken)) && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void resendCode(view === 'verify' ? 'verify' : 'reset', pendingEmail)}
              className="mt-2 w-full !border !border-[#6e1f35]/30 !bg-white/75 text-sm !text-[#6e1f35] hover:!bg-white"
            >
              Resend 6-digit code
            </button>
          )}

          <div className="mt-4 flex flex-wrap gap-2">
            {view !== 'login' && (
              <button type="button" className="min-h-[40px] flex-1 whitespace-nowrap" onClick={() => switchView('login')}>
                Log in
              </button>
            )}
            {view !== 'register' && (
              <button type="button" className="min-h-[40px] flex-1 whitespace-nowrap" onClick={() => switchView('register')}>
                Create account
              </button>
            )}
            {view !== 'forgot' && (
              <button type="button" className="min-h-[40px] flex-1 whitespace-nowrap" onClick={() => switchView('forgot')}>
                Forgot password
              </button>
            )}
          </div>
        </div>
        <div className="mt-6 flex flex-col items-center text-center">
          <p className="text-[11px] font-bold uppercase tracking-[0.26em] text-[#1f0d13]">
            Designed &amp; Built by
          </p>
          <p className="mt-0.5 font-serif text-2xl font-bold italic tracking-wide text-[#4a0e20]">
            Naaz Parween
          </p>
          <span className="mt-1.5 h-[1.5px] w-14 bg-[#4a0e20]" />
        </div>
      </div>
    </main>
  );
}
