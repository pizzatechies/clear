# Clear: stock clearance marketplace

## Intent
Retailers, wholesalers and individuals in Kenya have stock they need to move. Clear puts it in front of
buyers and connects the two directly: no broker, no commission, no money passing through the app.
Buyers pay KSh 50 per day for access. Sellers upload for free.

## What people can do

**Anyone, no account**
- Browse and search products by words, category, county, seller type and price; sort by newest, biggest
  discount, lowest price, closing soonest.
- Open a product: photos, old price, clearance price, percentage off, quantity left, minimum order,
  condition, closing date, county, seller type.
- See that the seller's name, phone, WhatsApp and exact area are locked, and what unlocking costs.

**Buyers (account + subscription)**
- Sign up with name, phone, password. Pay KSh 50 x number of days, by M-Pesa. Any number of days from 1 to 30.
- While the subscription runs, see every seller's name, phone, WhatsApp and area, and call or WhatsApp them.
- Paying again adds days to the end of the current period. It never auto-renews.
- Report a listing.

**Sellers (account, always free)**
- Set up a seller profile as a retailer, wholesaler or individual: shop or personal name, phone, WhatsApp,
  county, area.
- Add products with up to 6 photos straight from the phone, edit them, change quantity, mark sold, relist, delete.
- One account can both sell and buy. Seeing other sellers' contacts still needs a subscription.

**Admin**
- Approve or reject M-Pesa codes that were entered by hand.
- Remove or restore listings, work through reports, block and unblock accounts, mark a seller as verified,
  issue a password reset code.

**Credits**
- Every page's footer: "Developed and powered by Pizza Technologies", linked to
  https://pizzatechnologies.dpdns.org. Also on the About page and inside the Android app.

## Rules
- Locking is enforced by the server: locked fields are never sent to someone without access.
- A title or description containing a phone number or a link is refused, with a message saying buyers
  get the number from the seller profile. Otherwise the subscription can be walked around.
- A listing whose closing date has passed, whose seller is blocked, or that is sold or removed is not public.
- A payment can only ever be credited once. An M-Pesa code can only ever be used once.
- A day is 24 hours from payment.
- Money is whole Kenyan shillings. Phones are stored as 2547XXXXXXXX / 2541XXXXXXXX and accepted in any
  common Kenyan form.
- People can delete their own account from inside the app (Google Play requires it). Payment records stay,
  detached from the person.
- No secret is committed: the repository is public.

## M-Pesa
- With Daraja keys set: STK push to the buyer's phone. Confirmed by Safaricom's callback, or by asking
  Safaricom for the status if the callback never arrives.
- Without them: the app shows the till or paybill number, the buyer enters the M-Pesa code, an admin approves.
- With neither keys nor a till number: the app says payments are not open yet. It never pretends to take money.

## Approaches considered
1. **One web app, wrapped as a real Android app (picked).** One set of screens and one set of accounts;
   the APK carries its own screens, so it opens fast and can say when there is no connection.
2. Separate native Android app: two codebases to keep in step for the same screens.
3. Web app only, "add to home screen": cheapest, but the request is for an Android app.

Buyers pay, sellers free: decided by the client. Locking contacts while leaving browsing open is the
builder's call, so that buyers can see what the KSh 50 gets them.

## How it is made (builder's calls)
Node 22 + Fastify + PostgreSQL, React + Vite front end, Capacitor for Android, one repository, one
deployable container. Photos are shrunk and kept in the database so nothing is lost when a host restarts.

## Not included
Payments between buyer and seller, delivery, in-app chat, SMS verification, automatic renewal, iOS.

## Would count as failure
A buyer pays and gets nothing; a locked phone number leaks; a seller cannot finish an upload on a cheap
phone with a slow connection.
