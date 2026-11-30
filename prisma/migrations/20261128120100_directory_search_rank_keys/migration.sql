-- AlterTable
ALTER TABLE "car_wash" ADD COLUMN     "name_key" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "service_key" TEXT NOT NULL DEFAULT '';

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
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

UPDATE "car_wash" SET id = id;
