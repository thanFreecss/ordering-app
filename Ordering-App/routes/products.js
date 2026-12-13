const express = require("express");
const db = require("../db");
const { positiveId, text } = require("../middleware/validate");

const router = express.Router();

function productShape(row) {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    price: Number(row.price),
    stock: row.stock,
    rating: row.rating === null ? "" : Number(row.rating).toFixed(1),
    tag: row.tag || "",
    image: row.image_url || "",
    onSale: Boolean(row.on_sale)
  };
}

router.get("/", async (req, res) => {
  let search = "";
  let category = "";
  try {
    if (req.query.search !== undefined) search = text(req.query.search, "Search", 100, false) || "";
    if (req.query.category !== undefined) category = text(req.query.category, "Category", 60, false) || "";
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const terms = ["p.on_sale = TRUE"];
  const params = [];
  if (search) {
    terms.push("p.name LIKE ?");
    params.push(`%${search}%`);
  }
  if (category && category !== "All") {
    terms.push("c.name = ?");
    params.push(category);
  }
  const [rows] = await db.execute(
    `SELECT p.id, p.name, c.name AS category, p.price, p.stock, p.rating, p.tag, p.image_url, p.on_sale
     FROM products p JOIN categories c ON c.id = p.category_id
     WHERE ${terms.join(" AND ")}
     ORDER BY p.id`,
    params
  );
  return res.json({ products: rows.map(productShape) });
});

router.get("/:id", async (req, res) => {
  let id;
  try {
    id = positiveId(req.params.id, "Product ID");
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const [rows] = await db.execute(
    `SELECT p.id, p.name, c.name AS category, p.price, p.stock, p.rating, p.tag, p.image_url, p.on_sale
     FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.id = ? AND p.on_sale = TRUE`,
    [id]
  );
  if (!rows[0]) return res.status(404).json({ error: "Product not found." });
  return res.json({ product: productShape(rows[0]) });
});

module.exports = { router, productShape };
