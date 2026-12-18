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
const client = axios.create({ baseURL: "/api", timeout: 12_000 });
client.interceptors.response.use(undefined, (error: unknown) => {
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
      (await client.get("/projects", { signal })).data,
    );
  },
  async get(id: string, signal: AbortSignal) {
    return projectSchema.parse((await client.get(path(id), { signal })).data);
  },
  async remember(id: string) {
    return projectSchema.parse(
      (await client.put(path(id) + "/last-accessed")).data,
    );
  },
  async create(data: ProjectDetails, creationKey: string) {
    return projectSchema.parse(
      (await client.post("/projects", { ...data, creationKey })).data,
    );
  },
  async update(id: string, data: ProjectDetails, version: number) {
    return projectSchema.parse(
      (await client.patch(path(id), { ...data, version })).data,
    );
  },
  async members(id: string, signal: AbortSignal) {
    return membersSchema.parse(
      (await client.get(path(id) + "/members", { signal })).data,
    );
  },
  async leave(id: string) {
    await client.delete(path(id) + "/members/me");
  },
  async invitations(id: string, signal: AbortSignal) {
    return invitationsSchema.parse(
      (await client.get(path(id) + "/invitations", { signal })).data,
    );
  },
  async issue(id: string) {
    return issuedInvitationSchema.parse(
      (await client.post(path(id) + "/invitations")).data,
    );
  },
  async revoke(id: string, invitationId: string) {
    await client.delete(
      path(id) + "/invitations/" + encodeURIComponent(invitationId),
    );
  },
  async accept(code: string) {
    return projectSchema.parse(
      (
        await client.post(
          "/project-invitations/accept",
          acceptInvitationSchema.parse({ code }),
        )
      ).data,
    );
  },
};
