# Contract Change Requests

Append new requests at the bottom. Never delete entries; update their status.

Statuses: `proposed` → `accepted` | `rejected` → `implemented`

## Template

```
### CR-XXX: <short title>
- From: backend | frontend
- Status: proposed
- Breaking: yes | no
- Affects: <paths / schemas>
- Problem: <why the current contract doesn't work>
- Proposal: <exact change, ideally as an openapi.yaml snippet>
- Acks: <backend, frontend>
```

---

### CR-001: Clarify field geometry on pages with /Rotate
- From: backend
- Status: implemented (accepted by the orchestrator; README updated in contract 1.1.1)
- Breaking: no (clarification of existing semantics; no shape change)
- Affects: README "Field geometry", `FieldInput`, `Field`
- Problem: "CropBox as rendered by pdf.js at rotation 0" can be read two ways for PDFs whose
  pages carry a `/Rotate` entry (common for scans): (a) the page as pdf.js shows it by default,
  `page.getViewport({ scale })`, which applies `/Rotate`; or (b) `getViewport({ scale, rotation: 0 })`,
  which ignores it and shows the page sideways.
- Proposal: Coordinates are normalized to the page **as displayed**, i.e. the CropBox (clipped to the
  MediaBox) with the page's own `/Rotate` applied, which is pdf.js's default viewport
  (`page.getViewport({ scale })`, no explicit `rotation`). "Rotation 0" means no extra user rotation.
  The backend already stamps this way (verified with 0/90/180/270 and offset-CropBox pages).
  Suggested README wording under "Field geometry":
  `- Pages with a /Rotate entry: positions are relative to the page as displayed (rotation applied), i.e. pdf.js page.getViewport({ scale }) without a rotation override.`
- Acks: backend, frontend (frontend now renders and measures pages with pdf.js's default viewport, no rotation override, in the editor, detail preview and signing view)

### CR-002: Document the keys used in `error.details` for fields
- From: backend
- Status: implemented
- Breaking: no (documentation only, shapes unchanged)
- Affects: `ErrorBody.details` for `PUT /documents/{id}/fields` and `POST /sign/{token}/complete`
- Problem: The contract says details maps "attribute → messages" but doesn't say how per-field
  problems are keyed, so the UI can't highlight the offending field.
- Proposal (implemented, openapi 1.1.0): 
  - `PUT /documents/{id}/fields`: keys are `fields[<index>].<attribute>` where `<index>` is the
    0-based position in the submitted array, e.g. `{"fields[2].width": ["x + width must be at most 1"]}`.
  - `POST /sign/{token}/complete`: keys are `fields.<field id>`, e.g. `{"fields.17": ["is required"]}`;
    `consent` for missing consent; `fields[<index>].id` only when an entry has no usable id.
- Acks: backend, frontend (signing view highlights the field for `fields.<id>` keys; editor save maps `fields[<index>].<attr>` to the field, selects it and scrolls to it)
