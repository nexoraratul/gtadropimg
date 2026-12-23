import { useState, type FormEvent } from 'react';
import { Lock, AlertCircle, ArrowRight } from 'lucide-react';
import { buildApiUrl, HAS_REMOTE_API } from '../lib/config';
import { verifyLocalPassword } from '../lib/localAuth';

interface AuthScreenProps {
  setupRequired: boolean;
  onAuthenticated: (token: string) => void;
}

export function AuthScreen({ setupRequired, onAuthenticated }: AuthScreenProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (HAS_REMOTE_API && setupRequired) {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Enter your admin password to continue.');
      return;
    }

    setSubmitting(true);
    try {
      if (!HAS_REMOTE_API) {
        const valid = await verifyLocalPassword(password);
        if (!valid) {
          setError('Incorrect admin password.');
          return;
        }
        setPassword('');
        onAuthenticated('local-unlocked');
        return;
      }

      const endpoint = buildApiUrl(setupRequired ? '/api/auth/setup' : '/api/auth/login');
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        token?: string;
        error?: string;
      };

      if (!response.ok || !payload.token) {
        setError(payload.error ?? `Authentication failed (HTTP ${response.status}).`);
        return;
      }

      setPassword('');
      setConfirmPassword('');
      onAuthenticated(payload.token);
    } catch (err) {
      if (err instanceof TypeError && /fetch/i.test(err.message)) {
        setError(
          'Could not reach the configured authentication server. If deploying on GitHub Pages, leave VITE_API_BASE_URL empty to use the built-in browser lock.'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Could not verify password.');
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center px-6 py-12 bg-slate-50">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-10 h-10 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {HAS_REMOTE_API && setupRequired ? 'Set Admin Password' : 'Admin Sign In'}
            </h1>
            <p className="text-sm text-slate-500">
              {HAS_REMOTE_API && setupRequired
                ? 'Create the initial password to unlock the post editor.'
                : 'Enter your password to unlock the post editor.'}
            </p>
          </div>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="space-y-4">
          <div>
            <label
              htmlFor="admin-password"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              {HAS_REMOTE_API && setupRequired ? 'New admin password' : 'Admin password'}
            </label>
            <input
              id="admin-password"
              type="password"
              autoComplete={HAS_REMOTE_API && setupRequired ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={HAS_REMOTE_API && setupRequired ? 'Minimum 8 characters' : 'Enter password'}
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
              required
            />
          </div>

          {HAS_REMOTE_API && setupRequired && (
            <div>
              <label
                htmlFor="admin-password-confirm"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Confirm password
              </label>
              <input
                id="admin-password-confirm"
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                required
              />
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-slate-900 disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <span>
              {submitting
                ? 'Verifying...'
                : HAS_REMOTE_API && setupRequired
                  ? 'Save Password & Enter'
                  : 'Unlock Panel'}
            </span>
            {!submitting && <ArrowRight className="w-4 h-4" aria-hidden="true" />}
          </button>
        </form>

        <p className="mt-6 text-xs text-slate-500 leading-relaxed">
          {HAS_REMOTE_API
            ? 'Credentials and upload tokens are verified exclusively on the server.'
            : 'In GitHub Pages static mode, this lock is stored as a salted PBKDF2 hash in this browser only.'}
        </p>
      </div>
    </div>
  );
}
