ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "vedi_plates" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN IF NOT EXISTS "vedi_per_plate_amount" integer DEFAULT 0 NOT NULL;
