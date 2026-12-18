import { configureStore, createSlice } from '@reduxjs/toolkit';
import toast from 'react-hot-toast';
import { api, get, post, patch, del, setToken, refreshSession, errorMessage } from '../services/api';
import { readStore, writeStore } from '../utils';

const auth = createSlice({
  name: 'auth', initialState: { user: null, ready: false },
  reducers: {
    signedIn: (s, a) => { s.user = a.payload; s.ready = true; },
    userUpdated: (s, a) => { Object.assign(s.user, a.payload); },
    signedOut: (s) => { s.user = null; s.ready = true; },
  },
});
const emptyCart = { lines: [], subtotal: 0, savings: 0, couponDiscount: 0, deliveryFee: 0, grandTotal: 0 };
const cart = createSlice({
  name: 'cart', initialState: { view: emptyCart, loading: false },
  reducers: { setCart: (s, a) => { s.view = a.payload || emptyCart; s.loading = false; }, cartLoading: (s) => { s.loading = true; } },
});
const wishlist = createSlice({ name: 'wishlist', initialState: { items: [] }, reducers: { setWishlist: (s, a) => { s.items = a.payload; } } });
const ui = createSlice({
  name: 'ui', initialState: { cartOpen: false, quickView: null },
  reducers: { openCart: (s, a) => { s.cartOpen = a.payload ?? true; }, quickView: (s, a) => { s.quickView = a.payload; } },
});
const settings = createSlice({
  name: 'settings', initialState: { shopName: 'ATELIER', tagline: 'Fashion & Lifestyle', announcements: [], currencySymbol: 'Rs.', categories: [] },
  reducers: { setSettings: (s, a) => ({ ...s, ...a.payload }) },
});

export const store = configureStore({ reducer: { auth: auth.reducer, cart: cart.reducer, wishlist: wishlist.reducer, ui: ui.reducer, settings: settings.reducer } });
export const { signedIn, signedOut, userUpdated } = auth.actions;
export const { openCart, quickView } = ui.actions;
export const { setSettings } = settings.actions;
const { setCart, cartLoading } = cart.actions;
const { setWishlist } = wishlist.actions;

const GUEST = 'atelier.cart';
const GUEST_WISH = 'atelier.wishlist';
const guest = () => readStore(GUEST, { items: [], couponCode: null });
const saveGuest = (g) => writeStore(GUEST, g);

// ---------- cart ----------
export const loadCart = () => async (dispatch, getState) => {
  dispatch(cartLoading());
  try {
    if (getState().auth.user) dispatch(setCart(await get('/cart')));
    else {
      const g = guest();
      dispatch(setCart(g.items.length ? (await post('/cart/quote', g)).data : null));
    }
  } catch (e) { dispatch(setCart(null)); toast.error(errorMessage(e)); }
};

export const addToCart = (productId, variantId, quantity = 1, { open = true } = {}) => async (dispatch, getState) => {
  try {
    if (getState().auth.user) {
      const res = await post('/cart/items', { productId, variantId, quantity });
      dispatch(setCart(res.data));
    } else {
      const g = guest();
      const found = g.items.find((i) => i.variantId === variantId);
      const items = found ? g.items.map((i) => (i === found ? { ...i, quantity: i.quantity + quantity } : i)) : [...g.items, { productId, variantId, quantity }];
      const view = (await post('/cart/quote', { ...g, items })).data;
      const line = view.lines.find((l) => l.variantId === variantId);
      if (line?.problem) { toast.error(line.problem); return false; }
      saveGuest({ ...g, items });
      dispatch(setCart(view));
    }
    toast.success('Added to your bag');
    if (open) dispatch(openCart(true));
    return true;
  } catch (e) { toast.error(errorMessage(e)); return false; }
};

/** Applies a change to the guest cart, or calls the API when signed in. */
const mutate = (server, local) => async (dispatch, getState) => {
  try {
    if (getState().auth.user) dispatch(setCart((await server()).data));
    else {
      const g = local(guest());
      saveGuest(g);
      dispatch(setCart(g.items.length ? (await post('/cart/quote', g)).data : null));
    }
    return true;
  } catch (e) { toast.error(errorMessage(e)); return false; }
};
export const setQuantity = (variantId, quantity) => mutate(() => patch(`/cart/items/${variantId}`, { quantity }), (g) => ({ ...g, items: g.items.map((i) => (i.variantId === variantId ? { ...i, quantity } : i)) }));
export const removeItem = (variantId) => mutate(() => del(`/cart/items/${variantId}`), (g) => ({ ...g, items: g.items.filter((i) => i.variantId !== variantId) }));
export const clearCart = () => mutate(() => del('/cart'), () => ({ items: [], couponCode: null }));
export const removeCoupon = () => mutate(() => del('/cart/coupon'), (g) => ({ ...g, couponCode: null }));
export const applyCoupon = (code) => async (dispatch, getState) => {
  try {
    if (getState().auth.user) dispatch(setCart((await post('/cart/apply-coupon', { code })).data));
    else {
      const g = { ...guest(), couponCode: code.trim().toUpperCase() };
      const view = (await post('/cart/quote', g)).data;
      if (view.couponError) { toast.error(view.couponError); return false; }
      saveGuest(g);
      dispatch(setCart(view));
    }
    toast.success('Coupon applied');
    return true;
  } catch (e) { toast.error(errorMessage(e)); return false; }
};

// ---------- wishlist ----------
export const loadWishlist = () => async (dispatch, getState) => {
  try {
    if (getState().auth.user) dispatch(setWishlist(await get('/wishlist')));
    else {
      const ids = readStore(GUEST_WISH, []);
      dispatch(setWishlist(ids.length ? await get('/products/by-ids', { ids: ids.join(',') }) : []));
    }
  } catch { dispatch(setWishlist([])); }
};
export const toggleWish = (productId) => async (dispatch, getState) => {
  const saved = getState().wishlist.items.some((p) => p._id === productId);
  try {
    if (getState().auth.user) {
      const res = saved ? await del(`/wishlist/items/${productId}`) : await post('/wishlist/items', { productId });
      dispatch(setWishlist(res.data));
    } else {
      const ids = readStore(GUEST_WISH, []);
      writeStore(GUEST_WISH, saved ? ids.filter((i) => i !== productId) : [...ids, productId]);
      await dispatch(loadWishlist());
    }
    toast.success(saved ? 'Removed from wishlist' : 'Saved to wishlist');
  } catch (e) { toast.error(errorMessage(e)); }
};

// ---------- session ----------
async function afterSignIn(dispatch, user) {
  // Merge the guest bag before announcing the session, so pages never see a half-merged cart.
  if (user.role !== 'admin') {
    const g = guest();
    const ids = readStore(GUEST_WISH, []);
    try {
      if (g.items.length) await post('/cart/merge', g);
      await Promise.all(ids.map((productId) => post('/wishlist/items', { productId }).catch(() => {})));
      saveGuest({ items: [], couponCode: null });
      writeStore(GUEST_WISH, []);
    } catch (e) { toast.error(`Your saved bag could not be merged: ${errorMessage(e)}`); }
  }
  dispatch(signedIn(user));
  await Promise.all([dispatch(loadCart()), dispatch(loadWishlist())]);
}
let restored = false;
export const restoreSession = () => async (dispatch) => {
  if (restored) return; // React StrictMode runs effects twice; merging must happen once.
  restored = true;
  try {
    const data = await refreshSession();
    if (data) { await afterSignIn(dispatch, data.user); return; }
  } catch { /* not signed in */ }
  dispatch(signedOut());
  dispatch(loadCart());
  dispatch(loadWishlist());
};
export const signIn = (url, body) => async (dispatch) => {
  const res = await post(url, body);
  setToken(res.data.accessToken);
  await afterSignIn(dispatch, res.data.user);
  toast.success(res.message);
  return res.data.user;
};
export const signOut = () => async (dispatch) => {
  await api.post('/auth/logout').catch(() => {});
  setToken(null);
  dispatch(signedOut());
  dispatch(setCart(null));
  dispatch(setWishlist([]));
};
export const sessionLost = () => (dispatch) => {
  dispatch(signedOut());
  dispatch(loadCart());
  toast.error('Your session ended. Please sign in again.');
};
let siteRequest = null;
/** Shop settings and categories. Concurrent callers share one request. */
export const loadSite = () => async (dispatch) => {
  siteRequest ||= Promise.all([get('/settings'), get('/categories')]).finally(() => { siteRequest = null; });
  const [s, categories] = await siteRequest;
  dispatch(setSettings({ ...s, categories, loaded: true }));
};
