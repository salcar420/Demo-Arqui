-- Esquemas
CREATE SCHEMA IF NOT EXISTS write;
CREATE SCHEMA IF NOT EXISTS read;

-- WRITE MODEL (operacional)
CREATE TABLE IF NOT EXISTS write.products (
  id SERIAL PRIMARY KEY,
  sku TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS write.stock (
  product_id INT REFERENCES write.products(id),
  qty INT NOT NULL DEFAULT 0,
  PRIMARY KEY (product_id)
);

CREATE TABLE IF NOT EXISTS write.sales (
  id SERIAL PRIMARY KEY,
  product_id INT REFERENCES write.products(id),
  qty INT NOT NULL,
  price NUMERIC(10,2) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

-- Outbox: eventos para el projector
CREATE TABLE IF NOT EXISTS write.outbox_events (
  id BIGSERIAL PRIMARY KEY,
  type TEXT NOT NULL,              -- 'SaleCreated' | 'PurchaseReceived' | ...
  payload JSONB NOT NULL,
  occurred_at TIMESTAMP NOT NULL DEFAULT NOW(),
  processed_at TIMESTAMP NULL
);

-- READ MODEL (proyecciones para consultas)
CREATE TABLE IF NOT EXISTS read.stock_view (
  sku TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  qty INT NOT NULL
);

CREATE TABLE IF NOT EXISTS read.sales_daily (
  day DATE PRIMARY KEY,
  total_sales NUMERIC(12,2) NOT NULL
);

-- Datos semilla
INSERT INTO write.products (sku, name) VALUES
  ('CAMP-001', 'Tienda de campaña'),
  ('LAMP-010', 'Lámpara LED portátil')
ON CONFLICT DO NOTHING;

INSERT INTO write.stock (product_id, qty)
SELECT id, 100 FROM write.products
ON CONFLICT (product_id) DO NOTHING;

-- Inicializar read.stock_view
TRUNCATE read.stock_view;
INSERT INTO read.stock_view (sku, name, qty)
SELECT p.sku, p.name, s.qty
FROM write.products p
JOIN write.stock s ON s.product_id = p.id
ON CONFLICT (sku) DO NOTHING;

-- Inicializar read.sales_daily
TRUNCATE read.sales_daily;
INSERT INTO read.sales_daily (day, total_sales) VALUES (CURRENT_DATE, 0)
ON CONFLICT (day) DO NOTHING;
