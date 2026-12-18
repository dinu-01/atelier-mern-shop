import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { useForm } from 'react-hook-form';
import toast from 'react-hot-toast';
import { signIn } from '../../store';
import { post, errorMessage } from '../../services/api';
import { Button, Field, PageLoader } from '../../components/common/ui';
import { useMeta } from '../../hooks';

export const rules = {
  required: (label) => ({ required: `${label} is required` }),
  email: { required: 'Email is required', pattern: { value: /^[^\s@]+@[^\s@]+\.[^\s@]+$/, message: 'Enter a valid email address' } },
  phone: { required: 'Phone number is required', validate: (v) => /^(?:\+94|0094|0)\d{9}$/.test(v.replace(/[\s-]/g, '')) || 'Enter a valid Sri Lankan number, e.g. 0771234567' },
  password: {
    required: 'Password is required', maxLength: { value: 72, message: 'At most 72 characters' },
    validate: (v) => (v.length >= 8 && /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) && /[^A-Za-z0-9]/.test(v)) || 'Use 8+ characters with upper, lower, number and symbol',
  },
};

const Shell = ({ title, subtitle, children }) => (
  <div className="page flex justify-center py-12">
    <div className="w-full max-w-md">
      <h1 className="h-section text-center">{title}</h1>
      {subtitle && <p className="mt-2 text-center text-sm text-muted">{subtitle}</p>}
      <div className="mt-8">{children}</div>
    </div>
  </div>
);

/** Only same-site paths are followed after sign-in. */
const safeNext = (from) => (typeof from === 'string' && /^\/(?!\/)/.test(from) ? from : null);

export function LoginForm({ admin }) {
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const from = safeNext(useLocation().state?.from);
  const submit = handleSubmit(async (values) => {
    try {
      const user = await dispatch(signIn('/auth/login', values));
      if (admin && user.role !== 'admin') navigate('/unauthorized');
      else navigate(from || (user.role === 'admin' ? '/admin' : '/account'), { replace: true });
    } catch (e) { toast.error(errorMessage(e)); }
  });
  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      <Field label="Email address" type="email" autoComplete="email" error={errors.email?.message} {...register('email', rules.email)} />
      <Field label="Password" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password', rules.required('Password'))} />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Field type="checkbox" label="Remember me" {...register('remember')} />
        <Link to="/forgot-password" className="text-sm underline">Forgot password?</Link>
      </div>
      <Button type="submit" className="w-full" loading={isSubmitting}>Login</Button>
      {!admin && <p className="text-center text-sm">New here? <Link to="/register" className="link">Register</Link></p>}
    </form>
  );
}

export function Login() {
  useMeta('Sign in');
  const { user, ready } = useSelector((s) => s.auth);
  const from = safeNext(useLocation().state?.from);
  if (!ready) return <PageLoader />;
  if (user) return <Navigate to={from || (user.role === 'admin' ? '/admin' : '/account')} replace />;
  return <Shell title="Welcome back" subtitle="Sign in to your account"><LoginForm /></Shell>;
}

export function Register() {
  useMeta('Create account');
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const submit = handleSubmit(async (values) => {
    try { await dispatch(signIn('/auth/register', values)); navigate('/account', { replace: true }); }
    catch (e) { toast.error(errorMessage(e)); }
  });
  const f = (name, label, rule, props) => <Field label={label} error={errors[name]?.message} {...props} {...register(name, rule)} />;
  return (
    <Shell title="Create your account" subtitle="Track orders, save addresses and keep your wishlist">
      <form onSubmit={submit} noValidate className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          {f('firstName', 'First name', rules.required('First name'), { autoComplete: 'given-name' })}
          {f('lastName', 'Last name', rules.required('Last name'), { autoComplete: 'family-name' })}
        </div>
        {f('email', 'Email address', rules.email, { type: 'email', autoComplete: 'email' })}
        {f('phone', 'Phone number', rules.phone, { type: 'tel', autoComplete: 'tel' })}
        {f('password', 'Password', rules.password, { type: 'password', autoComplete: 'new-password', hint: '8+ characters with upper, lower, number and symbol' })}
        {f('confirmPassword', 'Confirm password', { validate: (v) => v === watch('password') || 'Passwords do not match' }, { type: 'password', autoComplete: 'new-password' })}
        <Field type="checkbox" error={errors.acceptTerms?.message} label={<>I agree to the <Link to="/terms" target="_blank" className="link">terms and conditions</Link></>} {...register('acceptTerms', { required: 'Please accept the terms' })} />
        <Button type="submit" className="w-full" loading={isSubmitting}>Register</Button>
        <p className="text-center text-sm">Already have an account? <Link to="/login" className="link">Sign in</Link></p>
      </form>
    </Shell>
  );
}

export function ForgotPassword() {
  useMeta('Forgot password');
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm();
  const [done, setDone] = useState('');
  const submit = handleSubmit(async (values) => {
    try { setDone((await post('/auth/forgot-password', values)).message); } catch (e) { toast.error(errorMessage(e)); }
  });
  return (
    <Shell title="Forgot your password?" subtitle="We'll help you set a new one">
      {done ? <p role="status" className="border bg-ivory p-4 text-sm">{done}</p> : (
        <form onSubmit={submit} noValidate className="space-y-4">
          <Field label="Email address" type="email" error={errors.email?.message} {...register('email', rules.email)} />
          <Button type="submit" className="w-full" loading={isSubmitting}>Send reset link</Button>
        </form>
      )}
      <p className="mt-4 text-center text-sm"><Link to="/login" className="link">Back to sign in</Link></p>
    </Shell>
  );
}

export function ResetPassword() {
  useMeta('Reset password');
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { register, handleSubmit, watch, formState: { errors, isSubmitting } } = useForm();
  const token = params.get('token');
  const submit = handleSubmit(async (values) => {
    try { toast.success((await post('/auth/reset-password', { ...values, token })).message); navigate('/login'); }
    catch (e) { toast.error(errorMessage(e)); }
  });
  if (!token) return <Shell title="Invalid link"><p className="text-center text-sm"><Link to="/forgot-password" className="link">Request a new reset link</Link></p></Shell>;
  return (
    <Shell title="Choose a new password">
      <form onSubmit={submit} noValidate className="space-y-4">
        <Field label="New password" type="password" error={errors.password?.message} {...register('password', rules.password)} />
        <Field label="Confirm password" type="password" error={errors.confirmPassword?.message} {...register('confirmPassword', { validate: (v) => v === watch('password') || 'Passwords do not match' })} />
        <Button type="submit" className="w-full" loading={isSubmitting}>Reset password</Button>
      </form>
    </Shell>
  );
}
