import { useEffect, useState, type FormEvent } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { api, ApiError, setToken } from './api';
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
    if (!bootStarted) {
      bootStarted = true;
      const parsed = parseAuthLink();
      if (parsed.kind) {
        void applyParsedLink(parsed);
      } else {
        api<{ accessToken: string; user?: User }>('/auth/refresh', 'POST')
          .then(async d => {
            setToken(d.accessToken);
            setUser(d.user || (await api<User>('/me')));
          })
          .catch(() => {});
      }
    }

    const onHashChange = () => {
      const parsed = parseAuthLink();
      if (parsed.kind) void applyParsedLink(parsed);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
        logout={async () => {
          try {
            await api('/auth/logout', 'POST');
          } catch {
            // Clear local session regardless
          }
          setToken(null);
          setUser(null);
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
        <p className="mt-4 text-sm font-semibold">Made by Naaz Parweeen</p>
      </div>
    </main>
  );
}
