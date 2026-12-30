"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { buildMapUrl, formatAddress, formatLocation, hasAddress } from "@/app/l/[slug]/_lib/contact";
import { formatDuration, formatPrice } from "@/app/l/[slug]/_lib/format";
import { homeCopy } from "@/app/home-copy";
import { buttonClass } from "@/components/ui/buttonStyles";
import { RESULTS_HEADER_ID, scrollToResultsHeader } from "@/components/site/resultsScroll";
import { DirectoryMapLoader } from "@/components/site/DirectoryMapLoader";
import { CheckIcon, CloseIcon, ListIcon, MapIcon, MapPinIcon, SearchIcon } from "@/components/ui/icons";
import { normalizeSearchText } from "@/lib/text";
import type { PublicCarWashSummary, PublicCitySummary } from "@/server/public/carWash";

/** UNCLAIMED listings come without services or price (US18). */
function isUnclaimedItem(item: object): boolean {
  const status = (item as { status?: string }).status;
  return status === "UNCLAIMED" || status === "CLAIM_PENDING";
}

export type DirectoryView = "list" | "map";

interface CarWashDirectorySearchProps {
  initialCarWashes: PublicCarWashSummary[];
  cities: PublicCitySummary[];
  initialQuery: string;
  initialCity: string;
  initialView?: DirectoryView;
}

/** Rounds to 3 decimals (~110 m): the precise position never leaves the browser. */
function roundCoordinates(lat: number, lng: number): Coordinates {
  return { lat: Math.round(lat * 1000) / 1000, lng: Math.round(lng * 1000) / 1000 };
}

interface Coordinates {
  lat: number;
  lng: number;
}

type GeoStatus = "idle" | "loading" | "active";

const DEBOUNCE_MS = 220;
const RADIUS_DEBOUNCE_MS = 250;
const MAX_SUGGESTIONS = 6;
const DEFAULT_RADIUS_KM = 5;
const MIN_RADIUS_KM = 1;
const MAX_RADIUS_KM = 30;
const RADIUS_PRESETS = [5, 10, 15, 20, 30] as const;

const distanceKmFormatter = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
});

export const normalizeCityKey = normalizeSearchText;

export function buildHomeHref(query: string, city: string, view: DirectoryView = "list"): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (city) params.set("city", city);
  if (view === "map") params.set("view", "map");
  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}

function formatDistance(distanceKm: number): string {
  if (distanceKm > 0 && distanceKm < 1) {
    const meters = Math.round((distanceKm * 1000) / 10) * 10;
    return homeCopy.directory.distanceMeters(Math.max(10, meters));
  }
  return homeCopy.directory.distanceKm(distanceKmFormatter.format(distanceKm));
}

function formatCardLocation(carWash: PublicCarWashSummary): string | null {
  const region = formatLocation(carWash);
  const parts = [carWash.addressLine, region].filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : null;
}

export function CarWashDirectorySearch({
  initialCarWashes,
  cities: initialCities,
  initialQuery,
  initialCity,
  initialView = "list",
}: CarWashDirectorySearchProps) {
  const { hero, directory } = homeCopy;
  const listboxId = useId();
  const radiusInputId = useId();
  const searchContainerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);

  const [query, setQuery] = useState(initialQuery);
  const [city, setCity] = useState(initialCity);
  const [view, setView] = useState<DirectoryView>(initialView);
  const [coords, setCoords] = useState<Coordinates | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(DEFAULT_RADIUS_KM);
  const [nearMeRadiusKm, setNearMeRadiusKm] = useState<number>(DEFAULT_RADIUS_KM);
  const [geoStatus, setGeoStatus] = useState<GeoStatus>("idle");
  const [geoError, setGeoError] = useState<string | null>(null);

  const [carWashes, setCarWashes] = useState<PublicCarWashSummary[]>(initialCarWashes);
  const [availableCities, setAvailableCities] = useState<PublicCitySummary[]>(initialCities);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [nearMeFallback, setNearMeFallback] = useState(false);

  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isDropdownDismissed, setIsDropdownDismissed] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const cancelPendingRequests = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => cancelPendingRequests();
  }, [cancelPendingRequests]);

  // Latest query/city/view/coords/radiusKm for callbacks that resolve later (e.g. silent geolocation or debounced radius).
  const queryRef = useRef(query);
  const cityRef = useRef(city);
  const viewRef = useRef(view);
  const coordsRef = useRef(coords);
  const radiusKmRef = useRef(radiusKm);
  useEffect(() => {
    queryRef.current = query;
    cityRef.current = city;
    viewRef.current = view;
    coordsRef.current = coords;
    radiusKmRef.current = radiusKm;
  }, [query, city, view, coords, radiusKm]);

  const syncBrowserUrl = useCallback((nextQuery: string, nextCity: string, nextView: DirectoryView = viewRef.current) => {
    const href = buildHomeHref(nextQuery.trim(), nextCity.trim(), nextView);
    window.history.replaceState(null, "", href);
  }, []);

  const handleViewChange = useCallback(
    (nextView: DirectoryView) => {
      setView(nextView);
      viewRef.current = nextView;
      syncBrowserUrl(queryRef.current, cityRef.current, nextView);
      if (nextView === "map") {
        // Bring the results header (toggle + map + attribution) to the first screen.
        requestAnimationFrame(() => scrollToResultsHeader());
      }
    },
    [syncBrowserUrl],
  );

  const executeFetch = useCallback(
    async (
      nextQuery: string,
      nextCity: string,
      nextCoords: Coordinates | null,
      geocode = false,
      nextRadiusKm: number = radiusKmRef.current,
    ) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsLoading(true);
      setFetchError(null);

      try {
        const params = new URLSearchParams();
        const trimmedQ = nextQuery.trim();
        const trimmedCity = nextCity.trim();
        if (trimmedQ) params.set("q", trimmedQ);
        if (trimmedCity) params.set("city", trimmedCity);
        // Only an explicit submit (Enter / Buscar) may geocode an address; never the as-you-type search.
        if (geocode && trimmedQ) params.set("geocode", "1");
        if (nextCoords) {
          params.set("lat", String(nextCoords.lat));
          params.set("lng", String(nextCoords.lng));
        }
        if (nextCoords || trimmedQ) {
          params.set("radiusKm", String(nextRadiusKm));
        }

        const qs = params.toString();
        const response = await fetch(qs ? `/api/public/car-washes?${qs}` : "/api/public/car-washes", {
          signal: controller.signal,
          headers: { Accept: "application/json" },
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const data = (await response.json()) as {
          carWashes: PublicCarWashSummary[];
          cities?: PublicCitySummary[];
          nearMe?: { radiusKm: number; fallback: boolean } | null;
        };

        if (controller.signal.aborted) return;
        setCarWashes(data.carWashes);
        setNearMeFallback(Boolean((nextCoords || trimmedQ) && data.nearMe?.fallback));
        if ((nextCoords || trimmedQ) && typeof data.nearMe?.radiusKm === "number" && Number.isFinite(data.nearMe.radiusKm)) {
          setNearMeRadiusKm(data.nearMe.radiusKm);
        } else {
          setNearMeRadiusKm(nextRadiusKm);
        }
        if (Array.isArray(data.cities)) {
          setAvailableCities(data.cities);
        }
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") {
          return;
        }
        setFetchError(directory.fetchError);
      } finally {
        if (abortControllerRef.current === controller) {
          abortControllerRef.current = null;
          setIsLoading(false);
        }
      }
    },
    [directory.fetchError],
  );

  // Like a map search: if the customer already allowed location for this site, use it silently so
  // every search is ordered by distance. Never prompts; the "Perto de mim" button is what asks.
  useEffect(() => {
    let cancelled = false;
    if (typeof navigator === "undefined" || !("geolocation" in navigator) || !navigator.permissions?.query) {
      return;
    }
    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((status) => {
        if (cancelled || status.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(
          (position) => {
            if (cancelled) return;
            const nextCoords = roundCoordinates(position.coords.latitude, position.coords.longitude);
            setCoords(nextCoords);
            setGeoStatus("active");
            void executeFetch(queryRef.current, cityRef.current, nextCoords);
          },
          () => {
            // Silent attempt: on failure the page simply keeps the list without distances.
          },
          { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 },
        );
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [executeFetch]);

  const scheduleQueryFetch = useCallback(
    (nextQuery: string, nextCity: string, nextCoords: Coordinates | null) => {
      if (debounceTimerRef.current !== null) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        debounceTimerRef.current = null;
        syncBrowserUrl(nextQuery, nextCity);
        void executeFetch(nextQuery, nextCity, nextCoords);
      }, DEBOUNCE_MS);
    },
    [executeFetch, syncBrowserUrl],
  );

  const handleQueryChange = (value: string) => {
    setQuery(value);
    setIsDropdownDismissed(false);
    setActiveIndex(-1);

    if (value.trim().length === 0) {
      cancelPendingRequests();
      setFetchError(null);
      syncBrowserUrl("", city);
      void executeFetch("", city, coords);
      return;
    }

    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }
    setIsLoading(true);
    setFetchError(null);
    scheduleQueryFetch(value, city, coords);
  };

  const handleClearQuery = () => {
    cancelPendingRequests();
    setQuery("");
    setActiveIndex(-1);
    setIsDropdownDismissed(true);
    syncBrowserUrl("", city);
    void executeFetch("", city, coords);
    searchInputRef.current?.focus();
  };

  const handleCityChange = (nextCity: string) => {
    cancelPendingRequests();
    setCity(nextCity);
    setIsDropdownDismissed(true);
    setActiveIndex(-1);
    syncBrowserUrl(query, nextCity);
    void executeFetch(query, nextCity, coords);
  };

  const handleClearAllFilters = () => {
    cancelPendingRequests();
    setQuery("");
    setCity("");
    setCoords(null);
    setRadiusKm(DEFAULT_RADIUS_KM);
    setNearMeRadiusKm(DEFAULT_RADIUS_KM);
    radiusKmRef.current = DEFAULT_RADIUS_KM;
    setGeoStatus("idle");
    setGeoError(null);
    setActiveIndex(-1);
    setIsDropdownDismissed(true);
    syncBrowserUrl("", "");
    void executeFetch("", "", null);
  };

  const handleRadiusChange = (rawValue: number) => {
    const nextRadius = Math.min(
      MAX_RADIUS_KM,
      Math.max(MIN_RADIUS_KM, Math.round(Number.isFinite(rawValue) ? rawValue : DEFAULT_RADIUS_KM)),
    );
    cancelPendingRequests();
    setRadiusKm(nextRadius);
    radiusKmRef.current = nextRadius;
    if (!coordsRef.current && !queryRef.current.trim()) return;

    setIsLoading(true);
    setFetchError(null);
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      void executeFetch(queryRef.current, cityRef.current, coordsRef.current, false, nextRadius);
    }, RADIUS_DEBOUNCE_MS);
  };

  const handleRadiusPresetClick = (presetKm: number) => {
    cancelPendingRequests();
    setRadiusKm(presetKm);
    radiusKmRef.current = presetKm;
    if (!coordsRef.current && !queryRef.current.trim()) return;
    void executeFetch(queryRef.current, cityRef.current, coordsRef.current, false, presetKm);
  };

  const handleFormSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    cancelPendingRequests();
    setIsDropdownDismissed(true);
    setActiveIndex(-1);
    syncBrowserUrl(query, city);
    void executeFetch(query, city, coords, true);
  };

  const handleNearMeClick = () => {
    if (geoStatus === "active") {
      cancelPendingRequests();
      setCoords(null);
      setGeoStatus("idle");
      setGeoError(null);
      void executeFetch(query, city, null);
      return;
    }

    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setGeoError(hero.nearMeErrorUnsupported);
      return;
    }

    setGeoStatus("loading");
    setGeoError(null);

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const nextCoords = roundCoordinates(position.coords.latitude, position.coords.longitude);
        cancelPendingRequests();
        setCoords(nextCoords);
        setGeoStatus("active");
        setGeoError(null);
        void executeFetch(query, city, nextCoords);
      },
      (error) => {
        setGeoStatus("idle");
        setCoords(null);
        if (error.code === error.PERMISSION_DENIED) {
          setGeoError(hero.nearMeErrorPermission);
        } else {
          setGeoError(hero.nearMeErrorUnavailable);
        }
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 },
    );
  };

  const trimmedQuery = query.trim();
  const suggestions = trimmedQuery.length >= 2 ? carWashes.slice(0, MAX_SUGGESTIONS) : [];
  const isDropdownOpen = isInputFocused && !isDropdownDismissed && trimmedQuery.length >= 2;

  const handleSelectSuggestion = (carWash: PublicCarWashSummary) => {
    cancelPendingRequests();
    setQuery(carWash.name);
    setIsDropdownDismissed(true);
    setActiveIndex(-1);
    syncBrowserUrl(carWash.name, city);
    void executeFetch(carWash.name, city, coords);
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isDropdownOpen) return;

    if (event.key === "ArrowDown") {
      if (suggestions.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === "ArrowUp") {
      if (suggestions.length === 0) return;
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
    } else if (event.key === "Enter" && activeIndex >= 0 && suggestions[activeIndex]) {
      event.preventDefault();
      handleSelectSuggestion(suggestions[activeIndex]);
    } else if (event.key === "Escape") {
      event.preventDefault();
      setIsDropdownDismissed(true);
      setActiveIndex(-1);
    }
  };

  const handleSearchBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    if (searchContainerRef.current?.contains(event.relatedTarget as Node | null)) {
      return;
    }
    setIsInputFocused(false);
    setActiveIndex(-1);
  };

  const normalizedCity = city ? normalizeCityKey(city) : "";
  const matchedCity = city
    ? availableCities.find((item) => normalizeCityKey(item.city) === normalizedCity)
    : undefined;
  const cityDisplay = matchedCity
    ? matchedCity.state
      ? `${matchedCity.city}/${matchedCity.state}`
      : matchedCity.city
    : city;

  const hasFilters = Boolean(trimmedQuery || city || coords);

  const heading = coords
    ? trimmedQuery && cityDisplay
      ? directory.nearYouFilteredCityTitle(trimmedQuery, cityDisplay)
      : trimmedQuery
        ? directory.nearYouFilteredTitle(trimmedQuery)
        : cityDisplay
          ? directory.nearYouCityTitle(cityDisplay)
          : directory.nearYouTitle
    : trimmedQuery && cityDisplay
      ? directory.filteredCityTitle(trimmedQuery, cityDisplay)
      : trimmedQuery
        ? directory.filteredTitle(trimmedQuery)
        : cityDisplay
          ? directory.cityTitle(cityDisplay)
          : directory.title;

  return (
    <>
      <section className="border-b border-line bg-white">
        <div className="container-site py-5 md:py-14">
          <div className="max-w-3xl">
            <p className="hidden text-xs font-bold uppercase tracking-wider text-brand-700 sm:block">{hero.badge}</p>
            <h1 className="text-2xl sm:mt-3 sm:text-4xl font-extrabold leading-tight tracking-tight text-ink sm:text-display">
              {hero.headline}
            </h1>
            <p className="mt-4 hidden max-w-2xl text-lg text-muted sm:block sm:text-xl">{hero.subheadline}</p>

            <form
              action="/"
              method="get"
              onSubmit={handleFormSubmit}
              className="mt-4 flex flex-col gap-3 sm:mt-7 sm:flex-row sm:items-stretch sm:gap-2.5"
            >
              {/* Search input + instant suggestions dropdown */}
              <div
                ref={searchContainerRef}
                onBlur={handleSearchBlur}
                className="relative order-1 w-full sm:order-2 sm:flex-1"
              >
                <label htmlFor="directory-search" className="sr-only">
                  {hero.searchLabel}
                </label>
                <SearchIcon className="pointer-events-none absolute left-3.5 top-1/2 size-[18px] -translate-y-1/2 text-subtle" />
                <input
                  ref={searchInputRef}
                  id="directory-search"
                  name="q"
                  type="search"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={isDropdownOpen}
                  aria-controls={listboxId}
                  aria-activedescendant={
                    isDropdownOpen && activeIndex >= 0 && suggestions[activeIndex]
                      ? `${listboxId}-option-${suggestions[activeIndex].slug}`
                      : undefined
                  }
                  autoComplete="off"
                  value={query}
                  onChange={(event) => handleQueryChange(event.target.value)}
                  onFocus={() => {
                    setIsInputFocused(true);
                    setIsDropdownDismissed(false);
                  }}
                  onKeyDown={handleInputKeyDown}
                  placeholder={hero.searchPlaceholder}
                  className="h-12 w-full rounded-control border border-line-strong bg-white pl-10 pr-11 text-base text-ink placeholder:text-subtle focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 [&::-webkit-search-cancel-button]:hidden"
                />
                {query.length > 0 && (
                  <button
                    type="button"
                    onClick={handleClearQuery}
                    aria-label={hero.clearSearchLabel}
                    className="absolute right-0.5 top-1/2 inline-flex min-h-11 min-w-11 -translate-y-1/2 items-center justify-center rounded-control text-muted transition hover:text-ink focus:outline-none focus:ring-2 focus:ring-brand-600"
                  >
                    <CloseIcon className="size-[18px]" />
                  </button>
                )}

                {isDropdownOpen && (
                  <div
                    id={listboxId}
                    role="listbox"
                    aria-label={hero.suggestions.listboxLabel}
                    className="absolute left-0 right-0 top-full z-30 mt-2 max-h-80 overflow-y-auto rounded-card border border-line bg-white shadow-raised"
                  >
                    {isLoading ? (
                      <div className="flex items-center gap-2.5 px-4 py-3.5 text-sm text-muted">
                        <span
                          aria-hidden="true"
                          className="size-4 shrink-0 animate-spin rounded-full border-2 border-brand-200 border-t-brand-700"
                        />
                        <span>{hero.suggestions.loading}</span>
                      </div>
                    ) : fetchError ? (
                      <p className="px-4 py-3.5 text-sm font-medium text-danger-700">
                        {hero.suggestions.error}
                      </p>
                    ) : suggestions.length === 0 ? (
                      <div className="px-4 py-4">
                        <p className="text-sm text-muted">
                          {hero.suggestions.empty(trimmedQuery)}
                        </p>
                        {city.trim().length > 0 && (
                          <button
                            type="button"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={() => handleCityChange("")}
                            className={`${buttonClass("secondary")} mt-3`}
                          >
                            {directory.searchAllCities}
                          </button>
                        )}
                      </div>
                    ) : (
                      <>
                        <div className="divide-y divide-line">
                          {suggestions.map((item, index) => {
                            const isSelected = index === activeIndex;
                            const subtitle = formatCardLocation(item);
                            return (
                              <button
                                key={item.slug}
                                id={`${listboxId}-option-${item.slug}`}
                                type="button"
                                role="option"
                                aria-selected={isSelected}
                                onMouseDown={(event) => event.preventDefault()}
                                onMouseEnter={() => setActiveIndex(index)}
                                onClick={() => handleSelectSuggestion(item)}
                                className={`block min-h-11 w-full px-4 py-3 text-left transition ${
                                  isSelected ? "bg-brand-50" : "bg-white hover:bg-brand-50"
                                }`}
                              >
                                <div className="flex items-baseline justify-between gap-3">
                                  <span
                                    className={`truncate text-sm font-bold ${
                                      isSelected ? "text-brand-800" : "text-ink"
                                    }`}
                                  >
                                    {item.name}
                                  </span>
                                  <span
                                    className={`shrink-0 text-xs font-semibold tabular-nums ${
                                      item.distanceKm != null ? "text-brand-700" : "text-muted"
                                    }`}
                                  >
                                    {item.distanceKm != null
                                      ? formatDistance(item.distanceKm)
                                      : isUnclaimedItem(item) || item.minPriceCents == null
                                        ? directory.unclaimedBadge
                                        : directory.fromPrice(formatPrice(item.minPriceCents))}
                                  </span>
                                </div>
                                {subtitle && (
                                  <p className="mt-0.5 truncate text-sm text-muted">{subtitle}</p>
                                )}
                              </button>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            setIsDropdownDismissed(true);
                            setActiveIndex(-1);
                          }}
                          className="min-h-11 w-full border-t border-line px-4 py-2.5 text-left text-sm font-semibold text-brand-700 transition hover:bg-brand-50"
                        >
                          {hero.suggestions.seeAll(trimmedQuery)}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {/* Support stack on mobile: city select + "Usar minha localização"; flattened into row on desktop */}
              <div className="order-2 flex flex-col gap-3 sm:contents">
                <label htmlFor="directory-city" className="sr-only">
                  {hero.cityLabel}
                </label>
                <select
                  id="directory-city"
                  name="city"
                  value={city}
                  onChange={(event) => handleCityChange(event.target.value)}
                  className="block h-12 min-h-11 w-full min-w-0 rounded-control border border-line-strong bg-white px-3.5 text-base text-ink focus:border-brand-600 focus:outline-none focus:ring-4 focus:ring-brand-100 sm:order-1 sm:w-52 sm:flex-none"
                >
                  <option value="">{hero.allCities}</option>
                  {availableCities.map((item) => (
                    <option key={`${item.city}-${item.state ?? ""}`} value={item.city}>
                      {item.state ? `${item.city}/${item.state}` : item.city} ({item.count})
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={handleNearMeClick}
                  disabled={geoStatus === "loading"}
                  aria-busy={geoStatus === "loading" ? "true" : undefined}
                  aria-pressed={geoStatus === "active" ? "true" : undefined}
                  aria-label={geoStatus === "active" ? hero.nearMeClearLabel : undefined}
                  className={`inline-flex h-12 min-h-11 w-full shrink-0 items-center sm:w-auto justify-center gap-2 rounded-control border px-3.5 text-base font-semibold transition focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:cursor-wait disabled:opacity-80 sm:order-3 sm:px-4 ${
                    geoStatus === "active"
                      ? "border-brand-600 bg-brand-50 text-brand-800 hover:bg-brand-100"
                      : "border-line-strong bg-white text-brand-700 hover:bg-brand-50"
                  }`}
                >
                  {geoStatus === "loading" ? (
                    <>
                      <span
                        aria-hidden="true"
                        className="size-4 shrink-0 animate-spin rounded-full border-2 border-brand-200 border-t-brand-700"
                      />
                      <span>{hero.nearMeLoading}</span>
                    </>
                  ) : geoStatus === "active" ? (
                    <>
                      <MapPinIcon className="size-[18px] shrink-0" />
                      <span>{hero.nearMeActive}</span>
                      <CloseIcon className="size-4 shrink-0" />
                    </>
                  ) : (
                    <>
                      <MapPinIcon className="size-[18px] shrink-0" />
                      <span>{hero.nearMeButton}</span>
                    </>
                  )}
                </button>
              </div>

              <button
                type="submit"
                className={`${buttonClass("primary", "lg")} order-3 w-full shrink-0 sm:order-4 sm:w-auto`}
              >
                {hero.searchButton}
              </button>
            </form>

            {geoError && (
              <div
                role="alert"
                className="mt-3 flex items-start gap-2 rounded-control border border-danger-200 bg-danger-50 px-3.5 py-2.5 text-sm font-medium text-danger-800"
              >
                <MapPinIcon className="mt-0.5 size-4 shrink-0 text-danger-700" />
                <span>{geoError}</span>
              </div>
            )}

            <p className="mt-4 hidden text-sm text-muted sm:block">
              {hero.partnerPrompt}{" "}
              <Link
                href="/para-lava-jatos"
                className="font-semibold text-brand-700 underline underline-offset-4 hover:text-brand-800"
              >
                {hero.partnerLink}
              </Link>
            </p>

            <ul className="mt-6 hidden flex-col gap-2 text-slate-800 sm:flex sm:flex-row sm:flex-wrap sm:gap-x-6">
              {hero.points.map((point) => (
                <li key={point} className="flex items-center gap-2 font-semibold">
                  <CheckIcon className="shrink-0 text-brand-700" />
                  {point}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section aria-labelledby="directory-heading" className="bg-surface py-section-sm md:py-section">
        <div className="container-site">
          <div id={RESULTS_HEADER_ID} className="flex flex-wrap items-baseline justify-between gap-3">
            <div>
              <h2
                id="directory-heading"
                className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl"
              >
                {heading}
              </h2>
              <p className="mt-1 flex items-center gap-2 text-sm text-muted" aria-live="polite">
                <span>{directory.count(carWashes.length)}</span>
                {isLoading && (
                  <span className="inline-flex items-center gap-1.5 text-brand-700">
                    <span
                      aria-hidden="true"
                      className="size-3.5 animate-spin rounded-full border-2 border-brand-200 border-t-brand-700"
                    />
                    <span>{directory.loading}</span>
                  </span>
                )}
              </p>
              {(coords || trimmedQuery.length > 0) && nearMeFallback && carWashes.length > 0 && (
                <p className="mt-2 rounded-control border border-warning-200 bg-warning-50 px-3 py-2 text-sm text-warning-800">
                  {directory.nearMeFallback(nearMeRadiusKm)}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div
                role="group"
                aria-label={directory.viewToggleLabel}
                className="inline-flex overflow-hidden rounded-control border border-line-strong bg-white"
              >
                <button
                  type="button"
                  aria-pressed={view === "list"}
                  onClick={() => handleViewChange("list")}
                  className={`inline-flex min-h-11 min-w-[4.75rem] items-center justify-center gap-1.5 px-4 text-sm transition focus-visible:relative focus-visible:z-10 ${
                    view === "list" ? "bg-ink font-bold text-white" : "bg-white font-semibold text-muted hover:bg-surface hover:text-ink"
                  }`}
                >
                  <ListIcon className="size-4" />
                  {directory.viewList}
                </button>
                <button
                  type="button"
                  aria-pressed={view === "map"}
                  onClick={() => handleViewChange("map")}
                  className={`inline-flex min-h-11 min-w-[4.75rem] items-center justify-center gap-1.5 px-4 text-sm transition focus-visible:relative focus-visible:z-10 border-l border-line-strong ${
                    view === "map" ? "bg-ink font-bold text-white" : "bg-white font-semibold text-muted hover:bg-surface hover:text-ink"
                  }`}
                >
                  <MapIcon className="size-4" />
                  {directory.viewMap}
                </button>
              </div>
              <span className="sr-only" aria-live="polite">
                {view === "map" ? directory.map.announceMap : directory.map.announceList}
              </span>
              {hasFilters && (
                <Link
                  href="/"
                  onClick={(event) => {
                    event.preventDefault();
                    handleClearAllFilters();
                  }}
                  className="inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4 hover:text-brand-800"
                >
                  {directory.clearFilters}
                </Link>
              )}
            </div>
          </div>

          {coords || trimmedQuery.length > 0 ? (
            <div className="mt-4 rounded-card border border-line bg-white p-3.5 shadow-card sm:p-4">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <label htmlFor={radiusInputId} className="text-sm font-bold tabular-nums text-ink">
                  {directory.radiusLabel(radiusKm)}
                </label>
                <div
                  role="group"
                  aria-label={directory.radiusPresetsLabel}
                  className="flex flex-wrap items-center gap-1.5"
                >
                  {RADIUS_PRESETS.map((presetKm) => {
                    const isActive = radiusKm === presetKm;
                    return (
                      <button
                        key={presetKm}
                        type="button"
                        aria-pressed={isActive}
                        onClick={() => handleRadiusPresetClick(presetKm)}
                        className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-control border px-3 text-xs font-semibold tabular-nums transition sm:text-sm ${
                          isActive
                            ? "border-brand-600 bg-brand-50 text-brand-800"
                            : "border-line-strong bg-white text-ink hover:border-brand-600 hover:bg-brand-50"
                        }`}
                      >
                        {directory.radiusPreset(presetKm)}
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <span aria-hidden="true" className="shrink-0 text-xs font-medium tabular-nums text-muted">
                  {directory.radiusMinLabel}
                </span>
                <input
                  id={radiusInputId}
                  type="range"
                  min={MIN_RADIUS_KM}
                  max={MAX_RADIUS_KM}
                  step={1}
                  value={radiusKm}
                  onChange={(event) => handleRadiusChange(Number(event.target.value))}
                  aria-label={directory.radiusSliderLabel}
                  aria-valuetext={directory.radiusValueText(radiusKm)}
                  className="h-11 w-full cursor-pointer accent-brand-600"
                />
                <span aria-hidden="true" className="shrink-0 text-xs font-medium tabular-nums text-muted">
                  {directory.radiusMaxLabel}
                </span>
              </div>
            </div>
          ) : (
            view === "map" && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-white px-4 py-3 shadow-card">
                <p className="flex items-center gap-2 text-sm text-muted">
                  <MapPinIcon className="size-4 shrink-0 text-brand-700" />
                  <span>{directory.map.enableNearMePrompt}</span>
                </p>
                <button
                  type="button"
                  onClick={handleNearMeClick}
                  disabled={geoStatus === "loading"}
                  className="inline-flex min-h-11 items-center justify-center gap-2 rounded-control border border-line-strong bg-white px-3.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 focus:outline-none focus:ring-4 focus:ring-brand-100 disabled:cursor-wait disabled:opacity-80"
                >
                  <MapPinIcon className="size-4 shrink-0" />
                  <span>{geoStatus === "loading" ? hero.nearMeLoading : hero.nearMeButton}</span>
                </button>
              </div>
            )
          )}

          {fetchError && (
            <div
              role="alert"
              className="mt-4 rounded-control border border-danger-200 bg-danger-50 px-4 py-3 text-sm font-medium text-danger-800"
            >
              {fetchError}
            </div>
          )}

          {view === "map" ? (
            <DirectoryMapLoader
              carWashes={carWashes}
              userCoords={coords}
              onSwitchToList={() => handleViewChange("list")}
              onClearFilters={handleClearAllFilters}
            />
          ) : carWashes.length === 0 ? (
            <div className="mt-8 rounded-card border border-line bg-white p-8 text-center shadow-card">
              <h3 className="text-xl font-bold text-ink">{directory.emptyTitle}</h3>
              <p className="mx-auto mt-2 max-w-lg text-muted">
                {hasFilters
                  ? directory.emptySearch(trimmedQuery, cityDisplay)
                  : directory.emptyDefault}
              </p>
              <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
                {city.trim().length > 0 && !isLoading && (
                  <button
                    type="button"
                    onClick={() => handleCityChange("")}
                    className={buttonClass("secondary")}
                  >
                    {directory.searchAllCities}
                  </button>
                )}
                {hasFilters && (
                  <Link
                    href="/"
                    onClick={(event) => {
                      event.preventDefault();
                      handleClearAllFilters();
                    }}
                    className={buttonClass("secondary")}
                  >
                    {directory.clearFilters}
                  </Link>
                )}
                <Link href="/para-lava-jatos" className={buttonClass("secondary")}>
                  {directory.emptyPartnerCta}
                </Link>
              </div>
            </div>
          ) : (
            <ul className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {carWashes.map((carWash) => {
                const locationText = formatCardLocation(carWash);
                const extraServices = Math.max(0, carWash.serviceCount - carWash.services.length);
                const fullAddress = hasAddress(carWash) ? formatAddress(carWash) : null;

                return (
                  <li key={carWash.slug}>
                    <article className="flex h-full flex-col overflow-hidden rounded-card border border-line bg-white shadow-card">
                      <div className="flex flex-1 flex-col justify-between p-5 sm:p-6">
                        <div>
                        <div className="flex items-start justify-between gap-3">
                          <h3 className="min-w-0 break-words text-xl font-bold text-ink">
                            <Link
                              href={`/l/${carWash.slug}`}
                              className="underline-offset-4 hover:text-brand-700 hover:underline"
                            >
                              {carWash.name}
                            </Link>
                          </h3>
                          {isUnclaimedItem(carWash) || carWash.minPriceCents == null ? (
                            <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-800">
                              {directory.unclaimedBadge}
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full bg-brand-50 px-3 py-1 text-xs font-bold tabular-nums text-brand-800">
                              {directory.fromPrice(formatPrice(carWash.minPriceCents))}
                            </span>
                          )}
                        </div>

                        {(locationText || carWash.distanceKm != null) && (
                          <div className="mt-1.5 flex flex-wrap items-center gap-2">
                            {locationText && <p className="text-sm text-muted">{locationText}</p>}
                            {carWash.distanceKm != null && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-0.5 text-xs font-semibold tabular-nums text-ink">
                                <MapPinIcon className="size-3 shrink-0 text-brand-700" />
                                <span>{formatDistance(carWash.distanceKm)}</span>
                              </span>
                            )}
                          </div>
                        )}

                        {carWash.about && (
                          <p className="mt-3 line-clamp-2 text-sm text-muted">{carWash.about}</p>
                        )}

                        <ul className="mt-4 flex flex-wrap gap-1.5">
                          {carWash.services.map((service) => (
                            <li
                              key={service.id}
                              className="rounded-control border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-ink"
                            >
                              {service.name} · {formatDuration(service.durationMinutes)}
                            </li>
                          ))}
                          {extraServices > 0 && (
                            <li className="rounded-control border border-line bg-surface px-2.5 py-1 text-xs font-semibold text-muted">
                              {directory.moreServices(extraServices)}
                            </li>
                          )}
                        </ul>
                      </div>

                      <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
                        <Link
                          href={`/l/${carWash.slug}`}
                          className={`${buttonClass("secondary", "lg")} min-h-12 w-full sm:w-auto`}
                        >
                          {isUnclaimedItem(carWash) ? directory.unclaimedCta : directory.bookCta}
                        </Link>
                        {fullAddress && (
                          <a
                            href={buildMapUrl(fullAddress)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-medium text-muted underline-offset-4 hover:text-brand-700 hover:underline"
                          >
                            <MapPinIcon className="size-[15px] shrink-0" />
                            <span>{directory.viewOnMap}</span>
                            <span className="sr-only">{directory.viewOnMapSrOnly}</span>
                          </a>
                        )}
                      </div>
                      </div>
                    </article>
                  </li>
                );
              })}
            </ul>
          )}
          {availableCities.length > 0 && (
              <nav aria-label={hero.cityChipsLabel} className="mt-8 flex flex-wrap gap-2">
                <Link
                  href={buildHomeHref(trimmedQuery, "")}
                  onClick={(event) => {
                    event.preventDefault();
                    handleCityChange("");
                  }}
                  aria-current={!normalizedCity ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center rounded-control border px-3.5 py-2 text-sm font-semibold transition ${
                    !normalizedCity
                      ? "border-brand-600 bg-brand-50 text-brand-800"
                      : "border-line-strong bg-white text-ink hover:border-brand-600 hover:bg-brand-50"
                  }`}
                >
                  {hero.allCitiesChip}
                </Link>
                {availableCities.map((item) => {
                  const isActive =
                    normalizedCity !== "" && normalizeCityKey(item.city) === normalizedCity;
                  const label = item.state ? `${item.city}/${item.state}` : item.city;
                  return (
                    <Link
                      key={`${item.city}-${item.state ?? ""}`}
                      href={buildHomeHref(trimmedQuery, item.city)}
                      onClick={(event) => {
                        event.preventDefault();
                        handleCityChange(item.city);
                      }}
                      aria-current={isActive ? "page" : undefined}
                      className={`inline-flex min-h-11 items-center rounded-control border px-3.5 py-2 text-sm font-semibold transition ${
                        isActive
                          ? "border-brand-600 bg-brand-50 text-brand-800"
                          : "border-line-strong bg-white text-ink hover:border-brand-600 hover:bg-brand-50"
                      }`}
                    >
                      {label}
                    </Link>
                  );
                })}
              </nav>
            )}

        </div>
      </section>
    </>
  );
}
