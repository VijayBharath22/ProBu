# ProBu — Product Requirements Specification

**Repository destination:** `docs/product/requirements.md`  
**Date:** 2026-12-16  
**Status:** Consolidated requirements for review; previously approved product principles retained. Proposed scope and unresolved behavior are explicitly marked.  
**Companion document:** [Master technology specification](../architecture/tech-stack.md)

## 1. Product vision

ProBu (Project Buddy) is an open-source, project-centric collaboration and knowledge workspace for small developer teams and their existing AI coding agents.

**Product promise:** Your team and AI. On the same page.

One workspace for your chats, tasks, documents, diagrams and AI coding agents.

A project should have one place for its conversations, tasks, technical documents, architecture diagrams, files, decisions, activity and human-only secrets. A developer should be able to return months or years later and understand what was built, why decisions were made and what remains unfinished. Existing coding agents should participate directly through MCP, rather than requiring the team to manually relay every update between tools.

The initial goal is practical personal use: build ProBu for the creator, friends, college projects, juniors and hackathon teams. Public adoption, monetization and enterprise use are not prerequisites for success.

### 1.1 Problems to solve

- Project context is scattered across chat apps, Git repositories, documents, diagram tools, task trackers and file storage.
- Developers repeat explanations and copy updates between human conversations and AI coding sessions.
- Important decisions disappear into long conversations; handoffs and onboarding are slow.
- Teams have difficulty knowing who is working on what and what is blocking progress.
- API keys and environment variables are frequently shared through inappropriate channels.
- Once a project ends, its context may be lost even if the source code survives.

### 1.2 Intended users

| User | Need |
|---|---|
| Student or hackathon developer | Quickly organize work, share resources, connect an existing coding agent and preserve the project. |
| Small-team collaborator | Find current project state, coordinate tasks, share technical knowledge and securely obtain authorized secrets. |
| New teammate | Understand the architecture, decisions, outstanding work and relevant resources without asking everyone to repeat the history. |
| Returning developer | Reopen a historical project and recover context and editable artifacts. |
| Connected coding agent | Retrieve permitted context, claim work, report progress and update ordinary project resources under its own identity. |
| Self-host operator | Run an independent installation, configure storage and optional AI, back up data and control hosting costs. |

The self-host operator is an operational responsibility, not an administrator role within an individual project.

### 1.3 Product principles (approved)

- Projects are the primary boundary for organization and access.
- Human project members have equal shared workspace access; no owner/admin/member hierarchy.
- Agents have separate identities and revocable project-scoped credentials; they can create and modify ordinary authorized content.
- MCP is a core product capability, not an optional integration. The built-in AI assistant is optional.
- Private human DMs, human-only channels and vault/environment data are outside AI access, including retrieval and indirect access.
- Persistent human login, real-time updates and meaningful actor attribution are required.
- Core collaboration must not require paid AI APIs or mandatory paid managed services.
- Project export/import and long-term recovery are core features, not afterthoughts.
- Use a coherent visual identity and introduce complexity only when it improves the product.

### 1.4 Non-goals

ProBu is not intended initially to replace Git, host a complete IDE, run coding agents autonomously, deploy users' applications, become a general enterprise chat platform or reproduce every feature of Slack, Notion and Linear. Billing, enterprise RBAC, organization hierarchies, public project marketplaces, native mobile applications and large-scale distributed infrastructure are outside initial scope. Git repositories remain the source of truth for source code; ProBu organizes the surrounding project context.

## 2. Scope and release milestones

The following milestone breakdown is a proposed product-first sequencing of approved capabilities, not a removal of any approved feature. The implementation roadmap may combine or split work.

| Milestone | Required outcome |
|---|---|
| A — Visual foundation | Light design system, responsive shell and representative overview/tasks/chat interfaces using clearly labeled development fixtures. Not a functional release. |
| B — First usable collaboration slice | Real authentication, project membership, tasks, activity, live updates and an external coding agent connected through MCP. Dogfood ProBu while building ProBu. |
| C — Hackathon-ready core (MVP) | Functional overview, projects, chats, private DMs, human-only channels, resources, vault, tasks, collaborative documents, editable canvas, connected agents, keyword search, decisions, context links and portable export/import. Basic external agent canvas/doc operations included. |
| D — Project Intelligence | Optional built-in AI, configurable models, hybrid RAG with citations, AI canvas assistance, decision extraction and meaningful evaluation. Part of the approved product direction, but not a prerequisite for using the core. |
| E — Distribution and enhancements | Reliable cloud/self-host deployment, backup/restore validation, documentation and public release when ready. Advanced integrations and intelligence are incremental. |

The MVP must work without configuring a ProBu generation or embedding provider. Some agent clients may independently require a subscription or API access; ProBu does not supply those entitlements. Hosting provider choice remains pending student benefits and compatibility testing. No specific service quota or performance result is promised.

## 3. Information architecture and navigation

The signed-in experience centers on the current project. The project overview is the preferred default landing page, not chat. Proposed primary navigation: Overview, Chat, Tasks, Documents, Canvas, Resources, Vault and Intelligence. Connected Agents, activity, project settings and account settings must be discoverable; their exact placement is a design decision. Decisions and cross-resource links may appear inside overview/intelligence or as dedicated views depending on the approved page designs.

A project switcher allows users to select, create or import a project. Users should always know the active project, current account and whether a view is read-only. Switching projects clears or separates project-scoped caches, subscriptions and in-flight responses. Deep links to authorized resources should survive navigation and refresh; unauthorized links must not expose content.

## 4. Functional requirements by module

Requirement identifiers are stable references for feature plans and acceptance checks, not endpoint or database names. Core means required by the hackathon-ready MVP; Intelligence means approved post-core delivery. Suggested UI details are refined in design plans.

### 4.1 Accounts and authentication (Core)

| ID | Requirement |
|---|---|
| AUTH-01 | Humans can create an account, sign in, sign out and remain signed in across normal browser reloads and visits using secure persistent sessions. |
| AUTH-02 | Protected pages and every backend operation verify authentication and current authorization independently of client-side navigation guards. |
| AUTH-03 | Users can see and manage their own account identity; other members see only appropriate collaboration identity information. |
| AUTH-04 | Signing out or revoking a session invalidates applicable access; stale browser state must not continue exposing protected project data. |
| AUTH-05 | Account recovery, session duration, invitation authentication and account deletion behavior must be defined before the authentication feature is considered production-ready. |

Email/password is a proposed initial sign-in method; social login is optional. Exact session duration and recovery mechanism remain pending. No Clerk or external identity SaaS is required by the approved stack.

**Acceptance:** A signed-out visitor cannot access a protected resource directly, a signed-in member can refresh the workspace without repeated login, and an expired or revoked session cannot execute a mutation or retain an authorized subscription.

### 4.2 Projects and membership (Core)

| ID | Requirement |
|---|---|
| PROJ-01 | A human can create a project with basic identifying information and enter its overview. |
| PROJ-02 | A human can switch among projects they belong to and see appropriate empty states when no project exists. |
| PROJ-03 | Project members can invite collaborators through an approved invitation flow; joining requires authenticated acceptance. |
| PROJ-04 | All human members have equal access to shared project resources. Creator identity is attribution, not additional privileges. |
| PROJ-05 | Project settings support ordinary shared project metadata changes and display current membership. |
| PROJ-06 | Project creation and archive import are distinct entry options. Import does not silently join old identities or activate old agents. |
| PROJ-07 | Membership removal, leaving, invitation expiry, project deletion and last-member behavior must have explicit policies before enabling those operations. |

A project is the tenancy boundary. Do not assume nested organizations or roles. Destructive shared actions need a dedicated policy consistent with equal membership; no implicit creator-only administrator is introduced.

**Acceptance:** Two invited members can access the same shared tasks and docs, an unrelated account cannot access either project's resources by guessing IDs, and a switched project never shows the previous project's protected data.

### 4.3 Overview and activity (Core)

| ID | Requirement |
|---|---|
| OVER-01 | Overview shows project information and a useful summary of actual project state (Project Pulse), not invented metrics. |
| OVER-02 | Show relevant outstanding tasks, recent allowed conversations, team members, resources and quick links to documents/canvases. |
| OVER-03 | Meaningful changes identify the responsible human or agent and link to the affected resource when authorized. |
| OVER-04 | Users can navigate from overview summaries to their source resources and see current data after mutations or reconnection. |
| OVER-05 | Empty projects show actionable starting points; loading, errors and unavailable data are distinguishable. |

Private DM content and restricted metadata must not appear in shared overview/activity. Human-only channel activity is only available through human-authorized views; AI-facing activity excludes it. Vault values never appear in activity, even for humans. Advanced AI health scoring is deferred; basic counts and overdue/unassigned indicators are ordinary structured queries.

### 4.4 Tasks (Core)

| ID | Requirement |
|---|---|
| TASK-01 | Create, view, edit and remove ordinary project tasks subject to approved deletion behavior. |
| TASK-02 | Tasks support title, description, status, priority, assignee, due date and relevant context links. |
| TASK-03 | Kanban and task detail views support status changes, including drag-and-drop and an accessible alternative. |
| TASK-04 | Support filtering and practical navigation among tasks; comments and blocker/progress context remain attached to the task. |
| TASK-05 | Humans and authorized agents can create/update tasks; agent claims are atomic to avoid two agents successfully claiming one exclusive work item. |
| TASK-06 | Persist changes and attribute meaningful activity before notifying subscribed clients. |
| TASK-07 | Retries and concurrent updates must not create accidental duplicates or silently overwrite conflicting changes. |

Proposed initial statuses: To do, In progress and Done; additional statuses and dependency model are pending the tasks plan. Claiming and assignee semantics must distinguish human assignment from agent coordination. Do not imply that a task is complete just because an agent was recently connected.

**Acceptance:** A created task persists after refresh; two browser sessions receive an authorized update; simultaneous exclusive claims produce one winner; a foreign project actor cannot mutate the task.

### 4.5 Chat and communication (Core)

| ID | Requirement |
|---|---|
| CHAT-01 | Project members can create and participate in shared channels, send messages and view persisted conversation history. |
| CHAT-02 | Human-only channels allow human collaboration while excluding all AI access, including message content, attachments, metadata and indirect retrieval. |
| CHAT-03 | Private DMs are visible only to their human participants, not other project members or agents. |
| CHAT-04 | AI-enabled channels allow authorized agents to read and send messages under their own identifiable agent identities. |
| CHAT-05 | Support attachments, message search and conversation references; threads/replies and presence/typing are part of the intended collaboration experience. |
| CHAT-06 | New messages and meaningful edits propagate in real time to authorized subscribers; reconnect reconciles missed changes. |
| CHAT-07 | Editing/deleting messages, unread indicators and visibility changes must have consistent persistence and authorization behavior. |

The [approved Chat lifecycle](../../prompts/14-persistent-chat-and-realtime.md) seeds AI-enabled `#general` and human-only `#team-private`. Every current human member may create a channel and its visibility is fixed at creation. Visibility conversion, rename, deletion and participant administration for channels are deferred. A DM is unavailable while either participant is outside the project. Both participants regain access to the same history when both are current members again. Authors may delete their own message bodies and leave attributed timeline tombstones. The application keeps no restorable body revisions. Reads are private per user and the unread baseline begins at the current membership join. [One-level message threads](../../prompts/23-live-chat-threads.md) inherit their conversation's access and read state and remain distinct from inline quotes. Public receipts and retention for undeleted messages remain deferred. If a source becomes human-only, immediately deny subsequent AI access and remove derived search/index entries; previously disclosed content cannot be recalled from external agents. Do not assume a DM is accessible simply because both participants belong to the same project.

**Acceptance:** A human-only message can be read by authorized humans and can generate notifications for those humans. It is absent from MCP and every AI search, notification, metadata and attachment response. Plan 25 adds human notification controls with native previews disabled by default and generic native alerts for private conversations. A third human cannot read a private DM. A message sent by Codex visibly identifies Codex, not its linked human.

### 4.6 Documents (Core)

| ID | Requirement |
|---|---|
| DOC-01 | Create, name, browse, edit and link technical project documents. |
| DOC-02 | Support structured rich text, headings, lists, tables and technical code blocks as appropriate to the editor. |
| DOC-03 | Preserve native editable document content and stable references to its sections/resources. |
| DOC-04 | Multiple authorized humans can collaborate on documents and see synchronized changes. |
| DOC-05 | Connected agents can read and update eligible documents through validated operations integrated with collaborative state. |
| DOC-06 | Persist meaningful changes and attribution; handle stale updates and reconnect without silently overwriting newer content. |
| DOC-07 | Include documents in archives in an editable native format, with readable Markdown where supported. |

Plan 16 defines nested folders, the rich-text editor, collaborative state persistence and per-document visibility. It defers version history, agent document operations and archival integration. Future agent edits must use the same authoritative collaborative state and recheck document eligibility. See the [Collaborative Documents plan](../../prompts/16-collaborative-documents.md).

### 4.7 Canvas and architecture diagrams (Core; AI assistance in Intelligence)

| ID | Requirement |
|---|---|
| CAN-01 | Create, browse, open, edit and save native editable architecture canvases. |
| CAN-02 | Support components, labels, connections, annotations and links to related project resources. |
| CAN-03 | Preserve scene data and assets so a restored canvas remains editable, not only a flattened screenshot. |
| CAN-04 | Authorized external agents can create and modify ordinary canvas content through validated scene operations. |
| CAN-05 | Saved human/agent changes are reflected in authorized views; handle concurrent updates without blind overwrites. |
| CAN-06 | Optional built-in AI can generate or modify editable diagrams from natural-language requests and authorized context. |
| CAN-07 | Users retain manual editing control and can inspect the resulting changes. |

The accepted React Flow POC and its native structured scene define the Canvas editor; Excalidraw Studio is the approved AI reference. Basic scene persistence and agent editing precede advanced AI assistance. Simultaneous multi-cursor canvas collaboration, advanced auto-layout and richer infrastructure iconography are deferred/pending detailed design. No arbitrary code execution is required for diagram edits.

**Acceptance:** An agent adds a validated component and connection; the human opens the changed editable scene; export/import preserves the relationship and assets.

### 4.8 Resources and attachments (Core)

| ID | Requirement |
|---|---|
| RES-01 | Users can attach supported files and register external resource links within a project. |
| RES-02 | Resources display useful metadata and can be linked from tasks, messages, documents and canvases. |
| RES-03 | Upload/download authorization follows the source resource's access rules, including restricted channels and private DMs. |
| RES-04 | Private binary objects are not publicly accessible by default; file names, sizes, types and quotas are validated. |
| RES-05 | Authorized uploaded files are included as actual binary content in project archives; external links are preserved as links. |
| RES-06 | AI may read or index only supported, explicitly eligible ordinary resources; ENV files and secrets are excluded. |

Initial file types and size limits are pending storage planning. External URLs do not imply content mirroring, unrestricted URL fetching or guaranteed future availability. Cloud and local storage should present equivalent product behavior.

### 4.9 Vault / environment registry (Core)

| ID | Requirement |
|---|---|
| VAULT-01 | Human project members can maintain shared project secret entries, including environment variables. |
| VAULT-02 | Secret values are encrypted at rest, masked by default and revealed/copied only through explicit authorized human actions. |
| VAULT-03 | Support secret creation, update and appropriate version history; retention and deletion policies are pending. |
| VAULT-04 | No AI actor can read, search, embed, summarize, export or infer restricted vault contents through ProBu tools or ordinary activity payloads. |
| VAULT-05 | Human-controlled ENV import/export may be provided with explicit warnings and safe handling; never send values to an LLM. |
| VAULT-06 | Optional vault inclusion in a project archive requires separate explicit human selection and portable encryption. Default export omits vault contents. |

The vault is separate from chat and ordinary files. AI provider keys and agent credentials are operational credentials, not content that agents can retrieve. Encryption at rest does not imply end-to-end encryption or protection from a compromised host. Do not log plaintext, send it in generic real-time events or copy it into project documents. Human users remain responsible for secrets they paste outside the vault.

**Acceptance:** A human can save and deliberately reveal an authorized entry, a database inspection does not show plaintext values, and direct or indirect agent requests cannot return the value. A normal archive does not contain it.

### 4.10 Connected agents and MCP (Core)

| ID | Requirement |
|---|---|
| AGENT-01 | Human project members can configure a distinct connected-agent identity and obtain connection instructions for compatible MCP clients. |
| AGENT-02 | Each credential is independently revocable and project-scoped; it is never a human session or a shared global credential. |
| AGENT-03 | Show connected agent identity, associated human where appropriate, and observed activity; do not claim offline agents are running. |
| AGENT-04 | Provide meaningful typed operations for reading project context, tasks, allowed messages, documents, canvases, resources, decisions and permitted activity. |
| AGENT-05 | Agents can create and modify ordinary authorized project content, claim tasks, report blockers/progress and communicate in allowed channels. |
| AGENT-06 | Ordinary MCP functionality and keyword search work without a configured ProBu LLM or embeddings key. |
| AGENT-07 | Human/agent changes are attributed and reflected in the web interface after persistence. |
| AGENT-08 | Revocation and loss of authorization stop subsequent requests; private resources cannot be accessed via indirect tool paths. |

Illustrative tool families: project context, task list/create/claim/update, progress/blockers, channel list/read/send, document read/update, canvas read/edit, resource lookup, decision recording, project search and permitted activity. Exact names and schemas are not frozen. Never expose arbitrary SQL, unrestricted server code execution or raw storage access. Proposed additional safety boundaries: no agent membership/credential management, whole-project deletion or unrestricted human exports. These restrictions must be confirmed in the detailed authorization plan, not replaced with prompt-only guidance.

Plan 19 supplies the 22 core tools for project context, Tasks and claims, shared Chat, Documents, Canvas and keyword search. Reader credentials can read eligible content. Contributors can also perform the approved writes and cannot assign humans. Any current human member can disable, revoke or downgrade an agent. Only its registrar can issue or rotate credentials, re-enable it or elevate its permissions. Departure revokes the registrar’s agents and clears their claims while preserving attribution.

Connection UX should make it clear how to connect Codex, Claude Code and compatible clients without leaking credentials into shared docs or logs. Actual transport/auth compatibility must be tested; OAuth may be needed by specific clients.

**Acceptance:** A real compatible client can connect, create a task and read it back without ProBu AI configuration; a second human sees the update and its agent attribution; a revoked credential is refused.

### 4.11 Search, links and decisions (Core; semantic features in Intelligence)

| ID | Requirement |
|---|---|
| SEARCH-01 | Search eligible project messages, tasks, documents, resources, decisions and canvas context using keyword/exact matching. |
| SEARCH-02 | Results link to existing authorized resources and do not leak restricted snippets, counts or identifiers. |
| SEARCH-03 | Support cross-resource context links, such as a task linked to a design document, message or architecture canvas. |
| SEARCH-04 | Humans and authorized agents can record technical decisions with rationale, alternatives and source references. |
| SEARCH-05 | Distinguish proposed/accepted decisions and historical rationale from current project state. |
| SEARCH-06 | Semantic and hybrid search enhance eligible retrieval when configured; core keyword search remains available independently. |

Human search may include human-only content and a participant's own DMs if supported by that surface; it must use human-specific authorization and must not feed those results into AI. Vault values are never general-search content. Exact search UI organization is pending.

## 5. AI and Project Intelligence

### 5.1 Optional built-in assistant (Intelligence)

| ID | Requirement |
|---|---|
| AI-01 | Offer an optional project-aware assistant with configurable model providers and BYOK; users can continue using core workspace without configuring it. |
| AI-02 | Answer project questions using authorized evidence, with clickable validated citations and clear insufficient-information responses. |
| AI-03 | Use structured database operations for exact current facts (counts, assignees, statuses), and contextual retrieval for reasoning and historical questions. |
| AI-04 | Allow bounded tool execution for ordinary authorized changes, validate outputs and report only verified results. |
| AI-05 | Execute as a restricted AI actor even when a human initiates the request. Never inherit that human's private privileges. |
| AI-06 | Explain external provider data handling before enabling eligible content transmission; support optional local models where practical. |
| AI-07 | Clearly report configuration failures, provider limits, incomplete responses and unavailable sources; no fabricated success. |

Examples: “Why did we choose PostgreSQL?”, “What is blocking authentication?”, “What changed yesterday?”, “Which decisions are unresolved?”, “Add a deployment task,” or “Update the architecture diagram to show the cache.”

### 5.2 RAG and evidence (Intelligence)

| ID | Requirement |
|---|---|
| RAG-01 | Index only AI-eligible sources; preserve source identity, version and location. |
| RAG-02 | Retrieve relevant context using exact, keyword and semantic search with hybrid rank fusion. |
| RAG-03 | Incrementally index eligible changes, remove stale/deleted/restricted content and revalidate authorization before returning evidence. |
| RAG-04 | Return evidence directly to MCP clients; built-in answers use validated citations rather than generated URLs. |
| RAG-05 | Distinguish current facts from historical decisions and admit uncertainty when evidence is insufficient. |
| RAG-06 | Maintain a representative evaluation dataset and measure retrieval quality, answer faithfulness, citation accuracy, abstention, latency and tool correctness. |

Eligible sources: ordinary shared documents, tasks/comments, allowed chat, canvas elements/relationships, decisions, resources and permitted activity. Unsupported file formats may remain downloadable without being indexed. Never index private DMs, human-only channels, vault/ENV data, credentials or restricted attachments. Source eligibility is enforced before extraction and model calls, not only at final answer generation.

### 5.3 Decision extraction and onboarding

The assistant can propose structured decisions from eligible conversations/documents, include evidence and rationale, and let a human accept or dismiss them. External agents may record decisions through MCP. Fully automatic background extraction is optional and deferred until quality and cost are understood.

Advanced onboarding summaries, project health reasoning, unresolved-decision detection and richer recommendations are later enhancements. Basic project status and ordinary decision records are core. Do not label a guessed conclusion as a confirmed decision.

### 5.4 Agent coordination and limits

Agents coordinate asynchronously through shared tasks, blockers, documents and AI-enabled channels. An agent may check outstanding work, claim a task, implement code using its own tools, report progress and update ProBu. A second agent may read that state and act during its own session. ProBu does not launch, wake or remotely control an offline coding agent merely because MCP is connected. Automatic orchestration, agent runtimes and scheduling are deferred.

Routine ordinary modifications are allowed; bounded tools, validation, conflict handling and safeguards for destructive operations apply. Prompt instructions do not replace access control. External agents may have access to local files or other tools beyond ProBu's control; ProBu only guarantees enforcement within its own service boundary, subject to implementation and testing.

## 6. Permissions and privacy

This matrix describes the intended product access policy, independent of transport. “Member” always means a currently authorized member of the relevant project. No human role hierarchy is introduced.

| Resource/action | Human member | Human nonparticipant in DM | Authorized external agent / built-in AI |
|---|---|---|---|
| Ordinary shared project content | Read/create/modify | Same for shared resources | Read/create/modify within scope |
| AI-enabled channels | Read/write | Same for shared channels | Read/write |
| Human-only channels | Read/write | Same if channel access allowed | Denied |
| Private human DMs | Participants only | Denied | Denied, including when acting for participant |
| Restricted attachments/metadata | Follow parent authorization | Denied for nonparticipant DM | Denied |
| Vault and ENV values | Explicit authorized human access | Same for shared project vault | Denied |
| General activity | Authorized events only; never secret values | No private DM activity | Eligible events only |
| Ordinary project search | Authorized human results | No nonparticipant DM results | AI-eligible results only |
| Manage agent credentials/membership | Human flow; detailed rules pending | Same member policy | Proposed deny |
| Whole-project deletion | Human confirmation policy pending | Same member policy | Proposed deny |
| Full authorized project archive | Human flow; scope below | Never includes private DMs | No unrestricted human export |

Nonmembers cannot access project resources. Credentials, provider keys and authentication secrets are never model-visible. Authorization must apply to API calls, MCP tools, file downloads, real-time rooms/events, search, indexing, citations, notifications, caches, logs, activity and export/import. Revocation must not wait for an eventual indexing job. Do not leak existence of private resources through errors or counts.

The shared service layer enforces these policies; UI visibility and prompts are not security boundaries. Private DMs and human-only channels are AI-excluded, not a promise of end-to-end encryption. A host operator with infrastructure access is a separate threat consideration.

## 7. Project export, import and preservation (Core)

### 7.1 User outcomes

A human can export an authorized project into one `.probu` file, keep it independently of the original server and later open it on a compatible ProBu installation. They can choose a read-only historical view or restore an editable project. Original source code repositories or externally hosted files are not automatically copied unless explicitly supported in a later integration.

| ID | Requirement |
|---|---|
| ARC-01 | Provide project export with clear scope, progress and failure feedback; preserve original online project unless explicitly deleted through a separate flow. |
| ARC-02 | Archive contains versioned manifest, integrity checks, structured project records and actual included attachments. |
| ARC-03 | Preserve shared chats, tasks/comments, documents, editable canvases/assets, resources, decisions, links, eligible activity and historical attribution. |
| ARC-04 | Include human-only channels only in authorized human exports and preserve their visibility on import. Private DMs are excluded from project-wide exports. |
| ARC-05 | Omit vault values by default; optional explicitly requested vault export uses a separately encrypted portable scheme. Never include passwords, sessions, agent tokens or AI provider keys. |
| ARC-06 | Validate archive format/version, integrity, file sizes, paths, references and content before publishing restored resources; failures must not leave an apparently successful partial project. |
| ARC-07 | Read-only archive view prevents mutations; editable restore creates a project with valid remapped references and new access grants. |
| ARC-08 | Historical authors and agents retain attribution but do not automatically receive live membership or usable credentials. |
| ARC-09 | Rebuild derived AI indexes if configured and eligible; do not require original model provider or original server to read core project content. |
| ARC-10 | Preserve readable standard representations where practical alongside native editable content to improve long-term recovery. |

The archive format has its own version independent of application release tags. A ZIP container with structured JSON/JSONL, native Tiptap and ProBu scene data, attachments and readable Markdown/previews is the approved direction; exact manifest/schema, snapshot consistency, password-based encryption, compatibility policy and resource limits require the archive plan. Old versions must be handled explicitly; no guarantee of indefinite compatibility without maintenance.

Project archives are not full instance backups. Instance recovery additionally requires database, stored files and protected configuration/encryption keys. Participant-only DM export is deferred. An exported human archive containing human-only content must not be passed to an external AI agent.

**Acceptance:** Export a populated fictional project, import into an isolated clean instance, compare expected records, editable scenes/docs, references, attribution and file checksums. Verify excluded DMs/credentials are absent, vault default is omitted, restrictions survive restore, and invalid archives fail safely.

## 8. Main user journeys

### 8.1 Start a hackathon project

1. Create an account/sign in; select Create project.
2. Enter project information and open the overview.
3. Invite teammates, who authenticate and accept membership.
4. Add a task, create an AI-enabled channel, write a technical document and sketch architecture.
5. Add required files/resources and separately store secrets in the human-only vault.
6. Connect a coding agent using a new scoped credential.
7. Watch ordinary agent updates appear in the relevant module and activity view.

Success: the team can coordinate through one project without a ProBu AI provider key.

### 8.2 Human and agent work together

1. A human creates an implementation task with a linked document.
2. An active external agent reads the task and permitted context, claims it and reports a blocker or progress.
3. A teammate/other agent sees the shared state and updates the needed contract or document.
4. The original agent checks the updated context, performs its external work and updates the task.
5. Both human sessions see committed changes and actor attribution.

Success: the workspace is a coordination layer, not a claim that ProBu independently executes the code.

### 8.3 Keep sensitive communication private

1. A human starts a private DM or selects a human-only channel.
2. Authorized participants communicate; attachments inherit the restriction.
3. A connected agent searches for matching terms and receives no restricted evidence.
4. Humans separately store environment values in the vault and explicitly reveal only as needed.

Success: restrictions are enforced even when the AI is asked by a human participant or guesses a resource identifier.

### 8.4 Understand a project using Intelligence

1. A human configures an optional eligible model provider after reviewing data handling.
2. They ask why an architectural choice was made.
3. ProBu retrieves permitted decisions, documents and chat evidence, assembles a grounded answer and displays validated links.
4. The human follows a link, checks the source and optionally accepts a proposed decision.

Success: citations support the answer, missing evidence is acknowledged, and no restricted content is sent to the model.

### 8.5 Revisit an old project

1. A human exports the project and stores the `.probu` file independently.
2. Later, choose Import project on a compatible instance.
3. Validate the archive and select read-only viewing or editable restoration.
4. Browse historical context, open diagrams/documents and download included resources.
5. If restoring, invite current teammates and create new agent credentials.

Success: original server access is not necessary and historical identities do not grant new access automatically.

## 9. Experience and design requirements

Use the existing ProBu light design references and Looseleaf-inspired visual language. The technology specification and approved design boards govern tokens and components. Aim for cream paper surfaces, ink typography, mint/teal surroundings, restrained notebook/sticky-note details, orange/red primary actions, yellow active accents and purple AI accents. Avoid excessive generic boxes, decorative clutter and glass/glow styling. Light theme first; semantic tokens must allow later dark-theme work.

The overview, chat, tasks/task detail, documents (expanded/collapsed), canvas, vault and intelligence references are the initial page design basis. A development-only component gallery validates typography, icons, buttons, fields, panels and interaction states before widespread reuse. Reference screenshots may evolve; do not invent exact colors/fonts when the design plan has not resolved them.

Requirements across modules:

- Responsive desktop and phone layouts, with 1440px and 390px as practical verification baselines. Mobile editing of dense diagrams may use a simplified layout; exact interactions need design review.
- Keyboard navigation, visible focus, accessible labels and contrast, reduced-motion preferences and alternatives to drag-only actions.
- Distinguish human versus agent authors, AI-enabled versus human-only channels, private conversations and read-only archives without relying only on color.
- Provide sensible loading, empty, error, offline/reconnecting and permission-denied states.
- Avoid deceptive mock data in production; development fixtures must be isolated and clearly identified.
- Confirm destructive operations and distinguish saved state from pending or failed changes.
- Keep navigation coherent and avoid making the user configure every integration before accessing core features.

## 10. Non-functional requirements

| ID | Requirement |
|---|---|
| NFR-01 | Security: server-side project/actor authorization, secure sessions, revocable credentials, validated boundaries and private file storage. |
| NFR-02 | Reliability: persisted source of truth, post-commit real-time events, reconnect reconciliation, safe retries and conflict-aware operations. |
| NFR-03 | Privacy: exclude restricted data throughout AI, search, indexing, observability, subscriptions and archive paths. |
| NFR-04 | Cost: target ₹0 monthly hosting for personal use; no mandatory paid infrastructure or AI provider. Optional external usage can incur charges and requires explicit configuration. |
| NFR-05 | Portability: cloud-first deployment with independent laptop/self-host support and versioned project archives. |
| NFR-06 | Maintainability: use the approved modular monorepo and shared application services; add dependencies only when needed. |
| NFR-07 | Usability: clear project navigation, accessible interaction and consistent visual components. |
| NFR-08 | Performance: keep ordinary small-team interactions responsive; measure actual memory, latency, concurrency and storage before setting numerical targets. |
| NFR-09 | Recoverability: document and verify backup/restore; protect encryption keys separately. |
| NFR-10 | Observability: useful sanitized errors and meaningful activity, without logging secret values or unrestricted AI prompts. |

Do not treat free hosting as an uptime guarantee. Cold starts, provider billing limits, cross-origin authentication, WebSocket connectivity, background jobs and resource constraints must be tested before choosing deployment. No paid VPS or purchased domain is planned. Final cloud host remains pending GitHub Student Developer Pack approval.

## 11. Product-first verification and acceptance

Testing is incremental and risk-based, not a separate large project. For each feature, implement the approved scope, run relevant existing checks, inspect actual behavior and fix important failures before moving on. Initial UI work uses browser screenshots and manual interaction; do not require a comprehensive component test suite or coverage percentage. Introduce focused automated tests when real business logic and security boundaries exist.

| Feature area | Minimum acceptance evidence |
|---|---|
| Foundation and UI | Web/API start, lint/typecheck/build as applicable, design comparison, navigation and meaningful visible states. |
| Authentication/projects | Real login/session checks, membership and cross-project access denial. |
| Tasks/chat | Persisted CRUD, two-client update, restricted channel/DM isolation and concurrent task claim behavior. |
| Agents/MCP | Real tool invocation, scope and revocation denial, attribution, safe retries and no required ProBu AI key. |
| Files/vault | Authorized download, denied restricted access, encrypted stored secrets and absence from AI outputs/logs. |
| Docs/canvas | Editable saved content, appropriate collaboration behavior, agent changes without unauthorized overwrites. |
| Archives | Export/restore into an isolated clean instance, reference/file integrity, privacy exclusions and malformed input rejection. |
| Intelligence | Grounded citation checks, unanswerable cases, deterministic privacy checks and a representative retrieval/agent evaluation. |
| Deployment | Actual chosen host smoke test, authentication, sockets/MCP, backups and recovery; no claim of performance until measured. |

Use real isolated PostgreSQL for persistence tests, not production data. Core automated tests do not require paid models. No fixed test count or coverage threshold is an MVP gate. Introduce advanced CI, Testcontainers, extensive E2E automation, release versioning and security tooling according to the revised technology specification; do not defer critical authorization tests until release.

### 11.1 MVP exit criteria

The MVP is ready for intended small-team use when a fictional or test hackathon project can complete the core journeys end to end: two humans join and collaborate, an external agent uses MCP to update permitted resources, real-time changes and attribution work, restricted data remains inaccessible to AI and unauthorized humans, documents/canvases are editable, secrets are handled securely and an authorized project can be exported and reopened. Core functionality operates without a built-in AI key. Any deployment limitations are documented rather than hidden.

The optional Intelligence milestone is accepted separately: representative questions have traceable evidence, retrieval is measured, unsupported answers abstain, tools report verified outcomes and deterministic privacy tests pass. No fabricated benchmark scores or adoption statistics.

## 12. Future capabilities and exclusions

| Capability | Status / condition |
|---|---|
| GitHub integration (repos, commits, PRs, issues and selective repository indexing) | Planned later; core does not depend on it. |
| Google Drive, Discord/Slack, Infisical | Planned integrations after access and data-flow review. |
| Richer AI onboarding and project health | Deferred until foundational search and evidence work. |
| Continuous automatic decision extraction | Optional later; evaluate false positives and cost. |
| Advanced reranking, OCR, multimodal indexing | Deferred until evaluation justifies complexity. |
| Agent wake-up, autonomous execution and persistent orchestration | Deferred; separate runtime/security design. |
| Advanced canvas auto-layout and multi-cursor editing | Deferred/pending implementation investigation. |
| Dark theme | Deferred until light design system is established. |
| Participant-only personal DM export | Deferred; separate privacy design. |
| Native mobile apps, enterprise roles, billing | Outside initial scope; no committed roadmap. |
| Public release and distribution automation | Later when a usable product exists. |

## 13. Open decisions for dedicated feature planning

These must not be silently resolved by a coding agent when they materially affect behavior, privacy or data shape. Proposed defaults in this document are starting points, not implementation authorization.

| Topic | Open question |
|---|---|
| Accounts | Sign-in/recovery methods, exact session lifespan, account deletion and identity retention. |
| Membership | Invite mechanism/expiry, removal and leaving, last member, destructive shared project actions under equal membership. |
| Agents | Who may create/revoke other agents' credentials, exact token rotation/expiry, OAuth compatibility and permitted destructive operations. |
| Chat | Default visibility, transition policy, threads, edits/deletion, read state and retention. |
| Tasks | Statuses, dependencies, exclusive claims versus assignees and conflict UX. |
| Docs/canvas | Collaborative persistence, version history, scene conflict behavior and AI editing UX. |
| Vault | Entry/version retention, key rotation, portable encryption and human ENV import/export details. |
| Files | Supported formats, limits, storage quotas, retention and scanning policy. |
| Search | Human-only search boundaries, indexing support, relevance tuning and source version handling. |
| Archives | Manifest/schema, snapshot consistency, ID remapping, read-only storage model and compatibility support window. |
| AI | Provider consent/configuration scope, exact models, quotas, tool budgets, approval thresholds and evaluation targets. |
| Hosting | Final providers after student benefits; actual cost, resource limits, cookies, sockets, MCP and backup feasibility. |
| Design | Final token values, mobile layouts, precise page/module placement and dark theme timing. |

## 14. Document governance and next step

This specification defines product behavior and scope; the companion technology specification defines architectural and technology choices. Detailed database schemas, endpoint/tool contracts, design tokens, implementation steps and exact dependency versions are separate approved plans. Do not generate speculative application code from unresolved questions.

Use numbered feature plans for substantial work, with goal, scope, decisions, risks, relevant verification and results. Keep AGENTS.md concise and current; record lasting decisions there or link to the authoritative document. Small changes need lightweight checks rather than a full planning ceremony. When requirements change, update affected specifications explicitly rather than accumulating conflicting instructions.

Next deliverable: implementation roadmap, followed by initial repository instructions and minimal repository setup. This document does not authorize implementation, infrastructure provisioning or paid service activation.
