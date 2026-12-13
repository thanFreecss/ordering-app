const crypto = require("node:crypto");
const { restoreOrderStock } = require("./orderService");

const API_BASE_URL = "https://api.paymongo.com";
const PAYMENT_METHOD_TYPES = Object.freeze(["gcash", "paymaya", "qrph", "card"]);

class PaymentProviderError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.name = "PaymentProviderError";
    this.statusCode = statusCode;
  }
}

function verifyWebhookSignature(rawBody, secret, signatureHeader) {
  if (!Buffer.isBuffer(rawBody) || typeof secret !== "string" || !secret ||
      typeof signatureHeader !== "string" || !/^[a-f0-9]{64}$/i.test(signatureHeader)) {
    return false;
  }
  const expected = crypto.createHmac("sha256", secret).update(rawBody).digest();
  const actual = Buffer.from(signatureHeader, "hex");
  return actual.length === expected.length && crypto.timingSafeEqual(expected, actual);
}

function buildCheckoutAttributes(order, items, appUrl) {
  if (!order || !Array.isArray(items) || items.length === 0) {
    throw new TypeError("An order and at least one line item are required.");
  }
  const baseUrl = new URL(appUrl);
  if (baseUrl.protocol !== "https:" && baseUrl.hostname !== "localhost") {
    throw new TypeError("APP_URL must use HTTPS outside localhost.");
  }
  const amountCents = Math.round(Number(order.total) * 100);
  const deliveryFeeCents = Math.round(Number(order.delivery_fee || 0) * 100);
  if (!Number.isSafeInteger(amountCents) || amountCents < 100) {
    throw new TypeError("Checkout total must be at least PHP 1.00.");
  }

  const lineItems = items.map(item => ({
    name: item.product_name,
    amount: Math.round(Number(item.unit_price) * 100),
    currency: "PHP",
    quantity: item.quantity
  }));
  if (deliveryFeeCents > 0) {
    lineItems.push({
      name: "Delivery fee",
      amount: deliveryFeeCents,
      currency: "PHP",
      quantity: 1
    });
  }
  const lineTotal = lineItems.reduce((sum, item) => sum + item.amount * item.quantity, 0);
  if (lineTotal !== amountCents) {
    throw new TypeError("Checkout line items do not match the saved order total.");
  }

  return {
    line_items: lineItems,
    payment_method_types: [...PAYMENT_METHOD_TYPES],
    success_url: new URL(`/history.html?order=${encodeURIComponent(order.id)}&payment=return`, baseUrl).toString(),
    cancel_url: new URL(`/checkout.html?order=${encodeURIComponent(order.id)}&payment=cancelled`, baseUrl).toString(),
    reference_number: `GF-${order.id}`,
    metadata: { order_id: String(order.id) }
  };
}

async function createCheckoutSession({ secretKey, order, items, appUrl, fetchImpl = fetch }) {
  if (!secretKey) throw new Error("PAYMONGO_SECRET_KEY is not configured.");
  const attributes = buildCheckoutAttributes(order, items, appUrl);
  const response = await fetchImpl(`${API_BASE_URL}/v2/checkout_sessions`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
      "Content-Type": "application/json",
      "Idempotency-Key": `goodfood-order-${order.id}`
    },
    body: JSON.stringify({ data: { attributes } })
  });
  let payload;
  try {
    payload = await response.json();
  } catch (_error) {
    throw new PaymentProviderError("PayMongo returned an unreadable response.", response.status);
  }
  if (!response.ok) {
    throw new PaymentProviderError("PayMongo could not create the checkout session.", response.status);
  }
  const session = payload && payload.data;
  const checkoutUrl = session && session.attributes && session.attributes.checkout_url;
  if (!session || typeof session.id !== "string" || typeof checkoutUrl !== "string") {
    throw new PaymentProviderError("PayMongo returned an incomplete checkout session.", response.status);
  }
  return { id: session.id, checkoutUrl };
}

async function expireCheckoutSession({ secretKey, sessionId, orderId, fetchImpl = fetch }) {
  if (!secretKey) throw new Error("PAYMONGO_SECRET_KEY is not configured.");
  if (typeof sessionId !== "string" || !sessionId) {
    throw new TypeError("A checkout session ID is required to expire a session.");
  }
  const response = await fetchImpl(
    `${API_BASE_URL}/v1/checkout_sessions/${encodeURIComponent(sessionId)}/expire`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`,
        "Content-Type": "application/json",
        "Idempotency-Key": `goodfood-expire-order-${orderId || sessionId}`
      },
      body: JSON.stringify({})
    }
  );
  if (response.ok) return;
  const expireError = new PaymentProviderError(
    "PayMongo could not expire the checkout session.",
    response.status
  );
  if (response.status !== 400) throw expireError;

  const session = await retrieveCheckoutSession({ secretKey, sessionId, fetchImpl });
  const attributes = session.attributes || {};
  const payments = attributes.payments;
  const terminalPayments = ["failed", "expired", "canceled", "cancelled"];
  if (attributes.status === "expired" &&
      (!Array.isArray(payments) ||
        payments.every(payment => terminalPayments.includes(payment.attributes && payment.attributes.status)))) {
    return;
  }
  throw expireError;
}

async function retrieveCheckoutSession({ secretKey, sessionId, fetchImpl = fetch }) {
  if (!secretKey) throw new Error("PAYMONGO_SECRET_KEY is not configured.");
  if (typeof sessionId !== "string" || !sessionId) {
    throw new TypeError("A checkout session ID is required.");
  }
  const response = await fetchImpl(
    `${API_BASE_URL}/v1/checkout_sessions/${encodeURIComponent(sessionId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Basic ${Buffer.from(`${secretKey}:`).toString("base64")}`
      }
    }
  );
  let payload;
  try {
    payload = await response.json();
  } catch (_error) {
    throw new PaymentProviderError("PayMongo returned an unreadable checkout session.", response.status);
  }
  if (!response.ok) {
    throw new PaymentProviderError("PayMongo could not retrieve the checkout session.", response.status);
  }
  if (!payload || !payload.data || typeof payload.data.id !== "string") {
    throw new PaymentProviderError("PayMongo returned an incomplete checkout session.", response.status);
  }
  return payload.data;
}

function eventParts(event) {
  const envelope = event && event.data;
  if (!envelope || typeof envelope.type !== "string") {
    throw new TypeError("Webhook event payload is invalid.");
  }
  const session = envelope.data;
  if (!session || typeof session.id !== "string") {
    throw new TypeError("Webhook checkout session payload is invalid.");
  }
  return {
    eventId: String(event.id || `${envelope.type}:${session.id}`),
    type: envelope.type,
    session
  };
}

async function saveWebhookEvent(pool, event) {
  const { eventId, type, session } = eventParts(event);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.execute(
      "SELECT event_id FROM processed_webhooks WHERE event_id = ? FOR UPDATE",
      [eventId]
    );
    if (existing.length) {
      await connection.commit();
      return { duplicate: true };
    }

    await connection.execute(
      "INSERT INTO processed_webhooks (event_id, event_type) VALUES (?, ?)",
      [eventId, type]
    );
    if (type !== "checkout_session.payment.paid") {
      await connection.commit();
      return { duplicate: false, ignored: true };
    }

    const paidPayment = (session.attributes && session.attributes.payments || [])
      .find(payment => payment.attributes && payment.attributes.status === "paid");
    const [rows] = await connection.execute(
      `SELECT p.order_id, p.status AS payment_status, o.status AS order_status,
              o.total, o.stock_released
       FROM payments p JOIN orders o ON o.id = p.order_id
       WHERE p.checkout_session_id = ? FOR UPDATE`,
      [session.id]
    );
    const payment = rows[0];
    if (!payment || !paidPayment) {
      throw new Error("Paid webhook does not match a saved checkout session and payment.");
    }
    if (String(session.attributes.reference_number || "") !== `GF-${payment.order_id}` ||
        String(session.attributes.metadata && session.attributes.metadata.order_id || "") !== String(payment.order_id) ||
        Number(paidPayment.attributes.amount) !== Math.round(Number(payment.total) * 100) ||
        paidPayment.attributes.currency !== "PHP") {
      throw new Error("Paid webhook does not match the saved order amount and reference.");
    }

    if (payment.payment_status !== "paid") {
      if (payment.order_status !== "pending" || payment.stock_released) {
        throw new Error("Paid webhook arrived for an order that is no longer payable.");
      }
      const method = paidPayment.attributes.source && paidPayment.attributes.source.type;
      await connection.execute(
        `UPDATE orders SET status = 'paid', paid_at = UTC_TIMESTAMP(),
           payment_method = CASE WHEN ? IN ('gcash', 'paymaya', 'qrph', 'card') THEN ? ELSE payment_method END
         WHERE id = ? AND status = 'pending' AND stock_released = FALSE`,
        [method, method, payment.order_id]
      );
      await connection.execute(
        `UPDATE payments SET status = 'paid', payment_id = ?, method = ?, paid_at = UTC_TIMESTAMP()
         WHERE checkout_session_id = ? AND status = 'pending'`,
        [paidPayment.id || null, method || null, session.id]
      );
      await connection.execute(
        "INSERT INTO payment_log (order_id, event, details) VALUES (?, ?, ?)",
        [payment.order_id, type, JSON.stringify({ eventId, sessionId: session.id, paymentId: paidPayment.id || null })]
      );
    }

    await connection.commit();
    return { duplicate: false, paid: true };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

async function createOrderCheckout(pool, { orderId, userId, appUrl, secretKey }) {
  const connection = await pool.getConnection();
  let order;
  let items;
  let existingPayment;
  try {
    await connection.beginTransaction();
    const [orders] = await connection.execute(
      `SELECT id, total, delivery_fee, status, payment_method, hold_expires_at
       FROM orders WHERE id = ? AND user_id = ? FOR UPDATE`,
      [orderId, userId]
    );
    order = orders[0];
    if (!order) {
      await connection.rollback();
      return { status: 404, error: "Order not found." };
    }
    if (order.payment_method === "cash_on_delivery") {
      await connection.rollback();
      return { status: 400, error: "Cash on delivery does not use online checkout." };
    }
    if (order.status !== "pending" || !order.hold_expires_at ||
        new Date(order.hold_expires_at).getTime() <= Date.now()) {
      await connection.rollback();
      return { status: 409, error: "This order is no longer available for payment." };
    }

    const [existingPayments] = await connection.execute(
      "SELECT checkout_session_id, checkout_url, status FROM payments WHERE order_id = ? FOR UPDATE",
      [orderId]
    );
    existingPayment = existingPayments[0];
    if (existingPayment) {
      if (existingPayment.status === "pending" && existingPayment.checkout_url) {
        await connection.commit();
        return { status: 200, checkoutUrl: existingPayment.checkout_url };
      }
      if (existingPayment.status !== "pending") {
        await connection.rollback();
        return { status: 409, error: "A checkout session already exists for this order." };
      }
    } else {
      await connection.execute(
        `INSERT INTO payments (order_id, amount, status)
         VALUES (?, ?, 'pending')`,
        [orderId, order.total]
      );
    }

    [items] = await connection.execute(
      "SELECT product_name, quantity, unit_price FROM order_items WHERE order_id = ? ORDER BY id",
      [orderId]
    );
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  const session = await createCheckoutSession({ secretKey, order, items, appUrl });
  const saveConnection = await pool.getConnection();
  try {
    await saveConnection.beginTransaction();
    await saveConnection.execute(
      `UPDATE payments SET checkout_session_id = ?, checkout_url = ?
       WHERE order_id = ? AND status = 'pending'`,
      [session.id, session.checkoutUrl, orderId]
    );
    const [currentOrders] = await saveConnection.execute(
      "SELECT status, hold_expires_at FROM orders WHERE id = ? FOR UPDATE",
      [orderId]
    );
    await saveConnection.commit();
    const currentOrder = currentOrders[0];
    if (!currentOrder || currentOrder.status !== "pending" ||
        new Date(currentOrder.hold_expires_at).getTime() <= Date.now()) {
      await expireCheckoutSession({ secretKey, sessionId: session.id, orderId });
      return { status: 409, error: "This order is no longer available for payment." };
    }
    return { status: existingPayment ? 200 : 201, checkoutUrl: session.checkoutUrl };
  } catch (error) {
    await saveConnection.rollback();
    throw error;
  } finally {
    saveConnection.release();
  }
}

async function expireOrderSession(orderId, sessionId, secretKey) {
  await expireCheckoutSession({ secretKey, sessionId, orderId });
}

async function expireUnpaidOrders(
  pool,
  secretKey,
  appUrl = process.env.APP_URL,
  dependencies = {}
) {
  const createSession = dependencies.createSession || createCheckoutSession;
  const expireSession = dependencies.expireSession || ((sessionId, orderId) =>
    expireCheckoutSession({ secretKey, sessionId, orderId }));
  const [orders] = await pool.execute(
    `SELECT o.id, o.total, o.delivery_fee, p.checkout_session_id,
            p.order_id AS payment_order_id
     FROM orders o
     LEFT JOIN payments p ON p.order_id = o.id
     WHERE o.status = 'pending'
       AND o.payment_method <> 'cash_on_delivery'
       AND o.stock_released = FALSE
       AND o.hold_expires_at <= UTC_TIMESTAMP()
     ORDER BY o.hold_expires_at
     LIMIT 50`
  );
  let released = 0;
  for (const order of orders) {
    let sessionId = order.checkout_session_id;
    if (order.payment_order_id && !sessionId) {
      try {
        const [items] = await pool.execute(
          "SELECT product_name, quantity, unit_price FROM order_items WHERE order_id = ? ORDER BY id",
          [order.id]
        );
        const session = await createSession({
          secretKey,
          order,
          items,
          appUrl
        });
        await pool.execute(
          "UPDATE payments SET checkout_session_id = ?, checkout_url = ? WHERE order_id = ? AND status = 'pending'",
          [session.id, session.checkoutUrl, order.id]
        );
        sessionId = session.id;
      } catch (error) {
        console.error(`Could not recover checkout for order ${order.id}: ${error.message}`);
        continue;
      }
    }
    if (sessionId) {
      try {
        await expireSession(sessionId, order.id);
      } catch (error) {
        console.error(`Could not expire checkout for order ${order.id}: ${error.message}`);
        continue;
      }
    }

    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const [updated] = await connection.execute(
        `UPDATE orders SET status = 'expired', stock_released = TRUE
         WHERE id = ? AND status = 'pending' AND stock_released = FALSE
           AND payment_method <> 'cash_on_delivery'
           AND hold_expires_at <= UTC_TIMESTAMP()`,
        [order.id]
      );
      if (updated.affectedRows === 1) {
        await restoreOrderStock(connection, order.id);
        await connection.execute(
          "UPDATE payments SET status = 'expired' WHERE order_id = ? AND status = 'pending'",
          [order.id]
        );
        await connection.execute(
          "INSERT INTO payment_log (order_id, event, details) VALUES (?, 'order.expired', ?)",
          [order.id, JSON.stringify({ sessionId: sessionId || null })]
        );
        released += 1;
      }
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }
  return released;
}

module.exports = {
  PAYMENT_METHOD_TYPES,
  PaymentProviderError,
  buildCheckoutAttributes,
  createCheckoutSession,
  createOrderCheckout,
  eventParts,
  expireCheckoutSession,
  expireOrderSession,
  expireUnpaidOrders,
  retrieveCheckoutSession,
  saveWebhookEvent,
  verifyWebhookSignature
};
