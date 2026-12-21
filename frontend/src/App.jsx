import { lazy, Suspense } from 'react';
import { Link, Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import ProtectedRoute from './components/ProtectedRoute';
import { EmptyState, Skeleton } from './components/States';
import Login from './pages/Login';
import Register from './pages/Register';

// Lazy-load the app pages so Recharts (dashboard only) stays out of the
// initial bundle for the login screen.
const Budgets = lazy(() => import('./pages/Budgets'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const Goals = lazy(() => import('./pages/Goals'));
const Transactions = lazy(() => import('./pages/Transactions'));
const Money = lazy(() => import('./pages/Money'));

function PageFallback() {
  return (
    <div aria-label="Loading page">
      <Skeleton className="h-8 w-48" />
      <Skeleton className="mt-6 h-72" />
    </div>
  );
}

function lazyPage(Page) {
  return (
    <Suspense fallback={<PageFallback />}>
      <Page />
    </Suspense>
  );
}

function NotFound() {
  return (
    <div className="card">
      <EmptyState
        title="Page not found"
        message="That page doesn't exist. Head back to your dashboard."
        action={<Link to="/" className="btn-primary">Go to dashboard</Link>}
      />
    </div>
  );
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route element={<ProtectedRoute />}>
        <Route element={<Layout />}>
          <Route index element={lazyPage(Dashboard)} />
          <Route path="/transactions" element={lazyPage(Transactions)} />
          <Route path="/goals" element={lazyPage(Goals)} />
          <Route path="/budgets" element={lazyPage(Budgets)} />
          <Route path="/money" element={lazyPage(Money)} />
          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
