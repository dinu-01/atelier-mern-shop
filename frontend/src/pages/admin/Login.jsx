import { Link, Navigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { signOut } from '../../store';
import { LoginForm } from '../auth/AuthPages';
import { Button, PageLoader } from '../../components/common/ui';
import { useMeta } from '../../hooks';

export default function AdminLogin() {
  useMeta('Admin sign in');
  const { user, ready } = useSelector((s) => s.auth);
  const dispatch = useDispatch();
  if (!ready) return <PageLoader />;
  if (user?.role === 'admin') return <Navigate to="/admin" replace />;
  return (
    <div className="flex min-h-screen items-center justify-center bg-navy p-4">
      <div className="w-full max-w-sm bg-white p-7">
        <p className="text-center font-serif text-2xl tracking-[0.2em]">ATELIER</p>
        <h1 className="mb-6 mt-1 text-center text-xs font-semibold uppercase tracking-[0.25em] text-steel">Administration</h1>
        {user ? <div className="text-center text-sm"><p>You are signed in as a customer.</p><Button className="mt-4" onClick={() => dispatch(signOut())}>Sign out</Button></div> : <LoginForm admin />}
        <p className="mt-5 text-center text-xs"><Link to="/" className="underline">Back to the shop</Link></p>
      </div>
    </div>
  );
}
