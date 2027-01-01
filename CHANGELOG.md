# Changelog

All notable changes to ChattyLAN are documented here.
Versions follow the git tags (`v1.0` …); the newest entry may still be unreleased.

## v1.10.0 — Better model requests and formatting

Accounts, chats and settings carry over, and nothing has to be changed when updating. Reload pages
that are still open.

### Model requests

- **System prompt, notebook summary and documents go out as one system message.** Some models, such
  as Qwen3.5 with its official chat template, refuse more than one, so those chats failed
- **The context length is read from more servers**: llama.cpp, vLLM, LM Studio and Ollama. Before,
  documents were limited to about 30k tokens there. LM Studio and Ollama report it once the model
  is loaded
- New setting **Context size** for servers that don't report it
- **An incomplete notebook summary no longer replaces the previous one**, when the server reports an
  error, the connection ends, or the answer reaches the length limit
- **Notebooks with many chats** are summarised in several rounds if they don't fit into the model's
  context at once

### Formatting in replies

- **Bold text that contains italics is shown correctly**, for example `**Mervyn Peake – *Gormenghast***`.
  Before, the outer `**` stayed visible. Replies in existing chats are fixed too
- `_Italics_` with underscores work, and so do italics right after a quote, dash or bracket
- Calculations such as `2 * 3 * 4` no longer turn partly italic
- **Indented sub-lists are shown as lists**, and code blocks, tables and paragraphs inside a list
  item stay with it
- **Numbered lists keep counting** when there are blank lines or other text between the items

## v1.9.0 — Reasoning level

Accounts, chats and settings carry over, and nothing has to be changed when updating. Reload pages
that are still open.

- **Choose how much the model thinks**, next to the model picker and saved for each chat.
  *Default* sends nothing extra, so everything works as before until you change it
- The choices fit the model: the server is asked first (Basalt, Strata, Unsloth Studio, LM Studio,
  llama.cpp, Ollama), then the documented levels of Qwen3.8, Qwen4, Gemma 4, Mistral 5 Nano,
  Muse Glimmer 1.5 and gpt-oss apply. Other models get the usual levels
- If the server refuses a level, ChattyLAN asks again without it and says so

## v1.8.1 — Long PDFs as context

Accounts, chats and settings carry over, and nothing has to be changed when updating. Reload pages
that are still open.

- **Long PDFs added with the book icon are used in full**, not just their first 12 pages.
  Conversation documents may now fill the model's context, except for room for the conversation
  and the answer. If the server doesn't report the context length, the limit stays at about
  30k tokens
- When a document doesn't fit, its chip says up to which page it is sent, and *pages…* chooses
  other pages
- Sending waits until a conversation document has been read
- PDFs added before this update still contain only their first pages. Remove and add them again

## v1.8.0 — New look and safe saving

Accounts, sessions, chats and settings carry over, and nothing has to be changed when updating.
**Reload pages that are still open after the update**: an old page can no longer save, so that it
can't overwrite newer chats.

### Saving and syncing

- **A failed load can no longer erase the history.** If the chats can't be loaded, the page says
  so and offers to try again. Before, it could save an empty list over all chats
- **Devices no longer overwrite each other.** The server refuses a save that isn't based on the
  newest state, and the page merges both sides and tries again. The same goes for two tabs in
  single-file mode
- Failed saves are retried automatically. When the session has ended, the page asks for the
  password and then saves what is still open
- Logging out saves first, and removes the draft and attachments of the previous user
- An answer is saved in full when you open another chat while it is written, and it keeps
  streaming when you come back
- Regenerate keeps the previous answer until the new one is complete
- Sending waits for attachments that are still being read, and scanned PDFs say which pages fit
- Opening a chat on one device no longer switches the other one to it
- The limits per account are 5,000 chats, 500 notebooks and 20,000 messages per chat. Beyond them
  saving is refused with a message instead of cutting data off
- Errors that the model server reports within an answer are shown

### Smaller fixes

- **Passwords can be changed** under your name in the header, and the admin can reset forgotten
  ones in *Users*. For a forgotten admin password there is `RESET_PASSWORD` (needs the new line in
  `docker-compose.yml`)
- Stop also works while the app waits to retry a busy model server, and notebook summaries have a
  Stop button
- A question without an answer has a *Get an answer* button, for example after an early Stop
- *New notebook from this chat* now appears in the move menu
- Cut-off answers say so, and failed answers keep their error message after a reload
- A notebook is marked as outdated when an answer was regenerated or a chat was deleted or moved
  away
- New chats and notebooks can be created while an answer is written
- Sending without a model picks the only one, or asks to pick one

### New look

- **New design** in the style of Blutbild-Buddy, in the dark and the light theme: flat surfaces,
  outlined fields and orange as the only accent colour, used for controls. Gradients, glows and
  avatars are gone
- The Geist font ships with the app in `vendor/` (SIL Open Font License), so nothing is loaded
  from the internet. A lone `index.html` uses the system font
- Larger text, buttons and fields
- Links in answers are readable in the dark theme
- The arrow of an open notebook in the sidebar now points down
- The notebook page fits the width of a phone

## v1.7.1 — Security hardening for LAN and VPN use

Accounts, sessions and chats carry over; nothing has to be changed when updating. To also get
the container restrictions, take over the new `docker-compose.yml`.

- **README**: a new *Security* section says what the app is made for (a trusted LAN or a VPN,
  not the open internet) and what to set up
- Malformed requests are answered with an error instead of disrupting the server
- Login, registration and saving only accept JSON requests, so other websites open in the same
  browser can't create accounts in the background
- The login lockout counts per address and account (5 failures), plus 20 failures per address.
  One person's typos no longer lock out everybody behind the same proxy, and signing in to one
  account no longer resets the count for another
- Rate limits count per signed-in session instead of per IP, and data requests go up from 60 to
  300 per minute, so several open tabs no longer hit the limit
- `TRUST_PROXY=1` takes the client address from a reverse proxy. `FORCE_SECURE` now also works
  from `.env` with Docker
- The browser only runs the page's own script (Content-Security-Policy with a hash instead of
  `'unsafe-inline'`), and API responses are no longer cached
- Removing an account from `users.json` also ends its sessions at the next start
- `audit.log` moves to `audit.log.1` at 5 MB, and no longer records what was typed as username
  when it can't be one
- The compose files run the container read-only and without the privileges it doesn't need

## v1.7.0 — Priority chats, faster summary updates and a Docker image

**After updating, reload every ChattyLAN tab that was already open.** Mode 2 now requires a
security token that the old page doesn't send, so an old tab can't save to the server.

- **Version number in the UI**: shown at the bottom of the sidebar and on the login screen
- **Priority chats**: a star on each chat in the notebook overview. When chats disagree, a
  starred one wins in the summary; otherwise the later date still wins. Changing a star marks
  the summary as outdated
- **Incremental summary updates**: when only some chats changed, the update sends the current
  summary plus the changed and starred chats instead of everything. It still rebuilds from all
  chats when the detail level or a star changed, or when a chat was deleted or moved out. Click
  the button again when nothing changed to force a rebuild
- **Summary history**: the last 10 versions of a notebook summary are kept and can be restored
- **Document limits per request**: about 30k tokens for conversation documents and 15k tokens
  for the attachments of one message. The chip shows when a document is cut or left out
- Attaching the same file twice is refused with a message
- Requests to the model server are retried up to three times after a network error, HTTP 5xx or
  429, honouring `Retry-After`
- **Docker image**: every release is published to `ghcr.io/makla89/chattylan` for amd64 and
  arm64, and `docker-compose.yml` now uses it. Take over the new compose file once, then update
  with `docker compose pull && docker compose up -d`. Data in `./data` is kept
- **`compose.build.yaml`** builds the image from the folder instead, for testing changes. It has
  its own container, port (8081) and data folder (`./data-build`), so it can run next to a
  deployed copy: `docker compose -f compose.build.yaml up -d --build`
- Mode 2 security: CSRF tokens on saving and logout, and per-IP rate limits (per minute: 10
  login/registration, 60 data and 120 other API requests). Behind a reverse proxy all users
  share one IP and therefore one limit
- Mode 2: logins, failed logins, logouts and other security events are written to
  `data/audit.log` with username and IP address. The file is not encrypted or rotated
- Development: automated tests with `npm test` (Node's built-in runner, no dependencies)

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
