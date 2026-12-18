# Database

Database `atelier_shop`. Collections and indexes are created on first start. All money is stored as **integer cents** (Rs. 1,500.00 = `150000`).

## Collections
| Group | Models |
|---|---|
| People | User, Address, RefreshSession, PasswordResetToken |
| Catalogue | Category, Subcategory, Brand, Colour, Size, Product |
| Shopping | Cart, Wishlist, Coupon, DeliveryRule |
| Orders | Order, Payment, CheckoutAttempt, InventoryReservation, InventoryMovement, ReturnRequest, Counter |
| Content and operations | Review, Banner, ShopSettings, NewsletterSubscriber, Notification, AuditLog |

## Product shape
```
Product { name, slug, code, brand, category, subcategory, prices, status, flags, rating,
  colours: [ { colour, name, hex, isActive,
      images:   [ { url, storageKey, alt, type: front|back|detail, order, isPrimary, isHover } ],
      variants: [ { sku, size, sizeLabel, stock, reservedQuantity, lowStockThreshold,
                    priceOverride, isActive } ] } ] }
```
Images and variants are embedded because they are always read with their product. Orders embed a **snapshot** of names, prices, images and address, so history stays correct after products change.

## Unique constraints
User email · product slug and code · variant SKU · coupon code · order number · (user, idempotency key) · (user, product) review · (method, scope, area) delivery rule.

## Stock and checkout without transactions
1. A CheckoutAttempt (unique per user and key) stops duplicate submissions.
2. The order is written as `pending`, invisible to customers and admins.
3. Each line gets a reservation and an atomic "take stock only if enough is left" update.
4. The coupon is redeemed with an atomic limit check.
5. Switching the order to `placed` is the single commit point.
6. Holds are committed, the payment record created, the cart cleared.

A failure before step 5 is undone. Whatever a crash leaves behind is repaired by the reconciliation job. Cancellation and returns restore stock exactly once.

## Limitations on standalone MongoDB
- The steps above are not one atomic unit. After a crash, stock can stay held for a few minutes until reconciliation runs, so an item may briefly look sold out.
- Order numbers can have gaps (a failed checkout uses one).
- Some secondary writes (inventory history, notifications) can be missing if the process dies between writes.
- It depends on the server running reconciliation; it is not a substitute for transactions.

With `MONGODB_TRANSACTIONS=true` on a replica set, checkout runs inside one transaction.

## Revenue definitions
**Sales**: placed orders that are not cancelled, returned or refunded. **Revenue**: the paid ones among those. Profit uses the cost price stored on each order line, where one was entered.
