import { useState } from 'react';
import { Eye, EyeOff, KeyRound, ShieldCheck } from 'lucide-react';
import { COORDINATOR_EMAIL } from '../../types/dms';

interface LoginPageProps {
  onGoogleSignIn: () => Promise<void>;
  onPasswordSignIn: (usernameOrEmail: string, password: string) => Promise<void>;
  errorMessage?: string | null;
  errorCode?: string | null;
  busy?: boolean;
}

export function LoginPage({
  onGoogleSignIn,
  onPasswordSignIn,
  errorMessage,
  errorCode,
  busy,
}: LoginPageProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const [method, setMethod] = useState<'google' | 'password'>('google');
  const [username, setUsername] = useState('Coordinator');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void onPasswordSignIn(username.trim(), password);
  };

  const showPasswordSetupGuide =
    errorCode === 'auth/operation-not-allowed' ||
    errorCode === 'auth/invalid-credential' ||
    errorCode === 'auth/user-not-found' ||
    errorCode === 'auth/wrong-password';

  return (
    <div className="grid min-h-screen bg-[#F8F7F4] lg:grid-cols-2">
      {/* Left visual editorial panel */}
      <div className="relative hidden overflow-hidden bg-[#E9E1D3] lg:block">
        {!imgFailed ? (
          <img
            src="/src/assets/images/patisserie_login_hero_1797833971418.jpg"
            alt="First Love Patisserie mille crepe gift boxes prepared for delivery"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-[#F3EFE7] to-[#DFD5C5]" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#1F2421]/75 via-[#1F2421]/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 p-10 text-white">
          <p className="font-[family-name:var(--font-display)] text-3xl font-medium leading-tight tracking-tight">
            First Love Patisserie
          </p>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-white/85">
            Centralized dispatch monitoring, courier run links, and instant proof-of-delivery verification for Head Office operations.
          </p>
        </div>
      </div>

      {/* Right sign-in panel */}
      <div className="flex flex-col justify-between p-6 sm:p-10 lg:p-14">
        <div className="font-[family-name:var(--font-display)] text-xl font-semibold text-[#1F2421]">
          First Love <span className="font-normal text-[#767E7A]">· FL-DMS</span>
        </div>

        <div className="mx-auto w-full max-w-sm py-10">
          <h1 className="font-[family-name:var(--font-display)] text-3xl font-medium tracking-tight text-[#1F2421]">
            Head Office Sign In
          </h1>
          <p className="mt-2.5 text-sm leading-relaxed text-[#535B57]">
            Sign in to manage deliveries, assign courier runs, and inspect proof of delivery.
          </p>

          {/* Method Switch */}
          <div className="mt-6 grid grid-cols-2 gap-1 rounded-md border border-[#E6E3DC] bg-white p-1">
            <button
              type="button"
              onClick={() => setMethod('google')}
              className={`rounded px-3 py-2 text-xs font-medium transition-colors ${
                method === 'google'
                  ? 'bg-[#EAF2F1] text-[#245957]'
                  : 'text-[#535B57] hover:text-[#1F2421]'
              }`}
            >
              Google Account
            </button>
            <button
              type="button"
              onClick={() => setMethod('password')}
              className={`rounded px-3 py-2 text-xs font-medium transition-colors ${
                method === 'password'
                  ? 'bg-[#EAF2F1] text-[#245957]'
                  : 'text-[#535B57] hover:text-[#1F2421]'
              }`}
            >
              Username & Password
            </button>
          </div>

          {errorMessage && (
            <div className="mt-4 rounded-md border border-[#E6C5C5] bg-[#F9ECEC] px-4 py-3 text-xs leading-relaxed text-[#8C2D2D]">
              <p className="font-medium">{errorMessage}</p>
              {showPasswordSetupGuide && (
                <ol className="mt-2 list-decimal space-y-1 pl-4 text-[#6E2323]">
                  <li>
                    Open Firebase Console for <strong>firstlove-posweb</strong> → <strong>Authentication</strong> → <strong>Sign-in method</strong> and enable <strong>Email/Password</strong>.
                  </li>
                  <li>
                    Go to <strong>Users</strong> → <strong>Add user</strong> and add email{' '}
                    <code className="font-[family-name:var(--font-mono)]">{COORDINATOR_EMAIL}</code> with your chosen password.
                  </li>
                  <li>Return here and sign in with username <strong>Coordinator</strong>.</li>
                </ol>
              )}
            </div>
          )}

          {method === 'google' ? (
            <button
              type="button"
              onClick={() => void onGoogleSignIn()}
              disabled={busy}
              className="mt-5 flex w-full items-center justify-center gap-3 rounded-md bg-[#2F6F6D] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#245957] disabled:opacity-60"
            >
              <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.92 2.29-1.97 3v2.49h3.18c1.86-1.71 2.93-4.24 2.93-7.24 0-.69-.06-1.36-.23-1.17z"
                />
                <path
                  fill="currentColor"
                  fillOpacity="0.88"
                  d="M12.17 21.5c2.65 0 4.88-.88 6.51-2.38l-3.18-2.49c-.88.59-2 .94-3.33.94-2.56 0-4.73-1.73-5.51-4.05H3.38v2.57A9.79 9.79 0 0 0 12.17 21.5z"
                />
                <path
                  fill="currentColor"
                  fillOpacity="0.72"
                  d="M6.66 13.52a5.88 5.88 0 0 1 0-3.74V7.21H3.38a9.8 9.8 0 0 0 0 8.88l3.28-2.57z"
                />
                <path
                  fill="currentColor"
                  fillOpacity="0.92"
                  d="M12.17 5.73c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 2.81 14.82 1.8 12.17 1.8A9.79 9.79 0 0 0 3.38 7.21l3.28 2.57c.78-2.32 2.95-4.05 5.51-4.05z"
                />
              </svg>
              <span>{busy ? 'Signing in...' : 'Continue with Google'}</span>
            </button>
          ) : (
            <form onSubmit={handlePasswordSubmit} className="mt-5 space-y-3.5">
              <div>
                <label className="text-xs font-medium text-[#535B57]">Username or Email</label>
                <input
                  required
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Coordinator"
                  className="mt-1 w-full rounded-md border border-[#E6E3DC] bg-white px-3 py-2.5 text-sm text-[#1F2421] focus:border-[#2F6F6D] focus:outline-none focus:ring-2 focus:ring-[#2F6F6D]/15"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#535B57]">Password</label>
                <div className="relative mt-1">
                  <input
                    required
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="w-full rounded-md border border-[#E6E3DC] bg-white py-2.5 pl-3 pr-10 text-sm text-[#1F2421] focus:border-[#2F6F6D] focus:outline-none focus:ring-2 focus:ring-[#2F6F6D]/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#767E7A] hover:text-[#1F2421]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={busy || !username.trim() || !password}
                className="flex w-full items-center justify-center gap-2 rounded-md bg-[#2F6F6D] px-5 py-3 text-sm font-medium text-white transition-colors hover:bg-[#245957] disabled:opacity-60"
              >
                <KeyRound className="h-4 w-4" />
                <span>{busy ? 'Signing in...' : 'Sign In'}</span>
              </button>
              <p className="text-[11px] leading-relaxed text-[#767E7A]">
                Username <strong className="text-[#535B57]">Coordinator</strong> signs in via{' '}
                <code className="font-[family-name:var(--font-mono)]">{COORDINATOR_EMAIL}</code>.
              </p>
            </form>
          )}

          <div className="mt-6 rounded-md border border-[#E6E3DC] bg-[#F3EFE7]/60 p-4 text-xs leading-relaxed text-[#535B57]">
            <div className="flex items-center gap-2 font-medium text-[#1F2421]">
              <ShieldCheck className="h-4 w-4 text-[#2F6F6D]" aria-hidden="true" />
              <span>Are you a courier?</span>
            </div>
            <p className="mt-1.5">
              Couriers do not need an account. Open the unique delivery run link sent to you by Head Office directly on your mobile browser.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#767E7A]">
          <span>First Love Patisserie</span>
          <span>Isolated DMS Workspace · Asia/Jakarta (WIB)</span>
        </div>
      </div>
    </div>
  );
}
