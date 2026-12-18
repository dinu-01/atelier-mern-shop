import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { get, errorMessage } from '../services/api';

/** Loads data with loading / error / retry, ignoring out-of-order responses. */
export function useFetch(url, params, { skip = false } = {}) {
  const [state, setState] = useState({ data: null, error: null, loading: !skip });
  const seq = useRef(0);
  const key = JSON.stringify([url, params, skip]);
  const load = useCallback(async (quiet = false) => {
    if (skip) return;
    const id = ++seq.current;
    if (!quiet) setState((s) => ({ ...s, loading: true, error: null }));
    try {
      const data = await get(url, params);
      if (id === seq.current) setState({ data, error: null, loading: false });
    } catch (e) {
      if (id === seq.current) setState({ data: null, error: errorMessage(e), loading: false });
    }
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); return () => { seq.current += 1; }; }, [load]);
  return { ...state, reload: () => load(true), retry: () => load(), setData: (data) => setState({ data, error: null, loading: false }) };
}

export function useDebounce(value, ms = 350) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

/** Page title and meta description. */
export function useMeta(title, description) {
  const shop = useSelector((s) => s.settings.shopName) || 'ATELIER';
  useEffect(() => {
    document.title = title ? `${title} | ${shop}` : `${shop} — Fashion & Lifestyle`;
    if (description) document.querySelector('meta[name="description"]')?.setAttribute('content', description.slice(0, 160));
  }, [title, description, shop]);
}
