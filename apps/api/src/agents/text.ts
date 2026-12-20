/** Omit application-managed references and recognizable ProBu credentials
 * from content supplied to agents. Resource links are generated separately
 * from the authorized query, never taken from stored text. */
export const omitAgentCredentials = (text: string) =>
  text.replace(/probu_agt_[A-Za-z0-9_-]{66}/g, "[credential omitted]");

export function agentText(text: string) {
  return omitAgentCredentials(text).replace(
    /(?:https?:\/\/[^\s<>()]+)?\/(?:api\/)?projects\/[^\s<>()\]]+/gi,
    "[project link omitted]",
  );
}
