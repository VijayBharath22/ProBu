import type { IncomingHttpHeaders } from "node:http";

export function matchesOrigin(origin: URL, headers: IncomingHttpHeaders) {
  return (
    headers.origin === origin.origin ||
    (!headers.origin &&
      headers.host === origin.host &&
      headers["sec-fetch-site"] === "same-origin")
  );
}
