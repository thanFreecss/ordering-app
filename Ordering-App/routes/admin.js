const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const express = require("express");
const multer = require("multer");
const db = require("../db");
const { authenticate, requireRole } = require("../middleware/auth");
const { positiveId, text } = require("../middleware/validate");
const { cancelUserOrder } = require("../services/orderService");
const { expireOrderSession } = require("../services/paymentService");
const { getManilaRange, salesSeries } = require("../services/adminService");

const router = express.Router();
router.use(authenticate, requireRole("admin"));

const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || path.join(__dirname, "..", "uploads"));
const allowedTypes = new Map([
  ["image/jpeg", ".jpg"],
  ["image/png", ".png"],
  ["image/webp", ".webp"]
]);
const upload = multer({
  storage: multer.diskStorage({
    destination(_req, _file, callback) {
      fs.mkdir(uploadDirectory, { recursive: true }, error => callback(error, uploadDirectory));
    },
    filename(_req, file, callback) {
      callback(null, `${crypto.randomUUID()}${allowedTypes.get(file.mimetype) || ".bin"}`);
    }
  }),
  limits: { fileSize: Number(process.env.MAX_UPLOAD_BYTES || 5 * 1024 * 1024), files: 1 },
  fileFilter(_req, file, callback) {
    if (!allowedTypes.has(file.mimetype)) {
      const error = new TypeError("Upload a JPG, PNG, or WebP image.");
      error.status = 400;
      return callback(error);
    }
    return callback(null, true);
  }
});

function numericId(value, label) {
  try {
    return positiveId(value, label);
  } catch (error) {
    error.status = 400;
    throw error;
  }
}

function validateProduct(body) {
  const name = text(body.name, "Product name", 200);
  const description = text(body.description, "Description", 2000, false);
  const category = text(body.category, "Category", 60);
  const priceText = String(body.price);
  if (!/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(priceText)) {
    throw new TypeError("Price must be from PHP 1.00 to PHP 10,000,000.00.");
  }
  const [wholePesos, fraction = ""] = priceText.split(".");
  const priceCents = Number(wholePesos) * 100 + Number(fraction.padEnd(2, "0"));
  if (!Number.isSafeInteger(priceCents) || priceCents < 100 || priceCents > 1000000000) {
    throw new TypeError("Price must be from PHP 1.00 to PHP 10,000,000.00.");
  }
  const stockText = String(body.stock);
  if (!/^(?:0|[1-9]\d*)$/.test(stockText)) {
    throw new TypeError("Stock must be a whole number between 0 and 1,000,000.");
  }
  const stock = Number(stockText);
  if (!Number.isSafeInteger(stock) || stock > 1000000) {
    throw new TypeError("Stock must be a whole number between 0 and 1,000,000.");
  }
  const onSale = body.onSale === undefined ? true : body.onSale;
  if (typeof onSale !== "boolean") {
    throw new TypeError("onSale must be true or false.");
  }
  const image = body.image == null || body.image === "" ? null : validateImageUrl(body.image);
  const tag = text(body.tag, "Product tag", 40, false);
  return { name, description, category, price: priceCents / 100, stock, image, tag, onSale };
}

function validateImageUrl(value) {
  const image = text(value, "Image", 1000);
  if (/^\/uploads\/[a-zA-Z0-9._-]+$/.test(image)) return image;
  let url;
  try {
    url = new URL(image);
  } catch (_error) {
    throw new TypeError("Image must be a store upload or an Unsplash image URL.");
  }
  if (url.protocol !== "https:" || url.hostname !== "images.unsplash.com" ||
      !/^\/photo-[a-zA-Z0-9_-]+$/.test(url.pathname)) {
    throw new TypeError("Image must be a store upload or an Unsplash image URL.");
  }
  return url.toString();
}

function validImageSignature(buffer, mime) {
  if (mime === "image/jpeg") return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  if (mime === "image/png") return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  return mime === "image/webp" && buffer.length >= 12 &&
    buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP";
}

router.get("/categories", async (_req, res) => {
  const [categories] = await db.execute("SELECT id, name, slug FROM categories ORDER BY name");
  return res.json({ categories });
});

router.post("/categories", async (req, res) => {
  let name;
  try {
    name = text(req.body && req.body.name, "Category name", 60);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!slug) return res.status(400).json({ error: "Category name must contain English letters or numbers." });
  try {
    const [result] = await db.execute(
      "INSERT INTO categories (name, slug) VALUES (?, ?)",
      [name, slug]
    );
    return res.status(201).json({ category: { id: result.insertId, name, slug } });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "A category with that name already exists." });
    }
    throw error;
  }
});

router.put("/categories/:id", async (req, res) => {
  let id;
  let name;
  try {
    id = numericId(req.params.id, "Category ID");
    name = text(req.body && req.body.name, "Category name", 60);
  } catch (error) {
    return res.status(error.status || 400).json({ error: error.message });
  }
  const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  if (!slug) return res.status(400).json({ error: "Category name must contain English letters or numbers." });
  try {
    const [result] = await db.execute(
      "UPDATE categories SET name = ?, slug = ? WHERE id = ?",
      [name, slug, id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Category not found." });
    return res.json({ category: { id, name, slug } });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "A category with that name already exists." });
    }
    throw error;
  }
});

router.delete("/categories/:id", async (req, res) => {
  let id;
  try {
    id = numericId(req.params.id, "Category ID");
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  try {
    const [result] = await db.execute("DELETE FROM categories WHERE id = ?", [id]);
    if (!result.affectedRows) return res.status(404).json({ error: "Category not found." });
    return res.status(204).end();
  } catch (error) {
    if (error.code === "ER_ROW_IS_REFERENCED_2") {
      return res.status(409).json({ error: "Move or remove this category’s products before deleting it." });
    }
    throw error;
  }
});

router.get("/products", async (_req, res) => {
  const [products] = await db.execute(
    `SELECT p.id, p.name, p.description, c.name AS category, p.price, p.stock,
            p.rating, p.tag, p.image_url, p.on_sale
     FROM products p JOIN categories c ON c.id = p.category_id
     ORDER BY p.name`
  );
  return res.json({
    products: products.map(product => ({
      id: product.id,
      name: product.name,
      description: product.description || "",
      category: product.category,
      price: Number(product.price),
      stock: product.stock,
      rating: product.rating === null ? "" : Number(product.rating).toFixed(1),
      tag: product.tag || "",
      image: product.image_url || "",
      onSale: Boolean(product.on_sale)
    }))
  });
});

async function saveProduct(req, res, isUpdate) {
  let id;
  let product;
  try {
    if (isUpdate) id = numericId(req.params.id, "Product ID");
    product = validateProduct(req.body || {});
  } catch (error) {
    return res.status(error.status || 400).json({ error: error.message });
  }
  const [categories] = await db.execute("SELECT id FROM categories WHERE name = ?", [product.category]);
  if (!categories[0]) return res.status(400).json({ error: "Choose an existing category." });
  if (isUpdate) {
    const [result] = await db.execute(
      `UPDATE products SET category_id = ?, name = ?, description = ?, price = ?,
       stock = ?, tag = ?, image_url = ?, on_sale = ?
       WHERE id = ?`,
      [categories[0].id, product.name, product.description, product.price, product.stock,
        product.tag, product.image, product.onSale, id]
    );
    if (!result.affectedRows) return res.status(404).json({ error: "Product not found." });
    return res.json({ product: { id, ...product } });
  }
  const [result] = await db.execute(
    `INSERT INTO products
     (category_id, name, description, price, stock, tag, image_url, on_sale)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [categories[0].id, product.name, product.description, product.price, product.stock,
      product.tag, product.image, product.onSale]
  );
  return res.status(201).json({ product: { id: result.insertId, ...product } });
}

router.post("/products", (req, res) => saveProduct(req, res, false));
router.put("/products/:id", (req, res) => saveProduct(req, res, true));

router.patch("/products/:id/sale", async (req, res) => {
  let id;
  if (typeof (req.body && req.body.onSale) !== "boolean") {
    return res.status(400).json({ error: "onSale must be true or false." });
  }
  try {
    id = numericId(req.params.id, "Product ID");
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const [result] = await db.execute(
    "UPDATE products SET on_sale = ? WHERE id = ?",
    [req.body.onSale, id]
  );
  if (!result.affectedRows) return res.status(404).json({ error: "Product not found." });
  return res.json({ id, onSale: req.body.onSale });
});

router.patch("/products/:id/stock", async (req, res) => {
  let id;
  const adjustment = Number(req.body && req.body.adjustment);
  if (!Number.isSafeInteger(adjustment) || adjustment === 0 || Math.abs(adjustment) > 1000000) {
    return res.status(400).json({ error: "Stock adjustment must be a non-zero whole number." });
  }
  try {
    id = numericId(req.params.id, "Product ID");
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const [result] = await db.execute(
    "UPDATE products SET stock = stock + ? WHERE id = ? AND stock + ? >= 0",
    [adjustment, id, adjustment]
  );
  if (!result.affectedRows) {
    const [products] = await db.execute("SELECT id FROM products WHERE id = ?", [id]);
    return res.status(products[0] ? 409 : 404).json({
      error: products[0] ? "Stock cannot be adjusted below zero." : "Product not found."
    });
  }
  const [products] = await db.execute("SELECT id, stock FROM products WHERE id = ?", [id]);
  return res.json({ id, stock: products[0].stock });
});

router.delete("/products/:id", async (req, res) => {
  let id;
  try {
    id = numericId(req.params.id, "Product ID");
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const [result] = await db.execute("DELETE FROM products WHERE id = ?", [id]);
  if (!result.affectedRows) return res.status(404).json({ error: "Product not found." });
  return res.status(204).end();
});

router.post("/products/:id/image", upload.single("image"), async (req, res) => {
  let id;
  try {
    id = numericId(req.params.id, "Product ID");
  } catch (error) {
    if (req.file) await fs.promises.unlink(req.file.path);
    return res.status(400).json({ error: error.message });
  }
  if (!req.file) return res.status(400).json({ error: "Choose an image to upload." });
  const signature = Buffer.alloc(12);
  const file = await fs.promises.open(req.file.path, "r");
  let bytesRead;
  try {
    ({ bytesRead } = await file.read(signature, 0, signature.length, 0));
  } finally {
    await file.close();
  }
  if (!validImageSignature(signature.subarray(0, bytesRead), req.file.mimetype)) {
    await fs.promises.unlink(req.file.path);
    return res.status(400).json({ error: "The uploaded file is not a valid image." });
  }
  const imageUrl = `/uploads/${req.file.filename}`;
  const [result] = await db.execute("UPDATE products SET image_url = ? WHERE id = ?", [imageUrl, id]);
  if (!result.affectedRows) {
    await fs.promises.unlink(req.file.path);
    return res.status(404).json({ error: "Product not found." });
  }
  return res.json({ imageUrl });
});

router.get("/orders", async (req, res) => {
  const statuses = ["pending", "paid", "preparing", "delivered", "cancelled", "expired"];
  const terms = [];
  const params = [];
  if (req.query.status && req.query.status !== "all") {
    if (!statuses.includes(req.query.status)) return res.status(400).json({ error: "Invalid order status filter." });
    terms.push("o.status = ?");
    params.push(req.query.status);
  }
  if (req.query.search) {
    let search;
    try {
      search = text(req.query.search, "Search", 100);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    terms.push("(CAST(o.id AS CHAR) LIKE ? OR u.name LIKE ? OR u.phone LIKE ? OR u.email LIKE ?)");
    params.push(...Array(4).fill(`%${search}%`));
  }
  const where = terms.length ? `WHERE ${terms.join(" AND ")}` : "";
  const [rows] = await db.execute(
    `SELECT o.id, o.created_at, o.status, o.total, o.payment_method, o.address,
            u.name AS customer, GROUP_CONCAT(CONCAT(oi.product_name, ' × ', oi.quantity)
              ORDER BY oi.id SEPARATOR ', ') AS items
     FROM orders o
     JOIN users u ON u.id = o.user_id
     LEFT JOIN order_items oi ON oi.order_id = o.id
     ${where}
     GROUP BY o.id
     ORDER BY o.created_at DESC
     LIMIT 200`,
    params
  );
  const formatter = new Intl.DateTimeFormat("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  });
  return res.json({
    orders: rows.map(order => ({
      id: String(order.id),
      customer: order.customer,
      initials: order.customer.split(/\s+/).slice(0, 2).map(part => part[0] || "").join("").toUpperCase(),
      total: Number(order.total),
      status: order.status,
      time: formatter.format(new Date(order.created_at)),
      method: order.payment_method,
      items: order.items || "",
      address: order.address
    }))
  });
});

router.patch("/orders/:id/status", async (req, res) => {
  let id;
  let status;
  try {
    id = numericId(req.params.id, "Order ID");
    status = text(req.body && req.body.status, "Status", 20);
  } catch (error) {
    return res.status(error.status || 400).json({ error: error.message });
  }
  if (status === "cancelled") {
    try {
      const result = await cancelUserOrder(db, {
        orderId: id,
        userId: null,
        expireSession: (sessionId, orderId) => expireOrderSession(
          orderId,
          sessionId,
          process.env.PAYMONGO_SECRET_KEY
        )
      });
      if (result.error) return res.status(result.status).json({ error: result.error });
      return res.json({ id: String(id), status: "cancelled" });
    } catch (error) {
      if (error.statusCode) {
        return res.status(409).json({ error: "Payment is processing; the order cannot be cancelled yet." });
      }
      throw error;
    }
  }

  if (status === "paid") {
    return res.status(400).json({ error: "An order can only be marked paid by a verified PayMongo webhook." });
  }
  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      "SELECT status, payment_method FROM orders WHERE id = ? FOR UPDATE",
      [id]
    );
    const order = orders[0];
    if (!order) {
      await connection.rollback();
      return res.status(404).json({ error: "Order not found." });
    }
    const allowed = status === "preparing"
      ? order.status === "paid" || (order.status === "pending" && order.payment_method === "cash_on_delivery")
      : status === "delivered" && order.status === "preparing";
    if (!allowed) {
      await connection.rollback();
      return res.status(409).json({ error: "That order status change is not allowed." });
    }
    await connection.execute(
      `UPDATE orders SET status = ?,
       delivered_at = CASE WHEN ? = 'delivered' THEN UTC_TIMESTAMP() ELSE delivered_at END
       WHERE id = ?`,
      [status, status, id]
    );
    await connection.commit();
    return res.json({ id: String(id), status });
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
});

router.get("/sales", async (req, res) => {
  const period = String(req.query.period || "week").toLowerCase();
  if (!["day", "week", "month"].includes(period)) {
    return res.status(400).json({ error: "Period must be day, week, or month." });
  }
  const { start, end } = getManilaRange(period);
  const timestamp = alias =>
    `CASE WHEN ${alias}payment_method = 'cash_on_delivery' THEN ${alias}delivered_at ELSE ${alias}paid_at END`;
  const completed = alias =>
    `((${alias}payment_method = 'cash_on_delivery' AND ${alias}status = 'delivered' AND ${alias}delivered_at IS NOT NULL)
      OR (${alias}payment_method <> 'cash_on_delivery' AND ${alias}status IN ('paid', 'preparing', 'delivered') AND ${alias}paid_at IS NOT NULL))`;
  const [totals] = await db.execute(
    `SELECT COALESCE(SUM(total), 0) AS revenue, COUNT(*) AS order_count
     FROM orders WHERE ${completed("")} AND ${timestamp("")} >= ? AND ${timestamp("")} < ?`,
    [start, end]
  );
  const bucket = period === "day"
    ? `FLOOR(HOUR(CONVERT_TZ(${timestamp("")}, '+00:00', '+08:00')) / 4)`
    : period === "week"
      ? `DATE_FORMAT(CONVERT_TZ(${timestamp("")}, '+00:00', '+08:00'), '%Y-%m-%d')`
      : `FLOOR((DAYOFMONTH(CONVERT_TZ(${timestamp("")}, '+00:00', '+08:00')) - 1) / 5)`;
  const [seriesRows] = await db.execute(
    `SELECT ${bucket} AS bucket, COALESCE(SUM(total), 0) AS revenue
     FROM orders
     WHERE ${completed("")} AND ${timestamp("")} >= ? AND ${timestamp("")} < ?
     GROUP BY bucket ORDER BY bucket`,
    [start, end]
  );
  const [topProducts] = await db.execute(
    `SELECT oi.product_name AS name, SUM(oi.quantity) AS quantity,
            SUM(oi.quantity * oi.unit_price) AS revenue
     FROM orders o JOIN order_items oi ON oi.order_id = o.id
     WHERE ${completed("o.")} AND ${timestamp("o.")} >= ? AND ${timestamp("o.")} < ?
     GROUP BY oi.product_name ORDER BY quantity DESC LIMIT 5`,
    [start, end]
  );
  const [pending] = await db.execute("SELECT COUNT(*) AS count FROM orders WHERE status = 'pending'");
  const [lowStock] = await db.execute("SELECT COUNT(*) AS count FROM products WHERE stock > 0 AND stock < 5");
  return res.json({
    period,
    revenue: Number(totals[0].revenue),
    orderCount: Number(totals[0].order_count),
    pendingOrders: Number(pending[0].count),
    lowStockItems: Number(lowStock[0].count),
    series: salesSeries(period, seriesRows, start),
    topProducts: topProducts.map(product => ({
      name: product.name,
      quantity: Number(product.quantity),
      revenue: Number(product.revenue)
    }))
  });
});

module.exports = router;
