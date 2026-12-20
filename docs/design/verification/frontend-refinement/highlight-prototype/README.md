# Plan 20 · Highlighter compatibility prototype (approval gate)

**Status: prototype only. Nothing here is enabled in the application.** The tracked
schema, contracts, toolbar and database are unchanged. The highlight control stays
absent until the user approves the schema-version transition below.

## What was prototyped

A disposable copy of `packages/document-schema` (kept in `/tmp`, outside the repository)
gained one custom mark. It needs **no new dependency** (Tiptap's `extension-highlight`
is not used):

- `highlight`: attribute-free (one fixed yellow, themed by CSS), renders `<mark>`,
  keyboard shortcut `Mod-Shift-H`, commands `toggleHighlight` / `unsetHighlight`.
- Markdown for MCP: `==text==`, via an inline tokenizer, parser and renderer in the
  same shape as Tiptap's own underline extension.

Files in this folder:

| File                                    | Purpose                                                                           |
| --------------------------------------- | --------------------------------------------------------------------------------- |
| `highlight.patch`                       | Adds `packages/document-schema/src/highlight.ts` and registers it. Applies with `git apply -p1`. |
| `highlight-web.patch`                   | Toolbar entry, `toggleHighlight` action, active state and `mark` styling. Needs the schema patch first. |
| `compatibility-prototype.ts.txt`          | The script that produced the results below (run with `tsx` from a scratch directory). |

Both patches pass `git apply --check` against the current tree.

## Results

| Check                                                    | Result |
| -------------------------------------------------------- | ------ |
| Markdown `==x==` parses to a `highlight` mark; nested in bold works | Pass (2 marks found) |
| Markdown serialise is stable (`parse(serialise(x))` unchanged)       | Pass |
| Literal `==`, `a == b`, `1 === 2` and `` `==code==` `` stay literal  | Pass |
| ProseMirror → Yjs → ProseMirror round trip equals source             | Pass; Yjs delta stores `{"highlight":{}}` (no attributes) |
| Existing server projection (`extractDocument`, unchanged) on a snapshot containing the mark | Pass: search text is plain, marker free |
| Toggle semantics (ProseMirror `toggleMark`)              | Unmarked range: applies. Range with any marked text: removes from the whole range. Toggling twice restores. Mark has no attributes. |
| **Old (v1) schema reading a document that contains the mark** | **Breaks silently.** `yXmlFragmentToProseMirrorRootNode` drops text carrying the unknown mark: the v1 `read_document` returned an **empty** paragraph for a block that held highlighted text. A v1 `edit_document` `replace_blocks`/`delete_blocks` on that block would therefore operate on content it cannot see. |

Note: `marked` keeps tokenizers in shared global state, so loading both schemas in one
process (as the prototype does) makes the old parser swallow `==` markers. In
production a process loads one schema, so this does not apply; the isolated old parser
correctly keeps `a ==b== c` literal.

## What the transition needs (requires approval)

The schema version is `documentSchemaVersion = 1` in `packages/contracts/src/documents.ts`.
The collaboration server rejects connections whose `sv` or row `schema_version` differs
(`apps/api/src/collab/server.ts`), and the editor shows "Reload to keep editing".

1. Back up the database and record row counts per `schema_version`.
2. Deploy browser, API and MCP together with the schema patch and
   `documentSchemaVersion = 2`. A v1 browser tab is refused and told to reload.
3. Drain: stop accepting collaboration connections, wait for pending snapshot writes to
   flush (`COLLAB_SHUTDOWN_GRACE_MS`), confirm no open sessions.
4. In one transaction: `UPDATE document_states SET schema_version = 2 WHERE schema_version = 1`.
   **No Yjs bytes are rewritten.** A mark is additive, so every v1 snapshot is a valid v2
   snapshot. Verify counts afterwards and re-run `pnpm test:documents`, `test:collab`
   and `test:agents` on a restored copy first (rehearsal).
5. Re-enable collaboration. If any check fails, keep v1 behaviour (do not ship the patch).

**Rollback caveat.** After users start highlighting, returning to v1 code means v1
agents cannot see highlighted text (the silent drop above). Rolling back therefore needs
the same drain, plus either stripping the mark or accepting that limitation.

## Approval question

Approve the schema-version transition (v1 → v2, no byte migration, drain and backup as
above) so the highlight mark, the `==text==` MCP syntax and the toolbar control can be
enabled in one release? Until then the editor keeps its current v1 behaviour.
