const express = require("express");
const db = require("../db");
const { authenticate } = require("../middleware/auth");
const { positiveId } = require("../middleware/validate");
const { productShape } = require("./products");

const router = express.Router();
router.use(authenticate);

router.get("/", async (req, res) => {
  const [rows] = await db.execute(
    `SELECT p.id, p.name, c.name AS category, p.price, p.stock, p.rating, p.tag, p.image_url, p.on_sale
     FROM favorites f
     JOIN products p ON p.id = f.product_id
     JOIN categories c ON c.id = p.category_id
     WHERE f.user_id = ? AND p.on_sale = TRUE
     ORDER BY f.created_at DESC`,
    [req.user.id]
  );
  return res.json({ favorites: rows.map(productShape) });
});

router.post("/:productId", async (req, res) => {
  let productId;
  try {
    productId = positiveId(req.params.productId, "Product ID");
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const [products] = await db.execute(
    "SELECT id FROM products WHERE id = ? AND on_sale = TRUE",
    [productId]
  );
  if (!products[0]) return res.status(404).json({ error: "Product not found." });
  await db.execute(
    "INSERT IGNORE INTO favorites (user_id, product_id) VALUES (?, ?)",
    [req.user.id, productId]
  );
  return res.status(204).end();
});

router.delete("/:productId", async (req, res) => {
  let productId;
  try {
    productId = positiveId(req.params.productId, "Product ID");
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  await db.execute(
    "DELETE FROM favorites WHERE user_id = ? AND product_id = ?",
    [req.user.id, productId]
  );
  return res.status(204).end();
});

module.exports = router;
