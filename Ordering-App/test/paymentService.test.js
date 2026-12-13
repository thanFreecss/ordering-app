const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {
  PAYMENT_METHOD_TYPES,
  buildCheckoutAttributes,
  createCheckoutSession,
  eventParts,
  expireCheckoutSession,
  expireUnpaidOrders,
  verifyWebhookSignature
} = require("../services/paymentService");

const order = { id: "105", total: "214.00", delivery_fee: "25.00" };
const items = [
  { product_name: "Meal", quantity: 1, unit_price: "189.00" }
];

test("builds a hosted checkout request from saved server-side prices", () => {
  const attributes = buildCheckoutAttributes(order, items, "https://shop.example");
  assert.deepEqual(attributes.line_items, [
    { name: "Meal", amount: 18900, currency: "PHP", quantity: 1 },
    { name: "Delivery fee", amount: 2500, currency: "PHP", quantity: 1 }
  ]);
  assert.deepEqual(attributes.payment_method_types, ["gcash", "paymaya", "qrph", "card"]);
  assert.equal(attributes.reference_number, "GF-105");
  assert.equal(attributes.metadata.order_id, "105");
  assert.equal(PAYMENT_METHOD_TYPES.length, 4);
});

test("rejects incomplete or unsafe checkout details", () => {
  assert.throws(() => buildCheckoutAttributes(order, [], "https://shop.example"), /line item/);
  assert.throws(() => buildCheckoutAttributes(order, items, "http://shop.example"), /HTTPS/);
  assert.throws(() => buildCheckoutAttributes({ ...order, total: 0.5 }, items, "https://shop.example"), /PHP 1.00/);
});

test("uses PayMongo v2 Checkout Sessions and its returned checkout_url", async () => {
  let request;
  const result = await createCheckoutSession({
    secretKey: "sk_test_example",
    order,
    items,
    appUrl: "https://shop.example",
    fetchImpl: async (url, options) => {
      request = { url, options };
      return {
        ok: true,
        status: 200,
        json: async () => ({ data: { id: "cs_test_1", attributes: { checkout_url: "https://checkout.paymongo.com/test" } } })
      };
    }
  });
  assert.equal(request.url, "https://api.paymongo.com/v2/checkout_sessions");
  assert.equal(request.options.headers["Idempotency-Key"], "goodfood-order-105");
  assert.equal(result.checkoutUrl, "https://checkout.paymongo.com/test");
});

test("confirms an already-expired session before treating expiration as successful", async () => {
  const requests = [];
  await expireCheckoutSession({
    secretKey: "sk_test_example",
    sessionId: "cs_test_1",
    orderId: 105,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      if (url.endsWith("/expire")) {
        return { ok: false, status: 400, json: async () => ({}) };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          data: {
            id: "cs_test_1",
            attributes: { status: "expired", payments: [] }
          }
        })
      };
    }
  });
  assert.equal(requests[0].url, "https://api.paymongo.com/v1/checkout_sessions/cs_test_1/expire");
  assert.equal(requests[1].url, "https://api.paymongo.com/v1/checkout_sessions/cs_test_1");
  assert.equal(requests[1].options.method, "GET");
});

test("does not accept an expired session with a payment still processing", async () => {
  await assert.rejects(
    expireCheckoutSession({
      secretKey: "sk_test_example",
      sessionId: "cs_test_1",
      orderId: 105,
      fetchImpl: async url => url.endsWith("/expire")
        ? { ok: false, status: 400, json: async () => ({}) }
        : {
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              id: "cs_test_1",
              attributes: {
                status: "expired",
                payments: [{ attributes: { status: "processing" } }]
              }
            }
          })
        }
    }),
    error => error.statusCode === 400
  );
});

test("expires the checkout session before releasing held stock", async () => {
  let sessionExpired = false;
  const executed = [];
  const pool = {
    async execute() {
      return [[{
        id: 42,
        total: "10.00",
        delivery_fee: "0.00",
        checkout_session_id: "cs_test_42",
        payment_order_id: 42
      }]];
    },
    async getConnection() {
      return {
        async beginTransaction() {},
        async execute(sql) {
          executed.push(sql);
          if (sql.includes("SELECT product_id, quantity")) {
            return [[{ product_id: 7, quantity: 2 }]];
          }
          if (sql.includes("UPDATE orders SET status = 'expired'")) {
            assert.equal(sessionExpired, true);
            return [{ affectedRows: 1 }];
          }
          if (sql.includes("UPDATE products SET stock = stock + ?")) {
            assert.equal(sessionExpired, true);
          }
          return [{ affectedRows: 1 }];
        },
        async commit() {},
        async rollback() {},
        release() {}
      };
    }
  };

  const released = await expireUnpaidOrders(pool, "sk_test_example", "https://shop.example", {
    expireSession: async sessionId => {
      assert.equal(sessionId, "cs_test_42");
      sessionExpired = true;
    }
  });

  assert.equal(released, 1);
  assert.ok(executed.some(sql => sql.includes("UPDATE products SET stock = stock + ?")));
});

test("verifies the raw-body HMAC and rejects modified or malformed signatures", () => {
  const rawBody = Buffer.from('{"data":{"type":"checkout_session.payment.paid"}}');
  const secret = "webhook-secret";
  const signature = crypto.createHmac("sha256", secret).update(rawBody).digest("hex");
  assert.equal(verifyWebhookSignature(rawBody, secret, signature), true);
  assert.equal(verifyWebhookSignature(Buffer.from(`${rawBody.toString()} `), secret, signature), false);
  assert.equal(verifyWebhookSignature(rawBody, secret, "invalid"), false);
});

test("extracts the checkout session and stable event deduplication key", () => {
  assert.deepEqual(eventParts({
    data: {
      type: "checkout_session.payment.paid",
      data: { id: "cs_1", attributes: {} }
    }
  }), {
    eventId: "checkout_session.payment.paid:cs_1",
    type: "checkout_session.payment.paid",
    session: { id: "cs_1", attributes: {} }
  });
});
