CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  email VARCHAR(254) NULL,
  phone VARCHAR(20) NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('customer', 'admin') NOT NULL DEFAULT 'customer',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_email (email),
  UNIQUE KEY uq_users_phone (phone),
  CONSTRAINT chk_users_login_method CHECK (email IS NOT NULL OR phone IS NOT NULL)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS categories (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(60) NOT NULL,
  slug VARCHAR(80) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_categories_name (name),
  UNIQUE KEY uq_categories_slug (slug)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS products (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category_id INT UNSIGNED NOT NULL,
  name VARCHAR(200) NOT NULL,
  description TEXT NULL,
  price DECIMAL(10,2) NOT NULL,
  stock INT UNSIGNED NOT NULL DEFAULT 0,
  rating DECIMAL(2,1) NULL,
  tag VARCHAR(40) NULL,
  image_url VARCHAR(1000) NULL,
  on_sale BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_products_category_sale (category_id, on_sale),
  KEY ix_products_name (name),
  CONSTRAINT fk_products_category FOREIGN KEY (category_id)
    REFERENCES categories (id) ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT chk_products_price CHECK (price >= 0),
  CONSTRAINT chk_products_stock CHECK (stock >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS favorites (
  user_id INT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, product_id),
  CONSTRAINT fk_favorites_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE CASCADE,
  CONSTRAINT fk_favorites_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS orders (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  request_key CHAR(36) NOT NULL,
  recipient_name VARCHAR(100) NOT NULL,
  phone VARCHAR(20) NOT NULL,
  address VARCHAR(500) NOT NULL,
  notes VARCHAR(1000) NULL,
  payment_method ENUM('gcash', 'paymaya', 'qrph', 'card', 'cash_on_delivery') NOT NULL,
  subtotal DECIMAL(10,2) NOT NULL,
  delivery_fee DECIMAL(10,2) NOT NULL,
  total DECIMAL(10,2) NOT NULL,
  status ENUM('pending', 'paid', 'preparing', 'delivered', 'cancelled', 'expired') NOT NULL DEFAULT 'pending',
  hold_expires_at DATETIME NULL,
  stock_released BOOLEAN NOT NULL DEFAULT FALSE,
  paid_at DATETIME NULL,
  delivered_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_orders_request (user_id, request_key),
  KEY ix_orders_user_created (user_id, created_at),
  KEY ix_orders_expiry (status, hold_expires_at),
  CONSTRAINT fk_orders_user FOREIGN KEY (user_id)
    REFERENCES users (id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS order_items (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  product_id INT UNSIGNED NULL,
  product_name VARCHAR(200) NOT NULL,
  quantity INT UNSIGNED NOT NULL,
  unit_price DECIMAL(10,2) NOT NULL,
  PRIMARY KEY (id),
  KEY ix_order_items_order (order_id),
  CONSTRAINT fk_order_items_order FOREIGN KEY (order_id)
    REFERENCES orders (id) ON DELETE CASCADE,
  CONSTRAINT fk_order_items_product FOREIGN KEY (product_id)
    REFERENCES products (id) ON DELETE SET NULL,
  CONSTRAINT chk_order_items_quantity CHECK (quantity > 0),
  CONSTRAINT chk_order_items_price CHECK (unit_price >= 0)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payments (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NOT NULL,
  provider ENUM('paymongo') NOT NULL DEFAULT 'paymongo',
  checkout_session_id VARCHAR(100) NULL,
  checkout_url VARCHAR(1000) NULL,
  payment_id VARCHAR(100) NULL,
  method VARCHAR(40) NULL,
  amount DECIMAL(10,2) NOT NULL,
  status ENUM('pending', 'paid', 'failed', 'expired') NOT NULL DEFAULT 'pending',
  paid_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_payments_order (order_id),
  UNIQUE KEY uq_payments_session (checkout_session_id),
  UNIQUE KEY uq_payments_payment (payment_id),
  KEY ix_payments_order (order_id),
  CONSTRAINT fk_payments_order FOREIGN KEY (order_id)
    REFERENCES orders (id) ON DELETE RESTRICT
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS processed_webhooks (
  event_id VARCHAR(255) NOT NULL,
  event_type VARCHAR(100) NOT NULL,
  processed_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (event_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS payment_log (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  order_id BIGINT UNSIGNED NULL,
  event VARCHAR(100) NOT NULL,
  details JSON NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY ix_payment_log_order (order_id),
  CONSTRAINT fk_payment_log_order FOREIGN KEY (order_id)
    REFERENCES orders (id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT INTO categories (name, slug) VALUES
  ('Meals', 'meals'),
  ('Drinks', 'drinks'),
  ('Snacks', 'snacks')
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT INTO products
  (id, category_id, name, price, stock, rating, tag, image_url, on_sale)
SELECT seeds.id, categories.id, seeds.name, seeds.price, seeds.stock, seeds.rating,
       seeds.tag, CONCAT('https://images.unsplash.com/', seeds.image_id), seeds.on_sale
FROM (
  SELECT 1 AS id, 'Crispy chicken bowl' AS name, 'Meals' AS category, 189.00 AS price, 24 AS stock, 4.9 AS rating, 'BESTSELLER' AS tag, 'photo-1546069901-ba9599a7e63c' AS image_id, TRUE AS on_sale UNION ALL
  SELECT 2, 'Creamy mushroom pasta', 'Meals', 215.00, 12, 4.8, NULL, 'photo-1551183053-bf91a1d81141', TRUE UNION ALL
  SELECT 3, 'Garden harvest salad', 'Meals', 165.00, 8, 4.7, 'FRESH', 'photo-1512621776951-a57141f2eefd', TRUE UNION ALL
  SELECT 4, 'Beef tapa plate', 'Meals', 225.00, 15, 4.9, NULL, 'photo-1546833999-b9f581a1996d', TRUE UNION ALL
  SELECT 5, 'Ube oat latte', 'Drinks', 135.00, 3, 4.8, 'LOW STOCK', 'photo-1517701604599-bb29b565090c', TRUE UNION ALL
  SELECT 6, 'Iced matcha cloud', 'Drinks', 145.00, 18, 4.9, NULL, 'photo-1515823064-d6e0c04616a7', TRUE UNION ALL
  SELECT 7, 'Mango lemonade', 'Drinks', 95.00, 30, 4.6, 'NEW', 'photo-1565299507177-b0ac66763828', TRUE UNION ALL
  SELECT 8, 'Cold brew coffee', 'Drinks', 120.00, 2, 4.7, 'LOW STOCK', 'photo-1517701550927-30cf4ba1dba5', TRUE UNION ALL
  SELECT 9, 'Truffle cheese fries', 'Snacks', 125.00, 11, 4.8, NULL, 'photo-1573080496219-bb080dd4f877', TRUE UNION ALL
  SELECT 10, 'Banana bread', 'Snacks', 85.00, 0, 4.6, 'SOLD OUT', 'photo-1490645935967-10de6ba17061', FALSE UNION ALL
  SELECT 11, 'Crispy tofu bites', 'Snacks', 110.00, 16, 4.7, NULL, 'photo-1547592180-85f173990554', TRUE UNION ALL
  SELECT 12, 'Chocolate brownie', 'Snacks', 95.00, 6, 4.9, 'POPULAR', 'photo-1606313564200-e75d5e30476c', TRUE
) AS seeds
JOIN categories ON categories.name = seeds.category
ON DUPLICATE KEY UPDATE id = VALUES(id);
