"use client";

import { useEffect, useState, type ComponentType } from "react";
import { homeCopy } from "@/app/home-copy";
import { buttonClass } from "@/components/ui/buttonStyles";
import type { PublicCarWashSummary } from "@/server/public/carWash";

interface DirectoryMapLoaderProps {
  carWashes: PublicCarWashSummary[];
  userCoords: { lat: number; lng: number } | null;
  onSwitchToList: () => void;
  onClearFilters: () => void;
}

type MapComponent = ComponentType<DirectoryMapLoaderProps>;

// Module-level cache: the Leaflet chunk is fetched only the first time the Map view opens.
let cachedMapComponent: MapComponent | null = null;

/** Lazily imports the Leaflet map; shows loading and failure (with retry) states. */
export function DirectoryMapLoader(props: DirectoryMapLoaderProps) {
  const { map: copy } = homeCopy.directory;
  const [MapView, setMapView] = useState<MapComponent | null>(() => cachedMapComponent);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (cachedMapComponent) return;
    let cancelled = false;
    import("./CarWashDirectoryMap")
      .then((mod) => {
        cachedMapComponent = mod.CarWashDirectoryMap;
        if (!cancelled) setMapView(() => mod.CarWashDirectoryMap);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  if (MapView) return <MapView {...props} />;

  if (failed) {
    return (
      <div className="mt-6 flex min-h-[380px] items-center justify-center rounded-card border border-line bg-surface p-4">
        <div role="alert" className="max-w-xs rounded-card border border-line bg-white p-5 text-center shadow-card">
          <p className="font-bold text-ink">{copy.errorTitle}</p>
          <p className="mt-1.5 text-sm text-muted">{copy.errorText}</p>
          <button
            type="button"
            onClick={() => {
              setFailed(false);
              setAttempt((count) => count + 1);
            }}
            className={`${buttonClass("secondary")} mt-4 w-full`}
          >
            {copy.retry}
          </button>
          <button
            type="button"
            onClick={props.onSwitchToList}
            className="mt-2 inline-flex min-h-11 items-center font-semibold text-brand-700 underline underline-offset-4"
          >
            {copy.seeList}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      role="status"
      className="mt-6 flex min-h-[380px] items-center justify-center gap-2 rounded-card border border-line bg-surface p-8"
    >
      <span className="size-4 animate-spin rounded-full border-2 border-brand-200 border-t-brand-700" aria-hidden="true" />
      <span className="text-sm text-muted">{copy.loading}</span>
    </div>
  );
}
