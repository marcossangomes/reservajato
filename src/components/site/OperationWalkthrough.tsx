"use client";

import { useEffect, useRef, useState } from "react";
import { howItWorksCopy } from "@/app/como-funciona/copy";
import { CheckIcon, MapPinIcon, SearchIcon, WhatsappIcon } from "@/components/ui/icons";

const AUTO_ADVANCE_MS = 6000;
const TICK_INTERVAL_MS = 100;

type RoleFilter = "all" | "driver" | "owner" | "system";
type DiscoveryMode = "nearMe" | "fallback" | "search";
type ServiceDurationMode = "simple40m" | "polish3h";
type PendingSimulationState = "PENDING" | "CONFIRMED" | "EXPIRED";
type ReadySimulationState = "SENT" | "RETRY" | "SKIPPED";
type CancelLgpdStage = "CANCEL_CUSTOMER" | "CANCEL_OWNER" | "EXPIRE_30D" | "ANONYMIZE_12M";

const activeControlClass =
  "border-2 border-brand-600 bg-brand-50 text-brand-900 shadow-card";
const inactiveControlClass =
  "border border-line-strong bg-white text-ink hover:border-brand-600 hover:bg-brand-50/50";

export function OperationWalkthrough() {
  const { walkthrough } = howItWorksCopy;
  const steps = walkthrough.steps;

  const [activeStepIndex, setActiveStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [progressPercent, setProgressPercent] = useState(0);
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");

  // Step 1 interactive state
  const [discoveryMode, setDiscoveryMode] = useState<DiscoveryMode>("nearMe");
  const [typedQuery, setTypedQuery] = useState("Av. Paulista, Bela Vista");

  // Step 2 interactive state
  const [serviceMode, setServiceMode] = useState<ServiceDurationMode>("simple40m");
  const [simulateConcurrency, setSimulateConcurrency] = useState(false);

  // Step 3 interactive state
  const [pendingState, setPendingState] = useState<PendingSimulationState>("PENDING");

  // Step 4 interactive state
  const [readyState, setReadyState] = useState<ReadySimulationState>("SENT");

  // Step 5 interactive state
  const [cancelStage, setCancelStage] = useState<CancelLgpdStage>("CANCEL_CUSTOMER");

  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  // Auto-advance timer when playing
  useEffect(() => {
    if (!isPlaying) {
      return;
    }

    const timer = window.setInterval(() => {
      setProgressPercent((prev) => {
        const next = prev + (TICK_INTERVAL_MS / AUTO_ADVANCE_MS) * 100;
        if (next >= 100) {
          setActiveStepIndex((currentIndex) => (currentIndex + 1) % steps.length);
          return 0;
        }
        return next;
      });
    }, TICK_INTERVAL_MS);

    return () => window.clearInterval(timer);
  }, [isPlaying, steps.length]);

  // Typing animation for Step 1 when in search mode
  useEffect(() => {
    if (activeStepIndex !== 0 || discoveryMode !== "search") {
      return;
    }
    const targetText = "Av. Paulista, Bela Vista";
    let charIndex = 0;
    const interval = window.setInterval(() => {
      charIndex += 1;
      setTypedQuery(targetText.slice(0, charIndex));
      if (charIndex >= targetText.length) {
        window.clearInterval(interval);
      }
    }, 55);
    return () => window.clearInterval(interval);
  }, [activeStepIndex, discoveryMode]);

  function pauseAutoPlay() {
    setIsPlaying(false);
    setProgressPercent(0);
  }

  function handleDiscoveryModeChange(nextMode: DiscoveryMode) {
    pauseAutoPlay();
    if (nextMode === "search") {
      setTypedQuery("");
    }
    setDiscoveryMode(nextMode);
  }

  function selectStep(index: number, focusTab = false) {
    pauseAutoPlay();
    setActiveStepIndex(index);
    if (focusTab) {
      tabRefs.current[index]?.focus();
    }
  }

  function handlePrevious() {
    pauseAutoPlay();
    setActiveStepIndex((prev) => (prev - 1 + steps.length) % steps.length);
  }

  function handleNext() {
    pauseAutoPlay();
    setActiveStepIndex((prev) => (prev + 1) % steps.length);
  }

  function togglePlay() {
    if (!isPlaying && typeof window !== "undefined") {
      const prefersReducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReducedMotion) {
        // Under prefers-reduced-motion, advance one step manually instead of running a continuous timer
        setActiveStepIndex((prev) => (prev + 1) % steps.length);
        return;
      }
    }
    setIsPlaying((prev) => {
      if (!prev) {
        setProgressPercent(0);
      }
      return !prev;
    });
  }

  function handleTabKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    if (event.key === "ArrowRight") {
      event.preventDefault();
      selectStep((index + 1) % steps.length, true);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      selectStep((index - 1 + steps.length) % steps.length, true);
    } else if (event.key === "Home") {
      event.preventDefault();
      selectStep(0, true);
    } else if (event.key === "End") {
      event.preventDefault();
      selectStep(steps.length - 1, true);
    }
  }

  const activeStep = steps[activeStepIndex];
  const stepNumber = activeStepIndex + 1;

  return (
    <div className="flex flex-col gap-6">
      {/* Live region announcing step changes to screen readers */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {walkthrough.controls.stepLabel(stepNumber, steps.length)}: {activeStep.title}
      </div>

      {/* Top interactive player bar & role filter */}
      <div className="rounded-card border border-line bg-white p-4 shadow-card sm:p-6">
        <div className="flex flex-col justify-between gap-4 border-b border-line pb-4 lg:flex-row lg:items-center">
          {/* Role filter pills */}
          <div
            role="group"
            aria-label={walkthrough.controls.roleFilterLabel}
            className="flex flex-wrap items-center gap-2"
          >
            {(
              [
                { id: "all", label: walkthrough.controls.roles.all },
                { id: "driver", label: walkthrough.controls.roles.driver },
                { id: "owner", label: walkthrough.controls.roles.owner },
                { id: "system", label: walkthrough.controls.roles.system },
              ] as const
            ).map((role) => {
              const isRoleActive = roleFilter === role.id;
              return (
                <button
                  key={role.id}
                  type="button"
                  aria-pressed={isRoleActive}
                  onClick={() => {
                    pauseAutoPlay();
                    setRoleFilter(role.id);
                  }}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-control px-3.5 py-2 text-sm font-semibold transition motion-reduce:transition-none ${
                    isRoleActive ? activeControlClass : inactiveControlClass
                  }`}
                >
                  {role.label}
                </button>
              );
            })}
          </div>

          {/* Playback transport buttons */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handlePrevious}
              className="inline-flex min-h-11 items-center justify-center rounded-control border border-line-strong bg-white px-3.5 text-sm font-semibold text-ink transition hover:bg-brand-50 motion-reduce:transition-none"
            >
              {walkthrough.controls.previous}
            </button>

            <button
              type="button"
              onClick={togglePlay}
              aria-pressed={isPlaying}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-control border-2 border-brand-600 bg-brand-50 px-4 text-sm font-semibold text-brand-800 transition hover:bg-brand-100 motion-reduce:transition-none"
            >
              {isPlaying ? <PauseIcon /> : <PlayIcon />}
              {isPlaying ? walkthrough.controls.pause : walkthrough.controls.play}
            </button>

            <button
              type="button"
              onClick={handleNext}
              className="inline-flex min-h-11 items-center justify-center rounded-control border border-line-strong bg-white px-3.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 motion-reduce:transition-none"
            >
              {walkthrough.controls.next}
            </button>
          </div>
        </div>

        {/* 5-step selector tabs with animated progress bar */}
        <div
          role="tablist"
          aria-label="Etapas da operação"
          className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5"
        >
          {steps.map((step, index) => {
            const isSelected = index === activeStepIndex;
            const isCompleted = index < activeStepIndex;
            const tabNumber = index + 1;

            return (
              <button
                key={step.id}
                ref={(el) => {
                  tabRefs.current[index] = el;
                }}
                type="button"
                role="tab"
                id={`walkthrough-tab-${tabNumber}`}
                aria-selected={isSelected}
                aria-controls={`walkthrough-panel-${tabNumber}`}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => selectStep(index)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
                className={`group relative flex min-h-11 w-full flex-col justify-between overflow-hidden rounded-control px-3.5 py-2.5 text-left transition motion-reduce:transition-none ${
                  isSelected
                    ? "border-2 border-brand-600 bg-brand-50 text-brand-900 shadow-card"
                    : "border border-line-strong bg-white text-ink hover:border-brand-600 hover:bg-brand-50/40"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`inline-flex size-6 items-center justify-center rounded-full text-xs font-extrabold tabular-nums ${
                      isSelected || isCompleted
                        ? "bg-brand-100 text-brand-800"
                        : "bg-surface text-muted"
                    }`}
                  >
                    {step.number}
                  </span>
                  {isSelected && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-brand-100 px-2 py-0.5 text-[11px] font-bold text-brand-800">
                      <span className="size-1.5 animate-pulse rounded-full bg-brand-600 motion-reduce:animate-none" />
                      Ativo
                    </span>
                  )}
                </div>
                <span
                  className={`mt-2 text-sm leading-snug ${
                    isSelected ? "font-bold text-brand-900" : "font-semibold text-ink"
                  }`}
                >
                  {step.tabLabel}
                </span>

                {/* Animated progress bar on the bottom of each step tab */}
                <span className="mt-2.5 block h-1.5 w-full overflow-hidden rounded-full bg-brand-100">
                  <span
                    className="block h-full rounded-full bg-brand-600 transition-[width] duration-150 ease-linear motion-reduce:transition-none"
                    style={{
                      width: isSelected
                        ? `${isPlaying ? Math.max(progressPercent, 10) : 100}%`
                        : isCompleted
                          ? "100%"
                          : "0%",
                    }}
                  />
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main animated stage for the active step */}
      <section
        role="tabpanel"
        id={`walkthrough-panel-${stepNumber}`}
        aria-labelledby={`walkthrough-tab-${stepNumber}`}
        className="rounded-panel border border-line bg-white p-5 shadow-card transition-all duration-300 ease-out motion-reduce:transition-none sm:p-8"
      >
        <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
          {/* Left column (lg:col-span-5): Scene header + 3 perspective cards */}
          <div className="flex flex-col gap-5 lg:col-span-5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center rounded-full bg-brand-100 px-3 py-1 text-xs font-extrabold text-brand-800">
                  {walkthrough.controls.stepLabel(stepNumber, steps.length)}
                </span>
                <code className="rounded-control border border-line bg-surface px-2.5 py-1 font-mono text-xs font-semibold text-brand-800">
                  {activeStep.routeBadge}
                </code>
              </div>
              <h3 className="mt-3 text-2xl font-extrabold tracking-tight text-ink">
                {activeStep.title}
              </h3>
              <p className="mt-2 text-base text-muted">{activeStep.description}</p>
            </div>

            {/* 3 perspective cards: Driver / Car wash / System rule */}
            <div className="flex flex-col gap-3">
              <PerspectiveCard
                roleBadge={walkthrough.roleBadges.driver}
                roleBadgeClass="border-brand-200 bg-brand-50 text-brand-800"
                title={walkthrough.summaryTitles.driver}
                text={activeStep.driverView}
                isHighlighted={roleFilter === "driver"}
                isDimmed={roleFilter !== "all" && roleFilter !== "driver"}
                inFocusLabel={walkthrough.controls.inFocusBadge}
              />

              <PerspectiveCard
                roleBadge={walkthrough.roleBadges.owner}
                roleBadgeClass="border-success-200 bg-success-50 text-success-800"
                title={walkthrough.summaryTitles.carWash}
                text={activeStep.carWashView}
                isHighlighted={roleFilter === "owner"}
                isDimmed={roleFilter !== "all" && roleFilter !== "owner"}
                inFocusLabel={walkthrough.controls.inFocusBadge}
              />

              <PerspectiveCard
                roleBadge={walkthrough.roleBadges.system}
                roleBadgeClass="border-line-strong bg-slate-100 text-ink"
                title={walkthrough.summaryTitles.system}
                text={activeStep.systemRule}
                isHighlighted={roleFilter === "system"}
                isDimmed={roleFilter !== "all" && roleFilter !== "system"}
                inFocusLabel={walkthrough.controls.inFocusBadge}
              />
            </div>
          </div>

          {/* Right column (lg:col-span-7): Interactive visual stage */}
          <div className="lg:col-span-7">
            {activeStepIndex === 0 && (
              <Step1DiscoveryStage
                mode={discoveryMode}
                onModeChange={handleDiscoveryModeChange}
                typedQuery={typedQuery}
              />
            )}
            {activeStepIndex === 1 && (
              <Step2SlotsStage
                serviceMode={serviceMode}
                onServiceModeChange={(nextMode) => {
                  pauseAutoPlay();
                  setServiceMode(nextMode);
                }}
                simulateConcurrency={simulateConcurrency}
                onToggleConcurrency={() => {
                  pauseAutoPlay();
                  setSimulateConcurrency((prev) => !prev);
                }}
              />
            )}
            {activeStepIndex === 2 && (
              <Step3PendingStage
                pendingState={pendingState}
                onChangeState={(nextState) => {
                  pauseAutoPlay();
                  setPendingState(nextState);
                }}
              />
            )}
            {activeStepIndex === 3 && (
              <Step4ReadyWhatsappStage
                readyState={readyState}
                onChangeState={(nextState) => {
                  pauseAutoPlay();
                  setReadyState(nextState);
                }}
              />
            )}
            {activeStepIndex === 4 && (
              <Step5CancellationLgpdStage
                cancelStage={cancelStage}
                onChangeStage={(nextStage) => {
                  pauseAutoPlay();
                  setCancelStage(nextStage);
                }}
              />
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function PerspectiveCard({
  roleBadge,
  roleBadgeClass,
  title,
  text,
  isHighlighted,
  isDimmed,
  inFocusLabel,
}: {
  roleBadge: string;
  roleBadgeClass: string;
  title: string;
  text: string;
  isHighlighted: boolean;
  isDimmed: boolean;
  inFocusLabel: string;
}) {
  return (
    <div
      className={`rounded-card border p-4 transition motion-reduce:transition-none ${
        isHighlighted
          ? "border-2 border-brand-600 bg-brand-50/40 shadow-card"
          : isDimmed
            ? "border-line bg-surface/60 text-muted"
            : "border-line bg-surface"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${roleBadgeClass}`}>
            {roleBadge}
          </span>
          <p className="text-xs font-bold uppercase tracking-wider text-brand-700">{title}</p>
        </div>
        {isHighlighted && (
          <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-bold text-brand-800">
            {inFocusLabel}
          </span>
        )}
      </div>
      <p className="mt-2 text-sm font-medium leading-relaxed text-ink">{text}</p>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 1: Discovery & 30 km Proximity Search (Haversine)                     */
/* -------------------------------------------------------------------------- */
function Step1DiscoveryStage({
  mode,
  onModeChange,
  typedQuery,
}: {
  mode: DiscoveryMode;
  onModeChange: (mode: DiscoveryMode) => void;
  typedQuery: string;
}) {
  const isFallback = mode === "fallback";

  const results = isFallback
    ? [
        {
          name: "Lava-Jato Exemplo Campinas",
          neighborhood: "Cambuí · Campinas/SP",
          distance: "a 34,2 km",
          price: "A partir de R$ 45",
          services: ["Lavagem simples · 40 min", "Lavagem completa · 1h 20min"],
        },
        {
          name: "Estética Automotiva Jundiaí",
          neighborhood: "Centro · Jundiaí/SP",
          distance: "a 41,0 km",
          price: "A partir de R$ 55",
          services: ["Ducha rápida · 40 min", "Polimento técnico · 3h"],
        },
      ]
    : [
        {
          name: "Lava-Jato Exemplo Paulista",
          neighborhood: "Bela Vista · São Paulo/SP",
          distance: "a 1,4 km",
          price: "A partir de R$ 45",
          services: ["Lavagem simples · 40 min", "Lavagem completa · 1h 20min"],
        },
        {
          name: "Lava-Jato Exemplo Jardins",
          neighborhood: "Jardins · São Paulo/SP",
          distance: "a 3,8 km",
          price: "A partir de R$ 60",
          services: ["Lavagem detalhada · 1h", "Polimento técnico · 3h"],
        },
        {
          name: "Lava-Jato Exemplo Pinheiros",
          neighborhood: "Pinheiros · São Paulo/SP",
          distance: "a 6,2 km",
          price: "A partir de R$ 50",
          services: ["Ducha rápida · 40 min", "Higienização · 2h"],
        },
      ];

  return (
    <div className="rounded-card border border-line bg-surface p-4 sm:p-6">
      {/* Interactive scenario buttons */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onModeChange("nearMe")}
          aria-pressed={mode === "nearMe"}
          className={`inline-flex min-h-11 items-center gap-2 rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            mode === "nearMe" ? activeControlClass : inactiveControlClass
          }`}
        >
          <MapPinIcon className="text-brand-700" />
          Cenário A: Dentro de 30 km
        </button>

        <button
          type="button"
          onClick={() => onModeChange("fallback")}
          aria-pressed={mode === "fallback"}
          className={`inline-flex min-h-11 items-center gap-2 rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            mode === "fallback" ? activeControlClass : inactiveControlClass
          }`}
        >
          Cenário B: Nenhum em 30 km (Fallback)
        </button>

        <button
          type="button"
          onClick={() => onModeChange("search")}
          aria-pressed={mode === "search"}
          className={`inline-flex min-h-11 items-center gap-2 rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            mode === "search" ? activeControlClass : inactiveControlClass
          }`}
        >
          <SearchIcon className="text-brand-700" />
          Simular digitação
        </button>
      </div>

      {/* Simulated search bar & radar diagram */}
      <div className="mt-4 rounded-card border border-line bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
            Busca na Home (/) · Haversine 30 km
          </p>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-bold text-brand-800">
            <span className="size-1.5 animate-pulse rounded-full bg-brand-600 motion-reduce:animate-none" />
            NEAR_ME_RADIUS_KM = 30
          </span>
        </div>

        <div className="mt-3 flex min-h-11 items-center justify-between gap-2 rounded-control border border-brand-600 bg-brand-50/40 px-3.5 py-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-ink">
            {mode === "search" ? (
              <>
                <SearchIcon className="shrink-0 text-brand-700" />
                <span>
                  {typedQuery}
                  <span className="ml-0.5 inline-block h-4 w-0.5 animate-pulse bg-brand-600 align-middle motion-reduce:animate-none" />
                </span>
              </>
            ) : (
              <>
                <MapPinIcon className="shrink-0 text-brand-700" />
                <span>Perto de mim · GPS do navegador</span>
              </>
            )}
          </div>
          <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-bold text-brand-800">
            Raio 30 km
          </span>
        </div>

        {/* Schematic Radar SVG + pin status */}
        <div className="mt-4 grid items-center gap-4 sm:grid-cols-[150px_1fr]">
          <div className="mx-auto flex size-36 items-center justify-center rounded-full border border-line bg-surface p-2">
            <svg
              viewBox="0 0 120 120"
              className="size-full"
              aria-hidden="true"
              focusable="false"
            >
              <circle
                cx="60"
                cy="60"
                r="48"
                fill="none"
                stroke="var(--color-brand-600)"
                strokeWidth="2"
                strokeDasharray="6 4"
              />
              <circle
                cx="60"
                cy="60"
                r="28"
                fill="none"
                stroke="var(--color-brand-200)"
                strokeWidth="1.5"
              />
              {/* Driver center point */}
              <circle cx="60" cy="60" r="5" fill="var(--color-brand-600)" />
              {!isFallback && (
                <>
                  <circle cx="72" cy="46" r="4" fill="var(--color-success-700)" />
                  <circle cx="44" cy="74" r="4" fill="var(--color-success-700)" />
                </>
              )}
              {/* Outside 30km pin */}
              <circle cx="108" cy="18" r="3.5" fill="var(--color-muted)" />
            </svg>
          </div>

          <div className="space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-control border border-line bg-surface px-3 py-2">
              <span className="font-semibold text-ink">Filtro de vitrine</span>
              <code className="font-mono font-bold text-brand-800">acceptingBookings: true</code>
            </div>
            <div className="flex items-center justify-between rounded-control border border-line bg-surface px-3 py-2">
              <span className="font-semibold text-ink">Lava-jato a 48,0 km</span>
              <span className="font-semibold text-muted line-through">
                Fora do raio de 30 km
              </span>
            </div>
            {isFallback && (
              <div className="rounded-control border border-info-100 bg-info-50 p-2.5 font-semibold text-info-800">
                Nenhum lava-jato em até 30 km (<code className="font-mono">nearMe.fallback: true</code>
                ). Exibindo os 5 mais próximos.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Ordered car wash cards */}
      <div className="mt-4 flex flex-col gap-2.5">
        {results.map((item, idx) => (
          <div
            key={item.name}
            className="flex flex-col justify-between gap-3 rounded-card border border-line bg-white p-4 sm:flex-row sm:items-center"
          >
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex size-6 items-center justify-center rounded-full bg-brand-100 text-xs font-extrabold text-brand-800">
                  {idx + 1}
                </span>
                <h4 className="text-base font-bold text-ink">{item.name}</h4>
                <span className="inline-flex items-center gap-1 rounded-full bg-success-100 px-2.5 py-0.5 text-xs font-bold text-success-800">
                  <span className="size-1.5 rounded-full bg-success-700" />
                  Aberto agora
                </span>
                <span
                  data-numeric
                  className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-bold text-brand-800"
                >
                  {item.distance}
                </span>
              </div>
              <p className="mt-1 text-xs font-medium text-muted">{item.neighborhood}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {item.services.map((service) => (
                  <span
                    key={service}
                    className="rounded-control border border-line bg-surface px-2 py-0.5 text-xs font-semibold text-ink"
                  >
                    {service}
                  </span>
                ))}
              </div>
            </div>

            <div className="flex shrink-0 flex-row items-center justify-between gap-2 sm:flex-col sm:items-end">
              <span data-numeric className="text-sm font-extrabold text-ink">
                {item.price}
              </span>
              <span className="inline-flex items-center rounded-control border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-800">
                Ver horários livres
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 2: Slot Calculation & Bay Allocation (/l/[slug])                      */
/* -------------------------------------------------------------------------- */
function Step2SlotsStage({
  serviceMode,
  onServiceModeChange,
  simulateConcurrency,
  onToggleConcurrency,
}: {
  serviceMode: ServiceDurationMode;
  onServiceModeChange: (mode: ServiceDurationMode) => void;
  simulateConcurrency: boolean;
  onToggleConcurrency: () => void;
}) {
  const isPolish = serviceMode === "polish3h";

  const candidateSlots = isPolish
    ? [
        { time: "08:00", status: "occupied", reason: "Box 1 e Box 2 ocupados às 08:00" },
        { time: "09:00", status: "available", reason: "Cabe 09:00–12:00 no Box 2 (antes do almoço)" },
        { time: "10:00", status: "blocked_lunch", reason: "3 h atravessaria o almoço (12:00–13:00)" },
        { time: "13:00", status: "available", reason: "Cabe 13:00–16:00 no Box 1" },
        { time: "15:00", status: "available", reason: "Cabe 15:00–18:00 antes do fechamento" },
        { time: "16:00", status: "blocked_close", reason: "3 h passaria das 18:00 (fechamento)" },
      ]
    : [
        { time: "08:40", status: "available", reason: "Cabe 08:40–09:20 no Box 1" },
        { time: "09:00", status: "available", reason: "Cabe 09:00–09:40 no Box 2" },
        { time: "10:00", status: "occupied", reason: "Box 1 e Box 2 ocupados às 10:00" },
        { time: "11:20", status: "available", reason: "Cabe 11:20–12:00 antes do almoço" },
        { time: "11:40", status: "blocked_lunch", reason: "Terminaria 12:20 (atravessa o almoço)" },
        { time: "13:00", status: "available", reason: "Retorno do almoço livre" },
      ];

  return (
    <div className="rounded-card border border-line bg-surface p-4 sm:p-6">
      {/* Interactive controls for service duration & database race condition */}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onServiceModeChange("simple40m")}
          aria-pressed={!isPolish}
          className={`inline-flex min-h-11 items-center gap-2 rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            !isPolish ? activeControlClass : inactiveControlClass
          }`}
        >
          Lavagem simples (40 min)
        </button>

        <button
          type="button"
          onClick={() => onServiceModeChange("polish3h")}
          aria-pressed={isPolish}
          className={`inline-flex min-h-11 items-center gap-2 rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            isPolish ? activeControlClass : inactiveControlClass
          }`}
        >
          Polimento técnico (3 h / 180 min)
        </button>

        <button
          type="button"
          onClick={onToggleConcurrency}
          aria-pressed={simulateConcurrency}
          className={`inline-flex min-h-11 items-center gap-2 rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            simulateConcurrency ? activeControlClass : inactiveControlClass
          }`}
        >
          {simulateConcurrency
            ? "Ocultar disputa de Box"
            : "Simular 2 motoristas no último Box às 09:00"}
        </button>
      </div>

      {/* Visual timeline of Box 1 & Box 2 (08:00 to 18:00 with lunch 12:00-13:00) */}
      <div className="mt-4 rounded-card border border-line bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
          <p className="text-sm font-extrabold text-ink">
            Grade por Box: <time>08:00</time> às <time>18:00</time> (Almoço{" "}
            <time>12:00</time>–<time>13:00</time>)
          </p>
          <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
            <span className="inline-flex items-center gap-1.5 text-ink">
              <span className="size-3 rounded-sm bg-slate-200" /> Ocupado
            </span>
            <span className="inline-flex items-center gap-1.5 text-warning-800">
              <span className="size-3 rounded-sm bg-warning-100" /> Almoço
            </span>
            <span className="inline-flex items-center gap-1.5 text-brand-800">
              <span className="size-3 rounded-sm border border-brand-600 bg-brand-100" /> Cabe{" "}
              {isPolish ? "3 h" : "40 min"}
            </span>
          </div>
        </div>

        {/* Box 1 & Box 2 timelines */}
        <div className="mt-4 space-y-4">
          <div>
            <div className="flex items-center justify-between text-xs font-bold text-ink">
              <span>Box 1</span>
              <span className="text-muted">
                {isPolish
                  ? "Manhã sem 3 h contínuas · Tarde livre 13:00–18:00"
                  : "Janelas de 40 min livres às 08:40 e 11:20"}
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-center text-xs font-bold tabular-nums sm:grid-cols-6">
              <div className="rounded-sm bg-slate-100 py-2 text-slate-700">08:00 Ocup.</div>
              <div
                className={`rounded-sm border py-2 ${
                  isPolish
                    ? "border-danger-200 bg-danger-50 text-danger-800"
                    : "border-brand-600 bg-brand-100 text-brand-900"
                }`}
              >
                {isPolish ? "08:40 (só 40m)" : "08:40 Livre"}
              </div>
              <div className="rounded-sm bg-slate-100 py-2 text-slate-700">09:20–11:20 Ocup.</div>
              <div
                className={`rounded-sm border py-2 ${
                  isPolish
                    ? "border-danger-200 bg-danger-50 text-danger-800"
                    : "border-brand-600 bg-brand-100 text-brand-900"
                }`}
              >
                {isPolish ? "11:20 (só 40m)" : "11:20 Livre"}
              </div>
              <div className="rounded-sm border border-warning-200 bg-warning-100 py-2 text-warning-800">
                12:00–13:00 Almoço
              </div>
              <div className="rounded-sm border border-brand-600 bg-brand-100 py-2 text-brand-900">
                13:00–18:00 Livre
              </div>
            </div>
          </div>

          <div>
            <div className="flex items-center justify-between text-xs font-bold text-ink">
              <span>Box 2</span>
              <span className="text-muted">
                {isPolish
                  ? "Janela contínua de 3 h das 09:00 às 12:00"
                  : "Livre das 09:00 às 12:00 e após 15:00"}
              </span>
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-center text-xs font-bold tabular-nums sm:grid-cols-5">
              <div className="rounded-sm bg-slate-100 py-2 text-slate-700">08:00–09:00 Ocup.</div>
              <div className="rounded-sm border border-brand-600 bg-brand-100 py-2 text-brand-900">
                09:00–12:00 Livre ({isPolish ? "Cabe 3 h" : "Slots 40m"})
              </div>
              <div className="rounded-sm border border-warning-200 bg-warning-100 py-2 text-warning-800">
                12:00–13:00 Almoço
              </div>
              <div className="rounded-sm bg-slate-100 py-2 text-slate-700">13:00–15:00 Ocup.</div>
              <div className="rounded-sm border border-brand-600 bg-brand-100 py-2 text-brand-900">
                15:00–18:00 Livre
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Evaluated candidate slots grid */}
      <div className="mt-4 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {candidateSlots.map((slot) => {
          const isAvailable = slot.status === "available";
          return (
            <div
              key={slot.time}
              className={`rounded-control border p-3 ${
                isAvailable
                  ? "border-brand-600 bg-brand-50/60"
                  : "border-line bg-white"
              }`}
            >
              <div className="flex items-center justify-between">
                <time className="text-base font-extrabold text-ink">{slot.time}</time>
                {isAvailable ? (
                  <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-bold text-brand-800">
                    Disponível
                  </span>
                ) : (
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                    Bloqueado
                  </span>
                )}
              </div>
              <p className="mt-1 text-xs font-medium text-muted">{slot.reason}</p>
            </div>
          );
        })}
      </div>

      {/* Concurrency / Database transaction lock simulation */}
      {simulateConcurrency && (
        <div className="mt-4 rounded-card border border-brand-200 bg-white p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
            Trava transacional no banco (09:00 · Box 2)
          </p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div className="rounded-control border border-brand-200 bg-brand-50 p-3.5 text-brand-900">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">Motorista A (req #1)</span>
                <span className="rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-bold text-brand-800">
                  Confirmada · 201 Created
                </span>
              </div>
              <p className="mt-1.5 text-xs font-medium">
                Transação trava o Box 2, confere que [09:00, {isPolish ? "12:00" : "09:40"}) está
                livre e grava a reserva com <code className="font-mono font-bold">idempotencyKey</code>.
              </p>
            </div>

            <div className="rounded-control border border-danger-200 bg-danger-50 p-3.5 text-danger-800">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold">Motorista B (req #2, +15 ms)</span>
                <span className="rounded-full bg-danger-100 px-2.5 py-0.5 text-xs font-bold text-danger-800">
                  409 SLOT_TAKEN
                </span>
              </div>
              <p className="mt-1.5 text-xs font-medium">
                Constraint impede sobreposição no Box 2 e responde:{" "}
                <strong className="font-bold">
                  “Esse horário acabou de ser reservado. Escolha outro.”
                </strong>
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 3: PENDING Booking, Confirmation Deadline & Owner Dashboard           */
/* -------------------------------------------------------------------------- */
function Step3PendingStage({
  pendingState,
  onChangeState,
}: {
  pendingState: PendingSimulationState;
  onChangeState: (state: PendingSimulationState) => void;
}) {
  return (
    <div className="rounded-card border border-line bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChangeState("PENDING")}
          aria-pressed={pendingState === "PENDING"}
          className={`inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            pendingState === "PENDING" ? activeControlClass : inactiveControlClass
          }`}
        >
          1. Nasce Aguardando (PENDING)
        </button>

        <button
          type="button"
          onClick={() => onChangeState("CONFIRMED")}
          aria-pressed={pendingState === "CONFIRMED"}
          className={`inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            pendingState === "CONFIRMED" ? activeControlClass : inactiveControlClass
          }`}
        >
          2. Dono confirma
        </button>

        <button
          type="button"
          onClick={() => onChangeState("EXPIRED")}
          aria-pressed={pendingState === "EXPIRED"}
          className={`inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            pendingState === "EXPIRED" ? activeControlClass : inactiveControlClass
          }`}
        >
          3. Prazo expira (SYSTEM)
        </button>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {/* Owner dashboard card preview */}
        <div className="rounded-card border border-line bg-white p-5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
                Painel do dono (/dashboard)
              </p>
              <p className="text-sm font-bold text-ink">Lava-Jato Exemplo · Box 1</p>
            </div>
            {pendingState === "PENDING" && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-warning-100 px-2.5 py-0.5 text-xs font-bold text-warning-800">
                <span className="size-1.5 animate-pulse rounded-full bg-warning-700 motion-reduce:animate-none" />
                Aguardando
              </span>
            )}
            {pendingState === "CONFIRMED" && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-100 px-2.5 py-0.5 text-xs font-bold text-brand-800">
                Confirmada
              </span>
            )}
            {pendingState === "EXPIRED" && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
                Cancelada
              </span>
            )}
          </div>

          <div className="mt-4 flex flex-col gap-3">
            <div>
              <p className="text-base font-extrabold text-ink">
                <time>14:00</time>–<time>14:40</time> · Lavagem simples
              </p>
              <p className="text-sm font-medium text-muted">
                Carlos Silva · Hatch Prata · Placa ABC1D23
              </p>
            </div>

            {pendingState === "PENDING" && (
              <div className="rounded-control border border-warning-200 bg-warning-50 p-3 text-xs font-semibold text-warning-800">
                Prazo <code className="font-mono">pendingExpiresAt</code>: confirmar até{" "}
                <time className="font-extrabold">12:00</time> (mín(criação + 24h, início - 2h)).
              </div>
            )}

            {pendingState === "CONFIRMED" && (
              <div className="rounded-control border border-brand-200 bg-brand-50 p-3 text-xs font-semibold text-brand-800">
                Reserva confirmada! Aviso <code className="font-mono">BOOKING_CONFIRMED</code>{" "}
                enfileirado na tabela <code className="font-mono">notification</code>.
              </div>
            )}

            {pendingState === "EXPIRED" && (
              <div className="rounded-control border border-line bg-surface p-3 text-xs font-semibold text-muted">
                Prazo venceu sem confirmação (<code className="font-mono">cancelledBy: SYSTEM</code>
                ). O horário das <time>14:00</time> no Box 1 voltou para a grade pública.
              </div>
            )}
          </div>
        </div>

        {/* Driver /reserva/{token} & Box state */}
        <div className="flex flex-col justify-between rounded-card border border-line bg-white p-5">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
              Tela do motorista (/reserva/&#123;token&#125;)
            </p>
            <div className="mt-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between rounded-control border border-line bg-surface px-3.5 py-2.5">
                <span className="font-semibold text-ink">Fórmula do prazo</span>
                <code className="font-mono font-bold text-brand-800">
                  max(+30m, min(+24h, início - 2h))
                </code>
              </div>

              <div className="flex items-center justify-between rounded-control border border-line bg-surface px-3.5 py-2.5">
                <span className="font-semibold text-ink">Status da vaga no Box 1</span>
                {pendingState === "EXPIRED" ? (
                  <span className="rounded-full bg-success-100 px-2.5 py-0.5 font-bold text-success-800">
                    Livre na grade pública
                  </span>
                ) : (
                  <span className="rounded-full bg-brand-100 px-2.5 py-0.5 font-bold text-brand-800">
                    Segurada para Carlos Silva
                  </span>
                )}
              </div>
            </div>
          </div>

          <p className="mt-4 rounded-control border border-brand-200 bg-brand-50 p-3 text-xs font-medium text-brand-900">
            Se o lava-jato ativar <code className="font-mono font-bold">autoConfirmBookings</code>,
            a reserva pula a etapa <strong className="font-bold">Aguardando</strong> e já nasce{" "}
            <strong className="font-bold">Confirmada</strong>.
          </p>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 4: Service Execution, "Carro pronto" (READY) & WhatsApp Outbox        */
/* -------------------------------------------------------------------------- */
function Step4ReadyWhatsappStage({
  readyState,
  onChangeState,
}: {
  readyState: ReadySimulationState;
  onChangeState: (state: ReadySimulationState) => void;
}) {
  return (
    <div className="rounded-card border border-line bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChangeState("SENT")}
          aria-pressed={readyState === "SENT"}
          className={`inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            readyState === "SENT" ? activeControlClass : inactiveControlClass
          }`}
        >
          Entrega imediata (SENT)
        </button>

        <button
          type="button"
          onClick={() => onChangeState("RETRY")}
          aria-pressed={readyState === "RETRY"}
          className={`inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            readyState === "RETRY" ? activeControlClass : inactiveControlClass
          }`}
        >
          Falha de rede + Retentativa (5m / 30m)
        </button>

        <button
          type="button"
          onClick={() => onChangeState("SKIPPED")}
          aria-pressed={readyState === "SKIPPED"}
          className={`inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            readyState === "SKIPPED" ? activeControlClass : inactiveControlClass
          }`}
        >
          Cliente sem opt-in (SKIPPED)
        </button>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {/* Outbox transaction table visualization */}
        <div className="flex flex-col justify-between rounded-card border border-line bg-white p-5">
          <div>
            <div className="flex items-center justify-between border-b border-line pb-3">
              <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
                1. Painel + Fila Outbox (notification)
              </p>
              <span className="rounded-full bg-success-100 px-2.5 py-0.5 text-xs font-bold text-success-800">
                Carro pronto
              </span>
            </div>

            <div className="mt-4 space-y-2.5 text-xs">
              <div className="rounded-control border border-line bg-surface p-3">
                <div className="flex items-center justify-between">
                  <code className="font-mono font-bold text-ink">
                    UNIQUE(booking_id, kind: &quot;CAR_READY&quot;)
                  </code>
                  {readyState === "SENT" && (
                    <span className="rounded-full bg-success-100 px-2.5 py-0.5 font-bold text-success-800">
                      SENT
                    </span>
                  )}
                  {readyState === "RETRY" && (
                    <span className="rounded-full bg-warning-100 px-2.5 py-0.5 font-bold text-warning-800">
                      RETRY 1/3 (+5 min)
                    </span>
                  )}
                  {readyState === "SKIPPED" && (
                    <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-bold text-slate-600">
                      SKIPPED
                    </span>
                  )}
                </div>
                <p className="mt-1.5 text-muted">
                  {readyState === "SENT" &&
                    "Gravado na mesma transação do status READY e entregue via after()."}
                  {readyState === "RETRY" &&
                    "A reserva já mudou para Carro pronto; a fila retenta em 5 min e 30 min sem travar o painel."}
                  {readyState === "SKIPPED" &&
                    "Cliente não marcou whatsappOptIn. O status vira Carro pronto em /reserva/{token} sem enviar mensagem."}
                </p>
              </div>
            </div>
          </div>

          <p className="mt-4 rounded-control border border-line bg-surface p-3 text-xs font-medium text-muted">
            Eventos suportados: <code className="font-mono">BOOKING_RECEIVED</code>,{" "}
            <code className="font-mono">BOOKING_CONFIRMED</code>,{" "}
            <code className="font-mono">REMINDER</code> (1 h antes),{" "}
            <code className="font-mono">CAR_READY</code>,{" "}
            <code className="font-mono">BOOKING_CANCELLED_BY_OWNER</code> e{" "}
            <code className="font-mono">BOOKING_EXPIRED</code>.
          </p>
        </div>

        {/* Driver phone preview with WhatsApp notification bubble */}
        <div className="rounded-card border border-line bg-white p-5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <div className="flex items-center gap-2">
              <WhatsappIcon className="text-success-700" />
              <p className="text-sm font-extrabold text-ink">2. Celular do motorista</p>
            </div>
            <span className="text-xs font-semibold text-muted">WhatsApp Cloud API</span>
          </div>

          <div className="mt-4 space-y-3">
            <div className="rounded-card border border-success-200 bg-success-50 p-4 text-xs text-success-800">
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 font-extrabold">
                  <CheckIcon className="text-success-700" />
                  Mensagem de Carro pronto
                </span>
                <span className="rounded-full bg-success-100 px-2 py-0.5 text-[11px] font-bold text-success-800">
                  Carro pronto
                </span>
              </div>
              <p className="mt-2 text-sm font-semibold leading-relaxed text-ink">
                Olá, Carlos! Seu carro no <strong className="font-extrabold">Lava-Jato Exemplo</strong>{" "}
                (hoje às <time>09:00</time>) já está pronto para retirada.
              </p>
              <div className="mt-2.5 flex items-center justify-between rounded-control border border-success-200 bg-white px-3 py-2">
                <code className="font-mono text-xs font-bold text-brand-700">
                  /reserva/bk_9f3a...
                </code>
                <span className="text-xs font-bold text-brand-700">Acompanhar</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Step 5: Instant Cancellation & LGPD 12-Month Anonymization                 */
/* -------------------------------------------------------------------------- */
function Step5CancellationLgpdStage({
  cancelStage,
  onChangeStage,
}: {
  cancelStage: CancelLgpdStage;
  onChangeStage: (stage: CancelLgpdStage) => void;
}) {
  const isAnonymized = cancelStage === "ANONYMIZE_12M";
  const isLinkExpired = cancelStage === "EXPIRE_30D" || cancelStage === "ANONYMIZE_12M";

  return (
    <div className="rounded-card border border-line bg-surface p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => onChangeStage("CANCEL_CUSTOMER")}
          aria-pressed={cancelStage === "CANCEL_CUSTOMER"}
          className={`inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            cancelStage === "CANCEL_CUSTOMER" ? activeControlClass : inactiveControlClass
          }`}
        >
          1. Cliente cancela (até -2h)
        </button>

        <button
          type="button"
          onClick={() => onChangeStage("CANCEL_OWNER")}
          aria-pressed={cancelStage === "CANCEL_OWNER"}
          className={`inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            cancelStage === "CANCEL_OWNER" ? activeControlClass : inactiveControlClass
          }`}
        >
          2. Dono cancela no painel
        </button>

        <button
          type="button"
          onClick={() => onChangeStage("EXPIRE_30D")}
          aria-pressed={cancelStage === "EXPIRE_30D"}
          className={`inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            cancelStage === "EXPIRE_30D" ? activeControlClass : inactiveControlClass
          }`}
        >
          3. +30 dias (Link expira)
        </button>

        <button
          type="button"
          onClick={() => onChangeStage("ANONYMIZE_12M")}
          aria-pressed={cancelStage === "ANONYMIZE_12M"}
          className={`inline-flex min-h-11 items-center rounded-control px-3.5 text-sm font-semibold transition motion-reduce:transition-none ${
            cancelStage === "ANONYMIZE_12M" ? activeControlClass : inactiveControlClass
          }`}
        >
          4. +12 meses (Anonimização LGPD)
        </button>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {/* Instant slot release card */}
        <div className="rounded-card border border-line bg-white p-5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
              Liberação imediata do slot 09:00 · Box 1
            </p>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-bold text-slate-600">
              Cancelada
            </span>
          </div>

          <div className="mt-4 space-y-3">
            <div className="flex items-center justify-between rounded-control border border-line bg-surface p-3 text-xs">
              <span className="font-semibold text-ink">Registro de auditoria</span>
              <code className="font-mono font-bold text-brand-800">
                {cancelStage === "CANCEL_OWNER"
                  ? "cancelledBy: OWNER"
                  : "cancelledBy: CUSTOMER (até início - 2h)"}
              </code>
            </div>

            <div className="rounded-control border border-success-200 bg-success-50 p-3.5 text-success-800">
              <div className="flex items-center justify-between">
                <time className="rounded-control border border-brand-600 bg-white px-3 py-1.5 text-sm font-extrabold text-brand-800">
                  09:00 · Livre
                </time>
                <span className="rounded-full bg-success-100 px-2.5 py-0.5 text-xs font-bold text-success-800">
                  Horário liberado na hora
                </span>
              </div>
              <p className="mt-2 text-xs font-medium text-ink">
                Reservas com status <code className="font-mono font-bold">CANCELLED</code> são
                ignoradas por <code className="font-mono font-bold">getAvailableSlots</code> no
                mesmo segundo.
              </p>
            </div>
          </div>
        </div>

        {/* LGPD retention & anonymization preview */}
        <div className="rounded-card border border-line bg-white p-5">
          <div className="flex items-center justify-between border-b border-line pb-3">
            <p className="text-xs font-bold uppercase tracking-wider text-brand-700">
              Ciclo de vida e retenção LGPD
            </p>
            <code className="font-mono text-xs font-bold text-brand-800">
              /api/internal/maintenance
            </code>
          </div>

          <div className="mt-4 space-y-2 text-xs">
            <div className="flex items-center justify-between rounded-control border border-line bg-surface px-3 py-2">
              <span className="font-semibold text-muted">Link /reserva/&#123;token&#125;</span>
              <span className="font-bold text-ink">
                {isLinkExpired ? "404 Link expirado (> 30 dias)" : "Ativo (até 30 dias após o fim)"}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-control border border-line bg-surface px-3 py-2">
              <span className="font-semibold text-muted">customer.name</span>
              <code className="font-mono font-bold text-brand-800">
                {isAnonymized ? '"Cliente anonimizado"' : '"Carlos Silva"'}
              </code>
            </div>

            <div className="flex items-center justify-between rounded-control border border-line bg-surface px-3 py-2">
              <span className="font-semibold text-muted">whatsapp / plate / carModel</span>
              <code className="font-mono font-bold text-brand-800">
                {isAnonymized ? '"" · null · null' : '"11999990000" · "ABC1D23"'}
              </code>
            </div>

            <div className="flex items-center justify-between rounded-control border border-line bg-surface px-3 py-2">
              <span className="font-semibold text-muted">Sessões e rate_limit_hit</span>
              <span className="font-bold text-ink">Apagados após 24 horas</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function PlayIcon() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M8 5.5v13l11-6.5-11-6.5Z" />
    </svg>
  );
}

function PauseIcon() {
  return (
    <svg
      width={16}
      height={16}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
      focusable="false"
    >
      <rect x="6" y="5" width="4" height="14" rx="1" />
      <rect x="14" y="5" width="4" height="14" rx="1" />
    </svg>
  );
}
