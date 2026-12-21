import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import AuthShell from './AuthShell';
import { useAuth } from '../context/AuthContext';
import { errorMessage } from '../utils/format';

export default function Login() {
  const { login, demoLogin, isAuthenticated, initialising } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const [demoBusy, setDemoBusy] = useState(false);

  const destination = location.state?.from || '/';

  useEffect(() => {
    if (!initialising && isAuthenticated) navigate(destination, { replace: true });
  }, [initialising, isAuthenticated, navigate, destination]);

  if (!initialising && isAuthenticated) return <Navigate to={destination} replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitError('');
    const next = {};
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) next.email = 'Enter a valid email address.';
    if (!password) next.password = 'Enter your password.';
    setErrors(next);
    if (Object.keys(next).length) return;
    setBusy(true);
    try {
      await login(email.trim(), password);
      navigate(destination, { replace: true });
    } catch (err) {
      setSubmitError(errorMessage(err, 'Could not log in. Check your email and password.'));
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
    <AuthShell title="Welcome back" subtitle="Log in to see your spending, budgets and goals.">
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div>
          <label className="label" htmlFor="login-email">Email</label>
          <input id="login-email" className="input" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
          {errors.email && <p className="field-error">{errors.email}</p>}
        </div>
        <div>
          <label className="label" htmlFor="login-password">Password</label>
          <input id="login-password" className="input" type="password" autoComplete="current-password" placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} />
          {errors.password && <p className="field-error">{errors.password}</p>}
        </div>

        {submitError && (
          <p className="rounded-[10px] border border-negative/30 bg-negative-soft px-3 py-2.5 text-sm text-negative" role="alert">{submitError}</p>
        )}

        <button type="submit" className="btn-primary w-full py-3" disabled={busy || demoBusy}>
          {busy ? 'Logging in…' : 'Log in'}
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
      <p className="mt-2 text-center text-sm text-muted">
        One click, no sign-up. The demo uses sample data so you can explore every screen.
      </p>

      <p className="mt-8 text-center text-sm text-muted">
        New here?{' '}
        <Link to="/register" className="font-semibold text-accent hover:underline">Create an account</Link>
      </p>
    </AuthShell>
  );
}
