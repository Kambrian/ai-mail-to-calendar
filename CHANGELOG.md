# Changelog

## 1.1.7 — 2026-12-08

- Require HTTPS for user-configured AI and CalDAV endpoints, while allowing HTTP only for loopback services such as local Ollama.
- Reject insecure endpoints when settings are saved and immediately before sending API keys, email data, or CalDAV credentials.

## 1.1.6 — 2026-12-01

- Make the confirmation dialog a conversation: answer questions, ask for clarification, and apply optional field edits while retaining the email context and chat history.
- Use sender, recipient, and Thunderbird account identity information to interpret events from the current user's perspective. This requires the `accountsRead` permission.
- Default event text to the source email's language, independently of the chat language, while supporting explicit translation requests.
- Resolve the displayed email when creating events from the reading pane or a standalone message tab.
- Validate edits before applying them, support clearing optional fields, report actual field changes, and protect manual edits made while an AI request is pending.
