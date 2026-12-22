# The saved copy and what the page says now

A saved page keeps the text that was read: highlights, passages and the reading place belong to it. When the page changes, the new text waits beside it until somebody decides.

## When it is compared

- A page watch (`kind: page`) that finds a change compares the saved copy of that address, read again by the same extractor that made it.
- **Look now** in the reader, `POST /api/links/:id/look`, or `page_changes` with `look: true`.

A change that was declined with **Keep mine** is not shown again; a later, different one is.

## What it shows

Paragraph by paragraph: `same`, `add`, `del`, or `edit` with its words (`parts: [["same"|"del"|"add", text]]`). With them, the highlights that are no longer in the page, and everything made with it: the Hub's lineage of the page and of the collections it is in, each result with whether it was made from the old copy (`outdated`), whether somebody edited it afterwards (`edited`) and whether it can be made again (`can_redo`).

## Routes

| Route | What it does |
| --- | --- |
| `GET /api/pages/changed` | Saved pages that say something else now, with their first change and how many highlights would be lost |
| `GET /api/links/:id/page` | The state of one: its watch, the text waiting and the past copies |
| `POST /api/links/:id/look` | Reads the page again and returns the changes |
| `GET /api/links/:id/changes?version=` | The changes against the waiting text, or from a past copy to the present one |
| `POST /api/links/:id/page` | `{ "action": "update" \| "keep" \| "restore", "version_id": "", "redo": false }` |
| `GET /api/links/:id/made` | What was made with it; `hub: "down"` when the Hub does not answer |
| `POST /api/links/:id/redo` | `{ "uri": "hoard://…" }` makes one of those results again from the present copy |

`update` with `redo: true` makes again everything that can be, except what somebody edited afterwards, which comes back in `left`. The last 12 copies of each page are kept. Highlights are never deleted: those whose words are gone stay in the margin without a mark in the text.

On the family bus: `links.page.changed` when a different text starts waiting and `links.page.updated` when the saved copy changes.

Tools: `page_changes` (one page, or all that changed) and `page_update`.
