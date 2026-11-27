/** Structured security log (one JSON line, `console.warn`). Never pass passwords, tokens or raw IPs. */
export function logSecurity(event: string, details: Record<string, string | number | boolean | null> = {}): void {
  console.warn(JSON.stringify({ level: "warn", type: "security", event, at: new Date().toISOString(), ...details }));
}
