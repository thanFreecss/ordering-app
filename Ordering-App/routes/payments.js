const express = require("express");
const { rateLimit } = require("express-rate-limit");
const db = require("../db");
const { authenticate } = require("../middleware/auth");
const { positiveId } = require("../middleware/validate");
const {
  createOrderCheckout,
  saveWebhookEvent,
  verifyWebhookSignature
} = require("../services/paymentService");

const router = express.Router();
const checkoutLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many payment requests. Try again later." }
});
const webhookLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false
});

router.post(
  "/webhook",
  webhookLimiter,
  express.raw({ type: "application/json", limit: "1mb" }),
  async (req, res) => {
    const signature = req.get("paymongo-signature");
    if (!verifyWebhookSignature(req.body, process.env.PAYMONGO_WEBHOOK_SECRET, signature)) {
      return res.status(401).json({ error: "Invalid webhook signature." });
    }
    let event;
    try {
      event = JSON.parse(req.body.toString("utf8"));
    } catch (_error) {
      return res.status(400).json({ error: "Invalid webhook JSON." });
    }
    await saveWebhookEvent(db, event);
    return res.status(200).json({ received: true });
  }
);

router.post("/checkout", express.json({ limit: "16kb" }), checkoutLimiter, authenticate, async (req, res) => {
  let orderId;
  try {
    orderId = positiveId(req.body && req.body.orderId, "Order ID");
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const result = await createOrderCheckout(db, {
    orderId,
    userId: req.user.id,
    appUrl: process.env.APP_URL,
    secretKey: process.env.PAYMONGO_SECRET_KEY
  });
  if (result.error) {
    return res.status(result.status).json({ error: result.error });
  }
  return res.status(result.status).json({ checkoutUrl: result.checkoutUrl });
});

module.exports = router;
