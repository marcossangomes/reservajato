"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  getBusinessHours,
  getCarWashProfile,
  listBays,
  listServices,
} from "@/app/dashboard/_lib/api";

export interface Readiness {
  /** "unknown" until the first answer; nothing is shown in that state. */
  status: "unknown" | "ready";
  services: boolean;
  bays: boolean;
  hours: boolean;
  /** Names of the active bays (empty columns of the agenda). */
  activeBays: { id: string; name: string }[];
  /** Recommended, not required. */
  profile: boolean;
  /** The three required steps are done, so the public page accepts bookings. */
  acceptingBookings: boolean;
}

const UNKNOWN: Readiness = {
  status: "unknown",
  services: false,
  bays: false,
  hours: false,
  activeBays: [],
  profile: false,
  acceptingBookings: true,
};

const ReadinessContext = createContext<Readiness>(UNKNOWN);

export const useReadiness = () => useContext(ReadinessContext);

/**
 * Loads what the owner still needs to set up, using the existing owner GETs.
 * Reloads when the owner changes screen, so the checklist follows the settings.
 */
export function ReadinessProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [readiness, setReadiness] = useState<Readiness>(UNKNOWN);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listServices(), listBays(), getBusinessHours(), getCarWashProfile()])
      .then(([services, bays, hours, profile]) => {
        if (cancelled) return;
        const hasServices = services.some((service) => service.active);
        const hasBays = bays.some((bay) => bay.active);
        const hasHours = hours.length > 0;
        setReadiness({
          status: "ready",
          services: hasServices,
          bays: hasBays,
          hours: hasHours,
          activeBays: bays.filter((bay) => bay.active).map(({ id, name }) => ({ id, name })),
          profile: Boolean(profile.addressLine && profile.city && profile.state),
          acceptingBookings: hasServices && hasBays && hasHours,
        });
      })
      .catch(() => {
        // Keep the unknown state: no checklist is better than a wrong one.
      });
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return <ReadinessContext.Provider value={readiness}>{children}</ReadinessContext.Provider>;
}
