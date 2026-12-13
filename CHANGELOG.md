# Changelog

All notable changes to ChattyLAN are documented here.
Versions follow the git tags (`v1.0` …); the newest entry may still be unreleased.

## v1.6.0 — Documents as context

- **Attachments**: a paperclip button (per message) and a book button (whole conversation)
  put files in front of the model. Text files are injected as fenced reference material;
  images are downscaled client-side and sent to vision models as OpenAI `image_url` parts;
  PDFs are read with the bundled **pdf.js** (`vendor/`, lazy-loaded only when a PDF is
  attached)
- **PDF strategy**: a PDF with a real text layer uses that text (exact and ~4× cheaper in
  tokens than images); a scanned / image-only PDF is rendered to page images instead, which
  needs a vision model. A **pages…** picker trims long PDFs (default first 12, hard cap 50)
- **Drag & drop and paste** (including screenshots) stage files for the next message; the
  context bar counts attachments (images ≈ 1.1k tokens each) so the budget stays honest
- **Conversation documents** ride along in every request of a chat as a system block — the
  cheap "context for the whole conversation", alongside the notebook summary
- **Single-file users**: everything works from a lone `index.html` except PDFs, which need
  the `vendor/` folder next to it — a missing `vendor/` shows a clear warning with a
  `pdftotext` workaround rather than a silent failure
- Mode 2: `docs` and per-message `atts` are persisted by the server sanitizer; the request
  body cap is raised to 24 MB to fit downscaled image payloads; `vendor/` is served with a
  locked allow-list (no path traversal) and the CSP now permits `'self'` scripts + a blob worker
- JSON export/import round-trips documents and attachments (format version 3); Markdown
  export lists conversation documents and notes each attachment

## v1.5.3 — Timestamps and temporal context

- Every new message now carries an absolute timestamp. The notebook summary can finally use
  time: each chat block is labelled with the dates it ran on, transcripts get a `[YYYY-MM-DD]`
  marker on the first message of each new day, and the summariser is told that **the chat with
  the later dates wins** — previously that rule was unenforceable because the model never saw a
  date anywhere
- Pass 2 now receives the chats **oldest first**, so document order matches chronology. Before,
  chats reached the model newest-first, which could just as easily make it pick the oldest one
- Cached per-chat digests are tagged with a format version, so digests written before timestamps
  existed are regenerated once instead of being reused without dates
- Backfill: messages written before this version have no recorded time, so the summary derives
  one by spreading them between the chat's creation and its newest known stamp. That guess is
  never stored and never shown in the UI — the message header only displays a real timestamp
- The live chat context gets the same day markers (free when the whole chat happened today), and
  the notebook injection now states today's date next to the summary's "as of" date
- Markdown export gains day headings and per-message times; JSON export keeps `ts` (bumped to
  format version 2, and import reads it back). Mode 2: `ts` is persisted by the server
- Message headers show the time (hover for the full date); omission notes in a truncated
  transcript name the time gap, e.g. *[30 middle messages omitted · 2026-11-08 → 2026-11-15]*
- **Bugfix:** a transcript that exceeded its budget dropped its *head* and returned only the
  tail — the overlap check was inverted, so the "keep the first 25% and the last 75%" behaviour
  never actually happened. Truncation now keeps both ends as documented

## v1.5.2 — Merged notebook summaries

- The second pass now writes **one coherent summary** of what has been going on across the
  notebook's chats — shared topics, decisions, current state, open questions — instead of a
  per-chat bullet list. Overlapping content is merged rather than repeated per conversation,
  which uses the word budget far better; when conversations disagree, the more recent one wins
- Per-chat digests (pass 1) are unchanged and still labelled by chat, so attribution and
  recency stay intact

## v1.5.1 — Two-pass notebook summaries

- Summarising a notebook now works in **two passes**: long chats are first condensed into a
  per-chat digest, then the notebook summary is composed from those digests — so content in
  the middle of a long chat is no longer silently cut off
- Short chats stay verbatim, and digests are **cached per chat** and reused until that chat
  changes (new message, or a higher detail level / smaller model context) — a small or
  unchanged notebook still costs a single model call, and updating after one chat changed
  costs just one extra call
- The per-chat source budget is clamped to 60% of the model's context length, so digest
  prompts always fit — even on small-context models at "Very detailed"
- The overview shows progress while pass 1 runs (*"Digesting chat 2 of 5: …"*)

## v1.5 (Notebooks)

New: **Notebooks** — group related chats and give them shared context.

- Create notebooks in the sidebar; chats nest under them and can be moved in, out, or
  between notebooks with the folder icon. Chats without a notebook behave exactly as before
- Each notebook can generate a **summary** on demand: a short digest of all its chats,
  automatically injected as context into every message inside that notebook — so a question
  in one chat can build on the others
- The summary **streams into the notebook overview** while it is written; the timeout is
  idle-based (180 s for the first token, then 60 s of silence) instead of a fixed
  wall-clock limit, so slow local models and cold loads no longer abort a working run
- **Summary detail** per notebook: Brief / Standard / Detailed / Very detailed
  (250 / 500 / 1000 / 2000 words) — word budget, source material per chat and storage cap
  scale together
- Summaries are manual snapshots: a badge marks a notebook when chats changed since the
  last update, and each chat shows whether it is covered — nothing refreshes on its own
- The context usage bar counts the notebook summary's tokens (it is a fixed overhead per
  request, not growing with the chat)
- Mode 2: notebooks sync across devices like chats (encrypted at rest when `DATA_KEY` is
  set); no migration needed — existing data is untouched
