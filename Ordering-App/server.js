require("dotenv").config();

const express = require("express");
const helmet = require("helmet");
const path = require("node:path");
const { rateLimit } = require("express-rate-limit");
const db = require("./db");
const { expireUnpaidOrders } = require("./services/paymentService");

const authRoutes = require("./routes/auth");
const productRoutes = require("./routes/products").router;
const categoryRoutes = require("./routes/categories");
const favoriteRoutes = require("./routes/favorites");
const orderRoutes = require("./routes/orders");
const paymentRoutes = require("./routes/payments");
const adminRoutes = require("./routes/admin");

const app = express();
const root = __dirname;

app.set("trust proxy", 1);
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-eval'", "https://cdn.tailwindcss.com", "https://unpkg.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https://images.unsplash.com"],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      frameAncestors: ["'none'"]
    }
  },
  crossOriginResourcePolicy: { policy: "cross-origin" }
}));
app.use("/api/payments", paymentRoutes);
app.use(express.json({ limit: "1mb" }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Try again later." }
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/products", productRoutes);
app.use("/api/categories", categoryRoutes);
app.use("/api/favorites", favoriteRoutes);
app.use("/api/orders", orderRoutes);
app.use("/api/admin", adminRoutes);
app.get("/api/config", (_req, res) => {
  const deliveryFee = Number(process.env.DELIVERY_FEE_PHP || 0);
  if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
    return res.status(500).json({ error: "Delivery fee configuration is invalid." });
  }
  return res.json({ deliveryFee });
});
app.use("/admin", express.static(path.join(root, "admin")));
app.use("/uploads", express.static(path.resolve(process.env.UPLOAD_DIR || path.join(root, "uploads"))));
app.use(express.static(path.join(root, "public")));
app.get("/api/health", (_req, res) => res.json({ status: "ok" }));
app.use("/api", (_req, res) => res.status(404).json({ error: "API endpoint not found." }));
app.use((error, req, res, _next) => {
  console.error(error);
  if (res.headersSent) return;
  if (req.path.startsWith("/api/")) {
    const clientError = Number.isInteger(error.status) && error.status >= 400 && error.status < 500;
    const uploadLimitError = typeof error.code === "string" && error.code.startsWith("LIMIT_");
    if (clientError || uploadLimitError) {
      return res.status(clientError ? error.status : 400).json({
        error: error.message || "The uploaded file is invalid."
      });
    }
    return res.status(500).json({ error: "The request could not be completed." });
  }
  return res.status(500).send("An unexpected error occurred.");
});

const port = Number(process.env.PORT || 3000);
if (require.main === module) {
  app.listen(port, () => {
    console.log(`Goodfood API listening on port ${port}`);
    const expireDueOrders = () => expireUnpaidOrders(
      db,
      process.env.PAYMONGO_SECRET_KEY,
      process.env.APP_URL
    ).catch(error => console.error("Unpaid-order expiry failed:", error));
    expireDueOrders();
    setInterval(expireDueOrders, 60 * 1000).unref();
  });
}

module.exports = app;
