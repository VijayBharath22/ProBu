import { apiUrl } from "@/lib/api";
import {
  acceptInvitationSchema,
  invitationsSchema,
  issuedInvitationSchema,
  membersSchema,
  projectSchema,
  projectsSchema,
  type ProjectDetails,
} from "@probu/contracts";
import axios, { isAxiosError } from "axios";

export const sessionInvalid = "probu:session-invalid";
export const projectClient = axios.create({
  baseURL: apiUrl("/api"),
  timeout: 12_000,
  withCredentials: true,
});
projectClient.interceptors.response.use(undefined, (error: unknown) => {
  if (isAxiosError(error) && error.response?.status === 401)
    window.dispatchEvent(new Event(sessionInvalid));
  return Promise.reject(error);
});

export const projectListKey = ["projects"] as const;
export const projectKey = (id: string) => ["project", id] as const;
const path = (id: string) => "/projects/" + encodeURIComponent(id);

export function projectError(error: unknown) {
  return isAxiosError<{ code?: string }>(error)
    ? error.response?.data?.code
    : undefined;
}

export const projectApi = {
  async list(signal: AbortSignal) {
    return projectsSchema.parse(
      (await projectClient.get("/projects", { signal })).data,
    );
  },
  async get(id: string, signal: AbortSignal) {
    return projectSchema.parse(
      (await projectClient.get(path(id), { signal })).data,
    );
  },
  async remember(id: string) {
    return projectSchema.parse(
      (await projectClient.put(path(id) + "/last-accessed")).data,
    );
  },
  async create(data: ProjectDetails, creationKey: string) {
    return projectSchema.parse(
      (await projectClient.post("/projects", { ...data, creationKey })).data,
    );
  },
  async update(id: string, data: ProjectDetails, version: number) {
    return projectSchema.parse(
      (await projectClient.patch(path(id), { ...data, version })).data,
    );
  },
  async members(id: string, signal: AbortSignal) {
    return membersSchema.parse(
      (await projectClient.get(path(id) + "/members", { signal })).data,
    );
  },
  async leave(id: string) {
    await projectClient.delete(path(id) + "/members/me");
  },
  async invitations(id: string, signal: AbortSignal) {
    return invitationsSchema.parse(
      (await projectClient.get(path(id) + "/invitations", { signal })).data,
    );
  },
  async issue(id: string) {
    return issuedInvitationSchema.parse(
      (await projectClient.post(path(id) + "/invitations")).data,
    );
  },
  async revoke(id: string, invitationId: string) {
    await projectClient.delete(
      path(id) + "/invitations/" + encodeURIComponent(invitationId),
    );
  },
  async accept(code: string) {
    return projectSchema.parse(
      (
        await projectClient.post(
          "/project-invitations/accept",
          acceptInvitationSchema.parse({ code }),
        )
      ).data,
    );
  },
};
