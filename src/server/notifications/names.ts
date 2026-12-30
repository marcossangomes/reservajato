// Pure helpers (no db/next imports) so unit tests and the push module stay light.

/** First token only if it is 1-20 letters/hyphen/apostrophe (with a letter); anything else becomes "Cliente". */
export function safeFirstName(fullName: string): string {
  const first = fullName.trim().split(/\s+/)[0] ?? "";
  return /^[\p{L}'-]{1,20}$/u.test(first) && /\p{L}/u.test(first) ? first : "Cliente";
}
