import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import AppRoutes from './routes';
import { loadSite, restoreSession, sessionLost } from './store';
import { asset, errorMessage, onSessionExpired } from './services/api';

export default function App() {
  const dispatch = useDispatch();
  const favicon = useSelector((s) => s.settings.favicon);
  const { pathname } = useLocation();

  useEffect(() => {
    onSessionExpired(() => dispatch(sessionLost()));
    dispatch(restoreSession());
    dispatch(loadSite()).catch((e) => toast.error(errorMessage(e), { id: 'site' }));
  }, [dispatch]);
  useEffect(() => { if (favicon) document.querySelector('link[rel="icon"]')?.setAttribute('href', asset(favicon)); }, [favicon]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  return <AppRoutes />;
}
