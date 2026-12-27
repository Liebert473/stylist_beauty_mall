CREATE EXTENSION IF NOT EXISTS btree_gist;
--> statement-breakpoint
-- Double booking is refused by the database itself, whatever the app does.
ALTER TABLE "visit_items" ADD CONSTRAINT "one_client_per_stylist"
  EXCLUDE USING gist ("staff_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&) WHERE ("holds" AND NOT "overlap_ok");
--> statement-breakpoint
ALTER TABLE "visit_items" ADD CONSTRAINT "one_client_per_room"
  EXCLUDE USING gist ("room_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&) WHERE ("holds" AND "room_id" IS NOT NULL);
--> statement-breakpoint
ALTER TABLE "visit_items" ADD CONSTRAINT "items_time" CHECK ("ends_at" > "starts_at");
--> statement-breakpoint
ALTER TABLE "time_off" ADD CONSTRAINT "time_off_time" CHECK ("ends_at" > "starts_at");
--> statement-breakpoint
ALTER TABLE "staff_hours" ADD CONSTRAINT "hours_time" CHECK ("end_min" > "start_min" AND "weekday" BETWEEN 0 AND 6 AND "start_min" >= 0 AND "end_min" <= 1440);
--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "one_row" CHECK ("id" = 1);
--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payment_amounts" CHECK ("amount" >= 0 AND "discount" >= 0);
--> statement-breakpoint
ALTER TABLE "services" ADD CONSTRAINT "service_amounts" CHECK ("minutes" BETWEEN 5 AND 720 AND "price" >= 0 AND "return_weeks" BETWEEN 0 AND 52);
--> statement-breakpoint
-- A cancelled or missed visit always frees its time.
CREATE FUNCTION sync_holds() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  UPDATE visit_items SET holds = NEW.status NOT IN ('cancelled', 'no_show') WHERE visit_id = NEW.id;
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER visits_sync_holds AFTER UPDATE OF status ON "visits" FOR EACH ROW WHEN (OLD.status IS DISTINCT FROM NEW.status) EXECUTE FUNCTION sync_holds();
