# NN · Feature name

Status: review

<!-- Index this numbered plan in prompts/README.md when created. Update the plan and index from review to approved when the user approves, then update both at close-out. Use dropped for cancelled or superseded plans. A review plan does not authorize application code. -->

**Request:** Original user request (verbatim, excluding secrets).

## Goal and scope

What a human or connected agent can do when this is finished. State the roadmap phase or milestone and what is deliberately out of scope.

## Context and decisions

- Relevant repository files, approved specifications, design references and earlier plans.
- Installed versions and relevant official documentation consulted.
- Decisions: choice, reason, strongest alternative where meaningful; distinguish approved choices from proposed defaults.
- Unresolved consequential questions: ask before approval. Omit trivial questions and record sensible defaults.

## Design

Include only applicable subsections; use enough detail for a fresh agent session to implement safely.

- **UI:** Layout, existing components/tokens, responsive behavior and loading/empty/error states.
- **Data:** Entities, relationships, constraints, migration and compatibility implications.
- **Flow:** Request, validation, service and persistence steps; mark transactions and external calls.
- **Authorization:** Allowed and denied actors, project scope, restricted content and indirect access paths.
- **MCP / realtime / AI:** Tool contracts, actor attribution, event/subscription behavior, retrieval eligibility and evidence as relevant.
- **Failure and concurrency:** Retries, partial failures, races, cleanup and recovery.
- **Invariants:** Relevant AGENTS.md / technology specification rules and how they remain true.

## Dependencies and cost

New dependencies/services, why existing tools are insufficient, any real external spend or data sent to providers, and required approvals. If none, say none. Do not activate paid services or make billable calls without approval.

## Implementation steps

- [ ] 1. … (check: …)
- [ ] 2. … (check: …)

Keep steps focused and independently verifiable. Tick a step when the work is complete and its relevant checks pass. List expected files and modules to create or change. Revise the list if implementation reveals a justified deviation.

## Acceptance and verification

- WHEN … THE APPLICATION SHALL …
- WHEN an unauthorized actor attempts … THE SERVER SHALL … (if applicable)

Specify the relevant actual commands, manual browser checks, screenshot widths, fixtures and expected evidence. For real data/security use focused automated allowed/denied tests against isolated test data; include concurrency, retry, restore or revocation checks where relevant. Do not prescribe a full suite for minor UI work. No paid model calls without approval.

## Risks and open questions

List remaining assumptions, limitations and any untested compatibility or behavior. Significant unresolved decisions block affected implementation.

## Result (close-out)

- Actual outcome and changed files
- Deviations from the plan and reasons
- Verification results with pass, fail or not-run status and evidence for checks performed
- Remaining limitations, actual external costs and actions requiring the user
- User acceptance still pending, if applicable

Mark done only when acceptance criteria are satisfied or the user expressly accepts remaining limitations. Update the plans index at close-out. Update the living roadmap when a meaningful milestone or development priority changes. Use the implementation reporting headings in AGENTS.md for the user-facing report.

## What we learned

Record important lessons learned. Propose AGENTS.md updates for lasting architectural decisions, useful commands or important implementation lessons. Prefer replacing stale guidance to adding instructions.
