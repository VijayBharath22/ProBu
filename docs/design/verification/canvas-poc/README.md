# Accepted Canvas POC

Open `/dev/canvas-poc` in development. Use the complex architecture and URL shortener screenshots in this directory for visual comparison. The following interaction cases come from the original browser runs. Select the corresponding fixture before each group.

## URL shortener, drawing and layout

- click selects a node.
- contextual toolbar appears for a box.
- shift+click adds to selection.
- multi-select toolbar offers Tidy up.
- Esc deselects.
- drag moves a node.
- one drag = one history entry.
- Ctrl+Z undoes the drag.
- Ctrl+Shift+Z redoes it.
- / opens the picker.
- search 'redis' ranks Redis first.
- arrow keys move the highlight.
- Tab switches to icon-only.
- Tab switches back to box.
- Enter inserts and selects, closing the picker.
- inserted box has Redis icon + Cache role.
- second Enter starts label editing.
- shortcuts do not fire while editing a label.
- label commits on Enter (typing replaced the selected text).
- shortcuts do not fire while typing in the picker.
- Esc closes the picker.
- A selects the arrow tool.
- live connector preview renders while dragging.
- target node shows snap highlight.
- releasing creates a connector.
- tool returns to select after connecting.
- new connector is selected.
- connector toolbar appears.
- connector toolbar changes line style.
- connector toolbar changes route.
- marquee selects multiple elements.
- Ctrl+G groups the selection.
- group parents both children.
- Ctrl+Shift+G ungroups and removes the empty group.
- Ctrl+D duplicates.
- Delete removes the selection.
- P selects pen.
- pen draws a stroke element.
- E selects eraser.
- eraser removes the stroke.
- erasing is one undo step.
- R selects rectangle.
- drag-creates a rectangle and starts editing.
- created shape has the typed label.
- S + click creates a sticky and edits it.
- scroll pans the canvas.
- Ctrl+scroll zooms.
- Shift+1 fits all.
- Space+drag pans.
- Shift+0 resets to 100%.
- Alt+Z enters zen mode and hides the chrome.
- Alt+Z again restores the chrome.
- ? opens the shortcuts modal.
- Tidy up (ELK) repositions nodes.
- stale agent batch is rejected with REVISION_CONFLICT.
- agent batch is rejected with CANVAS_BUSY during a human lease.

## Database, groups and editing

- table renders its columns.
- arrow from a column to a column creates a connector.
- connector stores per-column ports.
- table-to-table connector gets default cardinalities.
- cardinality is editable from the connector toolbar.
- double-clicking a column name edits it.
- column rename commits through applyOps.
- + column adds a column and grows the table.
- clicking a connector selects it.
- arrow key nudges one grid dot (16).
- Shift+arrow nudges 1 px.
- Ctrl+Shift+L locks.
- a locked node cannot be dragged.
- Ctrl+Shift+L unlocks.
- Ctrl+Shift+[ sends to back.
- Ctrl+Shift+] brings to front.
- Ctrl+C / Ctrl+V pastes a copy.
- Ctrl+X cuts.
- dropping a node on a group parents it.
- dragging it out un-parents it.
- resize handle widens a node.
- font switch changes the canvas font.
- canvas theme switches independently of the app theme.
- Ink renderer draws without errors.
- Save then Restore round-trips the scene.

## Production-build baseline

The six records in `perf-prod.jsonl` cover the Lite renderer on load150, load300 and load600 at normal and 4× CPU throttling. Compare actual node and edge counts, render time and frame timing for single and multi-selection drag under the same conditions. Large selections are an accepted MVP limitation. Hand over nodes and temporary Space panning remain follow-up cases if revisited.
