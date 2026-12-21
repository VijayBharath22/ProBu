import { parseApiOrigin } from "./api-origin";

const configuredOrigin: string | undefined = import.meta.env.VITE_API_ORIGIN;
export const apiOrigin =
  configuredOrigin === undefined ? undefined : parseApiOrigin(configuredOrigin);

export const apiUrl = (path: `/${string}`) => (apiOrigin ?? "") + path;

export function apiFetch(path: `/${string}`, init?: RequestInit) {
  return fetch(apiUrl(path), { ...init, credentials: "include" });
}

export function frontendCallback(path: `/${string}`) {
  return apiOrigin ? window.location.origin + path : path;
}
