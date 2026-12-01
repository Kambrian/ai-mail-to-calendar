# AI Mail to Calendar — Thunderbird Extension

Create calendar events or tasks from emails using AI-powered parsing. Right-click any email, and AI extracts the title, date/time, location, and description — then writes directly to your CalDAV calendar.

- **Author:** [Jiaxin Han](jiaxin.han@sjtu.edu.cn)  
- **Built with:** [OpenClaw](https://openclaw.ai) along with gpt and claude 
- **License:** MIT
---

## Features

- 📧 **Right-click any email** → "Create Event/Task from Email"
- ✨ **AI-powered extraction** — automatically parses title, dates, location, description
- 📅 **Event or Task** — toggle between VEVENT and VTODO
- 🤖 **Chat with AI** — follow-up chat retains email context and conversation, validates corrections, and reports which draft fields changed
- 🌐 **Email language by default** — event text follows the source email; chatting in another language does not translate it. Explicit translation requests are supported.
- 👤 **Email perspective** — uses sender, recipients, and the running Thunderbird profile's identities to distinguish the current user's role; no user identities are hard-coded
- 📋 **Unified CalDAV accounts** — configure once, auto-routes events and tasks to the right collection
- 🔍 **Auto-Discover** — automatically finds calendar and task collections on your CalDAV server (with safer filtering to avoid mail folders like Inbox/Trash)
- 📝 **Selected text support** — select text in an email body and send only that excerpt with the message headers and identity context
- 📖 **Reading-pane support** — resolves the displayed email directly, including standalone message tabs; no cached list selection is required
- 🔗 **Source email link** — created events/tasks include a source email link via iCal `URL` field (`mid:`)
- 🔄 **Progress window** — persistent status display during AI parsing and CalDAV writing
- 🔒 **Explicit external-services opt-in** — AI and CalDAV network requests stay blocked until enabled in Preferences

## Installation

### From Thunderbird Add-ons Website
1. Open Thunderbird → **Add-ons and Themes** (`Ctrl+Shift+A`)
2. Search for "[AI Mail to Calendar](https://addons.thunderbird.net/en-GB/thunderbird/addon/ai-mail-to-calendar/)" 
3. Click **Add to Thunderbird**

### From GitHub Release (.xpi)
1. Download the latest `.xpi` from [Releases](https://github.com/Kambrian/ai-mail-to-calendar/releases)
2. Open Thunderbird → **Add-ons and Themes** (`Ctrl+Shift+A`)
3. Click ⚙️ gear icon → **Install Add-on From File**
4. Select the downloaded `.xpi` file
---

## Configuration

After installing, go to **Add-ons → AI Mail to Calendar → Preferences** (or right-click the extension → **Preferences**).

Before using AI parsing, CalDAV testing/discovery, or calendar creation, enable
**External services and data sharing** in Preferences. This opt-in is disabled
by default and explains what data is sent to the configured services.

### 🤖 AI Configuration

The plugin supports three AI provider types:

| Provider | API Format | Default Base URL |
|----------|-----------|------------------|
| **OpenAI-compatible** | `/v1/chat/completions` | `https://api.openai.com/v1` |
| **Anthropic (Claude)** | `/v1/messages` | `https://api.anthropic.com` |
| **Google Gemini** | `generateContent` | `https://generativelanguage.googleapis.com` |

Select your provider from the dropdown — the Base URL and Model ID will auto-fill with sensible defaults.

| Field | Description | Example |
|-------|-------------|---------|
| **Provider** | API type | `OpenAI-compatible` |
| **Base URL** | API endpoint (without trailing slash) | `https://api.openai.com/v1` |
| **API Key** | Your API key | `sk-...` |
| **Model ID** | Model to use | `gpt-4o-mini` |
| **Default Timezone** | Timezone for date parsing | `Asia/Shanghai` |

#### OpenAI-compatible Providers

Any provider that supports the `/v1/chat/completions` endpoint works with the "OpenAI-compatible" option:

| Provider | Base URL | Notes |
|----------|----------|-------|
| OpenAI | `https://api.openai.com/v1` | Any GPT model |
| DeepSeek | `https://api.deepseek.com/v1` | Cost-effective |
| [Requesty](https://app.requesty.ai/join?ref=72171fe4) | `https://router.requesty.ai/v1` | Multi-provider router |
| Local (Ollama) | `http://localhost:11434/v1` | Self-hosted |
| Any OpenAI-compatible | `https://your-server.com/v1` | Custom endpoint |

> **Tip:** Click **Test AI Connection** to verify your configuration. The test shows the endpoint, model, response, and latency.

The test button is active when the required AI settings are present. If external
services are not enabled and saved first, the add-on blocks the request.

### 📅 CalDAV Account Configuration

Add your CalDAV accounts. Each account represents one CalDAV server with both calendar and task collections.

| Field | Description | Example |
|-------|-------------|---------|
| **Account Name** | Display label | `Work Calendar` |
| **CalDAV Base URL** | Parent URL containing your collections | `https://mail.sjtu.edu.cn/dav/user@sjtu.edu.cn` |
| **Username** | CalDAV auth username | `user@sjtu.edu.cn` |
| **Password** | CalDAV auth password | `••••••••` |
| **Events Collection Path** | Subfolder for events | `Calendar` |
| **Tasks Collection Path** | Subfolder for tasks | `Tasks` |

#### Auto-Discover

Click **🔍 Auto-Discover** after entering the Base URL and credentials. The plugin will query the server (using CalDAV `PROPFIND`) and automatically populate the Events and Tasks collection paths.

> **Note:** Auto-Discover now applies safer folder filtering and avoids common mail/system folders (e.g. `Inbox`, `Trash`, `Drafts`, `Sent`) when selecting CalDAV collections.

#### Test Connection

Click **🔗 Test Connection** to verify each account. The test checks:
- ✅ Authentication (username/password)
- ✅ Events collection accessibility
- ✅ Tasks collection accessibility
- ✅ Supported component types (VEVENT, VTODO)

---

## Usage

### Creating an Event/Task from the Message List
1. Select an email in your inbox
2. Right-click → **Create Event/Task from Email**
3. Wait for AI to parse (progress window shows status)
4. Review and edit in the confirm dialog
5. Toggle **📅 Event** or **✅ Task**
6. Select target calendar
7. Click **Create**

### Creating from Inside an Email
1. Open an email to read it
2. **Optionally** select specific text in the email body
3. Right-click → **Create Event/Task from Email**
4. If text was selected, only that text is sent to AI
5. Same confirm flow as above

### Using "Chat with AI"
If AI didn't parse correctly:
1. Click **🤖 Chat with AI** in the confirm dialog
2. The chat panel opens showing the original AI extraction
3. Type your correction, e.g.:
   - "Start should be now, deadline is April 20"
   - "Change title to Team Meeting"
   - "This is an event, not a task"
   - "Add location: Room 301"
4. AI replies in chat. It can answer questions, discuss the email, or ask for clarification. When it edits the draft, it also lists the fields that actually changed.
5. Review and click **Create**

Chat adjusts the open draft. It does not edit an event that has already been saved.
The add-on uses the `accountsRead` permission to identify the current user from
Thunderbird account identities, including aliases. Unknown relationships remain
explicitly unknown.

---

## Privacy and Network Access

No AI or CalDAV network request is made until **External services and data
sharing** is explicitly enabled and saved in Preferences.

When enabled, AI parsing sends the selected email subject, sender, To/Cc/Bcc
recipients available on the message, sent date, and either selected body text or
up to the first 3,000 characters of extracted body text to the configured AI
endpoint. It also includes names and addresses from identities on the message
account and matching identities from other accounts to establish the current
user's role. Unrelated account identities are excluded. AI adjustment requests
send the same email context, the current event/task draft, and the conversation
in the open dialog. Chat is held in memory for that dialog, not saved as a log.

CalDAV testing, discovery, and creation send requests to the configured CalDAV
server. Calendar creation sends the approved event/task fields and CalDAV
credentials to that server. Created items may include a `mid:` URL reference to
the source email when a Message-ID is available.

AI API keys and CalDAV credentials are stored in Thunderbird extension local
storage. Google Gemini API keys are sent in request headers, not URL query
strings.

---

## Compatibility

- **Thunderbird:** 128+ (Manifest V3 MailExtension)
- **Tested on:** Thunderbird 140.9.0esr (Ubuntu)
- **CalDAV servers:** Any standard CalDAV server (Nextcloud, Radicale, Baikal, iCloud, SOGo, Zimbra, etc.)

---

## Building from Source

```bash
# Clone
git clone https://github.com/Kambrian/ai-mail-to-calendar.git
cd ai-mail-to-calendar

# Build a clean XPI from an explicit source allowlist
python3 scripts/build_xpi.py
# Output: dist/ai-mail-to-calendar-<version>.xpi

# Run regression checks (Node.js 18+)
node tests/regression.cjs
```

The build script deliberately includes only runtime files, so it cannot package
source-control metadata, documentation, a prior `.xpi`, or other local artifacts.

---

## Project Structure

```
ai-mail-to-calendar/
├── manifest.json              # Extension manifest (MV3, Thunderbird 128+)
├── README.md                  # This file
├── LICENSE                    # MIT License
├── icons/
│   ├── icon48.png             # Toolbar icon (48x48)
│   └── icon96.png             # High-DPI icon (96x96)
├── background/
│   └── background.js          # Context menus, AI calls, CalDAV writer, progress management
├── options/
│   ├── options.html           # Settings UI
│   └── options.js             # Settings logic (AI config, CalDAV accounts, test/discover)
├── confirm/
│   ├── confirm.html           # Event/task confirm & edit dialog
│   └── confirm.js             # Confirm logic with AI chat
└── progress/
    ├── progress.html          # Progress/status window
    └── progress.js            # Progress updates listener
```
