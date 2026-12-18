# ATELIER — MEN’S FLOW (realistic gallery update)

The supplied `ATELIER_Realistic_Showroom_Demo(1).html` is the source for this version. Its modular geometry, original limestone/marble/oak/bronze/light/shadow textures, WebGL renderer and perspective-correct Canvas fallback are retained. The sample catalog and fake product modal/cart have been removed. The frontend uses actual `/api/home` showroom data and existing product navigation. The men's flow is enabled, with the women's flow added in the update below. The only outer control is Skip showroom; the in-scene controls and HUD are preserved. Height is 80svh on mobile, 86svh on tablet and 92svh on desktop (with minimum heights). Existing storefront sections are unchanged.

## Run

1. Extract the complete ZIP and open `atelier-mern-shop` in VS Code.
2. Copy the original working `backend/.env`, `frontend/.env` (if present), `backend/uploads` and `backend/uploads-private` (if present) from the existing project. Keep the existing MongoDB database. Do not seed an existing database. See README.md for fresh database setup.
3. Run `npm run setup` at the root (only if dependencies are not installed). Run `npm run dev` with MongoDB running. Open http://localhost:5173.
4. Publish men's products with visible front images in the Admin Panel. Reload Home. Use mouse wheel, swipe or the in-scene Back/Next controls. Click a product to navigate to the real `/product/:slug` page. At corridor ends scrolling can continue the main page. Skip showroom jumps past it.

## Assets and behavior

`frontend/showroom/scene-data.js` and `frontend/showroom/assets/` contain the supplied demo's architectural geometry and exact embedded architectural textures, now local files. No demo clothing images are shipped in this scene. The first ordered front image from the first active colour is used once per published men's product; corridor length follows product count. Images are resized for texture use and transparent margins cropped. For dark garments with near-white corners, a conservative connected-white masking heuristic may remove a white background; transparent PNG/WebP is preferable, especially for white clothes. Original uploads are not edited. Image failures are reported to the outer product grid; if rendering fails the showroom uses real catalog product links. No artificial product count limit, but this renderer prepares product textures in batches and retains them while the showroom is active; very large catalogs may require further streaming optimization. Cross-origin image servers must allow anonymous CORS for the 3D renderer. Rendered garment surfaces are textured images, not reconstructed full 3D clothing models. Lighting is baked/simulated from the supplied demo assets.

## Verification

JavaScript syntax and the existing two backend showroom image-selection unit tests pass. A Chromium isolated test with two sample product images verified the supplied software renderer, forward scrolling, and the correct product-ID click message. The test injected the local scene and used a mock product list; it did not run the actual Vite/MongoDB application. HTTP browser navigation is blocked in this environment; the complete MERN integration and hardware WebGL rendering remain unverified. The existing Three.js dependency is retained for compatibility with the previous package lock, though this supplied demo uses its own WebGL renderer rather than Three.js.

## Recovery update

Local `/uploads/` images are loaded through Vite's same-origin proxy in development, avoiding cross-origin texture restrictions. WebGL uses a separate canvas, so a failed or lost WebGL context can switch to the original Canvas renderer. Missing product images show a clearly labelled clickable placeholder at the correct position rather than disabling the corridor. The home page also displays a small warning.

If images are still missing, copy the **contents** of your previous project's `backend/uploads` (or the directory configured by `UPLOAD_DIR` in backend/.env) to the corresponding directory in this project. MongoDB stores image URLs, not the local image files. Existing files are not included in this source ZIP. If the originals no longer exist, re-upload the front/back images in Admin and save/publish. Do not reseed. In local development VITE_BACKEND_URL must point to the actual backend (usually http://localhost:5000).

## FLOW 02 — Women’s Flow

The Home page now displays Women’s Flow immediately below Men’s Flow. Both use the same renderer with separate iframe state and return-position storage. FLOW 02 uses distinct rose/champagne/ivory materials and womenswear end-wall branding; FLOW 01 retains its original textures. The outer top margins have been removed as requested. The API preserves `showroom` for men and adds `womenShowroom` for active women-category products (category slug `women`), with exactly one first valid ordered front image per item. The women's corridor is visible even when empty, with a coming-soon message and zero pieces; no fake products. Publish Women's Fashion products and refresh Home. Both sections retain Skip showroom, the prior responsive height, product click navigation, and WebGL/Canvas fallback. No new dependencies or database migrations are required.

FLOW 02 verification: both existing image-selection unit tests and JS syntax checks passed. Isolated Chromium software-renderer checks passed for women with two mock products, women with zero products, and men with two mock products, including scrolling and product-click messages. The browser teardown exceeded the test timeout after those assertions. Full Vite/MongoDB and hardware WebGL integration were not verified.

## FLOW 03 — Children’s Flow and separate sections (no transitions)

Home displays Men’s Flow, Women’s Flow and Children’s Flow directly in sequence, with no animated passage or transition between them. Men’s Flow retains its existing eligibility rule (shown when eligible products exist); Women’s and Children’s Flow also support empty galleries. Each section retains its own scroll-controlled walking, full-visibility interaction gate, Skip showroom control, product click navigation, responsive sizing, and WebGL/Canvas fallback. The API returns `showroom`, `womenShowroom` and `kidsShowroom` for published products in their respective categories. The original themes and all existing product/admin/checkout functionality are unchanged. No new dependencies or database migration.

The former transition component, styles, passage entry, renderer and morph assets are removed. The ordinary page scroll connects the separate sections. ZIP integrity, source checks and the backend showroom unit tests were verified for this update; full live application integration was not run.
