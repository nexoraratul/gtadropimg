import { useEffect, useRef, useState, type FormEvent } from 'react';
import { X, KeyRound, Check, AlertCircle, Loader2, Info } from 'lucide-react';
import { buildApiUrl, HAS_REMOTE_API } from '../lib/config';
import { changeLocalPassword } from '../lib/localAuth';

interface ChangePasswordModalProps {
  open: boolean;
  authToken: string | null;
  hasExistingLocalPassword: boolean;
  onClose: () => void;
  onLocalPasswordSaved: () => void;
  onTokenRotated: (nextToken: string) => void;
  onUnauthorized: () => void;
}

const MIN_PASSWORD_LENGTH = 8;

export function ChangePasswordModal({
  open,
  authToken,
  hasExistingLocalPassword,
  onClose,
  onLocalPasswordSaved,
  onTokenRotated,
  onUnauthorized,
}: ChangePasswordModalProps) {
  const firstInputRef = useRef<HTMLInputElement | null>(null);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const requireCurrentPassword = HAS_REMOTE_API || hasExistingLocalPassword;

  useEffect(() => {
    if (!open) {
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setError(null);
      setSuccess(null);
      setSubmitting(false);
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    const focusTimer = window.setTimeout(() => firstInputRef.current?.focus(), 0);

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.clearTimeout(focusTimer);
    };
  }, [open, submitting, onClose]);

  if (!open) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (requireCurrentPassword && !currentPassword) {
      setError('Enter your current admin password.');
      return;
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setError(`New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`);
      return;
    }
    if (requireCurrentPassword && newPassword === currentPassword) {
      setError('New password must be different from your current password.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    setSubmitting(true);
    try {
      if (!HAS_REMOTE_API) {
        await changeLocalPassword(currentPassword, newPassword);
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        onLocalPasswordSaved();
        setSuccess(
          hasExistingLocalPassword
            ? 'Admin password updated successfully.'
            : 'Admin password saved. Use Lock Panel to test unlocking.'
        );
        return;
      }

      if (!authToken) {
        setError('Please sign in again before changing your password.');
        return;
      }

      const response = await fetch(buildApiUrl('/api/auth/change-password'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${authToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        code?: string;
        error?: string;
      };

      if (response.status === 401 && payload.code !== 'INVALID_CURRENT_PASSWORD') {
        onClose();
        onUnauthorized();
        return;
      }

      if (!response.ok) {
        setError(payload.error ?? 'Could not change admin password. Please try again.');
        return;
      }

      if (typeof payload.token === 'string' && payload.token.length > 0) {
        onTokenRotated(payload.token);
      }

      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Admin password updated successfully.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update admin password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="change-password-title"
        className="w-full max-w-md bg-white border border-slate-200 rounded-xl overflow-hidden"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <KeyRound className="w-4 h-4 text-slate-600 shrink-0" aria-hidden="true" />
            <h2
              id="change-password-title"
              className="text-base font-semibold text-slate-900 truncate"
            >
              {requireCurrentPassword ? 'Change Admin Password' : 'Set Admin Password'}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close dialog"
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors disabled:opacity-50"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="p-6 space-y-4">
          {!HAS_REMOTE_API && (
            <div className="flex items-start gap-2.5 px-3.5 py-2.5 text-slate-700 bg-slate-50 border border-slate-200 rounded-lg">
              <Info className="w-4 h-4 mt-0.5 shrink-0 text-slate-500" aria-hidden="true" />
              <p className="text-xs leading-relaxed">
                Stored as a salted PBKDF2 hash in this browser for local locking on GitHub Pages.
                Connect <code className="font-mono">VITE_API_BASE_URL</code> for server-side login.
              </p>
            </div>
          )}

          {requireCurrentPassword && (
            <div>
              <label
                htmlFor="current-admin-password"
                className="block text-sm font-medium text-slate-700 mb-1.5"
              >
                Current password
              </label>
              <input
                ref={firstInputRef}
                id="current-admin-password"
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
                required
              />
            </div>
          )}

          <div>
            <label
              htmlFor="new-admin-password"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              New password
            </label>
            <input
              ref={requireCurrentPassword ? undefined : firstInputRef}
              id="new-admin-password"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder={`Minimum ${MIN_PASSWORD_LENGTH} characters`}
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
              required
            />
          </div>

          <div>
            <label
              htmlFor="confirm-new-admin-password"
              className="block text-sm font-medium text-slate-700 mb-1.5"
            >
              Confirm new password
            </label>
            <input
              id="confirm-new-admin-password"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600 transition-colors"
              required
            />
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 px-3.5 py-2.5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div
              role="status"
              className="flex items-start gap-2.5 px-3.5 py-2.5 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg"
            >
              <Check className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <span>{success}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 rounded-lg hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-slate-900 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              {submitting && <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />}
              <span>
                {submitting
                  ? 'Saving...'
                  : requireCurrentPassword
                    ? 'Update Password'
                    : 'Save Password'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
