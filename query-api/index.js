import express from "express";
import { pool } from "./db.js";

const app = express();

app.get("/stock/:sku", async (req, res) => {
  const { sku } = req.params;
  const { rows } = await pool.query(
    `SELECT sku, name, qty FROM read.stock_view WHERE sku=$1`, [sku]
  );
  if (rows.length === 0) return res.status(404).json({ error: "SKU no encontrado" });
  res.json(rows[0]);
});

app.get("/dashboard/ventas/hoy", async (_req, res) => {
  const { rows } = await pool.query(
    `SELECT day, total_sales FROM read.sales_daily WHERE day=CURRENT_DATE`
  );
  if (rows.length === 0) return res.json({ day: new Date().toISOString().slice(0,10), total_sales: 0 });
  res.json(rows[0]);
});

app.listen(3002, () => console.log("Query API on :3002"));
