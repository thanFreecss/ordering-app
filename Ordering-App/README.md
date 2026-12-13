# Goodfood ordering app

Goodfood is a same-origin Express application serving the existing static storefront and admin UI alongside a MySQL-backed API. It targets Node.js 22 and Philippine customers (English UI, PHP currency, Asia/Manila sales reporting).

## Local setup

### Requirements

- Node.js 22.x and npm
- MySQL 8.x
- A PayMongo account for online checkout (Cash on delivery works without PayMongo credentials)

### Install and configure

1. Create a local database:

   ```sql
   CREATE DATABASE goodfood CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
   ```

2. From this directory, copy `.env.example` to `.env`. Set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME=goodfood`. Keep `.env` private and out of source control.
3. Apply `schema.sql` to the selected database. For example, from Command Prompt:

   ```cmd
   mysql -u root -p goodfood < schema.sql
   ```

   Or open `schema.sql` in MySQL Workbench with `goodfood` selected. The schema seeds the starter categories and products.
4. Install dependencies and run the focused tests:

   ```sh
   npm ci
   npm test
   ```

5. Start the server:

   ```sh
   npm start
   ```

   Open `http://localhost:3000`. The health endpoint is `http://localhost:3000/api/health`.

### Create the first admin

Set `ADMIN_NAME`, `ADMIN_IDENTIFIER` (email or Philippine mobile number), and `ADMIN_PASSWORD` in the environment used to run the one-time command:

```sh
npm run create-admin
```

In PowerShell, you can enter the password without echoing it and remove the temporary environment variables afterward:

```powershell
$env:ADMIN_NAME = Read-Host "Admin name"
$env:ADMIN_IDENTIFIER = Read-Host "Admin email or mobile number"
$secure = Read-Host "Admin password" -AsSecureString
$pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
try {
  $env:ADMIN_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
  npm run create-admin
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
  Remove-Item Env:ADMIN_NAME, Env:ADMIN_IDENTIFIER, Env:ADMIN_PASSWORD -ErrorAction SilentlyContinue
}
```

The script hashes the password with bcrypt and inserts an `admin` account. It fails if the email or phone number is already registered.

## PayMongo

Set `PAYMONGO_SECRET_KEY`, `PAYMONGO_WEBHOOK_SECRET`, and `APP_URL` in the server environment. `APP_URL` must be the public HTTPS storefront URL in production; localhost is accepted for local development.

In the PayMongo dashboard, register this webhook URL:

```text
https://YOUR-DOMAIN/api/payments/webhook
```

Subscribe to `checkout_session.payment.paid` and copy the webhook signing secret to `PAYMONGO_WEBHOOK_SECRET`. The app creates hosted Checkout Sessions for GCash, Maya, QR Ph, and Card, then redirects to PayMongo's returned `checkout_url`. Cash on delivery remains available. A browser redirect never marks an order paid; only a verified webhook does.

Checkout sessions are created and expired using PayMongo's API. The expiry worker runs every minute, expires an unpaid online checkout session before returning reserved stock, and verifies the session state if PayMongo reports that it cannot be expired. The relevant current API references are [Create checkout session](https://docs.paymongo.com/reference/create_checkout_sessions), [Get checkout session](https://docs.paymongo.com/reference/get_checkout_sessions), and [Expire a checkout session](https://docs.paymongo.com/reference/expire-a-checkout-session).

## Railway deployment

1. Push this project to a Git provider and create a Railway project with an application service and a MySQL service.
2. Deploy the application service from this directory. Railway detects the Node project and runs `npm start`; the project requires Node 22.x.
3. Configure the app service variables. Map the MySQL service's `MYSQLHOST`, `MYSQLPORT`, `MYSQLUSER`, `MYSQLPASSWORD`, and `MYSQLDATABASE` values to `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME`, or set `DATABASE_URL`/`MYSQL_URL` to a MySQL connection URI. Also set:
   - `NODE_ENV=production`
   - `JWT_SECRET` to a long, random secret
   - `APP_URL` to the deployed HTTPS domain
   - `PAYMONGO_SECRET_KEY` and `PAYMONGO_WEBHOOK_SECRET`
   - `DELIVERY_FEE_PHP` if the store charges a delivery fee
4. Apply `schema.sql` once to the database selected by `DB_NAME`. Use Railway's MySQL connection details with a MySQL client, or connect with MySQL Workbench. `schema.sql` intentionally does not create or select a database, so it applies to the target database you choose.
5. Attach a Railway Volume to the application service, mounted at `/data`, and set `UPLOAD_DIR=/data/uploads`. This is required for product image uploads to survive application redeploys.
6. Configure the PayMongo webhook URL using the deployed domain, then create the first admin account using the same database and environment variables:

   ```sh
   railway run npm run create-admin
   ```

   Set `ADMIN_NAME`, `ADMIN_IDENTIFIER`, and `ADMIN_PASSWORD` for that one-off command without committing them. Remove those temporary variables after creating the account.
7. Check `https://YOUR-DOMAIN/api/health`, then test registration, login, a Cash on delivery order, and a PayMongo test-mode payment/webhook before switching to live credentials.

Do not expose database, JWT, or PayMongo secrets in frontend files or commit them to the repository. Railway's public application URL should serve both the static pages and `/api` from this Express service.

## API and implementation notes

- Customer routes cover authentication, catalog/search, categories, favorites, checkout, order history, and cancellation.
- Admin routes require a JWT with the `admin` role and cover product/category management, stock, order status, sales, and image uploads.
- Prices and delivery fees are calculated server-side. Stock is reserved in the order-creation transaction and online orders have a 30-minute hold.
- Uploaded product image types are limited to JPEG, PNG, and WebP; maximum size defaults to 5 MB.
- Tests run with `npm test`; `npm run check` checks the server entry point's syntax.

## Verification limitations

Unit tests cover stock/pricing helpers, PayMongo payload and signature handling, expiry ordering, and Asia/Manila sales periods. Running against a real MySQL server, delivering real PayMongo checkout/webhook events, browser testing, and Railway deployment/volume persistence require credentials and services not included in this repository.
