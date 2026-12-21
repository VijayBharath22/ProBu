export function parseApiOrigin(value: string): string {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.origin !== value)
    throw new Error("VITE_API_ORIGIN must be a canonical HTTPS origin.");
  return url.origin;
}
