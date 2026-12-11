# AI PDF import: how it works and how to change it

Status: built for the Purchase Bill (vLQMS, 2026-12-02 onward). This note is the plan to read before touching the feature,
and the template for adding the same kind of import to another screen or another project.

## 1. What it does

The user picks a supplier's bill (PDF). An AI model reads it, the app matches each line to an item, and the Purchase Bill
screen is filled in for the user to check. **Nothing is saved by the import.** The user changes what is wrong and presses
the normal Save, which moves stock as before.

```
Browser (Purchase Bill)                        Backend (FastAPI)                         OpenRouter
───────────────────────                        ─────────────────                         ──────────
1 pick PDF  →  toastStore.defer ("will be read by AI when this closes")
2 base64 the file (lib/fileBase64.js)
3 POST /purchase-import/parse  ───────────►  routers/purchase_import.py: checks, decode
                                              ai_invoice.extract(): PDF text or page images
                                                  ─────── chat/completions (JSON) ──────►  model reads bill
                                              ksbcl_rows.parse(): exact KSBCL row reading
                                              invoice_match: supplier + each line → candidates
                                              ai_invoice.pick(): only the unsure lines ──►  model chooses a candidate
                                              ◄────────── { header, lines, warnings } ─────
4 ImportPdfModal: user checks lines (importLines.js), adds items (NewItemDialog)
5 Apply → fills the bill (applyImport in index.jsx); nothing saved yet
6 Save (normal path) → POST /transactions/purchase-bill
                    → then POST /purchase-import/mappings (remember picks)
                    → then upload the PDF as an attachment
```

## 2. Backend

| File | Role |
|---|---|
| `app/routers/purchase_import.py` | Endpoints `POST /purchase-import/parse` and `POST /purchase-import/mappings`. Validates the upload (PDF only, base64, empty, 8 MB), needs the module right `Purchase Bill`, returns 503 when no key is set. `_parse` joins the steps below. |
| `app/ai_invoice.py` | Talks to OpenRouter. `extract(pdf)` builds the prompt (`PROMPT`), sends text or page images, validates the JSON against `BillHeader`/`BillLine` (pydantic), tidies it (`_tidy`). `pick(lines)` asks for one candidate per unsure line. Constants: `DEFAULT_MODEL`, `MAX_PAGES = 10`, `TEXT_PER_PAGE = 200` (below this a page counts as a scan), `TIMEOUT = 90`, `PICK_TIMEOUT = 30`. |
| `app/ksbcl_rows.py` | Reads KSBCL "Bill Of Invoice" rows by position and checks every row's amount (CBs × rate + bottles × rate per bottle). If any row fails, it returns nothing and the AI's reading is used. This beats the model when the layout matches. |
| `app/invoice_match.py` | Deterministic matching: `match_supplier` (name, GSTIN), `match_line` (score per candidate from words, pack size and rate), `duplicate_of` (same supplier invoice already saved), `remember` / `_load` (the user's picks in `backend/data/invoice_item_map_<database>.json`). Thresholds: `AUTO_SCORE 0.85` and `AUTO_GAP 0.10` (matched without asking), `PICK_SCORE 0.80`, `SUGGEST_SCORE 0.45`. |
| `main.py` (`NOT_WRITES`) | Both POST routes are listed as not writing to the shop's database, so read-only mode still allows them. |

Matching order for each line: remembered pick → automatic match → "suggest" (the model may choose among candidates; the user still confirms).

Configuration (`backend/.env` only, never committed):

| Key | Meaning |
|---|---|
| `OPENROUTER_API_KEY` (or the older `Open_Router_API_KEY`) | Required. Without it the endpoint answers 503. |
| `OPENROUTER_MODEL` | Model id from openrouter.ai, e.g. `nvidia/nemotron-3.5-super-vl:free`. Default in code: `anthropic/claude-haiku-5.5`. |

## 3. Frontend

| File | Role |
|---|---|
| `components/transactions/PurchaseBill/usePurchaseImport.js` | Hook: file picker (`pickPdf`), progress flag, cancel, the parsed reading. Asks the user to confirm first with `toastStore.defer`. |
| `components/transactions/PurchaseBill/index.jsx` | `applyImport` writes the reading into the bill (supplier, invoice fields, TCS, lines). Save sends the mappings and attaches the PDF. |
| `components/transactions/PurchaseBill/ImportProgress.jsx` | Window shown while the AI reads; Cancel discards the late answer. |
| `components/transactions/PurchaseBill/ImportPdfModal.jsx` + `importLines.js` | The review window: table laid out like the bill, linked editing of qty / rate / amount, counts of lines that need a decision. |
| `components/transactions/PurchaseBill/NewItemDialog.jsx` + `newItemDefaults.js` | "Add to Item Master" for a bill line that matched nothing. |
| `lib/api-sections/endpoints-sign-in-masters.js` | `parsePurchasePdf`, `savePurchaseImportMappings` (the only backend client, per project rules). |
| `lib/fileBase64.js` | File → base64 for the request body. |

## 4. Rules that must hold

1. The import never saves. The bill is only filled in, and the user saves it.
2. Every unsure line is shown for confirmation. The model's choice (`how: "ai"`) is marked as such.
3. Client-side checks come first (type, size). The server checks them again.
4. The PDF leaves the shop for OpenRouter. The window and the docs must say so, and the shop must accept it.
5. Keys only in `.env`. Nothing from the bill is written to the shop's database by the import itself.
6. Reading errors are shown as messages, not crashes: 422 bad file, 502 bad model answer, 503 not set up.

## 5. Adding the same feature elsewhere (plan)

Use this order. Each step can be tested alone.

1. **Settings and key**: add the key and model to the project's `.env` and read them in one `*_api_key()` / `model()` pair (copy `ai_invoice.py`).
2. **Model call**: one function that sends the prompt with the PDF text, falls back to page images when the text is too short (scan), and asks for JSON. Validate the answer with a schema (pydantic / zod / JSON Schema). Reject an answer that does not match with a clear message.
3. **Deterministic helpers first**: for any layout the business knows well, read it by position and check the totals (like `ksbcl_rows.py`). Use the model only where the rule can't decide.
4. **Matching**: map each extracted line to the project's master records with scored candidates. Keep the thresholds in named constants and test them (`tests/test_purchase_import.py` is the example).
5. **Endpoint**: validate the upload, call the model in a thread pool, return `{header, lines, warnings}`. Put the route in the module's right check (`require_module`).
6. **Review screen**: show the reading as the document would look, with warnings and decisions. Apply fills the form; nothing is saved.
7. **Remember choices**: store the user's picks per supplier so the next bill matches without asking. Store them in a file or table that the project already allows.
8. **Attach the PDF** after the document is saved, through the project's attachment path.
9. **Docs**: link this file from the project's `CLAUDE.md` and add the key names to its settings list.

## 6. Testing

- Backend: `backend/tests/test_purchase_import.py` (endpoint, validation, OpenRouter mocked with respx). Mock the model; never call OpenRouter from a test.
- Frontend: `ImportPdfModal.test.jsx`, `ImportProgress.test.jsx`. Run `npm run test:run`, `npm run lint` and `npm run build`.
- Real bills: check the first imports from each supplier against the printed bill (quantities, rates, invoice value). Accuracy of a free model is not guaranteed; the review screen is the safety net.

## 7. Known limits and open items

- **Free models are shared.** Upstream can answer "temporarily rate-limited" (HTTP 429). Retry later or switch the model in `.env`. Free accounts get a daily request cap (50 per day on the free tier at the time of writing).
- **Paid models need credit.** With 0 credits every call fails. Check `https://openrouter.ai/api/v1/credits` for the key.
- **Accuracy of the chosen free model has not been measured** on real shop bills. Measure before relying on it.
- **Only the Purchase Bill uses the import.** Sales Invoice and other documents are not connected.
- **Mappings are per database** (`invoice_item_map_<database>.json`). A second shop on the same backend keeps its own file.
- The total check ("bill total must equal the invoice value") follows Global Settings `CheckPBValue` (default N, as the legacy shop). The web no longer rounds the bill total to the rupee; see `frontend/LEGACY_PARITY.md`.

## 8. File map (vLQMS, for quick reference)

Backend: `app/routers/purchase_import.py`, `app/ai_invoice.py`, `app/ksbcl_rows.py`, `app/invoice_match.py`, `tests/test_purchase_import.py`.
Frontend: `src/components/transactions/PurchaseBill/` (`usePurchaseImport.js`, `ImportPdfModal.jsx`, `ImportProgress.jsx`, `importLines.js`, `NewItemDialog.jsx`, `newItemDefaults.js`, `index.jsx`), `src/lib/fileBase64.js`, `src/lib/api-sections/endpoints-sign-in-masters.js`.
Data: `backend/data/invoice_item_map_<database>.json` (gitignored).
