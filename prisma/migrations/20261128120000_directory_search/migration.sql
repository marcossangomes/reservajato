-- Extensions (contrib; no PostGIS needed)
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS cube;
CREATE EXTENSION IF NOT EXISTS earthdistance;

-- CreateEnum
CREATE TYPE "car_wash_status" AS ENUM ('ACTIVE', 'UNCLAIMED', 'CLAIM_PENDING', 'REMOVED');

-- AlterTable
ALTER TABLE "car_wash" ADD COLUMN     "city_key" TEXT,
ADD COLUMN     "imported_at" TIMESTAMPTZ(3),
ADD COLUMN     "search_text" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "source" TEXT,
ADD COLUMN     "source_id" TEXT,
ADD COLUMN     "status" "car_wash_status" NOT NULL DEFAULT 'ACTIVE';

-- Keeps search_text / city_key in sync inside the database, so every writer (API, seeds, imports) is covered.
CREATE OR REPLACE FUNCTION car_wash_compute_search() RETURNS trigger AS $$
BEGIN
  NEW.search_text := lower(public.unaccent(concat_ws(' ',
    NEW.name, NEW.neighborhood, NEW.city, NEW.state, NEW.address_line,
    (SELECT string_agg(s.name, ' ') FROM "service" s WHERE s.car_wash_id = NEW.id AND s.active)
  )));
  NEW.city_key := CASE
    WHEN NEW.city IS NULL OR btrim(NEW.city) = '' THEN NULL
    ELSE lower(public.unaccent(btrim(NEW.city)))
  END;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER car_wash_search_trg
BEFORE INSERT OR UPDATE ON "car_wash"
FOR EACH ROW EXECUTE FUNCTION car_wash_compute_search();

-- Service changes re-fire the car_wash trigger (no-op update).
CREATE OR REPLACE FUNCTION service_refresh_car_wash_search() RETURNS trigger AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') THEN
    UPDATE "car_wash" SET id = id WHERE id = OLD.car_wash_id;
  END IF;
  IF TG_OP IN ('INSERT', 'UPDATE') AND (TG_OP = 'INSERT' OR NEW.car_wash_id <> OLD.car_wash_id OR NEW.name <> OLD.name OR NEW.active <> OLD.active) THEN
    UPDATE "car_wash" SET id = id WHERE id = NEW.car_wash_id;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER service_search_trg
AFTER INSERT OR UPDATE OR DELETE ON "service"
FOR EACH ROW EXECUTE FUNCTION service_refresh_car_wash_search();

-- Backfill existing rows
UPDATE "car_wash" SET id = id;

-- CreateIndex
CREATE INDEX "car_wash_search_text_trgm_idx" ON "car_wash" USING GIN ("search_text" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "car_wash_status_city_key_idx" ON "car_wash"("status", "city_key");

-- CreateIndex
CREATE UNIQUE INDEX "car_wash_source_source_id_key" ON "car_wash"("source", "source_id");

-- Geo index (earthdistance, partial)
CREATE INDEX "car_wash_earth_idx" ON "car_wash" USING GIST (ll_to_earth("latitude", "longitude"))
WHERE "latitude" IS NOT NULL AND "longitude" IS NOT NULL;
