import type { RequestHandler } from "express";

const methods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"];
const humanApi =
  /^\/api\/(?:auth|account|auth-capabilities|me|projects|project-invitations|notifications)(?:\/|$)/;

export function splitOrigin(
  webOrigin: string,
  apiOrigin: string,
): RequestHandler {
  const apiHost = new URL(apiOrigin).host;
  return (request, response, next) => {
    const probe = request.path === "/ready" || request.path === "/health";
    if (!probe && request.get("host") !== apiHost) {
      response.status(421).json({ code: "WRONG_API_HOST" });
      return;
    }
    if (!probe && !humanApi.test(request.path)) {
      next();
      return;
    }

    response.vary("Origin");
    const origin = request.get("origin");
    if (origin === webOrigin) {
      response.set("Access-Control-Allow-Origin", webOrigin);
      if (!probe) response.set("Access-Control-Allow-Credentials", "true");
    }
    if (request.method !== "OPTIONS") {
      next();
      return;
    }
    response.vary("Access-Control-Request-Method");
    response.vary("Access-Control-Request-Headers");
    const method = request.get("access-control-request-method");
    const headers = request.get("access-control-request-headers");
    if (
      origin !== webOrigin ||
      !method ||
      !methods.includes(method) ||
      (probe && method !== "GET" && method !== "HEAD") ||
      (headers && headers.toLowerCase().trim() !== "content-type")
    ) {
      response.status(403).json({ code: "REQUEST_ORIGIN_FORBIDDEN" });
      return;
    }
    response.set(
      "Access-Control-Allow-Methods",
      probe ? "GET, HEAD" : methods.join(", "),
    );
    response.set("Access-Control-Allow-Headers", "Content-Type");
    response.status(204).end();
  };
}
