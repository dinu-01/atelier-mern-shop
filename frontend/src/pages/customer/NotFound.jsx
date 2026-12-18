import { Link } from 'react-router-dom';
import { useMeta } from '../../hooks';
import { Empty } from '../../components/common/ui';

export default function NotFound() {
  useMeta('Page not found');
  return <Empty title="404 — Page not found" text="The page you are looking for has moved or does not exist."><Link className="btn-primary" to="/">Go home</Link><Link className="btn-outline" to="/shop">Shop all</Link></Empty>;
}
export function Unauthorized() {
  useMeta('Access denied');
  return <Empty title="You don't have access" text="This area is for administrators. Sign in with an administrator account to continue."><Link className="btn-primary" to="/">Go home</Link><Link className="btn-outline" to="/admin/login">Admin sign in</Link></Empty>;
}
