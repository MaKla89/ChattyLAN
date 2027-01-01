![ChattyLAN: your own AI, on every screen at home](docs/images/banner.webp)

# ChattyLAN

[![Latest release](https://img.shields.io/github/v/release/MaKla89/ChattyLAN?color=ff7a3d&label=release)](https://github.com/MaKla89/ChattyLAN/releases/latest)
[![Docker image](https://img.shields.io/badge/docker-amd64%20%7C%20arm64-13171b)](https://github.com/MaKla89/ChattyLAN/pkgs/container/chattylan)
[![MIT License](https://img.shields.io/badge/license-MIT-13171b)](LICENSE)

A small chat page for the language model on your own computer, with a login for everyone in the
household. It runs on a NAS without a database, and the image is a download of about 60 MB. It works with any **OpenAI-compatible** server, such as LM Studio,
llama.cpp, Ollama or Unsloth Studio.

**[Start with Docker](#mode-2-accounts-with-docker-or-a-nas)** · **[Use the single file](#mode-1-single-file-no-login)** · [All features](docs/features.md) · [Security](#security) · [Changelog](CHANGELOG.md)

![A chat with a table, a code block and an attached PDF. The notebook and the other chats are on the left](docs/images/chat.webp)

> [!WARNING]
> - **Made for a trusted LAN or a VPN, not for the open internet.** Don't forward a router port to it.
>   See [Security](#security).
> - **This is a vibe-coded project.** An AI wrote the code and its automatic tests, and no independent
>   person has reviewed it. Don't paste sensitive data into it, and look at the code before you trust
>   it with anything important.

## What it does

- **Accounts, if you want them.** With the server, everyone has their own login and chats, and the
  chats are in step on all devices.
- **Notebooks.** Group related chats and let the model summarise them. Every chat in the notebook
  then knows the summary. You can read it, decide when it is updated, go back to an older one, and
  mark the chat that wins when two disagree.
- **Nothing to build.** The app is one HTML file and a small server without any dependencies. It
  loads nothing from the internet, not even a font.
- **Documents and images.** Attach text files, PDFs and pictures to one message, or keep a long
  document as context for the whole chat. Scanned PDFs and pictures need a vision model.
- **Reasoning.** Read what the model thought, and choose for each chat how much it thinks. The
  choices fit the model.
- **The context at a glance.** A bar shows how full the model's context is, before it overflows.
- **Your chats stay yours.** Save them as JSON or Markdown, load them again, branch off from any of
  your messages, or regenerate the last answer.
- **Light and dark**, following your system.

The [list of all features](docs/features.md) has the details and the limits.

![A notebook: the summary that all of its chats share, and below it the chats it was made from](docs/images/notebook.webp)

<p align="center"><img src="docs/images/phone.webp" width="720" alt="On the phone, in the light theme: the list of chats, a chat, and the login"></p>

All chats in these pictures are invented.

## Is it the right one for you?

There are many apps like this one, and most of them can do more. ChattyLAN fits if you want
something small for a few people at home, with separate chats for everyone and little to maintain.

Take another one if you need

- **web search, tools, agents or a search through many documents:**
  [Open WebUI](https://github.com/open-webui/open-webui) or
  [LibreChat](https://github.com/danny-avila/LibreChat)
- **only a chat for yourself, and you run llama.cpp:** its server already comes with a good
  [chat app](https://github.com/ggml-org/llama.cpp/tree/master/ui/apps/chat)

## Two ways to use it

| | **Mode 1: single file** | **Mode 2: accounts** |
|---|---|---|
| What you run | just `index.html` | `docker compose up -d` (or plain `node server.js`) |
| Setup | none, open the file or serve it statically | one Docker container, for example on your NAS |
| Users | 1 (your browser) | up to 10 by default, each with username and password |
| Where history lives | your browser's `localStorage` | on the server, per user (`./data`) |
| Best for | personal use, quick testing | several people or several devices |

Both modes share the same interface and features. The app detects by itself which mode it is in.

## Mode 1: single file, no login

Download the source code of the [latest release](https://github.com/MaKla89/ChattyLAN/releases/latest), or clone this repository:

```sh
git clone https://github.com/MaKla89/ChattyLAN
```

Then open `index.html`. Any static file server works:

```sh
cd ChattyLAN
python3 -m http.server 8000
# → open http://localhost:8000
```

You can also just double-click `index.html` and open it directly. This
works as long as the LLM server allows requests from other origins, see
[Connect a language model](#connect-a-language-model). History lives in your
browser's `localStorage`.

Everything works from the single file except **PDF attachments**, which lazy-load the
`vendor/pdf.js` files that ship next to `index.html` — if you keep only the HTML file,
text and image attachments still work and PDFs show a hint to convert them first
(`pdftotext file.pdf`). The font also comes from `vendor/`; without it, your system font is used.

## Mode 2: accounts, with Docker or a NAS

The recommended way to share ChattyLAN with other people on your network.
One container, no dependencies, no build step — the image is published to
`ghcr.io/makla89/chattylan` with every release (amd64 and arm64):

```sh
mkdir chattylan && cd chattylan
curl -O https://raw.githubusercontent.com/MaKla89/ChattyLAN/main/docker-compose.yml
docker compose up -d
# → open http://<nas-ip>:8080 and create your first account
```

Settings are optional and go into a file named `.env` next to it. Copy
[`.env.example`](.env.example) for a start, for example to set `DATA_KEY` or `INITIAL_USER`.

To update to the newest release (`latest`):

```sh
docker compose pull && docker compose up -d
```

To test local changes, clone this repository and build the image from its folder with the self-contained
`compose.build.yaml`:

```sh
docker compose -f compose.build.yaml up -d --build
# → open http://<this-machine>:8081
```

It uses its own container, port (8081) and data folder (`./data-build`), so it can run
next to a deployed copy without touching its chats. Under the same hostname the two share
the login cookie, so signing in to one signs you out of the other; use a private window
to keep both open.

On a **Synology** NAS: *Container Manager → Project → Add*, point it at that folder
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

## Connect a language model

Click the gear, enter the address of your server and choose a model. In the address, use the IP of
the PC that runs the model, not `localhost`, so that it also works from your other devices.

| Server | URL to enter | Notes |
|---|---|---|
| LM Studio | `http://<ip>:1234/v1` | Start the local server in LM Studio. Switch on *Serve on Local Network* and *Enable CORS* in its settings |
| llama.cpp | `http://<ip>:8080/v1` | Bind to LAN: `llama-server -m model.gguf --host 0.0.0.0`. Reasoning: default `--reasoning-format auto` usually populates `reasoning_content`; force it with `--reasoning-format deepseek`. Optional auth: `--api-key KEY` (enter the key in the UI) |
| Ollama | `http://<ip>:11434/v1` | Set `OLLAMA_HOST=0.0.0.0` so that other devices can reach it, and [`OLLAMA_ORIGINS`](https://docs.ollama.com/faq) to the address of ChattyLAN, such as `http://192.168.1.10:8080` |
| Unsloth Studio | `http://<ip>:<port>/v1` | Enable its built-in server; same OpenAI-compatible API |

If a server ever blocks cross-origin requests, set it to allow your browser's origin
(e.g. llama.cpp: `--cors-origins http://localhost:8000`) or serve this UI from the
same machine.

With models that can reason, you can also choose how much they think. See [Reasoning levels](docs/features.md#reasoning-levels).

## Data & privacy

- **Mode 2** (Docker / `server.js`): settings + chat history are stored per user
  under `DATA_DIR/users/<user>.json` — this includes the upstream LLM API key
  entered in the settings dialog. Your browser sends chats only to
  ChattyLAN and to the LLM server you enter. Deleting a user's file wipes their data. Set `DATA_KEY`
  to encrypt these files at rest (AES-256-GCM); by default they are plain JSON.
  Logins, failed logins, logouts and other security events are appended to
  `DATA_DIR/audit.log` with the username and IP address. That file is never
  encrypted. At 5 MB it moves to `audit.log.1`, replacing the previous one; you can
  delete both at any time.
- **Mode 1** (static hosting / `file://`): everything lives in your browser's
  `localStorage`, under keys that start with `chatty.`, including the API key. Chats are sent
  only to the LLM server you enter.

Note: `localStorage` is per browser *and* per origin (`file://` vs `http://localhost:8000`
are different stores; several tabs of the same origin share it and stay in step), and has a ~5–10 MB quota. If it fills up, the app shows a warning
bar — export chats to file (download / MD) or delete old ones. File export/import has no size
limit, so that's also the way to keep very large conversations: export → free space in
the browser → re-import later via Import.

## License

[MIT](LICENSE). The font [Geist](https://github.com/vercel/geist-font) has its own
[license](vendor/geist-LICENSE.txt), and PDFs are read with [pdf.js](https://mozilla.github.io/pdf.js/)
(Apache License 2.0).
