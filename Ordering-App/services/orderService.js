function toCents(value, label) {
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new TypeError(`${label} must be a non-negative amount.`);
  }
  return Math.round(amount * 100);
}

function buildOrderLines(requestItems, products) {
  if (!Array.isArray(requestItems) || requestItems.length === 0 || requestItems.length > 50) {
    throw new TypeError("An order must contain between 1 and 50 distinct products.");
  }

  const requested = new Map();
  for (const item of requestItems) {
    const productId = Number(item && item.productId);
    const quantity = Number(item && item.quantity);
    if (!Number.isSafeInteger(productId) || productId <= 0 ||
        !Number.isSafeInteger(quantity) || quantity <= 0 || quantity > 99) {
      throw new TypeError("Each item requires a valid productId and quantity.");
    }
    const total = (requested.get(productId) || 0) + quantity;
    if (total > 99) {
      throw new TypeError("Quantity for a product cannot exceed 99.");
    }
    requested.set(productId, total);
  }
  if (requested.size > 50) {
    throw new TypeError("An order may contain at most 50 distinct products.");
  }

  const byId = new Map(products.map(product => [Number(product.id), product]));
  return [...requested.entries()].map(([productId, quantity]) => {
    const product = byId.get(productId);
    if (!product || !product.on_sale) {
      throw new RangeError(`Product ${productId} is unavailable.`);
    }
    if (!Number.isSafeInteger(Number(product.stock)) || Number(product.stock) < quantity) {
      throw new RangeError(`Insufficient stock for product ${productId}.`);
    }

    return {
      productId,
      productName: product.name,
      quantity,
      unitPriceCents: toCents(product.price, `Product ${productId} price`)
    };
  });
}

function calculateOrderAmounts(lines, deliveryFee) {
  const feeCents = toCents(deliveryFee, "Delivery fee");
  const subtotalCents = lines.reduce(
    (sum, line) => sum + line.unitPriceCents * line.quantity,
    0
  );
  if (!Number.isSafeInteger(subtotalCents + feeCents)) {
    throw new RangeError("Order total is outside the supported range.");
  }
  return {
    subtotalCents,
    deliveryFeeCents: feeCents,
    totalCents: subtotalCents + feeCents
  };
}

function stockAfterReservation(stock, quantity) {
  const available = Number(stock);
  if (!Number.isSafeInteger(available) || !Number.isSafeInteger(quantity) ||
      available < 0 || quantity <= 0 || available < quantity) {
    throw new RangeError("Insufficient stock.");
  }
  return available - quantity;
}

async function restoreOrderStock(connection, orderId) {
  const [items] = await connection.execute(
    "SELECT product_id, quantity FROM order_items WHERE order_id = ? AND product_id IS NOT NULL",
    [orderId]
  );
  for (const item of items) {
    await connection.execute(
      "UPDATE products SET stock = stock + ? WHERE id = ?",
      [item.quantity, item.product_id]
    );
  }
}

async function cancelUserOrder(pool, { orderId, userId, expireSession }) {
  const ownerClause = userId === null ? "" : "AND o.user_id = ?";
  const ownerParams = userId === null ? [orderId] : [orderId, userId];
  const [rows] = await pool.execute(
    `SELECT o.status, o.payment_method, p.checkout_session_id
     FROM orders o LEFT JOIN payments p ON p.order_id = o.id
     WHERE o.id = ? ${ownerClause}`,
    ownerParams
  );
  const order = rows[0];
  if (!order) return { status: 404, error: "Order not found." };
  if (order.status !== "pending") {
    return { status: 409, error: "Only unpaid pending orders can be cancelled." };
  }

  if (order.checkout_session_id) {
    await expireSession(order.checkout_session_id, orderId);
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const lockedOwnerClause = userId === null ? "" : "AND user_id = ?";
    const lockedParams = userId === null ? [orderId] : [orderId, userId];
    const [locked] = await connection.execute(
      `SELECT status, stock_released FROM orders WHERE id = ? ${lockedOwnerClause} FOR UPDATE`,
      lockedParams
    );
    if (!locked[0] || locked[0].status !== "pending" || locked[0].stock_released) {
      await connection.rollback();
      return { status: 409, error: "This order can no longer be cancelled." };
    }
    const updateOwnerClause = userId === null ? "" : "AND user_id = ?";
    const updateParams = userId === null ? [orderId] : [orderId, userId];
    const [updated] = await connection.execute(
      `UPDATE orders SET status = 'cancelled', stock_released = TRUE
       WHERE id = ? ${updateOwnerClause} AND status = 'pending' AND stock_released = FALSE`,
      updateParams
    );
    if (updated.affectedRows !== 1) {
      await connection.rollback();
      return { status: 409, error: "This order can no longer be cancelled." };
    }
    await restoreOrderStock(connection, orderId);
    await connection.execute(
      "UPDATE payments SET status = 'expired' WHERE order_id = ? AND status = 'pending'",
      [orderId]
    );
    await connection.execute(
      "INSERT INTO payment_log (order_id, event, details) VALUES (?, 'order.cancelled', ?)",
      [orderId, JSON.stringify({ checkoutSessionId: order.checkout_session_id || null })]
    );
    await connection.commit();
    return { status: 200 };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

module.exports = {
  buildOrderLines,
  calculateOrderAmounts,
  cancelUserOrder,
  restoreOrderStock,
  stockAfterReservation
};
