import { socialProviderSchema } from "@probu/contracts";

type Provider = (typeof socialProviderSchema.options)[number];
const callbackCodes = new Set([
  "access_denied",
  "account_already_linked_to_different_user",
  "account_not_linked",
  "email_does_not_match",
  "email_not_found",
  "email_not_verified",
  "internal_server_error",
  "invalid_callback_request",
  "invalid_code",
  "issuer_mismatch",
  "link_email_mismatch",
  "link_session_invalid",
  "no_callback_url",
  "no_code",
  "nonce_binding_missing",
  "oauth_provider_not_found",
  "oauth_state_missing",
  "state_invalid",
  "state_mismatch",
  "state_not_found",
  "unable_to_get_user_info",
  "unable_to_link_account",
]);

export function logOAuthCallbackFailure(
  provider: Provider,
  code: string | undefined,
  status: number,
) {
  if (code === "access_denied") return;
  // Provider-supplied codes are untrusted. Never log the raw callback.
  console.warn("[probu oauth] Callback failed", {
    provider,
    code: code && callbackCodes.has(code) ? code : "unclassified",
    status,
  });
}
