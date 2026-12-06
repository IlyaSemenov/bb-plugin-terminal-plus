/**
 * Creates a random ID of 32 hexadecimal characters.
 * It reads `crypto.getRandomValues` rather than `crypto.randomUUID`, which a page has only in a secure context: bb may be served over plain HTTP.
 */
export function createRandomId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("")
}
