const express = require("express");
const db = require("../db");
const { authenticate } = require("../middleware/auth");
const { phoneNumber, positiveId, text } = require("../middleware/validate");
const {
  buildOrderLines,
  calculateOrderAmounts,
  cancelUserOrder
} = require("../services/orderService");
const { expireOrderSession } = require("../services/paymentService");

const router = express.Router();
router.use(authenticate);

function displayPayment(method) {
  return ({
    gcash: "GCash",
    paymaya: "Maya",
    qrph: "QR Ph",
    card: "Card",
    cash_on_delivery: "Cash on delivery"
  })[method] || method;
}

function orderShape(order, items = []) {
  return {
    id: String(order.id),
    createdAt: new Date(order.created_at).toISOString(),
    status: order.status,
    total: Number(order.total),
    subtotal: Number(order.subtotal),
    deliveryFee: Number(order.delivery_fee),
    payment: displayPayment(order.payment_method),
    paymentMethod: order.payment_method,
    recipientName: order.recipient_name,
    phone: order.phone,
    address: order.address,
    notes: order.notes || "",
    items
  };
}

async function loadOrders(where, params) {
  const [orders] = await db.execute(
    `SELECT id, created_at, status, total, subtotal, delivery_fee, payment_method,
            recipient_name, phone, address, notes
     FROM orders ${where}
     ORDER BY created_at DESC LIMIT 100`,
    params
  );
  if (orders.length === 0) return [];
  const ids = orders.map(order => order.id);
  const [items] = await db.query(
    `SELECT order_id, product_id, product_name, quantity, unit_price
     FROM order_items WHERE order_id IN (?) ORDER BY id`,
    [ids]
  );
  const byOrder = new Map(orders.map(order => [String(order.id), []]));
  for (const item of items) {
    byOrder.get(String(item.order_id)).push({
      id: item.product_id,
      name: item.product_name,
      quantity: item.quantity,
      price: Number(item.unit_price)
    });
  }
  return orders.map(order => orderShape(order, byOrder.get(String(order.id))));
}

router.get("/", async (req, res) => {
  const orders = await loadOrders("WHERE user_id = ?", [req.user.id]);
  return res.json({ orders });
});

router.get("/:id", async (req, res) => {
  let id;
  try {
    id = positiveId(req.params.id, "Order ID");
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  const orders = await loadOrders("WHERE user_id = ? AND id = ?", [req.user.id, id]);
  if (!orders[0]) return res.status(404).json({ error: "Order not found." });
  return res.json({ order: orders[0] });
});

router.patch("/:id/cancel", async (req, res) => {
  let orderId;
  try {
    orderId = positiveId(req.params.id, "Order ID");
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }
  try {
    const result = await cancelUserOrder(db, {
      orderId,
      userId: req.user.id,
      expireSession: (sessionId, id) => expireOrderSession(
        id,
        sessionId,
        process.env.PAYMONGO_SECRET_KEY
      )
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.json({ cancelled: true });
  } catch (error) {
    if (error.statusCode) {
      return res.status(409).json({ error: "The payment is processing and this order cannot be cancelled yet." });
    }
    throw error;
  }
});

router.post("/", async (req, res) => {
  let recipientName;
  let phone;
  let address;
  let notes;
  let paymentMethod;
  const requestKey = req.get("idempotency-key");
  try {
    recipientName = text(req.body && req.body.recipientName, "Recipient name", 100);
    phone = phoneNumber(req.body && req.body.phone);
    address = text(req.body && req.body.address, "Delivery address", 500);
    notes = text(req.body && req.body.notes, "Delivery notes", 1000, false);
    paymentMethod = text(req.body && req.body.paymentMethod, "Payment method", 30);
    if (typeof requestKey !== "string" ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestKey)) {
      throw new TypeError("A valid order idempotency key is required.");
    }
    if (!["gcash", "paymaya", "qrph", "card", "cash_on_delivery"].includes(paymentMethod)) {
      throw new TypeError("Choose a supported payment method.");
    }
  } catch (error) {
    return res.status(400).json({ error: error.message });
  }

  const connection = await db.getConnection();
  try {
    await connection.beginTransaction();
    const [existingOrders] = await connection.execute(
      `SELECT id, status, subtotal, delivery_fee, total, payment_method, hold_expires_at
       FROM orders WHERE user_id = ? AND request_key = ? FOR UPDATE`,
      [req.user.id, requestKey]
    );
    if (existingOrders[0]) {
      const existing = existingOrders[0];
      await connection.commit();
      return res.status(200).json({
        order: {
          id: String(existing.id),
          status: existing.status,
          subtotal: Number(existing.subtotal),
          deliveryFee: Number(existing.delivery_fee),
          total: Number(existing.total),
          paymentMethod: existing.payment_method,
          holdExpiresAt: existing.hold_expires_at
        }
      });
    }
    const requestItems = req.body && req.body.items;
    if (!Array.isArray(requestItems) || requestItems.length === 0 || requestItems.length > 50) {
      await connection.rollback();
      return res.status(400).json({ error: "Add between 1 and 50 products to your order." });
    }
    const ids = [...new Set(requestItems.map(item => Number(item && item.productId)))];
    if (ids.some(id => !Number.isSafeInteger(id) || id <= 0)) {
      await connection.rollback();
      return res.status(400).json({ error: "Each order item must have a valid product ID." });
    }
    const [products] = await connection.query(
      `SELECT id, name, price, stock, on_sale FROM products
       WHERE id IN (?) ORDER BY id FOR UPDATE`,
      [ids]
    );

    let lines;
    let amounts;
    try {
      lines = buildOrderLines(requestItems, products);
      amounts = calculateOrderAmounts(lines, process.env.DELIVERY_FEE_PHP || "0");
    } catch (error) {
      await connection.rollback();
      const status = error instanceof RangeError ? 409 : 400;
      return res.status(status).json({ error: error.message });
    }

    const holdExpiresAt = paymentMethod === "cash_on_delivery"
      ? null
      : new Date(Date.now() + 30 * 60 * 1000);
    const [result] = await connection.execute(
      `INSERT INTO orders
       (user_id, request_key, recipient_name, phone, address, notes, payment_method, subtotal, delivery_fee, total, hold_expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        req.user.id, requestKey, recipientName, phone, address, notes, paymentMethod,
        (amounts.subtotalCents / 100).toFixed(2),
        (amounts.deliveryFeeCents / 100).toFixed(2),
        (amounts.totalCents / 100).toFixed(2),
        holdExpiresAt
      ]
    );

    for (const line of lines) {
      const [update] = await connection.execute(
        "UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ? AND on_sale = TRUE",
        [line.quantity, line.productId, line.quantity]
      );
      if (update.affectedRows !== 1) {
        await connection.rollback();
        return res.status(409).json({ error: `Insufficient stock for ${line.productName}.` });
      }
      await connection.execute(
        `INSERT INTO order_items (order_id, product_id, product_name, quantity, unit_price)
         VALUES (?, ?, ?, ?, ?)`,
        [result.insertId, line.productId, line.productName, line.quantity, (line.unitPriceCents / 100).toFixed(2)]
      );
    }

    await connection.commit();
    return res.status(201).json({
      order: {
        id: String(result.insertId),
        status: "pending",
        subtotal: amounts.subtotalCents / 100,
        deliveryFee: amounts.deliveryFeeCents / 100,
        total: amounts.totalCents / 100,
        paymentMethod,
        holdExpiresAt
      }
    });
  } catch (error) {
    await connection.rollback();
    if (error.code === "ER_DUP_ENTRY") {
      const [existingOrders] = await db.execute(
        `SELECT id, status, subtotal, delivery_fee, total, payment_method, hold_expires_at
         FROM orders WHERE user_id = ? AND request_key = ? LIMIT 1`,
        [req.user.id, requestKey]
      );
      if (existingOrders[0]) {
        const existing = existingOrders[0];
        return res.status(200).json({
          order: {
            id: String(existing.id),
            status: existing.status,
            subtotal: Number(existing.subtotal),
            deliveryFee: Number(existing.delivery_fee),
            total: Number(existing.total),
            paymentMethod: existing.payment_method,
            holdExpiresAt: existing.hold_expires_at
          }
        });
      }
    }
    throw error;
  } finally {
    connection.release();
  }
});

module.exports = router;
