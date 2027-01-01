# ChattyLAN

> ⚠️ **Vibe-coded project** — this code was written by an AI assistant without
> formal review or testing. It works for its intended purpose, but use it with
> adequate care: don't paste sensitive data into it, and review the code before
> trusting it with anything important.

A minimal web UI for chatting with a local LLM server on your LAN.
Works with any **OpenAI-compatible** server: LM Studio, Unsloth Studio, llama.cpp `llama-server` (and friends like Ollama).

> 🔒 **Made for a trusted LAN or a VPN, not for the open internet.** Don't forward a router
> port to it. For access from outside, connect through a VPN such as WireGuard or Tailscale.
> See [Security](#security).

## Two ways to use it

| | **Mode 1 — single file** | **Mode 2 — login & multi-user** |
|---|---|---|
| What you run | just `index.html` | `docker compose up -d` (or plain `node server.js`) |
| Setup | none — open the file or serve it statically | one Docker container on your NAS |
| Users | 1 (your browser) | up to 10, each with username + password |
| Where history lives | your browser's `localStorage` | on the server, per user (`./data`) |
| Best for | personal use, quick testing | a shared NAS that several people use |

Both modes share the same UI and features; Mode 2 simply adds an account system
around it. The app detects automatically which mode it's in — no configuration needed.

![ChattyLAN demo](Demo.png)

## Features

- Enter the server URL (e.g. `http://192.168.1.50:1234/v1`) and go — model list is fetched from `/v1/models`
- Token streaming (SSE) with a Stop button, a typing indicator and a blinking caret while the answer streams in
- **Reasoning** shown in a collapsible block (reads `reasoning_content`, fallback `reasoning`)
- **Reasoning level** next to the model picker, saved for each chat. *Default* sends nothing extra and leaves it to the server. The choices fit the model, see [Reasoning levels](#reasoning-levels). Notebook summaries always use the server's default
- **Light & dark themes** — follows your OS setting (`prefers-color-scheme`), no toggle needed
- **Persistent history**: multiple conversations saved in your browser's `localStorage` (new / switch / rename / delete — click a chat to reveal its action icons; deleting asks for confirmation). The chat list is grouped by date (*Today / Yesterday / Last 7 days / Earlier*)
- **Collapsible chat list**: the menu button in the header hides/shows the sidebar so the conversation gets the full width — on small screens (≤ 760px, e.g. smartphones) it starts hidden by default; your choice is remembered per browser
- **Save / load to file**: select a chat in the sidebar — the download button saves it as JSON (incl. reasoning, re-importable via Import), `MD` exports it as Markdown (reasoning is omitted)
- **Regenerate / branch**: on the last answer, regenerate (replaces it); on one of your messages, branch off into a new chat with the history up to that point (ending at the previous complete answer — your message is not carried over). On touch devices these actions are always visible
- **Notebooks**: group related chats into a notebook. Click a notebook to open its overview, where you can **generate a summary**. Long chats are first condensed into a per-chat digest (cached and reused until the chat changes), then the notebook summary is composed from those digests — short chats stay verbatim, so a small or unchanged notebook still costs a single model call. The summary streams into the overview as it is written. That summary is automatically injected as shared context into **every chat inside the notebook**, so a question in one conversation can build on the others. A **Summary detail** selector (Brief / Standard / Detailed / Very detailed — 250 / 500 / 1000 / 2000 words) sets how long and how much source material each summary uses — pick it per notebook, then update. Chats can be moved between notebooks (or out of any notebook) with the folder icon. The summary is a manual snapshot — a badge shows when chats changed since it was last updated, and nothing refreshes on its own. Messages carry timestamps, so each chat in the summary is labelled with the dates it ran on and the model is told that the chat with the later dates wins when two disagree. Mark a chat with the **star** to make it win such conflicts regardless of date. An update reads only the chats that changed when possible, and the last 10 summaries are kept under **Summary history**, where you can restore one
- **Documents as context**: attach files with the paperclip (per message) or the book icon (whole conversation). **Text files** are injected as reference material; **images** are downscaled and sent to vision models as `image_url` parts; **PDFs** are read with the bundled [pdf.js](https://mozilla.github.io/pdf.js/) — text-layer PDFs use the cheap exact text, scanned PDFs are rendered to page images (needs a vision model). With the paperclip a PDF starts with its first 12 pages, with the book icon it is read in full; a **pages…** picker chooses others. Drag & drop and paste (screenshots) work too. Conversation documents ride along in every request and show in the context bar. They may fill the model's context except for room for the conversation and the answer (about 30k tokens if the server doesn't report the context length); the chip shows up to which page a document is sent. The first answer after adding a long document can take a while, because the model has to read all of it. Attachments are limited to 15k tokens per message. *Single-file users: PDF support needs the `vendor/` folder next to `index.html` — a lone `index.html` still handles text and images, and tells you to `pdftotext` a PDF.*
- **Inline error handling**: a failed request stays in the chat as a red error bubble with a **Retry** button; an interrupted stream keeps the partial answer and notes it was cut off
- **Context usage bar**: shows estimated token usage of the current chat vs. the model's context length (reported by llama.cpp, vLLM, LM Studio, Ollama and Unsloth Studio, the last three once the model is loaded; for other servers enter it in the server settings), turns yellow at 70% and red at 90%, with a warning near/over the limit; hidden while usage is low
- Optional API key and system prompt, both persisted — edited in a settings dialog (⚙ / Esc closes)
- Minimal **offline** markdown rendering — headings, bullet/ordered lists, tables, blockquotes, code blocks, inline code, bold/italic, links, and LaTeX math (`$\rightarrow$`, `$\alpha$`, `$x^2$`, …) converted to Unicode. No external libraries; everything is escaped (no raw HTML). Code blocks get a language label and a **Copy** button
- **Mobile-friendly**: two-row header, full-width model picker, touch-friendly action buttons, no iOS input zoom; a scroll-to-bottom button appears while reading during long replies
- **Mode 2 only:** username + password login, per-user chat history stored on the
  server, up to 10 users by default (see below)
- **Admin user** (Mode 2): the `INITIAL_USER` account gets a *Users* button in the
  header that lists all registered users with their last login date/time
- **Version number** at the bottom of the sidebar and on the login screen

## Mode 1 — single file (no login)

Just open `index.html`. Any static file server works:

```sh
cd ChattyLAN
python3 -m http.server 8000
# → open http://localhost:8000
```

You can also just double-click `index.html` and open it directly — the servers allow
cross-origin requests by default, so `file://` works too. History lives in your
browser's `localStorage`.

Everything works from the single file except **PDF attachments**, which lazy-load the
`vendor/pdf.js` files that ship next to `index.html` — if you keep only the HTML file,
text and image attachments still work and PDFs show a hint to convert them first
(`pdftotext file.pdf`). The font also comes from `vendor/`; without it, your system font is used.

## Mode 2 — login & multi-user (Docker / NAS)

The recommended way to share ChattyLAN with other people on your network.
One container, no dependencies, no build step — the image is published to
`ghcr.io/makla89/chattylan` with every release (amd64 and arm64):

```sh
cd ChattyLAN
cp .env.example .env   # optional — set DATA_KEY / INITIAL_USER etc. (gitignored)
docker compose up -d
# → open http://<nas-ip>:8080 and create your first account
```

To update to the newest release (`latest`):

```sh
docker compose pull && docker compose up -d
```

To test local changes, build the image from this folder with the self-contained
`compose.build.yaml`:

```sh
docker compose -f compose.build.yaml up -d --build
# → open http://<this-machine>:8081
```

It uses its own container, port (8081) and data folder (`./data-build`), so it can run
next to a deployed copy without touching its chats. Under the same hostname the two share
the login cookie, so signing in to one signs you out of the other; use a private window
to keep both open.

On a **Synology** NAS: *Container Manager → Project → Add*, point it at this folder
(it picks up `docker-compose.yml` automatically). The image is plain `node:alpine`,
so any Docker-capable NAS works. Chat data persists in `./data` (a volume), so
updates and container rebuilds don't lose anything. Inside the container the
server listens on port 8080 (unprivileged); the `ports:` mapping exposes it on
the host's 8080.

On first visit you create an account (or pre-create one via `INITIAL_USER` /
`INITIAL_PASSWORD` in `.env`); registration stays open until 10 accounts exist,
then closes automatically. Each user gets their own settings and chat history,
stored under `./data/users/`.

The `INITIAL_USER` account is the **admin**: it sees a *Users* button next to its
name in the header, which opens a list of all registered users with their last
login date/time. If the account already existed before this feature was added,
it is promoted to admin automatically on the next start.

### Passwords

- Everyone can change their own password: click your name, then *Change password*. Other devices
  have to sign in again
- **Forgotten password:** the admin opens *Users* and clicks *Reset password*. The new password is
  shown once, to be passed on. The chats stay
- **Forgotten admin password:** set `INITIAL_USER` to the admin's name, a new `INITIAL_PASSWORD`
  and `RESET_PASSWORD=1` in `.env`, run `docker compose up -d`, sign in, and remove
  `RESET_PASSWORD` again. This needs the `RESET_PASSWORD` line from the current
  `docker-compose.yml`

Chats **sync across devices** for the same account: the server keeps a revision
counter and the UI polls it (cheap `ETag`/`304` checks, every few seconds and on
tab focus), so a conversation open on your phone and your laptop stays in step. Changes made on
two devices at the same time are merged. If both changed the same messages, for example by
regenerating an answer, both versions are kept and one is called *(copy from this device)*.
Which chat is open is remembered per browser.

If the server can't be reached or you were signed out, changes stay in the open page and are
saved as soon as that works again, so don't close it until the warning is gone.

After an update, reload pages that are still open. A page from before v1.8.0 can no longer save,
so that it can't overwrite newer chats.

<details>
<summary><b>No Docker?</b> Run the backend directly with Node.js (≥ 18)</summary>

```sh
cd ChattyLAN
node server.js            # → open http://localhost:80 (or PORT=8080 node server.js)
```

Same behavior, same env vars — data goes to `./data` next to `server.js`.
</details>

When running via Docker, these are read from a `.env` file next to
`docker-compose.yml` — copy `.env.example` to `.env` and fill it in (`.env` is
gitignored, so secrets never end up in the repo). Useful environment variables:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` / `HOST` | `80` / `0.0.0.0` | listen address (`docker-compose` sets `PORT=8080` inside the container — unprivileged, so it works on Docker daemons that forbid binding ports below 1024; reach it via the `ports:` mapping) |
| `DATA_DIR` | `./data` | where users/sessions/chat data are stored |
| `MAX_USERS` | `10` | registration cap |
| `SESSION_DAYS` | `7` | session idle timeout (sliding — any activity extends it) |
| `DATA_KEY` | off | if set, per-user chat data is encrypted at rest (AES-256-GCM) |
| `ALLOW_REGISTER` | on | set to `0` to disable self-registration |
| `INITIAL_USER` / `INITIAL_PASSWORD` | — | pre-create an account on first boot (password ≥ 8 chars); this account is the admin (*Users* button) |
| `RESET_PASSWORD` | off | set to `1` for one start to give the existing `INITIAL_USER` the `INITIAL_PASSWORD` (forgotten admin password) |
| `FORCE_SECURE` | off | set to `1` if TLS is terminated in front of the server (marks the login cookie HTTPS-only) |
| `TRUST_PROXY` | off | set to `1` only behind a reverse proxy: takes the client IP from the last `X-Forwarded-For` entry. Leave it off if clients can also reach the server directly, because they could then fake their address |

## Security

ChattyLAN assumes that **only people and devices you trust can reach it**: your home or office
LAN, or a VPN into it. Under that assumption the login keeps users' chats apart and stops
guessing and cross-site attacks. It is **not** built for direct exposure to the internet.

**What Mode 2 does**

- Passwords are hashed with scrypt (per-user salt, constant-time compare). Sessions are random
  256-bit tokens in `HttpOnly; SameSite=Lax` cookies
- 5 failed logins lock an account for the address they came from for 15 minutes; 20 failures
  lock the address itself
- Request limits per minute: 10 logins/registrations per IP, and 300 data and 120 other API
  requests per signed-in session
- Saving and logout need a CSRF token, and the API only accepts JSON requests, so other
  websites open in your browser can't act on your server
- A Content-Security-Policy lets the browser run only the page's own script, and model answers
  are escaped before they are shown
- Data files are written atomically with `0600` permissions. If `users.json` is ever found
  corrupt, it is moved to `users.json.corrupt-*` and the server refuses to start rather than
  overwrite it (restore or delete that file)
- With `docker-compose.yml`, the container is read-only except for `/data` and has almost no
  system privileges

**What it doesn't do**

- **No encryption on the network.** Over plain `http://`, anyone who can listen in on the
  network can read passwords and chats. That's usually fine on your own wired or WPA2/WPA3
  network, but not on guest or shared Wi-Fi. A VPN encrypts the way to its endpoint; for the
  rest, put an HTTPS reverse proxy in front
- **The LLM server is separate.** Your browser talks to it directly, so ChattyLAN's login does
  not protect it: anyone on the network can use it unless it has its own API key. From outside,
  the VPN must reach the LLM server too. If ChattyLAN is served over HTTPS, browsers usually
  block an `http://` LLM server
- **Mode 1 has no login.** History and API key are readable by anyone using that browser profile
- **No password reset by e-mail.** The admin resets forgotten passwords, see
  [Passwords](#passwords)

**Recommended setup**

1. Don't forward a port on your router. Use a VPN (WireGuard, Tailscale, or your router's or
   NAS's own) for access from outside
2. Create the accounts, then set `ALLOW_REGISTER=0` in `.env`. Until then, anyone on the
   network can register, and an account only gives access to its own chats
3. Set `DATA_KEY` to encrypt chat data at rest (AES-256-GCM). Without it the files are plain
   JSON, including the LLM **API key** from the settings. Keep the key somewhere safe: without
   it the chats are lost
4. To limit who can connect, publish the port on one address only, e.g.
   `"192.168.1.10:8080:8080"` or the VPN address in `docker-compose.yml`. Docker's published
   ports usually bypass host firewalls such as `ufw`
5. Behind an HTTPS reverse proxy, set `FORCE_SECURE=1` and `TRUST_PROXY=1`, and make sure the
   container can only be reached through the proxy
6. Back up the `./data` folder regularly and keep the image up to date

## Server notes

| Server | URL to enter | Notes |
|---|---|---|
| LM Studio | `http://<ip>:1234/v1` | Start the local server in LM Studio; CORS is open by default |
| llama.cpp | `http://<ip>:8080/v1` | Bind to LAN: `llama-server -m model.gguf --host 0.0.0.0`. Reasoning: default `--reasoning-format auto` usually populates `reasoning_content`; force it with `--reasoning-format deepseek`. Optional auth: `--api-key KEY` (enter the key in the UI) |
| Unsloth Studio | `http://<ip>:<port>/v1` | Enable its built-in server; same OpenAI-compatible API |

If a server ever blocks cross-origin requests, set it to allow your browser's origin
(e.g. llama.cpp: `--cors-origins http://localhost:8000`) or serve this UI from the
same machine.

### Reasoning levels

ChattyLAN asks the server which levels the model has. Basalt, Strata, Unsloth Studio, LM Studio (0.4.8
or newer), llama.cpp and Ollama can say it, some of them only for some models or in newer versions. If
the server also names the model's default, the selector shows it. If the server doesn't say anything,
ChattyLAN goes by the model's name:

| Model | Choices besides *Default* | The model's own default |
|---|---|---|
| Qwen3.8 | Off, Low, Medium, Extra high | Extra high |
| Qwen4 | Off, Low, High, Extra high | High |
| Gemma 4 | Off, On | not documented |
| Mistral 5 Nano | Low, High, Max | High |
| Muse Glimmer 1.5 | Low, Medium, High, Extra high | Extra high |
| gpt-oss | Low, Medium, High | Medium |
| any other | Off, Low, Medium, High, Extra high | |

- Mistral 5 Nano and Muse Glimmer 1.5 have no *Off*, because their model cards don't document one
- The selector is hidden when the server reports that there is nothing to choose
- If the server refuses a level, ChattyLAN asks again without it and says so. Until you reload the page,
  that level is no longer offered for the model. Some servers silently ignore a level that the model
  lacks or use the nearest one, which ChattyLAN can't notice
- If you change to a model without the chat's level, the level is shown as *not available* and not sent

## Data & privacy

- **Mode 2** (Docker / `server.js`): settings + chat history are stored per user
  under `DATA_DIR/users/<user>.json` — this includes the upstream LLM API key
  entered in the settings dialog. Nothing leaves your LAN except the chat
  requests themselves. Deleting a user's file wipes their data. Set `DATA_KEY`
  to encrypt these files at rest (AES-256-GCM); by default they are plain JSON.
  Logins, failed logins, logouts and other security events are appended to
  `DATA_DIR/audit.log` with the username and IP address. That file is never
  encrypted. At 5 MB it moves to `audit.log.1`, replacing the previous one; you can
  delete both at any time.
- **Mode 1** (static hosting / `file://`): everything lives in your browser's
  `localStorage` under the keys `chatty.settings`, `chatty.chats`, `chatty.active`
  and `chatty.nav` (sidebar open/closed state).

Note: `localStorage` is per browser *and* per origin (`file://` vs `http://localhost:8000`
are different stores; several tabs of the same origin share it and stay in step), and has a ~5–10 MB quota. If it fills up, the app shows a warning
bar — export chats to file (download / MD) or delete old ones. File export/import has no size
limit, so that's also the way to keep very large conversations: export → free space in
the browser → re-import later via Import.
