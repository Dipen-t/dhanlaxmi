import nextEnv from "@next/env";
import postgres from "postgres";

nextEnv.loadEnvConfig(process.cwd());
const url = process.env.DATABASE_URL ?? process.env.NEON_URL;
if (!url) throw new Error("DATABASE_URL (or NEON_URL) is not set.");

const sql = postgres(url, { prepare: false, max: 1 });
try {
  const result = await sql.begin(async (transaction) => {
    await transaction`ALTER TABLE orders ADD COLUMN IF NOT EXISTS vedi_plates integer NOT NULL DEFAULT 0`;
    await transaction`ALTER TABLE orders ADD COLUMN IF NOT EXISTS vedi_per_plate_amount integer NOT NULL DEFAULT 0`;
    return transaction`
      UPDATE "orders"
      SET "total_amount" = ("number_of_persons" + "extra_plates") * "per_plate_amount" + "vedi_plates" * "vedi_per_plate_amount",
          "is_payment_amount" = true
      WHERE "vedi_plates" > 0
        AND "vedi_per_plate_amount" > 0
        AND "per_plate_amount" IS NOT NULL
        AND ("number_of_persons" + "extra_plates")::bigint * "per_plate_amount" + "vedi_plates"::bigint * "vedi_per_plate_amount" <= 2147483647
    `;
  });
  console.log(`Order totals updated to include VEDI pricing (${result.count} rows affected).`);
} catch (error) {
  console.error("Could not update order totals for VEDI pricing:", error);
  process.exitCode = 1;
} finally {
  await sql.end();
}
