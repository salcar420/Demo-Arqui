import { pool } from "./db.js";

const POLL_MS = Number(process.env.POLL_MS || 1000);

async function processBatch() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    // Tomar eventos no procesados (pequeño batch)
    const { rows: events } = await client.query(
      `SELECT id, type, payload::text
       FROM write.outbox_events
       WHERE processed_at IS NULL
       ORDER BY id
       LIMIT 50
       FOR UPDATE SKIP LOCKED`
    );

    for (const ev of events) {
      const payload = JSON.parse(ev.payload);
      if (ev.type === "PurchaseReceived") {
        // Actualiza read.stock_view (+qty)
        await client.query(
          `INSERT INTO read.stock_view (sku, name, qty)
           SELECT p.sku, p.name, s.qty
           FROM write.products p
           JOIN write.stock s ON s.product_id = p.id
           WHERE p.sku = $1
           ON CONFLICT (sku) DO UPDATE SET qty = EXCLUDED.qty`,
          [payload.sku]
        );
      }

      if (ev.type === "SaleCreated") {
        // Stock view
        await client.query(
          `INSERT INTO read.stock_view (sku, name, qty)
           SELECT p.sku, p.name, s.qty
           FROM write.products p
           JOIN write.stock s ON s.product_id = p.id
           WHERE p.sku = $1
           ON CONFLICT (sku) DO UPDATE SET qty = EXCLUDED.qty`,
          [payload.sku]
        );

        // Sales daily
        await client.query(
          `INSERT INTO read.sales_daily(day, total_sales)
             VALUES (CURRENT_DATE, $1::numeric)
           ON CONFLICT (day) DO UPDATE
             SET total_sales = read.sales_daily.total_sales + $1::numeric`,
          [Number(payload.qty) * Number(payload.price)]
        );
      }

      // Marcar como procesado
      await client.query(
        `UPDATE write.outbox_events SET processed_at = NOW() WHERE id = $1`,
        [ev.id]
      );
    }

    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    console.error("Projector error:", e.message);
  } finally {
    client.release();
  }
}

setInterval(processBatch, POLL_MS);
console.log("Projector running...");
