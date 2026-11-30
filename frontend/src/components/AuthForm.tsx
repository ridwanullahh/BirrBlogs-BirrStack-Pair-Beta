import { useState, type FormEvent } from 'react';
import { apiPost, setToken } from '@lib/api-fleet';

type Mode = 'login' | 'signup';

interface Props {
  mode: Mode;
  /** Static default; the ?redirect= query param wins at runtime (client-side). */
  redirectTo?: string;
}

export default function AuthForm({ mode, redirectTo = '/' }: Props) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const isSignup = mode === 'signup';

  async function handleSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});
    setLoading(true);

    const form = e.currentTarget;
    const data = new FormData(form);
    const payload: Record<string, string> = {};
    for (const [k, v] of data.entries()) payload[k] = String(v);

    // Client-side validation.
    const errors: Record<string, string> = {};
    if (!payload.email) errors.email = 'Email is required';
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(payload.email)) errors.email = 'Enter a valid email';
    if (!payload.password) errors.password = 'Password is required';
    else if (isSignup && payload.password.length < 8) errors.password = 'At least 8 characters';
    if (isSignup) {
      if (!payload.username) errors.username = 'Username is required';
      else if (!/^[a-z0-9_]{3,30}$/i.test(payload.username)) errors.username = '3-30 chars: letters, numbers, underscores';
      if (payload.password !== payload.confirmPassword) errors.confirmPassword = 'Passwords do not match';
    }

    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      setLoading(false);
      return;
    }

    try {
      const endpoint = isSignup ? '/api/auth/signup' : '/api/auth/login';
      const json: any = await apiPost(endpoint, payload, { auth: false });

      // Store the fleet JWT client-side (birrblogs_token) before redirecting.
      if (json?.token) setToken(json.token);
      else if (json?.error) {
        setError(String(json.error));
        setLoading(false);
        return;
      }

      // Success — redirect (?redirect= query param wins over the static default;
      // only allow same-site relative paths to avoid open-redirect abuse).
      const requested = new URLSearchParams(window.location.search).get('redirect') ?? '';
      const target = requested && requested.startsWith('/') && !requested.startsWith('//') ? requested : (redirectTo || '/');
      window.location.href = target;
    } catch (err: any) {
      setError(err?.message || 'Network error. Please check your connection and try again.');
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {error && (
        <div className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger" role="alert">
          {error}
        </div>
      )}

      {isSignup && (
        <div>
          <label htmlFor="username" className="block text-sm font-medium text-foreground mb-1.5">
            Username <span className="text-danger">*</span>
          </label>
          <input
            id="username"
            name="username"
            type="text"
            autoComplete="username"
            placeholder="yourname"
            className={`w-full h-11 px-4 rounded-xl border bg-surface text-foreground placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-ring ${fieldErrors.username ? 'border-danger' : 'border-border'}`}
          />
          {fieldErrors.username && <p className="mt-1.5 text-xs text-danger">{fieldErrors.username}</p>}
        </div>
      )}

      <div>
        <label htmlFor="email" className="block text-sm font-medium text-foreground mb-1.5">
          Email <span className="text-danger">*</span>
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          className={`w-full h-11 px-4 rounded-xl border bg-surface text-foreground placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-ring ${fieldErrors.email ? 'border-danger' : 'border-border'}`}
        />
        {fieldErrors.email && <p className="mt-1.5 text-xs text-danger">{fieldErrors.email}</p>}
      </div>

      <div>
        <label htmlFor="password" className="block text-sm font-medium text-foreground mb-1.5">
          Password <span className="text-danger">*</span>
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete={isSignup ? 'new-password' : 'current-password'}
          placeholder={isSignup ? 'At least 8 characters' : 'Your password'}
          className={`w-full h-11 px-4 rounded-xl border bg-surface text-foreground placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-ring ${fieldErrors.password ? 'border-danger' : 'border-border'}`}
        />
        {fieldErrors.password && <p className="mt-1.5 text-xs text-danger">{fieldErrors.password}</p>}
      </div>

      {isSignup && (
        <div>
          <label htmlFor="confirmPassword" className="block text-sm font-medium text-foreground mb-1.5">
            Confirm password <span className="text-danger">*</span>
          </label>
          <input
            id="confirmPassword"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            placeholder="Re-enter your password"
            className={`w-full h-11 px-4 rounded-xl border bg-surface text-foreground placeholder:text-muted/60 focus:outline-none focus:ring-2 focus:ring-ring ${fieldErrors.confirmPassword ? 'border-danger' : 'border-border'}`}
          />
          {fieldErrors.confirmPassword && <p className="mt-1.5 text-xs text-danger">{fieldErrors.confirmPassword}</p>}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full h-11 rounded-xl bg-primary text-primary-foreground font-semibold hover:bg-primary-strong transition-colors tap disabled:opacity-60 disabled:cursor-not-allowed flex items-center justify-center gap-2"
      >
        {loading && <span className="h-4 w-4 rounded-full border-2 border-current border-t-transparent animate-spin" aria-hidden="true" />}
        {isSignup ? 'Create account' : 'Log in'}
      </button>
    </form>
  );
}
