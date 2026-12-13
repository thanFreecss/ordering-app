const express = require("express");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const db = require("../db");
const { authenticate } = require("../middleware/auth");
const { emailOrPhone, password, text } = require("../middleware/validate");

const router = express.Router();

function makeToken(user) {
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error("JWT_SECRET must be configured with at least 32 characters.");
  }
  return jwt.sign(
    { role: user.role },
    process.env.JWT_SECRET,
    { subject: String(user.id), expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}

function publicUser(user) {
  return { id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role };
}

router.post("/register", async (req, res) => {
  let name;
  let credentials;
  let userPassword;
  try {
    name = text(req.body && req.body.name, "Name", 100);
    credentials = emailOrPhone(req.body && req.body.identifier);
    userPassword = password(req.body && req.body.password);
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  try {
    const passwordHash = await bcrypt.hash(userPassword, 12);
    const [result] = await db.execute(
      "INSERT INTO users (name, email, phone, password_hash) VALUES (?, ?, ?, ?)",
      [name, credentials.email, credentials.phone, passwordHash]
    );
    const user = {
      id: result.insertId,
      name,
      email: credentials.email,
      phone: credentials.phone,
      role: "customer"
    };
    return res.status(201).json({ token: makeToken(user), user: publicUser(user) });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return res.status(409).json({ error: "An account already uses that email or phone number." });
    }
    throw error;
  }
});

router.post("/login", async (req, res) => {
  let credentials;
  let userPassword;
  try {
    credentials = emailOrPhone(req.body && req.body.identifier);
    if (typeof (req.body && req.body.password) !== "string" ||
        Buffer.byteLength(req.body.password, "utf8") > 72) {
      throw new TypeError("Enter a valid password.");
    }
    userPassword = req.body.password;
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const [rows] = await db.execute(
    "SELECT id, name, email, phone, password_hash, role FROM users WHERE email = ? OR phone = ? LIMIT 1",
    [credentials.email, credentials.phone]
  );
  const user = rows[0];
  if (!user || !(await bcrypt.compare(userPassword, user.password_hash))) {
    return res.status(401).json({ error: "Email, phone, or password is incorrect." });
  }
  return res.json({ token: makeToken(user), user: publicUser(user) });
});

router.get("/me", authenticate, async (req, res) => {
  const [rows] = await db.execute(
    "SELECT id, name, email, phone, role FROM users WHERE id = ? LIMIT 1",
    [req.user.id]
  );
  if (!rows[0]) {
    return res.status(401).json({ error: "Your account is no longer available." });
  }
  return res.json({ user: publicUser(rows[0]) });
});

module.exports = router;
