import React, { useState } from 'react';
import { ApiError, login } from '../lib/api';

interface LoginScreenProps {
  onLoginSuccess: (userId: 'user_a' | 'user_b') => void;
  sessionExpired?: boolean;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLoginSuccess,
  sessionExpired = false,
}) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(
    sessionExpired ? 'Your session expired. Please sign in again.' : null
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedUser = username.trim();
    if (!trimmedUser || !password) {
      setError('Enter both username and password.');
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      const session = await login(trimmedUser, password);
      onLoginSuccess(session.user_id);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError('Invalid username or password.');
        } else {
          setError(err.detail || 'Unable to sign in. Please try again.');
        }
      } else {
        setError('Unable to reach server. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center px-4 py-10">
      <div className="w-full max-w-[380px] rounded-[24px] bg-[var(--surface-1)] border border-[var(--separator)] p-6 sm:p-7 flex flex-col gap-6">
        <div className="flex flex-col gap-1.5">
          <div className="text-[24px] leading-[28px] font-semibold tracking-[-0.03em] text-[var(--text-primary)]">
            <span className="font-mono">100</span>pushups
          </div>
          <p className="text-[14px] leading-[20px] text-[var(--text-secondary)]">
            Sign in to access your training and nutrition telemetry.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[12px] bg-[var(--accent-red)]/12 border border-[var(--accent-red)]/30 px-3.5 py-2.5 text-[13px] leading-[18px] text-[var(--accent-red)]"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="rounded-[16px] bg-[var(--surface-2)]/60 border border-[var(--separator)] divide-y divide-[var(--separator)] overflow-hidden">
            <label htmlFor="login-username" className="block px-3.5 py-2.5">
              <span className="block text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--text-secondary)]">
                Username
              </span>
              <input
                id="login-username"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Enter username"
                disabled={submitting}
                className="mt-1 w-full min-h-[32px] bg-transparent text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
              />
            </label>

            <label htmlFor="login-password" className="block px-3.5 py-2.5">
              <span className="block text-[11px] font-medium uppercase tracking-[0.05em] text-[var(--text-secondary)]">
                Password
              </span>
              <input
                id="login-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                disabled={submitting}
                className="mt-1 w-full min-h-[32px] bg-transparent text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
              />
            </label>
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="pressable w-full min-h-[50px] px-5 rounded-[12px] bg-[var(--accent)] text-[var(--accent-on)] text-[16px] font-semibold inline-flex items-center justify-center cursor-pointer disabled:opacity-55 disabled:cursor-not-allowed"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>
      </div>
    </div>
  );
};
