import { useEffect, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import AuthShell from './AuthShell';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../utils/format';

export default function Register() {
  const { register, demoLogin, isAuthenticated, initialising } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  useEffect(() => {
    if (!initialising && isAuthenticated) navigate('/', { replace: true });
  }, [initialising, isAuthenticated, navigate]);

  if (!initialising && isAuthenticated) return <Navigate to="/" replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    const next = {};
    if (!name.trim()) next.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Enter a valid email address.';
    if (password.length < 6) next.password = 'Use at least 6 characters.';
    if (confirmPassword !== password) next.confirmPassword = 'Passwords do not match.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await register(name.trim(), email.trim(), password);
      navigate('/', { replace: true });
    } catch (err) {
      setSubmitError(errorMessage(err, 'Could not create your account. Please try again.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDemo = async () => {
    setSubmitError('');
    setDemoBusy(true);
    try {
      await demoLogin();
      navigate('/', { replace: true });
    } catch (err) {
      setSubmitError(errorMessage(err, 'Could not start the demo. Please try again.'));
    } finally {
      setDemoBusy(false);
    }
  };

  return (
    <AuthShell title="Create your account" subtitle="Start tracking your money in a couple of minutes.">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="label" htmlFor="register-name">Name</label>
          <input id="register-name" className="input" type="text" autoComplete="name" placeholder="Your name" value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          {errors.name && <p className="field-error">{errors.name}</p>}
        </div>
        <div>
          <label className="label" htmlFor="register-email">Email</label>
          <input id="register-email" className="input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          {errors.email && <p className="field-error">{errors.email}</p>}
        </div>
        <div>
          <label className="label" htmlFor="register-password">Password</label>
          <input id="register-password" className="input" type="password" autoComplete="new-password" placeholder="At least 6 characters" value={password} onChange={(e) => setPassword(e.target.value)} />
          {errors.password && <p className="field-error">{errors.password}</p>}
        </div>
        <div>
          <label className="label" htmlFor="register-confirm">Confirm password</label>
          <input id="register-confirm" className="input" type="password" autoComplete="new-password" placeholder="Repeat your password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} />
          {errors.confirmPassword && <p className="field-error">{errors.confirmPassword}</p>}
        </div>

        {submitError && (
          <p className="rounded-[10px] border border-negative/30 bg-negative-soft px-3 py-2.5 text-sm text-negative" role="alert">{submitError}</p>
        )}

        <button type="submit" className="btn-primary w-full py-3" disabled={busy || demoBusy}>
          {busy ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <div className="my-6 flex items-center gap-3" aria-hidden="true">
        <span className="h-px flex-1 bg-[var(--border)]" />
        <span className="text-xs font-medium uppercase tracking-wide text-muted">or</span>
        <span className="h-px flex-1 bg-[var(--border)]" />
      </div>

      <button type="button" className="btn-secondary w-full py-3" onClick={handleDemo} disabled={busy || demoBusy}>
        {demoBusy ? 'Starting demo…' : 'Try the demo account'}
      </button>
      <p className="mt-2 text-center text-sm text-muted">One click, no sign-up. The demo uses sample data.</p>

      <p className="mt-8 text-center text-sm text-muted">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-accent hover:underline">Log in</Link>
      </p>
    </AuthShell>
  );
}
