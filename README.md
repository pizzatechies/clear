# Clear

A stock clearance marketplace for Kenya. Retailers, wholesalers and individuals list stock for free. Buyers pay
**KSh 50 a day** to see who is selling, then call or WhatsApp them directly. Clear takes no commission and never
handles the money for the goods.

It runs as a website and as an Android app, with the same accounts and the same stock in both.

Developed and powered by [Pizza Technologies](https://pizzatechnologies.dpdns.org).

## Put it online

You need a server that runs the `Dockerfile` and a PostgreSQL database. Three hosts are prepared:

**AWS.** One Lightsail server with the app, its database, daily backups and an https address. It costs $12 a month for the small size,
plus $0.05 a month for each GB of backups.

1. Sign in to the [AWS console](https://console.aws.amazon.com) and choose the Frankfurt region. Lightsail is not offered in Cape Town.
2. Open CloudFormation, then Create stack, With new resources, Upload a template file, and choose
   [deploy/aws/clear.yaml](deploy/aws/clear.yaml).
3. Name the stack `clear`, fill in your web address, admin phone, help number and till, then create it. If you leave the admin password
   empty, the server makes one: choose Connect using SSH on the server in Lightsail and run `sudo grep ADMIN_PASSWORD /etc/clear/clear.env`.
   Change it on the app's Account page after you first sign in.
4. When it finishes, the Outputs tab shows a number such as `3.120.0.10`. In your domain's DNS settings, add an A record for your
   web address with that number. The site opens a few minutes later.

To move to the newest version, open the server in Lightsail, choose Connect using SSH, and run `sudo clear-update`. To change a setting or
add your M-Pesa keys, edit `/etc/clear/clear.env` there first (`sudo nano /etc/clear/clear.env`), then run the same command. Deleting the stack
leaves the server and its data in place, still charged for, until you delete them in Lightsail.

**Render.** New, then Blueprint, then choose this repository. Render reads `render.yaml`, creates the app and the
database, and asks for your admin phone, password and till number. The plans in that file are paid. On Render's free
plan the app sleeps and the database expires, so it is only good for a trial.

**Railway.** New project, deploy from this repository, then add a PostgreSQL database. In the app's variables set
`DATABASE_URL` to `${{Postgres.DATABASE_URL}}`, and add `ADMIN_PHONE`, `ADMIN_PASSWORD`, `SUPPORT_PHONE` and `PAY_TILL`.
Under Networking, generate a domain.

Then open the address, sign in with the admin phone and password, and you will see an **Admin** tab.

Every setting is explained in [.env.example](.env.example). Put the values in your host's settings page, never in this
repository, because it is public.

## Getting paid

| | What you set | What the buyer does |
|---|---|---|
| **By hand** | `PAY_TILL` (or `PAY_PAYBILL`) | Pays your till, types in the M-Pesa code, waits for you to approve it in Admin |
| **Automatic** | The `MPESA_...` keys | Enters their PIN when their phone asks, and is let in within seconds |

Before you approve a code by hand, find it in your M-Pesa statement and check the amount.

For automatic payments, apply for Lipa na M-Pesa Online at [developer.safaricom.co.ke](https://developer.safaricom.co.ke)
with your till or paybill. Safaricom gives you the consumer key, consumer secret and passkey. Set them with
`MPESA_ENV=live`. Leave `MPESA_ENV` out to try Safaricom's test system first.

## The Android app

The app carries the address of your website inside it, so put the website online first. Then either:

- **On GitHub:** Actions, then Android app, then Run workflow, and enter the address. Download the result from the
  finished run.
- **On a computer** with Node 24, Java 21 and the Android SDK:

  ```bash
  npm install
  CLEAR_SERVER=https://your-address npm run android
  ```

You get `clear.apk`, which installs directly on a phone, and `clear.aab`, which is what Google Play takes.

### Your signing key

Android only accepts an update signed with the same key as the version before it. Make the key once, and keep the file
and its password somewhere safe. If you lose them you cannot update the app.

```bash
keytool -genkeypair -v -keystore clear.keystore -alias clear -keyalg RSA -keysize 2048 -validity 10000
```

On a computer, put this in `android/keystore.properties` (it is never committed):

```
file=/full/path/to/clear.keystore
password=your password
```

On GitHub, add two repository secrets: `CLEAR_KEYSTORE_PASSWORD`, and `CLEAR_KEYSTORE_BASE64` holding the output of
`base64 -w0 clear.keystore`.

Without a key the build still works, but the app is only for testing.

For each new version, raise `versionCode` and `versionName` in `android/app/build.gradle`.

## Running the admin page

- **Payments:** approve or refuse codes typed in by hand, and look back at past payments.
- **Reports:** listings people have flagged. Take one down, or say it is fine.
  You can also take down any listing, or put one back, from the listing's own page.
- **People:** find anyone by name, shop or phone. Mark a seller verified, block an account, or make a password reset
  code. Send a code only to the phone number on the account.

Change your admin password on the Account page. Changing `ADMIN_PASSWORD` in your host's settings later does nothing. If you
forget it, set `ADMIN_PHONE` to a different number and restart: that number becomes an admin with the password in
`ADMIN_PASSWORD`.

## The demo website

`npm run demo` builds a demo into `dist/demo`: the real screens with made-up sellers and stock, which answers its own requests inside the page.
Visitors can switch between visitor, buyer, seller and admin. Nothing they type is sent anywhere, no money moves, and calls and WhatsApp
messages are stopped. It is plain files, so any web host can serve it.

The sample stock lives in `demo/` and never goes into the real app or its database. The photographs are free to use; `demo/photos/SOURCES.md`
says where each one comes from.

## Working on the code

```bash
docker compose up --build        # everything, at http://localhost:3000
```

Or with Node 24 and your own PostgreSQL: `npm install`, set `DATABASE_URL`, then `npm run dev:server` and
`npm run dev:web`.

| | |
|---|---|
| `server/` | API, payments, photos, database changes in `server/migrations/` |
| `web/` | The screens, shared by the website and the Android app |
| `shared/catalog.ts` | Price per day, categories, counties and the credit line |
| `android/` | The Android project |
| `npm test` | Server tests. Needs PostgreSQL; set `TEST_DATABASE_URL` if it is not at the default address |
| `npm run e2e` | A walk through the whole app in a real browser. Needs [Playwright](https://playwright.dev) |
| `npm run demo:check` | The same for the demo website |
