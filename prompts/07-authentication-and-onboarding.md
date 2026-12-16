# 07 · Authentication and first-time onboarding interfaces

Status: done

**Request:**

Build the ProBu authentication and first-time onboarding interfaces.

Read AGENTS.md, the relevant product requirements, approved technology stack, living roadmap and existing frontend implementation.

Study all finalized authentication and onboarding reference images under docs/design/authentication/ before planning.

Implement the following:

- Sign-in page.
- Sign-up page.
- Forgot-password page.
- Set-new-password page derived from the existing authentication designs.
- First-time onboarding page with create project, join project and import .probu archive options.
- Responsive desktop and mobile layouts.
- Password visibility controls.
- Input validation, field errors, submitting states and authentication feedback.

Use React Hook Form and Zod v4 according to our approved technology stack.

Create a reusable authentication layout shared by the authentication pages. Match the reference designs closely, including the cream paper form, mint background, typography, orange primary actions, project activity illustration and yellow highlights.

Use our finalized headline:

"Your team and AI.\
On the same page."

Supporting description:

"One workspace for your chats, tasks, documents, diagrams and AI coding agents."

Update outdated branding copy in the relevant project documentation where applicable.

The project activity illustration must use clearly identified fictional example content. Build it using reusable UI and CSS rather than embedding the entire reference image.

Use empty authentication fields by default. Support keyboard navigation, password managers, appropriate autocomplete attributes and accessible validation feedback.

Keep Google and GitHub authentication configurable for future integration. Do not pretend those providers are connected.

Keep form handling separate from presentation components so Better Auth can be integrated later without rewriting the interfaces.

Use development-only previews for authentication states. Do not create a fake authentication system, fake sessions or insecure client-side authorization.

Preserve the existing workspace development preview and its navigation.

Do not implement Better Auth, PostgreSQL, Drizzle, real account creation, email delivery, OAuth, database persistence, project membership or archive processing yet.

Do not globally redesign the design system or introduce unrelated dependencies.

Prepare a concise implementation plan using our existing template and stop for my approval.

After implementation, compare the pages against the reference designs, verify responsive layouts, form validation, navigation and interaction states, and run our existing development checks.

Update the implementation plan and index, and report using our established reporting format.

Keep verification practical and do not introduce additional automated testing infrastructure.

## Goal and scope

Preview five screens supporting the roadmap’s Now authentication work. This covers interface design only. Real AUTH-01–05, PROJ-01–04 and archive acceptance remain pending.

## Context and decisions

- Follow AGENTS.md, requirements §§1, 4.1–2, 7, 9, stack §§2, 4 and plans 02–03. Replace the old “You build” promise in docs/product/requirements.md with both approved lines and the description above.
- apps/web/src/main.tsx uses React Router 8.5.4 Data Router with DEV imports, React 19.3.1 and Vite 8.4.4. Add sibling routes under /dev/auth/{sign-in,sign-up,forgot-password,set-new-password,onboarding}. Preserve /, /projects/:projectSlug, /dev/design-system and the production fallback.
- Reviewed all eight PNGs in docs/design/authentication/. Use 01–03 for page composition, 04–05 for feedback, 06–07 for mobile and 08 for onboarding.

## Design

- **Shared layout.** Reuse tokens.css, Paper, Input, Button, Alert, Avatar, Progress and Tape where suitable. On mint, center the cream form at left with handwritten accents and orange actions. At right highlight the second headline line in yellow above taped ruled sheets. Render a visibly labeled fictional project timeline from local fixtures with human and agent rows, badges, progress and annotations. On narrow screens use a taped form above compact brand copy and omit the timeline.
- **Forms.** Separate React Hook Form controllers, Zod schemas and typed submit outcomes from views. Start empty. Validate email, nonblank sign-up name and required passwords. Use the reference’s eight-character minimum only for new passwords. Derive set-new-password from recovery with matching confirmation and independent reveal buttons. Use native labels, stable names, name/username/email/current-password/new-password autocomplete as appropriate, paste support, first-error focus, linked instructions/errors and announced status.
- **Feedback.** Cross-link sign-in, registration and recovery. Keep the agent credential note. Configure Google and GitHub as unavailable with explanatory text. Default valid submissions explain the preview limitation. Offer explicit development scenarios for generic credential mismatch, busy, neutral reset confirmation with resend, expired link and retryable failure. Label simulations, lock duplicate submissions, clear stale feedback on edits/navigation and never infer account existence. No credentials in URLs, logs, storage or requests. No session, route guard, token handling or automatic workspace entry.
- **Onboarding.** Independently preview a labeled fictional identity, sign-out return link, highlighted welcome, ruled create sheet with starter features, yellow invite note and clipped archive drop area. Stack in that order on mobile. Require nonblank project name or invite in separate forms. Support keyboard file selection and drop with .probu extension feedback only. Never read file contents, follow invites or claim success.

## Dependencies and cost

Plan approval covers adding react-hook-form, @hookform/resolvers (Zod adapter) and direct zod to apps/web with the root lockfile. Align with contracts’ Zod 4.6.7. No services, spend or testing infrastructure.

## Implementation steps

- [x] 1. On approval update both statuses. Verify compatible pins and version-specific official React Hook Form, resolver, Zod and Router docs before API changes. Record versions and links here. Update apps/web/package.json, pnpm-lock.yaml, main.tsx and features/auth preview routes. Check route isolation and typecheck.
- [x] 2. Build features/auth layout, activity components, fixtures and scoped styles. Update product promise and README preview links. Compare desktop and mobile composition and copy.
- [x] 3. Add auth page views, fields, schemas, controllers, provider configuration and scenario previews. Exercise each form, error, busy state and return link.
- [x] 4. Build features/onboarding with independent create, join and import controls. Check keyboard, drop, narrow layout and absence of side effects.
- [x] 5. Run acceptance checks, fix differences, record evidence and update plan and index. Keep real authentication open on the roadmap.

## Acceptance and verification

- When opened at 1440px and 390px, all five pages should match applicable references without overflow. Compare screenshots including errors, focus and busy states. Check contrast, reduced motion, scrolling and keyboard order.
- When using dummy inputs, verify empty defaults, malformed email, short or mismatched new passwords, reveal without value loss, Enter, error recovery, autocomplete markup, neutral reset/resend and double-submit prevention. Check valid/invalid file extensions and blank project/invite submissions.
- When navigating directly, refreshing or going back, verify links and existing workspace overview, tasks, chat and gallery. Inspect network and storage for unintended effects. Confirm production output excludes preview routes and fixtures.
- Run pnpm lint, pnpm format:check, pnpm typecheck and pnpm build. Reuse existing servers where possible. Stop temporary processes and verify released ports.

## Risks and open questions

Set-new-password and mobile onboarding are derived layouts. Password policy, session lifetime, recovery, provider setup and membership decisions remain for future integration. Browser autofill may override empty defaults. Use fictional values only.

## Result (close-out)

Implemented the five DEV-only interfaces under apps/web/src/features/{auth,onboarding}, wired in main.tsx. Updated the web manifest, lockfile, README preview guide and requirements promise. Approved and implemented on 2026-12-17. User visual acceptance pending. Real authentication remains a Now priority.

- Used [React Hook Form](https://react-hook-form.com/docs/useform) 7.93.0, [resolvers](https://github.com/react-hook-form/resolvers#zod) 7.0.19, [Zod](https://zod.dev/api) 4.6.7 and [React Router](https://reactrouter.com/start/data/routing) 8.5.4. Consulted official guides and checked local types. Chose a resolver release that required no pnpm age exception.
- Pass — Chromium with reduced motion at 1440×900 and 390×960. Saved 18 full-page PNGs in ~/Pictures/ProBu-07/ covering all pages plus invalid, mismatch, busy and neutral reset feedback. Compared with references 01–08. Corrected timeline paper height, create button width and mobile onboarding headline. Used scoped CSS for layered paper, native form feedback and simplified disabled provider marks. The illustration explicitly identifies its fictional example. Empty inputs and preview notices intentionally differ from populated references.
- Pass — keyboard focus and Enter, validation and correction, password visibility, disabled busy controls, recovery/resend and expired-link navigation, generic error clearing, project/invite checks, invalid file selection and valid extension drop. Dummy submissions made no POST requests and left cookies and browser storage empty. Overview, Tasks, Chat, gallery, back and reload smoke checks passed.
- Pass — pnpm lint, pnpm typecheck, pnpm build, targeted Prettier and git diff --check. Scanned production assets for development paths, headline, fixture markers and activity class. None found. Stopped temporary Vite server and confirmed port 5173 free.
- Fail — pnpm format:check flags 88 unchanged files under apps/web/src. Left unrelated files untouched. No new test infrastructure or external spend. Password manager autofill and screen reader behavior were not tested with real tools. No live credentials or backend flows were exercised.

## What we learned

Check the entire timeline against the paper edge and test narrow onboarding separately. Keep preview scenarios independent of submitted values to avoid implying that credentials were checked.

### Follow-up on default size and note visibility

Increased base auth and onboarding text from 16px to 20px at normal browser zoom. Removed timeline clipping and reserved less vertical space between activity rows and onboarding cards. Chromium checks across all five pages included 1920×1080, 1488×798, 1536×864, 1440×900 and 390×844. The two middle desktop sizes model the supplied screenshots at 125% browser zoom. All seven activity entries and the onboarding agent note fit those desktop viewports, including after invite feedback appeared. Mobile onboarding uses normal vertical scrolling. Revised screenshots are in ~/Pictures/ProBu-07/.

### Follow-up on 110% sizing and provider logos

Applied 110% layout scaling to the five page previews, reduced the archive drop area's copy and padding, and bundled the Google Identity G and GitHub Primer Octicons mark locally. Chromium loaded both logos on sign-in and sign-up. All five pages fit horizontally at widths from 390px to 1920px. At 1488×798 the last activity and the onboarding agent note both ended above 782px. Updated desktop screenshots use the 1920-110 prefix in the existing screenshot folder.

### Follow-up on sign-up and onboarding card spacing

Adjusted desktop spacing so both the sign-up card and the full activity board fit inside the 1852×997 screenshot viewport at the 110% app scale. The archive card now sits about 41px below the join card there. Both also fit at 1440×900. On shorter and mobile viewports the sign-up form remains accessible by vertical scrolling. Chromium screenshots include 1852-cards-sign-up.png and 1852-cards-onboarding.png. Lint, typecheck, build and changed CSS formatting passed.
