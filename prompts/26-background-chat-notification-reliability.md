# 26 · Background Chat notification reliability

Status: review

**Request**

> and also tell me a plan for making notification to come when im not using the application as ewll
> like how whatsapp and other apps provide notificatiosn , i want notifications when im not in the app as well
> in mobile and laptop
> when a person texts in the app then i have to be notified in both laptop and mobile when im not using hte app as well or when im mobile is off as well , basically same way as whatsapp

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
- **Offline and recovery.** Begin with the existing 15-minute server delivery deadline and 900-second transport TTL. Measure how long devices actually retain alerts, including cold starts, reconnect and read on another device. Providers may retain pushes for less time than requested. If longer offline catch-up is needed, propose a bounded window and stale-notification policy using the measured results. [Web Push TTL](https://www.rfc-editor.org/rfc/rfc8030.html#section-5.2)

## Dependencies and cost

Start on the existing Cloudflare Pages, Render and Neon deployment using the current Web Push stack. No new dependency, schema change or paid service is required for the verification stage. Bring any necessary schema or hosting change back for approval with the evidence that motivates it. Use disposable data locally and explicitly enrolled test accounts for a separately approved production smoke test.

## Implementation steps

- [ ] 1. Reproduce and diagnose enrollment on a physical Android phone, a Home Screen iPhone install and a laptop. Record platform versions, permissions and which stage succeeds or fails, including the prior Chromium error.
- [ ] 2. Make focused fixes where the evidence points, using the existing settings/client, notification worker and API services. Run `pnpm lint`, `pnpm format:check`, `pnpm typecheck`, `pnpm build`, `pnpm test:notifications` with disposable PostgreSQL, and relevant browser tests for each change.
- [ ] 3. Send from a second human account with phone and laptop enrolled on the same recipient. Test simultaneously while both tabs are closed, phone screen locked, other app in foreground, desktop browser fully quit, and after a short offline or powered-off interval. Record alert count, latency, click result and behavior after the deadline. Repeat with warm and cold API and across a worker restart.
- [ ] 4. Verify denied and suppressed cases with test accounts. Cover a third-party DM viewer, muted/read messages, disabled preferences, removed devices, expired sessions, logout, different account, and left/rejoined members. Recheck foreground and OS alert arbitration and private preview settings.
- [ ] 5. Release verified fixes after production approval. Repeat closed-app and two-device checks on the canonical deployment, record platform support and observed delays, and document the per-device setup. Keep Plan 25's native-delivery disable and rollback procedure available.

## Acceptance and verification

- A second user sends an eligible message while the opted-in phone is locked and the laptop's ProBu tab is closed. Each supported device receives one OS alert. Clicking opens the correct message or thread with authorized access.
- A device reconnects within the tested delivery window. Record whether the provider delivers the queued push. Opening ProBu after the deadline shows unread messages that the user has not read elsewhere.
- Disabling or removing a device stops future authorized alerts on it. Wrong accounts and nonparticipants cannot resolve private deliveries. Private push envelopes, lock-screen text and diagnostics contain no message content.
- Capture device and browser versions, tested app/browser states, warm and cold timings, and unsupported behavior. A provider response or a registered service worker alone does not satisfy the OS delivery check.

## Risks and open questions

- Physical device and browser coverage is required to claim verified OS delivery. Browser background restrictions, OS permissions, Focus settings and offline periods can affect when or whether the banner appears.
- Decide whether the measured Render Free reliability and offline retention are acceptable before considering additional infrastructure or a longer retry window.

## Result (close-out)

Pending approval and implementation.

## What we learned

Pending actual device verification.
