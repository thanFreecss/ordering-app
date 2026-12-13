# Ordering Platform – System Structure & Initial Visualization

> English only (Chinese / i18n / WeChat Pay / Alipay removed from scope).
> Customer app: mobile-first, responsive to web. Admin dashboard: Material Design.

---

## 1. Overview

A simple online ordering platform for Philippine customers. Users browse a menu, add items to the cart, and pay via PayMongo (GCash, Maya, QR Ph, Card). Admins manage products, inventory, and orders, and view sales from a dashboard.

| | |
|---|---|
| **Target users** | Philippines |
| **Hosting** | Railway (Singapore region) |
| **Language** | English |
| **Customer UI** | Mobile-first, scales up to web |
| **Admin UI** | Material Design |

---

## 2. Tech Stack

| Layer | Choice |
|---|---|
| **Customer frontend** | HTML + Tailwind CSS (CDN) + Vanilla JS |
| **Admin frontend** | HTML + Material Design (Material Web Components via CDN) + Vanilla JS |
| **Backend** | Node.js 22 + Express |
| **Database** | MySQL (Railway managed) |
| **Auth** | JWT (phone/email + password) |
| **Payments** | PayMongo |
| **Hosting** | Railway (Singapore) |
| **Domain** | .com (GoDaddy or Railway custom domain) |
| **SSL** | Automatic (Railway / Cloudflare) |

---

## 3. High-Level Architecture

```
┌──────────────────────┐        ┌──────────────────────┐
│  Customer App        │        │  Admin Dashboard     │
│  (Tailwind, mobile-  │        │  (Material Design)   │
│   first, responsive) │        │                      │
└──────────┬───────────┘        └──────────┬───────────┘
           │  HTTPS / JSON (JWT)           │
           └──────────────┬────────────────┘
                          ▼
              ┌───────────────────────┐
              │   Express API         │
              │   routes/             │
              │   middleware/ (JWT,   │
              │   role, validation)   │
              └───────┬───────┬───────┘
                      │       │
                      ▼       ▼
        ┌────────────────┐  ┌───────────────────┐
        │ MySQL          │  │ paymentService.js │
        │ (Railway)      │  │ (ALL PayMongo     │
        └────────────────┘  │  logic lives here)│
                            └─────────┬─────────┘
                                      ▼
                              ┌──────────────┐
                              │ PayMongo API │
                              └──────┬───────┘
                                     │ webhook
                                     ▼
                       POST /api/payments/webhook
```

---

## 4. Features

### 4.1 Customer

| Feature | Details |
|---|---|
| **Register / Login** | Phone or email + password, JWT session |
| **Browse products** | Grid with image, name, price, stock badge, category filter, search |
| **Favorites** | Save products for quick access |
| **Cart** | Add/remove, quantity, running total, persisted in localStorage |
| **Checkout** | Address, notes, payment method selection |
| **Payment** | Redirect to PayMongo hosted checkout (GCash, Maya, QR Ph, Card) |
| **Order history** | Past orders with status timeline and re-order button |

### 4.2 Admin

| Feature | Details |
|---|---|
| **Order monitoring** | Live list, status change (pending → paid → preparing → delivered) |
| **Sales overview** | Daily / weekly / monthly revenue, top products, total orders |
| **Inventory management** | Product CRUD, stock count, low-stock alert, category management |
| **Product listing** | Toggle on/off sale, set price, upload image, set stock |

---

## 5. UI Visualization

### 5.1 Customer App – Web view (≥ 1024px)

Left sidebar navigation, top bar with search + profile, 4-column product grid, floating cart button.

```
┌──────┬──────────────────────────────────────────────┐
│ Logo │  Search..................          👤 Profile │
├──────┼──────────────────────────────────────────────┤
│      │  Categories: [All] [Meals] [Drinks] [Snacks]  │
│ Home │                                              │
│ Menu │  ┌────┐ ┌────┐ ┌────┐ ┌────┐                 │
│Orders│  │img │ │img │ │img │ │img │                 │
│Favor.│  │Name│ │Name│ │Name│ │Name│   4-column grid │
│      │  │₱.. │ │₱.. │ │₱.. │ │₱.. │                 │
│      │  └────┘ └────┘ └────┘ └────┘                 │
│      │                                              │
│      │                                      ┌─────┐ │
│      │                                      │ 🛒 2│ │  ← Floating cart
└──────┴──────────────────────────────────────└─────┘─┘
```

### 5.2 Customer App – Mobile view (< 640px)

Sidebar collapses into a bottom tab bar. Grid drops to 2 columns. Search and profile stay in the top bar. Cart stays as a floating button above the tab bar.

```
┌──────────────────────────┐
│ Logo                  👤 │
│ ┌──────────────────────┐ │
│ │ 🔍 Search...         │ │
│ └──────────────────────┘ │
│ [All][Meals][Drinks]  ›› │  ← horizontal scroll chips
│                          │
│ ┌────────┐  ┌────────┐   │
│ │  img   │  │  img   │   │
│ │ Name   │  │ Name   │   │
│ │ ₱..  + │  │ ₱..  + │   │  ← 2-column grid
│ └────────┘  └────────┘   │
│ ┌────────┐  ┌────────┐   │
│ │  img   │  │  img   │   │
│ │ Name   │  │ Name   │   │
│ │ ₱..  + │  │ ₱..  + │   │
│ └────────┘  └────────┘   │
│                  ┌─────┐ │
│                  │ 🛒 2│ │  ← Floating cart
│                  └─────┘ │
├──────────────────────────┤
│ 🏠Home 📖Menu 🧾Orders ♥ │  ← bottom tab bar
└──────────────────────────┘
```

### 5.3 Responsive Behavior

| Element | Mobile (< 640px) | Tablet (640–1023px) | Web (≥ 1024px) |
|---|---|---|---|
| **Navigation** | Bottom tab bar | Bottom tab bar or collapsed rail | Left sidebar |
| **Product grid** | 2 columns | 3 columns | 4 columns |
| **Categories** | Horizontal scroll chips | Chips | Chips (full row) |
| **Search** | Full-width row under header | In header | In header |
| **Cart** | Floating button above tab bar | Floating button | Floating button (bottom-right) |
| **Cart detail** | Full-screen page | Slide-over panel | Slide-over panel |
| **Checkout** | Single column | Single column | Two columns (form + summary) |

Tailwind breakpoints: `sm:` 640px, `lg:` 1024px. Example grid: `grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4`.

### 5.4 Product Card

```
┌──────────────┐
│    image     │
│              │
│ [Low stock]  │  ← stock badge (optional)
├──────────────┤
│ Product Name │
│ ₱120.00    + │  ← add-to-cart
└──────────────┘
```

### 5.5 Customer Flow

```
Home / Menu ──► Product ──► Add to cart ──► Cart ──► Checkout
                                                       │
                                                       ▼
                                             PayMongo hosted page
                                          (GCash / Maya / QR Ph / Card)
                                                       │
                                                       ▼
                                          Order status page ──► Order history
```

### 5.6 Admin Dashboard – Material Design

Material Design layout: top app bar, navigation drawer (rail on small screens), card-based content, FAB for primary action, data tables with filter chips.

**Dashboard (sales overview)**

```
┌────────────────────────────────────────────────────────────┐
│ ☰  Admin Dashboard                         🔔   👤 Admin   │  ← Top app bar
├──────────────┬─────────────────────────────────────────────┤
│              │                                             │
│ 📊 Dashboard │ ┌─────────┐ ┌─────────┐ ┌─────────┐ ┌──────┐│
│ 🧾 Orders    │ │Revenue  │ │Orders   │ │Pending  │ │Low   ││
│ 📦 Products  │ │₱12,400  │ │ 58      │ │ 4       │ │stock ││
│ 🗂 Categories│ │today    │ │today    │ │         │ │ 3    ││
│ 📈 Sales     │ └─────────┘ └─────────┘ └─────────┘ └──────┘│
│              │                                             │
│ ──────────── │ ┌──────────────────────────┐ ┌────────────┐ │
│ ⚙ Settings  │ │ Revenue  [Day|Week|Month]│ │ Top        │ │
│ ⎋ Logout    │ │      ▂ ▄ ▃ ▆ █ ▅ ▇       │ │ products   │ │
│              │ │                          │ │ 1. ……  42  │ │
│              │ │                          │ │ 2. ……  31  │ │
│              │ └──────────────────────────┘ │ 3. ……  27  │ │
│              │                              └────────────┘ │
│              │ Recent orders                               │
│              │ ┌─────────────────────────────────────────┐ │
│              │ │ #1042  Juan D.  ₱450  [Paid]      ⋮     │ │
│              │ │ #1041  Maria S. ₱220  [Preparing] ⋮     │ │
│              │ └─────────────────────────────────────────┘ │
└──────────────┴─────────────────────────────────────────────┘
```

**Orders**

```
┌────────────────────────────────────────────────────────────┐
│ ☰  Orders                                  🔔   👤 Admin   │
├──────────────┬─────────────────────────────────────────────┤
│ (drawer)     │ [All][Pending][Paid][Preparing][Delivered]  │
│              │ 🔍 Search order / customer     📅 Date range │
│              │ ┌─────────────────────────────────────────┐ │
│              │ │ #    Customer   Total  Status   Action  │ │
│              │ │ 1042 Juan D.    ₱450   Paid     [▾ Next]│ │
│              │ │ 1041 Maria S.   ₱220   Preparing[▾ Next]│ │
│              │ │ 1040 Ana R.     ₱610   Delivered   ⋮    │ │
│              │ └─────────────────────────────────────────┘ │
│              │ Rows per page: 20   1–20 of 58   ‹  ›       │
└──────────────┴─────────────────────────────────────────────┘
```

**Products / Inventory**

```
┌────────────────────────────────────────────────────────────┐
│ ☰  Products                                🔔   👤 Admin   │
├──────────────┬─────────────────────────────────────────────┤
│ (drawer)     │ [All][Meals][Drinks][Snacks]   🔍 Search     │
│              │ ┌─────────────────────────────────────────┐ │
│              │ │ img  Name        ₱     Stock  On sale   │ │
│              │ │ ▢    Chicken     ₱120  24     ◉━━ ✏ 🗑  │ │
│              │ │ ▢    Iced Tea    ₱60   3 ⚠    ◉━━ ✏ 🗑  │ │
│              │ │ ▢    Chips       ₱45   0      ━━○ ✏ 🗑  │ │
│              │ └─────────────────────────────────────────┘ │
│              │                                       ┌───┐ │
│              │                                       │ ＋ │ │  ← FAB: add product
└──────────────┴───────────────────────────────────────└───┘─┘
```

Admin on mobile: drawer becomes a modal navigation drawer (☰), tables become card lists.

**Material Design notes**

| Component | Use |
|---|---|
| Top app bar | Page title, notifications, profile menu |
| Navigation drawer / rail | Dashboard, Orders, Products, Categories, Sales |
| Cards (elevated / outlined) | KPI tiles, charts, recent orders |
| Data table | Orders, products |
| Filter chips | Status and category filters |
| Switch | On-sale toggle |
| FAB | Add product |
| Dialog / side sheet | Edit product, adjust stock, confirm delete |
| Snackbar | "Order updated", "Stock adjusted" |
| Badges | Low-stock alert, pending orders count |

---

## 6. File Structure

```
/
├── package.json
├── server.js
├── db.js
├── .env
├── routes/
│   ├── auth.js
│   ├── products.js
│   ├── orders.js
│   ├── payments.js
│   └── admin.js
├── services/
│   └── paymentService.js      ← ALL PayMongo logic
├── middleware/
│   ├── auth.js                ← JWT verify + role check
│   └── validate.js            ← input validation
├── public/
│   ├── index.html             ← landing / browse (menu grid)
│   ├── favorites.html
│   ├── cart.html
│   ├── checkout.html
│   ├── history.html
│   ├── login.html
│   ├── register.html
│   ├── admin/                 ← Material Design
│   │   ├── dashboard.html     ← sales overview
│   │   ├── orders.html
│   │   └── products.html
│   ├── js/
│   │   ├── app.js             ← main frontend logic
│   │   ├── cart.js
│   │   ├── checkout.js
│   │   └── admin.js
│   ├── css/
│   │   └── custom.css         ← optional overrides
│   └── images/
└── sql/
    └── schema.sql             ← initial DB setup
```

---

## 7. Database Schema (MySQL)

```sql
-- Users
CREATE TABLE users (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(100),
  phone VARCHAR(20) UNIQUE,
  email VARCHAR(100) UNIQUE,
  password_hash VARCHAR(255),
  role ENUM('customer', 'admin') DEFAULT 'customer',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Products
CREATE TABLE products (
  id INT AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(200),
  description TEXT,
  price DECIMAL(10,2),
  stock INT DEFAULT 0,
  image_url VARCHAR(500),
  category VARCHAR(50),
  on_sale BOOLEAN DEFAULT TRUE,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Favorites
CREATE TABLE favorites (
  user_id INT,
  product_id INT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, product_id),
  FOREIGN KEY (user_id) REFERENCES users(id),
  FOREIGN KEY (product_id) REFERENCES products(id)
);

-- Orders
CREATE TABLE orders (
  id INT AUTO_INCREMENT PRIMARY KEY,
  user_id INT,
  total DECIMAL(10,2),
  status ENUM('pending','paid','preparing','delivered','payment_failed','refunded') DEFAULT 'pending',
  address TEXT,
  notes TEXT,
  payment_intent_id VARCHAR(100),
  paid_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- Order Items
CREATE TABLE order_items (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT,
  product_id INT,
  qty INT,
  price_at_purchase DECIMAL(10,2),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (product_id) REFERENCES products(id)
);

-- Payments
CREATE TABLE payments (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT,
  provider ENUM('paymongo') DEFAULT 'paymongo',
  intent_id VARCHAR(100),
  method VARCHAR(50),
  amount DECIMAL(10,2),
  status ENUM('pending','paid','failed','refunded'),
  paid_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

-- Webhook Deduplication
CREATE TABLE processed_webhooks (
  event_id VARCHAR(255) PRIMARY KEY,
  provider VARCHAR(20) DEFAULT 'paymongo',
  processed_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- Payment Audit Log
CREATE TABLE payment_log (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_id INT,
  event VARCHAR(50),
  details JSON,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### Entity Relationships

```
users ──< orders ──< order_items >── products
              │                          │
              ├──< payments              └──< favorites >── users
              └──< payment_log
processed_webhooks (standalone, dedupe by event_id)
```

---

## 8. API Endpoints

### Public

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/products` | Browse (filter: category, on_sale, search) |
| GET | `/api/products/:id` | Single product detail |

### Auth

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Create account |
| POST | `/api/auth/login` | Login → returns JWT |

### User (JWT required)

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/orders` | Create order (validates stock, calculates total) |
| GET | `/api/orders` | User's order history |
| GET | `/api/orders/:id` | Single order detail |
| GET | `/api/favorites` | List favorites |
| POST | `/api/favorites/:productId` | Add favorite |
| DELETE | `/api/favorites/:productId` | Remove favorite |
| POST | `/api/payments/create` | Create PayMongo intent (via paymentService) |
| POST | `/api/payments/webhook` | PayMongo webhook (no auth, signature-verified) |

### Admin (JWT + role = admin)

| Method | Endpoint | Description |
|---|---|---|
| GET | `/api/admin/orders` | All orders (filter by status, date) |
| PATCH | `/api/admin/orders/:id` | Update order status |
| GET | `/api/admin/sales` | Aggregated stats (revenue, top products) |
| GET | `/api/admin/products` | All products |
| POST | `/api/admin/products` | Create product |
| PUT | `/api/admin/products/:id` | Update product |
| DELETE | `/api/admin/products/:id` | Delete product |
| PATCH | `/api/admin/products/:id/stock` | Adjust stock |

> The favorites table and endpoints are an addition: the original doc has no Favorites feature, but your layout has a "Favor." nav item, so I added the minimum needed to support it.

---

## 9. Payment Middleware (Structure)

```
Frontend
   │
   ▼
Route (thin: validate input, call service, return response)
   │
   ▼
┌─────────────────────────────────────────────────┐
│  paymentService.js                              │
│                                                 │
│  CREATE:                                        │
│    1. Check order exists & status = "pending"   │
│    2. Idempotency key = "order-{id}-intent"     │
│    3. Call PayMongo → get client_key            │
│    4. Save intent_id to order                   │
│    5. Return client_key to frontend             │
│                                                 │
│  WEBHOOK:                                       │
│    1. Verify signature                          │
│    2. Deduplicate (processed_webhooks table)    │
│    3. Update order status (pending → paid)      │
│    4. Decrement stock (WHERE stock >= qty)      │
│    5. Log to payment_log                        │
│                                                 │
│  REFUND (future):                               │
│    1. Check order status = "paid"               │
│    2. Idempotency key = "order-{id}-refund-1"   │
│    3. Call PayMongo refund                      │
│    4. Update order status                       │
└─────────────────────────────────────────────────┘
   │
   ▼
PayMongo API
```

**Rules**

- Never call PayMongo directly from a route
- All state transitions use `WHERE status = 'pending'` (prevents double-processing)
- Stock decrement uses `WHERE stock >= qty` (prevents negative stock)
- Webhook returns 200 immediately, processes async

### Order Status Lifecycle

```
pending ──► paid ──► preparing ──► delivered
   │          │
   ▼          ▼
payment_failed  refunded
```

---

## 10. Railway Hosting Setup

1. Sign up at railway.app, create a project, connect the GitHub repo
2. Railway auto-runs `npm install`, `npm run build` (if defined), then `node server.js`
3. Add MySQL: Dashboard → New → Database → MySQL
4. Set environment variables:

| Variable | Value |
|---|---|
| `DATABASE_URL` | (from Railway MySQL) |
| `PAYMONGO_SECRET_KEY` | `sk_live_xxxxx` |
| `PAYMONGO_PUBLIC_KEY` | `pk_live_xxxxx` |
| `PAYMONGO_WEBHOOK_SECRET` | `whsec_xxxxx` |
| `JWT_SECRET` | (random string) |
| `PORT` | (set by Railway) |

5. Custom domain: Settings → Networking → generate a free `*.up.railway.app` domain or add your own (A record / CNAME). SSL is automatic.
6. PayMongo webhook: `https://your-domain.com/api/payments/webhook`, events `payment.paid`, `payment.failed`

Optional `railway.json`:

```json
{
  "build": { "builder": "NIXPACKS" },
  "deploy": {
    "startCommand": "node server.js",
    "restartPolicyType": "ON_FAILURE",
    "restartPolicyMaxRetries": 10
  }
}
```

### Deployment Workflow

```
Write code ─► Push to GitHub ─► Railway builds & deploys ─► Live at yourdomain.com
                                                                  │
                                      PayMongo webhook fires on payment
                                                                  ▼
                                      Order status updates, stock decrements
```

---

## 11. Security Checklist

| Item | How |
|---|---|
| JWT auth | All user/admin routes require a valid token |
| Role-based access | Admin routes check `role === 'admin'` |
| Input validation | express-validator or manual checks on all POST/PUT |
| SQL injection | Parameterized queries (`?` placeholders in mysql2) |
| Payment security | Webhook signature verification, idempotency keys |
| CORS | Restrict to your domain only |
| Rate limiting | express-rate-limit on auth + payment endpoints |
| HTTPS | Automatic (Railway) |
| Secrets | Railway Variables only (never in code/repo) |

---

## 12. Cost Breakdown (Year 1)

| Item | USD | PHP |
|---|---|---|
| Railway app (Express) | $5/mo | ₱3,840/yr |
| Railway MySQL | $5/mo | ₱3,840/yr |
| Domain (.com) | $23/yr | ₱1,470/yr |
| PayMongo fees | 1.3–4% per transaction | Varies |
| **Total** | | **~₱9,150/yr** |

---

## 13. Roadmap

| Phase | Feature | Effort |
|---|---|---|
| **v1 (MVP)** | Browse, favorites, cart, order, PayMongo, admin dashboard | This doc |
| **v2** | Push notifications (order status), reviews, promo codes | +1–2 weeks |
| **v3** | Multi-store / multi-tenant, loyalty program | +4–6 weeks |

---

## 14. Handoff to Client

| Item | What they get |
|---|---|
| Railway dashboard login | View logs, restart, check DB |
| Domain login (GoDaddy) | Manage domain, DNS |
| PayMongo dashboard login | View transactions, payouts, refunds |
| 1-page cheat sheet | "How to update a product price", "How to view today's sales" |
