# 26 · Background Chat notification reliability

Status: approved

**Request**

> and also tell me a plan for making notification to come when im not using the application as ewll
> like how whatsapp and other apps provide notificatiosn , i want notifications when im not in the app as well
> in mobile and laptop
> when a person texts in the app then i have to be notified in both laptop and mobile when im not using hte app as well or when im mobile is off as well , basically same way as whatsapp

The user approved implementation with continuous background delivery on independently enrolled devices, a 24-hour notification window, and physical-device acceptance. The user subsequently approved pushing and deploying before phone acceptance and will test on the live release.

## Goal and scope

Deliver one OS notification per enrolled, supported device for an eligible incoming Chat message while ProBu is backgrounded or closed. A connected phone with its screen off or locked should be able to show an alert according to its OS settings. A powered-off or offline device can only receive an alert after reconnecting, subject to browser support, provider retention and the delivery deadline. Unread messages remain in Chat after expiry. Keep the existing foreground notification behavior.

## Context and decisions

- [Plan 25](25-notifications-chat-ux-and-pwa-integration.md#production-release) already deployed device enrollment, VAPID configuration, PostgreSQL dispatch, a service worker and secure message links. Hosted Chromium registered the worker but reported `AbortError` during push enrollment. No physical phone delivery has been confirmed. Start with real-device enrollment and end-to-end verification.
- A service worker can receive Web Push with no open ProBu tab. On iOS and iPadOS 16.4+, install ProBu to the Home Screen, open it there and enable notifications from a user gesture. Start Android testing in Chrome and desktop testing in a push-capable Chrome or Edge profile. Test closing the tab and quitting the browser separately and document what each tested browser/OS supports. [Push API](https://developer.mozilla.org/en-US/docs/Web/API/Push_API) · [WebKit Home Screen Web Push](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)
- The existing Render process drains the queue. Message creation wakes a sleeping service through the incoming request, but cold starts, downtime and retries can still delay delivery or exhaust the job deadline. Measure this on Render Free. If the measured reliability falls short, bring an always-on deployment option and its costs back for approval. [Render Free service behavior](https://render.com/docs/free)

## Design

- **Device setup.** Use **Account Settings → Notifications → Enable this device** on each phone and laptop. If enrollment is unclear, show actionable guidance for iOS installation, browser or OS permission, provider enrollment failure and expired subscriptions. Distinguish browser permission from successful ProBu registration. If a diagnostic action is needed, scope and rate-limit it to the current signed-in human and installation.
- **Delivery.** Keep the existing transactional Chat dispatch, durable retry queue and per-device deduplication. Confirm the two devices can register independently and a message can alert both. Confirm the worker receives its installation settings and its credentialed display request to `api.probu.dev` works with ProBu closed under default browser security settings. Diagnose enrollment, provider submission, worker authorization and OS presentation separately. Record coarse counts and timings without payloads, subscription endpoints, keys or session data.
- **Privacy.** Preserve the opaque delivery ID and recheck the human session, live membership, conversation visibility, read/mute state and device enrollment before displaying and opening a message. Keep private Chat previews generic on the lock screen. Verify denial after logout, device removal, project departure and account switch. Tap routes to the authorized room or thread.
- **Offline and recovery.** Allow up to 24 hours from each message timestamp. Give the provider only the remaining lifetime on each attempt. Verify delayed delivery still checks unread state, deletion, mute, account settings, enrollment, live session and conversation access. Group catch-up alerts and overflow in the worker with a generic title and an authorized message link. Retain the existing seven-day link deadline for provider-accepted notices. Queue expiry and cleanup have no effect on unread state. [Web Push TTL](https://www.rfc-editor.org/rfc/rfc8030.html#section-5.2)
- **Availability.** PostgreSQL is the durable source for pending dispatch and retries. Keep the worker event-driven with a timer for the next due job and drain on API startup. The browser push provider wakes the device worker without a ProBu tab or Socket.IO connection. The current renewable 30-day human session remains an authorization boundary. Expired or revoked sessions cannot display later pushes. A separate credential for delivery after human-session expiry would require an approved authentication change.
- **Retry and display behavior.** Allow up to ten provider attempts, honoring `Retry-After` inside the original deadline. Authentication errors from a provider affect the individual delivery, with a rate limited diagnostic. Remove subscriptions on provider 404/410. The service worker retries a gateway or network failure once within its display budget and independently verifies authorization on every request. It uses an OS replacement tag for arrivals at least 15 minutes old or overflow when three ProBu alerts are still visible. The tag points to the most recently presented eligible delivery. No content or stable Chat identifier enters the push envelope.

## Dependencies and cost

Start on the existing Cloudflare Pages, Render and Neon deployment using the current Web Push stack. No new dependency, schema change or paid service is required for the verification stage. Bring any necessary schema or hosting change back for approval with the evidence that motivates it. Use disposable data locally and explicitly enrolled test accounts for a separately approved production smoke test.

## Implementation steps

- [ ] 1. Reproduce and diagnose enrollment on a physical Android phone, a Home Screen iPhone install and a laptop. Record platform versions, permissions and which stage succeeds or fails, including the prior Chromium error.
- [x] 2. Implement the 24-hour deadline, remaining provider TTL, bounded retries, worker alert grouping and enrollment guidance. Verify with lint, typecheck, build, changed-file formatting, disposable PostgreSQL notification tests and signed-in browser tests. Repository-wide formatting still reports the 93 existing warnings.
- [ ] 3. Send from a second human account with phone and laptop enrolled on the same recipient. Test both open, both closed, PWA minimized or closed, screen or desktop locked, other app in foreground, desktop browser fully quit where supported, after several hours away, and reconnecting after more than 15 minutes. Test bursts of messages and inspect click navigation and dismissal. Record timestamps and alert counts. Repeat with warm and cold API and across a restart.
- [x] 4. Verify notification privacy, authorization and suppression with isolated test accounts. Coverage includes read, mute, deletion, expired sessions, installation ownership, leave/rejoin, restricted messages, logout, preview privacy and arbitration. Repeat with live accounts in the hosted device acceptance step.
- [x] 5. Release verified fixes to Render and Cloudflare Pages, verify the live revisions and worker headers, and publish [per-device setup and rollback instructions](../docs/setup.md#enable-background-chat-alerts).
- [ ] 6. Repeat closed-app and two-device checks on the canonical deployment using enrolled test accounts. Record platform support and observed delays, including cold and warm delivery.

## Acceptance and verification

- A second user sends an eligible message while the opted-in phone is locked and the laptop's ProBu tab is closed. Each supported device receives one OS alert. Clicking opens the correct message or thread with authorized access.
- A device reconnects within the tested delivery window. Record whether the provider delivers the queued push. Opening ProBu after the deadline shows unread messages that the user has not read elsewhere.
- Disabling or removing a device stops future authorized alerts on it. Wrong accounts and nonparticipants cannot resolve private deliveries. Private push envelopes, lock-screen text and diagnostics contain no message content.
- Capture device and browser versions, tested app/browser states, warm and cold timings, and unsupported behavior. A provider response or a registered service worker alone does not satisfy the OS delivery check.

## Risks and open questions

- Physical device and browser coverage is required to claim verified OS delivery. Browser background restrictions, OS permissions, Focus settings and offline periods can affect when or whether the banner appears.
- Decide whether the measured Render Free reliability and offline retention are acceptable before considering additional infrastructure or a longer retry window.

## Result (close-out)

### Local release candidate

- No migration, dependency, DNS, hosting or production configuration changes. Existing pending delivery rows keep their stored deadline. Newly fanned out deliveries use the 24-hour message window. Previously accepted pushes cannot have their provider TTL extended retroactively.
- The settings page prepares the worker before subscribing and reports service-worker readiness, blocked permissions, provider failure and actual enrollment separately. The worker acknowledges writing the local installation setup before ProBu registers the subscription. It preserves that setup during a transient session check.
- Two headed Google Chrome Stable 159.0.8154.112 profiles, separately signed in as the same fictional recipient on Omarchy, enrolled with the production Google Web Push endpoint. With both ProBu tabs open, both received an in-app banner and neither installation emitted a duplicate OS alert. With both ProBu tabs closed and the browsers running, Omarchy's Quickshell notification service received the two real provider-backed alerts at 3.205 and 3.564 seconds. One earlier single-profile run took 3.016 seconds.
- Automated checks passed for notifications (22), auth (20), Chat (4), projects (5), agents/MCP (16) and the signed-in notification browser suite (4 passed, 2 planned skips at 1440 px and 390 px). Browser checks used a second isolated fixture during the offline experiment. Lint, typecheck, workspace build and split frontend build passed. Changed-file formatting passed.
- Chrome for Testing 159.0.8154.112 and Brave Origin 159.1.101.63 returned Chromium's staging endpoint `jmt17.google.com`, which ProBu deliberately rejects. The earlier registration error on the system Chromium is a separate browser/provider failure. The exact allowlist and DNS/TLS checks remain in place. [Chromium push endpoint selection](https://chromium.googlesource.com/chromium/src/%2B/40644b8cf2b03be542976e7d1192c653e389c14e%5E!/)
- Physical Android and iPhone, desktop locked, native click and dismissal, and delivery after several hours of inactivity remain separate acceptance checks. Browser and OS policies can limit fully quit or locked delivery. Some browsers can display a generic system-generated background notice when an application declines an already received push. ProBu does not send message content in those cases.

### Infrastructure evidence and decision

- Disposable PostgreSQL tests exercise worker restart/lease recovery, 20-minute-old fanout to two installations, remaining provider TTL, 24-hour expiry, link retention and read, mute, deletion and session denial. Public hosted `/ready` returned HTTP 200 in 0.46 and 0.19 seconds on two requests. Those responses do not establish a cold start or hosted delivery.
- Render Free spins down after 15 idle minutes and documents roughly a minute to wake. A new Chat send can wake it. A due retry by itself cannot wake a sleeping instance, and an offline device returning later may hit a cold API while trying to authorize display. Retries and the 24-hour window improve recovery within those limits. The free hosting setup cannot guarantee continuous low-latency delivery. The same Render service on paid compute starts at US$7/month and avoids idle shutdown. Existing always-on self-hosted hardware is another option with no additional hosting subscription and operator-managed power, connectivity and maintenance. Neither option was activated. [Render Free behavior](https://render.com/docs/free) · [Render API hosting](https://render.com/hosting/apis)

### Deployment gate

1. Obtain explicit user approval before pushing any revision that would deploy to production. Keep the existing VAPID key pair and key ID so already enrolled devices stay bound. No database migration is needed.
2. Release the compatible Render API first and match the `X-ProBu-Revision` readiness header to the public commit. Check cross-origin notification access, then release the Pages frontend and root notification worker. Verify JavaScript MIME, no-store and existing service-worker scope. The previous worker ignores the added display response field. [Render commit environment variable](https://render.com/docs/environment-variables#all-runtimes)
3. In a controlled hosted smoke, use two human accounts and separately enrolled hardware to repeat the mobile and laptop matrix. Measure an actual cold start after confirmed idle and compare against warm delivery. Capture latency from committed message to OS alert, duplicate count, read suppression, dismissal and deep-link navigation. Confirm no restricted preview reaches an OS banner.
4. If rollout regresses, disable native dispatch using the existing Render push flag or roll back the API and Pages to the recorded compatible releases. Retain the current schema and VAPID key pair. Already delivered OS alerts may remain visible until dismissed.

### Production release

- Render deployment `dep-dckivuff3r2c739rfa0g` is live at `6858768fe00a70ba1209bdaff3a60d3283d1eb71`. Canonical readiness returned the expected revision. The production frontend's display preflight returned 204 with credentials. An untrusted origin returned 403, and anonymous notification settings returned 401.
- Cloudflare Pages deployed the frontend and worker at `b64f13c621fe5eb735186e13f36f55ca6a363b23` in production deployment `82105ab0-4736-4dd4-adec-50d0dea19594`. The canonical worker matched the checked-in bytes and returned JavaScript with `no-store`. The manifest, both icons and opaque notification route returned 200. Chromium at 1440 px and 390 px confirmed that the route preserves the destination through the sign-in redirect and that the worker registers at the root scope with empty Cache Storage.
- The release record at `607c0d16d48442ba657cd75744fb8a06cc18e54b` triggered successful production Pages deployment `4cfbc5cb-5cf7-47a3-bb96-f1855003c372`. The application code and Render revision stayed the same.
- The release verification rerun passed lint, typecheck, workspace and split frontend builds, and formatting for the files changed by Plan 26. All 67 relevant API and worker tests ran against disposable fixtures and passed. The signed-in browser suite recorded four passes and two planned viewport skips.
- A fresh disposable local run enrolled two separate Google Chrome Stable 159.0.8154.112 profiles on the same Omarchy laptop. Both ProBu tabs were closed and Chrome remained running. A second account sent one message and Quickshell received one generic OS notification call per profile, 2.478 and 2.819 seconds after the send request began. PostgreSQL confirmed both deliveries were presented. Opening their opaque links in browser tests resolved to the message for the recipient and was denied to the sender. Native banner click and dismissal still need a manual check.
- A canonical readiness request initially returned 502 during verification and recovered at the same API revision. A subsequent warm readiness request returned 200 in 0.20 seconds. These observations establish API reachability and recovery. Timing an OS delivery after confirmed Render idle still requires an enrolled device and a sender.
- Release and isolated verification are complete. Physical Android and iPhone and authenticated production delivery are still pending. The validation workstation had no attached phones or provisioned hosted test accounts. The existing free hosting and VAPID settings were retained, with no new service charges.

## What we learned

Browser permission, subscription creation, ProBu enrollment and OS delivery are distinct. In particular, a browser build can grant permission and return a subscription using a different provider environment. Grouping and foreground arbitration have to be verified per installation.
