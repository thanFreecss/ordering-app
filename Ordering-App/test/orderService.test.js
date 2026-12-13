const test = require("node:test");
const assert = require("node:assert/strict");
const {
  buildOrderLines,
  calculateOrderAmounts,
  stockAfterReservation
} = require("../services/orderService");

const products = [
  { id: 1, name: "Meal", price: "189.00", stock: 5, on_sale: 1 },
  { id: 2, name: "Drink", price: 95, stock: 1, on_sale: 1 },
  { id: 3, name: "Hidden", price: 50, stock: 5, on_sale: 0 }
];

test("builds server-priced lines and combines duplicate product quantities", () => {
  const lines = buildOrderLines([
    { productId: 1, quantity: 2 },
    { productId: 1, quantity: 1 },
    { productId: 2, quantity: 1 }
  ], products);

  assert.deepEqual(lines, [
    { productId: 1, productName: "Meal", quantity: 3, unitPriceCents: 18900 },
    { productId: 2, productName: "Drink", quantity: 1, unitPriceCents: 9500 }
  ]);
  assert.deepEqual(calculateOrderAmounts(lines, 25), {
    subtotalCents: 66200,
    deliveryFeeCents: 2500,
    totalCents: 68700
  });
});

test("rejects unavailable products and reservations exceeding stock", () => {
  assert.throws(() => buildOrderLines([{ productId: 3, quantity: 1 }], products), /unavailable/);
  assert.throws(() => buildOrderLines([{ productId: 2, quantity: 2 }], products), /Insufficient stock/);
  assert.throws(() => stockAfterReservation(1, 2), /Insufficient stock/);
});

test("validates quantities and delivery fee before totaling", () => {
  assert.throws(() => buildOrderLines([{ productId: 1, quantity: 0 }], products), /valid productId/);
  assert.throws(() => calculateOrderAmounts([], -1), /non-negative/);
});

test("stock reservation never returns a negative count", () => {
  assert.equal(stockAfterReservation(5, 5), 0);
});
