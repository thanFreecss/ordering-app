const express = require("express");
const db = require("../db");

const router = express.Router();

router.get("/", async (_req, res) => {
  const [rows] = await db.execute("SELECT id, name, slug FROM categories ORDER BY name");
  return res.json({ categories: rows });
});

module.exports = router;
