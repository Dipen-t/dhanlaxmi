-- Total amount now includes VEDI: (plates + extra plates) x per-plate + VEDI plates x VEDI rate.
-- Recompute from components (not "+="), so re-running is safe.
UPDATE "orders"
SET "total_amount" = ("number_of_persons" + "extra_plates") * "per_plate_amount" + "vedi_plates" * "vedi_per_plate_amount",
    "is_payment_amount" = true
WHERE "vedi_plates" > 0
  AND "vedi_per_plate_amount" > 0
  AND "per_plate_amount" IS NOT NULL
  AND ("number_of_persons" + "extra_plates")::bigint * "per_plate_amount" + "vedi_plates"::bigint * "vedi_per_plate_amount" <= 2147483647;
