import express from "express";
import { pool } from "./db.js";

const app = express();
app.use(express.json());

// Compra (aumenta stock) -> genera evento PurchaseReceived
app.post("/compras", async (req, res) => {
  const { sku, qty, cost } = req.body; // cost: NUMERIC
  if (!sku || !qty || !cost) return res.status(400).json({ error: "sku, qty, cost" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: prod } = await client.query(
      `SELECT id FROM write.products WHERE sku=$1`, [sku]
    );
    if (prod.length === 0) throw new Error("SKU no encontrado");

    await client.query(
      `UPDATE write.stock SET qty = qty + $1 WHERE product_id=$2`,
      [qty, prod[0].id]
    );

    await client.query(
      `INSERT INTO write.outbox_events(type, payload)
       VALUES ($1, $2)`,
      ["PurchaseReceived", { sku, qty, cost }]
    );

    await client.query("COMMIT");
    res.status(201).json({ ok: true });
  } catch (e) {
    await client.query("ROLLBACK");
    res.status(500).json({ error: e.message });
  } finally {
    client.release();
  }
});

// Venta (disminuye stock, agrega sales) -> genera evento SaleCreated
app.post("/ventas", async (req, res) => {
  const { sku, qty, price } = req.body;
  if (!sku || !qty || !price) return res.status(400).json({ error: "sku, qty, price" });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const { rows: prod } = await client.query(
      `SELECT id FROM write.products WHERE sku=$1`, [sku]
    );
    if (prod.length === 0) throw new Error("SKU no encontrado");

    // Validar stock disponible
    const { rows: st } = await client.query(
      `SELECT qty FROM write.stock WHERE product_id=$1`, [prod[0].id]
    );
    if (st[0].qty < qty) throw new Error("Stock insuficiente");

    await client.query(
      `UPDATE write.stock SET qty = qty - $1 WHERE product_id=$2`,
      [qty, prod[0].id]
    );

    await client.query(
      `INSERT INTO write.sales(product_id, qty, price) VALUES ($1,$2,$3)`,
      [prod[0].id, qty, price]
    );

    await client.query(
      `INSERT INTO write.outbox_events(type, payload) VALUES ($1,$2)`,
      ["SaleCreated", { sku, qty, price }]
    );

    await client.query("COMMIT");
    res.status(201).json({ ok: true });
  } catch (e) {
    await client.query("ROLLBACK");
    res.status(500).json({ error: e.message });
  } finally {
    client.release();
  }
});

app.listen(3001, () => console.log("Command API on :3001"));
