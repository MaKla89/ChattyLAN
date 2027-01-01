# ChattyLAN in detail

Everything the app can do, with its limits. The short version is in the [README](../README.md).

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
  server, up to 10 users by default (see the [README](../README.md#mode-2-accounts-with-docker-or-a-nas))
- **Admin user** (Mode 2): the `INITIAL_USER` account gets a *Users* button in the
  header that lists all registered users with their last login date/time
- **Version number** at the bottom of the sidebar and on the login screen

## Reasoning levels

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
