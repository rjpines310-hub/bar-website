-- Database-level double-booking guard.
-- No two active reservations (pending/confirmed/seated) may overlap in time on the same table.
CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE "reservations"
  ADD CONSTRAINT "reservations_no_table_overlap"
  EXCLUDE USING gist (
    "table_id" WITH =,
    tsrange("start_at", "end_at", '[)') WITH &&
  )
  WHERE ("table_id" IS NOT NULL AND "status" IN ('PENDING', 'CONFIRMED', 'SEATED'));

-- Sanity checks enforced by the database as well as the API.
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_party_size_positive" CHECK ("party_size" > 0);
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_time_order" CHECK ("end_at" > "start_at");
ALTER TABLE "tables" ADD CONSTRAINT "tables_capacity_valid" CHECK ("capacity" > 0 AND "min_capacity" > 0 AND "min_capacity" <= "capacity");
ALTER TABLE "events" ADD CONSTRAINT "events_time_order" CHECK ("end_at" > "start_at");
ALTER TABLE "promotions" ADD CONSTRAINT "promotions_date_order" CHECK ("end_date" >= "start_date");
ALTER TABLE "menu_items" ADD CONSTRAINT "menu_items_price_nonneg" CHECK ("price" >= 0);
