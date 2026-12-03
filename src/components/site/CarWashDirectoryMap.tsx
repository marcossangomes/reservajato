"use client";

import "leaflet/dist/leaflet.css";
import "@/styles/map.css";
import L from "leaflet";
import "leaflet.markercluster";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { homeCopy } from "@/app/home-copy";
import { MapPinCard } from "@/components/site/MapPinCard";
import { buttonClass } from "@/components/ui/buttonStyles";
import { scrollToResultsHeader } from "@/components/site/resultsScroll";
import { InfoIcon } from "@/components/ui/icons";
import type { PublicCarWashSummary } from "@/server/public/carWash";

interface Coordinates {
  lat: number;
  lng: number;
}

interface CarWashDirectoryMapProps {
  carWashes: PublicCarWashSummary[];
  userCoords: Coordinates | null;
  onSwitchToList: () => void;
  onClearFilters?: () => void;
}

type MappableCarWash = PublicCarWashSummary & { latitude: number; longitude: number };
type PinVariant = "active" | "selected" | "unclaimed" | "unclaimed-selected";

interface CarWashMarkerOptions extends L.MarkerOptions {
  status?: string;
}

const DEFAULT_CENTER: [number, number] = [-19.9167, -43.9345];
const TILE_FAILURE_TIMEOUT_MS = 8000;
const PIN_SIZES: Record<PinVariant, [number, number]> = {
  active: [32, 40],
  selected: [40, 50],
  unclaimed: [28, 35],
  "unclaimed-selected": [36, 45],
};

function isMappable(item: PublicCarWashSummary): item is MappableCarWash {
  return (
    typeof item.latitude === "number" &&
    typeof item.longitude === "number" &&
    Number.isFinite(item.latitude) &&
    Number.isFinite(item.longitude)
  );
}

function createPinIcon(variant: PinVariant): L.DivIcon {
  return L.divIcon({
    className: `rj-pin${variant.endsWith("selected") ? " rj-pin--selected" : ""}`,
    html: `<img src="/brand/map/pin-${variant}.svg" width="${PIN_SIZES[variant][0]}" height="${PIN_SIZES[variant][1]}" alt="" />`,
    iconSize: [44, 44],
    iconAnchor: [22, 44],
  });
}

function pinVariant(item: PublicCarWashSummary, isSelected: boolean): PinVariant {
  if (item.status === "UNCLAIMED") return isSelected ? "unclaimed-selected" : "unclaimed";
  return isSelected ? "selected" : "active";
}

function createClusterIcon(cluster: L.MarkerCluster): L.DivIcon {
  const count = cluster.getChildCount();
  const size = count < 10 ? "sm" : count < 100 ? "md" : "lg";
  const hasActive = cluster
    .getAllChildMarkers()
    .some((marker) => (marker.options as CarWashMarkerOptions).status === "ACTIVE");
  const px = size === "sm" ? 44 : size === "md" ? 52 : 60;
  return L.divIcon({
    className: `rj-cluster rj-cluster--${size}${hasActive ? "" : " rj-cluster--unclaimed"}`,
    html: `<span aria-hidden="true">${count.toLocaleString("pt-BR")}</span>`,
    iconSize: [px, px],
  });
}

export function CarWashDirectoryMap({ carWashes, userCoords, onSwitchToList, onClearFilters }: CarWashDirectoryMapProps) {
  const { map: copy } = homeCopy.directory;
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null);
  const userMarkerRef = useRef<L.Marker | null>(null);
  const markersRef = useRef<Map<string, L.Marker>>(new Map());
  const hasFittedRef = useRef(false);

  const [mapReady, setMapReady] = useState(false);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [mapError, setMapError] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  const mappable = useMemo(() => carWashes.filter(isMappable), [carWashes]);
  const missingCoordsCount = carWashes.length - mappable.length;
  const hasResults = carWashes.length > 0;
  const showMap = hasResults && mappable.length > 0;
  const selectedCarWash = useMemo(
    () => mappable.find((item) => item.slug === selectedSlug) ?? null,
    [mappable, selectedSlug],
  );

  const restoreFocusRef = useRef<string | null>(null);
  const closeCard = useCallback(() => {
    restoreFocusRef.current = selectedSlug;
    setSelectedSlug(null);
  }, [selectedSlug]);

  // After closing with Esc or the close button, give focus back to the pin.
  useEffect(() => {
    if (selectedSlug || !restoreFocusRef.current) return;
    const slug = restoreFocusRef.current;
    restoreFocusRef.current = null;
    window.setTimeout(() => markersRef.current.get(slug)?.getElement()?.focus(), 0);
  }, [selectedSlug]);

  // Esc closes the card.
  useEffect(() => {
    if (!selectedSlug) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeCard();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedSlug, closeCard]);

  // Create the Leaflet map once the container exists (and again on retry).
  useEffect(() => {
    const container = containerRef.current;
    if (!showMap || mapError || !container) return;

    let map: L.Map;
    try {
      map = L.map(container, {
        center: DEFAULT_CENTER,
        zoom: 12,
        zoomControl: window.innerWidth >= 640,
        scrollWheelZoom: false,
      });
    } catch {
      queueMicrotask(() => setMapError(true));
      return;
    }

    map.attributionControl.setPrefix('<a href="https://leafletjs.com" target="_blank" rel="noopener noreferrer">Leaflet</a>');

    let anyTileLoaded = false;
    let tileErrors = 0;
    const failTimer = window.setTimeout(() => {
      if (!anyTileLoaded) setMapError(true);
    }, TILE_FAILURE_TIMEOUT_MS);
    const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
    });
    tiles.on("tileload", () => {
      anyTileLoaded = true;
      window.clearTimeout(failTimer);
    });
    tiles.on("tileerror", () => {
      tileErrors += 1;
      if (!anyTileLoaded && tileErrors >= 3) setMapError(true);
    });
    tiles.addTo(map);

    // Wheel zoom only after the map is focused/clicked, so the page keeps scrolling.
    map.on("focus click", () => map.scrollWheelZoom.enable());
    map.on("blur mouseout", () => map.scrollWheelZoom.disable());
    map.on("click", () => setSelectedSlug(null));

    const cluster = L.markerClusterGroup({
      maxClusterRadius: 48,
      disableClusteringAtZoom: 16,
      showCoverageOnHover: false,
      spiderfyOnMaxZoom: true,
      chunkedLoading: true,
      iconCreateFunction: createClusterIcon,
    });
    map.addLayer(cluster);

    // The focusable element of a cluster is the marker wrapper, so label that one.
    const labelClusters = () => {
      container.querySelectorAll<HTMLElement>(".rj-cluster").forEach((element) => {
        const count = Number((element.textContent ?? "").replace(/\D/g, ""));
        element.setAttribute("role", "button");
        element.setAttribute("aria-label", copy.clusterLabel(count));
      });
    };
    map.on("moveend zoomend layeradd", labelClusters);
    cluster.on("animationend", labelClusters);

    mapRef.current = map;
    clusterRef.current = cluster;
    hasFittedRef.current = false;
    queueMicrotask(() => setMapReady(true));

    const markers = markersRef.current;
    return () => {
      window.clearTimeout(failTimer);
      map.remove();
      mapRef.current = null;
      clusterRef.current = null;
      userMarkerRef.current = null;
      markers.clear();
      setMapReady(false);
    };
  }, [showMap, mapError, retryCount, copy]);

  // Sync pins with the current results (same set as the list).
  useEffect(() => {
    const map = mapRef.current;
    const cluster = clusterRef.current;
    if (!mapReady || !map || !cluster) return;

    cluster.clearLayers();
    markersRef.current.clear();
    const points: L.LatLngTuple[] = [];
    const markers: L.Marker[] = [];

    for (const item of mappable) {
      const point: L.LatLngTuple = [item.latitude, item.longitude];
      points.push(point);
      const marker = L.marker(point, {
        icon: createPinIcon(pinVariant(item, false)),
        keyboard: true,
        title: item.name,
        alt: item.name,
        status: item.status,
      } as CarWashMarkerOptions);
      marker.on("add", () => {
        const statusText = item.status === "UNCLAIMED" ? copy.noBookings : copy.acceptsBookings;
        marker.getElement()?.setAttribute("aria-label", `${item.name}, ${statusText}`);
      });
      marker.on("click", (event) => {
        L.DomEvent.stopPropagation(event);
        setSelectedSlug(item.slug);
      });
      markersRef.current.set(item.slug, marker);
      markers.push(marker);
    }
    cluster.addLayers(markers);

    if (!hasFittedRef.current || points.length > 0) {
      if (points.length === 1) map.setView(points[0], 15);
      else if (points.length > 1) map.fitBounds(L.latLngBounds(points), { padding: [48, 48], maxZoom: 15 });
      hasFittedRef.current = true;
    }
  }, [mapReady, mappable, copy]);

  // Selected pin: bigger icon, on top.
  useEffect(() => {
    if (!mapReady) return;
    for (const item of mappable) {
      const marker = markersRef.current.get(item.slug);
      if (!marker) continue;
      const isSelected = item.slug === selectedSlug;
      marker.setIcon(createPinIcon(pinVariant(item, isSelected)));
      marker.setZIndexOffset(isSelected ? 1000 : 0);
    }
    const map = mapRef.current;
    const marker = selectedSlug ? markersRef.current.get(selectedSlug) : null;
    if (map && marker) {
      window.setTimeout(() => {
        map.invalidateSize();
        clusterRef.current?.zoomToShowLayer(marker, () => map.panInside(marker.getLatLng(), { padding: [24, 24] }));
        // Below the md breakpoint the card sits under the map: keep toggle, map and card on screen.
        if (window.innerWidth < 768) scrollToResultsHeader();
      }, 0);
    }
  }, [mapReady, mappable, selectedSlug]);

  // Blue "you are here" dot (only when the user shared a position).
  useEffect(() => {
    const map = mapRef.current;
    if (!mapReady || !map) return;
    userMarkerRef.current?.remove();
    userMarkerRef.current = null;
    if (!userCoords) return;
    const marker = L.marker([userCoords.lat, userCoords.lng], {
      icon: L.divIcon({
        className: "rj-me",
        html: `<span role="img" aria-label="${copy.youAreHere}" class="sr-only">${copy.youAreHere}</span>`,
        iconSize: [44, 44],
      }),
      interactive: false,
      keyboard: false,
      zIndexOffset: -100,
    }).addTo(map);
    userMarkerRef.current = marker;
  }, [mapReady, userCoords, copy.youAreHere]);

  // Drop the selection if the pin left the results.
  useEffect(() => {
    if (selectedSlug && !mappable.some((item) => item.slug === selectedSlug)) {
      queueMicrotask(() => setSelectedSlug(null));
    }
  }, [mappable, selectedSlug]);

  if (!hasResults) {
    return (
      <div className="mt-6 rounded-card border border-line bg-white p-8 text-center shadow-card">
        <p className="text-lg font-bold text-ink">{copy.emptyTitle}</p>
        <p className="mt-1 text-sm text-muted">{copy.emptyText}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-3">
          {onClearFilters && (
            <button type="button" onClick={onClearFilters} className={buttonClass("secondary")}>
              {copy.clearFilters}
            </button>
          )}
          <button type="button" onClick={onSwitchToList} className={buttonClass("secondary")}>
            {copy.seeList}
          </button>
        </div>
      </div>
    );
  }

  if (!showMap) {
    return (
      <div className="mt-6 rounded-card border border-line bg-white p-6 text-center shadow-card">
        <p className="text-base font-bold text-ink">{copy.noCoordsTitle}</p>
        <p className="mt-1 text-sm text-muted">{copy.noCoordsText(missingCoordsCount)}</p>
        <button type="button" onClick={onSwitchToList} className={`${buttonClass("secondary")} mt-4`}>
          {copy.seeList}
        </button>
      </div>
    );
  }

  return (
    <div className="relative mt-6">
      <div className="overflow-hidden rounded-card border border-line bg-surface shadow-card">
        {mapError ? (
          <div className="relative flex h-[calc(100dvh-14rem)] min-h-[380px] items-center justify-center p-4 md:h-[520px]">
            <div className="max-w-xs rounded-card border border-line bg-white p-5 text-center shadow-card" role="alert">
              <p className="font-bold text-ink">{copy.errorTitle}</p>
              <p className="mt-1.5 text-sm text-muted">{copy.errorText}</p>
              <button
                type="button"
                onClick={() => {
                  setMapError(false);
                  setRetryCount((count) => count + 1);
                }}
                className={`${buttonClass("secondary")} mt-4 w-full`}
              >
                {copy.retry}
              </button>
              <button
                type="button"
                onClick={onSwitchToList}
                className="mt-2 inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4"
              >
                {copy.seeList}
              </button>
            </div>
            {/* Attribution stays visible even when the tiles failed (US19.12). */}
            <p className="absolute bottom-0 right-0 rounded-tl bg-white px-2 py-0.5 text-xs text-muted">
              ©{" "}
              <a
                href="https://www.openstreetmap.org/copyright"
                target="_blank"
                rel="noopener noreferrer"
                className="text-brand-700 underline"
              >
                OpenStreetMap
              </a>
            </p>
          </div>
        ) : (
          <div className={`rj-map relative md:h-[520px] ${
              selectedCarWash ? "h-[calc(100dvh-25rem)] min-h-[15rem]" : "h-[calc(100dvh-14rem)] min-h-[380px]"
            }`}>
            <div ref={containerRef} role="region" aria-label={copy.mapLabel} className="size-full" />

            {missingCoordsCount > 0 && (
              <div
                role="status"
                className="absolute inset-x-3 top-3 z-[1000] flex items-center gap-2 rounded-control border border-line bg-white py-1 pl-3 pr-1 text-sm text-ink shadow-card md:max-w-md"
              >
                <InfoIcon className="size-4 shrink-0 text-brand-700" />
                <span className="flex-1">{copy.missingCoordsTitle}</span>
                <button
                  type="button"
                  onClick={onSwitchToList}
                  className="inline-flex min-h-11 items-center whitespace-nowrap px-2 font-semibold text-brand-700 underline underline-offset-4"
                >
                  {copy.missingCoordsAction(missingCoordsCount)}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {selectedCarWash && (
        <div className="rounded-b-card border border-t-0 border-line bg-white pb-[env(safe-area-inset-bottom)] md:absolute md:bottom-9 md:left-3 md:z-[1000] md:w-80 md:rounded-card md:border-t md:shadow-raised">
          <MapPinCard carWash={selectedCarWash} onClose={closeCard} />
        </div>
      )}
    </div>
  );
}
