# API

Base URL `http://localhost:5000/api`.

Responses are `{ "success": true, "message": "...", "data": ... }`; lists add `meta` with paging. Errors are `{ "success": false, "message": "...", "errors": [] }` with status 400, 401, 403, 404, 409, 413, 422, 429 or 500.

## Authentication
- Send `Authorization: Bearer <accessToken>` (returned by login and register).
- The refresh token is an HTTP-only cookie. `/auth/refresh` and `/auth/logout` also need the header `X-Requested-With: XMLHttpRequest`.
- Admin routes need an admin account.
- `POST /orders` needs an `Idempotency-Key` header (16-80 letters, digits, `-` or `_`). Repeating it returns the same order.
- Money is in integer cents.

## Query parameters
- Product list: `q, category, subcategory, brand, minPrice, maxPrice, colour, size, rating, inStock, discount, featured, newArrival, sale, flashSale, tag, sort, page, limit`. `sort`: newest (default), price-asc, price-desc, best-selling, rating, popular.
- Reports: `/admin/reports/:type` with `sales, products, categories, customers, inventory, low-stock, orders, payments, returns, profit`; `from`, `to`, `category`, `group`, `format=csv`.
- Other health routes: `GET /api/health`, `GET /sitemap.xml`, `GET /robots.txt`.

## Authentication

| Method | Path |
|---|---|
| POST | `/auth/register` |
| POST | `/auth/login` |
| POST | `/auth/refresh` |
| POST | `/auth/logout` |
| POST | `/auth/forgot-password` |
| POST | `/auth/reset-password` |
| GET | `/auth/me` |
| PATCH | `/auth/change-password` |

## Public

| Method | Path |
|---|---|
| GET | `/products` |
| GET | `/products/featured` |
| GET | `/products/new-arrivals` |
| GET | `/products/facets` |
| GET | `/products/by-ids` |
| GET | `/products/:id/related` |
| GET | `/products/:id/reviews` |
| GET | `/products/:slug` |
| GET | `/categories` |
| GET | `/categories/:id/subcategories` |
| GET | `/home` |
| GET | `/collections` |
| GET | `/settings` |
| GET | `/meta` |
| POST | `/newsletter` |
| POST | `/cart/quote` |
| POST | `/payments/payhere/notify` |

## Customer (signed in)

| Method | Path |
|---|---|
| GET | `/cart` |
| POST | `/cart/items` |
| PATCH | `/cart/items/:itemId` |
| DELETE | `/cart/items/:itemId` |
| DELETE | `/cart` |
| POST | `/cart/apply-coupon` |
| DELETE | `/cart/coupon` |
| POST | `/cart/merge` |
| GET | `/wishlist` |
| POST | `/wishlist/items` |
| DELETE | `/wishlist/items/:productId` |
| GET | `/checkout/quote` |
| GET | `/checkout/payment-options` |
| POST | `/orders` |
| GET | `/orders/my-orders` |
| GET | `/orders/:id` |
| POST | `/orders/:id/cancel` |
| POST | `/orders/:id/return` |
| POST | `/orders/:id/reorder` |
| POST | `/orders/:id/receipt` |
| GET | `/orders/:id/receipt` |
| POST | `/orders/:id/payhere` |
| GET | `/returns` |
| GET | `/account/overview` |
| PATCH | `/account/profile` |
| POST | `/account/avatar` |
| GET | `/account/addresses` |
| POST | `/account/addresses` |
| PUT | `/account/addresses/:id` |
| DELETE | `/account/addresses/:id` |
| PATCH | `/account/addresses/:id/default` |
| GET | `/account/recently-viewed` |
| GET | `/account/notifications` |
| PATCH | `/account/notifications/read` |
| GET | `/reviews/mine` |
| GET | `/reviews/eligibility/:productId` |
| POST | `/reviews` |
| PUT | `/reviews/:id` |
| DELETE | `/reviews/:id` |

## Admin

| Method | Path |
|---|---|
| GET | `/admin/dashboard` |
| GET | `/admin/reports/:type` |
| GET | `/admin/products` |
| POST | `/admin/products` |
| POST | `/admin/products/bulk` |
| GET | `/admin/products/:id` |
| PUT | `/admin/products/:id` |
| DELETE | `/admin/products/:id` |
| POST | `/admin/products/:id/duplicate` |
| POST | `/admin/products/:id/colours` |
| PATCH | `/admin/products/:id/colours/:colourId` |
| DELETE | `/admin/products/:id/colours/:colourId` |
| POST | `/admin/products/:id/colours/:colourId/images` |
| PATCH | `/admin/products/:id/colours/:colourId/images/order` |
| POST | `/admin/products/:id/images/bulk-delete` |
| PATCH | `/admin/products/:id/images/:imageId` |
| PUT | `/admin/products/:id/images/:imageId/file` |
| DELETE | `/admin/products/:id/images/:imageId` |
| GET | `/admin/orders` |
| GET | `/admin/orders/export` |
| GET | `/admin/orders/:id` |
| PATCH | `/admin/orders/:id/status` |
| PATCH | `/admin/orders/:id/payment` |
| PATCH | `/admin/orders/:id/tracking` |
| GET | `/admin/orders/:id/receipt` |
| GET | `/admin/returns` |
| PATCH | `/admin/returns/:id` |
| GET | `/admin/customers` |
| GET | `/admin/customers/:id` |
| PATCH | `/admin/customers/:id` |
| GET | `/admin/inventory` |
| GET | `/admin/inventory/movements` |
| POST | `/admin/inventory/adjust` |
| GET | `/admin/reviews` |
| PATCH | `/admin/reviews/:id` |
| DELETE | `/admin/reviews/:id` |
| GET | `/admin/notifications` |
| PATCH | `/admin/notifications/read` |
| GET | `/admin/audit-logs` |
| GET | `/admin/settings` |
| PUT | `/admin/settings` |
| POST | `/admin/settings/:field` |
| DELETE | `/admin/settings/:field` |
| POST | `/admin/uploads` |
| POST | `/admin/categories/:id/reassign` |

**CRUD resources** (`categories`, `subcategories`, `brands`, `colours`, `sizes`, `coupons`, `banners`, `delivery-rules`, `newsletter`): `GET /admin/<name>`, `POST /admin/<name>`, `GET`, `PUT`, `DELETE /admin/<name>/:id`.
