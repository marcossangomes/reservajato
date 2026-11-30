-- AlterTable
ALTER TABLE "car_wash" ADD COLUMN "bookable" BOOLEAN NOT NULL DEFAULT false;

CREATE OR REPLACE FUNCTION car_wash_compute_search() RETURNS trigger AS $$
BEGIN
  NEW.name_key := lower(public.unaccent(NEW.name));
  NEW.service_key := coalesce(lower(public.unaccent(
    (SELECT string_agg(s.name, ' ') FROM "service" s WHERE s.car_wash_id = NEW.id AND s.active)
  )), '');
  NEW.search_text := lower(public.unaccent(concat_ws(' ',
    NEW.name, NEW.neighborhood, NEW.city, NEW.state, NEW.address_line, NULLIF(NEW.service_key, '')
  )));
  NEW.city_key := CASE
    WHEN NEW.city IS NULL OR btrim(NEW.city) = '' THEN NULL
    ELSE lower(public.unaccent(btrim(NEW.city)))
  END;
  NEW.bookable :=
    EXISTS (SELECT 1 FROM "service" s WHERE s.car_wash_id = NEW.id AND s.active)
    AND EXISTS (SELECT 1 FROM "bay" b WHERE b.car_wash_id = NEW.id AND b.active)
    AND EXISTS (SELECT 1 FROM "business_hours" h WHERE h.car_wash_id = NEW.id);
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Any change to services, bays or business hours re-fires the car_wash trigger (no-op update).
CREATE OR REPLACE FUNCTION service_refresh_car_wash_search() RETURNS trigger AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    UPDATE "car_wash" SET id = id WHERE id = OLD.car_wash_id;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.car_wash_id <> OLD.car_wash_id OR to_jsonb(NEW) <> to_jsonb(OLD)) THEN
    UPDATE "car_wash" SET id = id WHERE id = NEW.car_wash_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER bay_search_trg AFTER INSERT OR UPDATE OR DELETE ON "bay"
FOR EACH ROW EXECUTE FUNCTION service_refresh_car_wash_search();
CREATE TRIGGER business_hours_search_trg AFTER INSERT OR UPDATE OR DELETE ON "business_hours"
FOR EACH ROW EXECUTE FUNCTION service_refresh_car_wash_search();

UPDATE "car_wash" SET id = id;

-- CreateIndex
CREATE INDEX "car_wash_status_name_key_id_idx" ON "car_wash"("status", "name_key", "id");
