// confirm.js — Confirm popup logic with AI chat

const params = new URLSearchParams(window.location.search);
let eventData, calendars, sourceEmail, emailContext;
const conversation = [];
let aiSettings = null;
let aiSettingsLoaded = false;

try {
  eventData = JSON.parse(params.get("data"));
  sourceEmail = JSON.parse(params.get("sourceEmail") || "null");
  calendars = JSON.parse(params.get("calendars"));
  emailContext = JSON.parse(params.get("emailContext") || "null");
} catch (e) {
  document.body.replaceChildren(Object.assign(document.createElement("p"), {
    textContent: "Error: invalid data passed to confirm dialog."
  }));
  throw e;
}

async function loadAiSettings() {
  try {
    aiSettings = await browser.storage.local.get({
      aiProvider: "openai", aiBaseUrl: "", aiApiKey: "", aiModel: "", aiTimezone: "Asia/Shanghai", remoteServicesEnabled: false
    });
  } catch (error) {
    aiSettings = null;
  } finally {
    aiSettingsLoaded = true;
  }
}

loadAiSettings();

let selectedType = eventData.type || "event";

// Populate fields
function populateFields(data) {
  document.getElementById("title").value = data.title || "";
  document.getElementById("location").value = data.location || "";
  document.getElementById("description").value = data.description || "";
  document.getElementById("start").value = data.start ? toLocalDatetimeStr(data.start) : "";
  document.getElementById("end").value = data.end ? toLocalDatetimeStr(data.end) : "";
}

populateFields(eventData);

// Type toggle
function setType(type) {
  selectedType = type;
  document.querySelectorAll(".type-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.type === type);
  });
  // Always show both start and end, but change labels
  if (type === "task") {
    document.getElementById("startLabel").textContent = "Start";
    document.getElementById("endLabel").textContent = "Due";
  } else {
    document.getElementById("startLabel").textContent = "Start";
    document.getElementById("endLabel").textContent = "End";
  }
  populateCalendars(type);
}

function populateCalendars(type) {
  const calSelect = document.getElementById("calendar");
  const previousCalendar = calSelect.value;
  calSelect.replaceChildren();
  const filtered = calendars.filter(c => c.type === "both" || c.type === type);
  const list = filtered.length > 0 ? filtered : calendars;
  list.forEach(c => {
    const opt = document.createElement("option");
    opt.value = c.name;
    opt.textContent = c.name;
    calSelect.appendChild(opt);
  });
  if (list.some(c => c.name === previousCalendar)) calSelect.value = previousCalendar;
}

setType(selectedType);

document.querySelectorAll(".type-btn").forEach(btn => {
  btn.addEventListener("click", () => setType(btn.dataset.type));
});

// ── AI Chat ─────────────────────────────────────────────
const aiChat = document.getElementById("aiChat");
const aiHistory = document.getElementById("aiChatHistory");
const aiInput = document.getElementById("aiInput");
const aiSendBtn = document.getElementById("aiSendBtn");
const aiToggleBtn = document.getElementById("aiToggleBtn");

aiToggleBtn.addEventListener("click", () => {
  const visible = aiChat.classList.toggle("visible");
  aiToggleBtn.textContent = visible ? "🤖 Hide AI Chat" : "🤖 Chat with AI";
  if (visible) {
    // Show original AI extraction as first message if chat is empty (only system msg)
    if (aiHistory.querySelectorAll(".ai-msg:not(.system)").length === 0) {
      const summary = `Title: ${eventData.title}\nType: ${eventData.type}\nStart: ${eventData.start}\nEnd: ${eventData.end || "(none)"}\nLocation: ${eventData.location || "(none)"}\nDescription: ${eventData.description || "(none)"}`;
      addChatMsg("assistant", `AI extracted:\n${summary}`);
    }
    aiInput.focus();
  }
});

aiSendBtn.addEventListener("click", () => sendAiMessage());
aiInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && !e.shiftKey) {
    e.preventDefault();
    sendAiMessage();
  }
});

async function sendAiMessage() {
  const msg = aiInput.value.trim();
  if (!msg || aiSendBtn.disabled) return;
  if (!aiSettingsLoaded) {
    addChatMsg("system", "AI settings are still loading. Please try again in a moment.");
    return;
  }
  if (!aiSettings) {
    addChatMsg("system", "AI settings not available. Close and retry.");
    return;
  }
  if (!aiSettings.remoteServicesEnabled) {
    addChatMsg("system", "External services are disabled. Open Preferences, review the data-sharing notice, enable external services, and save.");
    return;
  }

  addChatMsg("user", msg);
  conversation.push({ role: "user", content: msg });
  aiInput.value = "";
  aiSendBtn.disabled = true;
  aiSendBtn.textContent = "...";
  document.getElementById("createBtn").disabled = true;

  try {
    // Get current form state
    const currentData = getCurrentFormData();

    const systemPrompt = `You are a conversational assistant helping the user prepare a calendar event or task. Discuss the email and draft normally: interpret corrections in context, answer questions, explain your understanding, and ask a focused follow-up question when unsure. Do not invent details to avoid asking.
Use the source email and full chat history. The user's explicit corrections take precedence over earlier inferred identities or relationships. The current draft contains the latest field values, but its interpretation may be wrong.

Current draft:
${JSON.stringify(currentData, null, 2)}

${MailContext.prompt(emailContext)}

Current time: ${new Date().toISOString()}
Default timezone: ${aiSettings.aiTimezone || "Asia/Shanghai"}

Return a JSON object with two separate parts so the app can display your reply and safely apply edits:
{
  "eventLanguage": "The language to use for event fields, determined from the source email unless the user explicitly requested another language",
  "message": "Your natural conversational reply to the user, including any question or explanation",
  "changes": null
}
Use changes: null when answering, discussing, or asking for clarification without edits. When the user's intent is clear and warrants edits, changes is a partial object containing only the fields to change: title, start, end, location, description, type. You can reply and edit in the same turn.
Preserve unrelated fields. Follow the event/task language rules above when writing or correcting text fields. Dates must be ISO 8601 with timezone. Type must be event or task. Use null to clear end, location, or description. Never clear title or start. Do not claim edits unless you provide them in changes.
Return only the JSON envelope; all user-facing conversation belongs in message.

${MailContext.languageRules}
Source email language identified during extraction: ${eventData.eventLanguage || "not recorded; determine it from the source email text above"}.`;

    const provider = aiSettings.aiProvider || "openai";
    const baseUrl = (aiSettings.aiBaseUrl || "").replace(/\/+$/, "");
    validateSecureUrl(baseUrl, "AI base URL");
    let endpoint, reqHeaders, reqBody;

    if (provider === "anthropic") {
      endpoint = `${baseUrl}/v1/messages`;
      reqHeaders = { "Content-Type": "application/json", "x-api-key": aiSettings.aiApiKey, "anthropic-version": "2023-06-01" };
      reqBody = JSON.stringify({ model: aiSettings.aiModel, max_tokens: 2000, system: systemPrompt, messages: conversation });
    } else if (provider === "google") {
      endpoint = `${baseUrl}/v1beta/models/${aiSettings.aiModel}:generateContent`;
      reqHeaders = { "Content-Type": "application/json", "x-goog-api-key": aiSettings.aiApiKey };
      reqBody = JSON.stringify({ system_instruction: { parts: [{ text: systemPrompt }] }, contents: conversation.map(turn => ({ role: turn.role === "assistant" ? "model" : "user", parts: [{ text: turn.content }] })), generationConfig: { maxOutputTokens: 2000, temperature: 0.1 } });
    } else {
      endpoint = `${baseUrl}/chat/completions`;
      reqHeaders = { "Content-Type": "application/json", "Authorization": `Bearer ${aiSettings.aiApiKey}` };
      reqBody = JSON.stringify({ model: aiSettings.aiModel, messages: [{ role: "system", content: systemPrompt }, ...conversation], max_tokens: 2000, temperature: 0.1 });
    }

    if (!await ensureHostPermission(endpoint)) {
      addChatMsg("system", "Permission for this AI server was not granted. Open Preferences and save the settings first.");
      return;
    }

    const resp = await fetch(endpoint, { method: "POST", headers: reqHeaders, body: reqBody });

    if (!resp.ok) {
      const err = await resp.text();
      addChatMsg("system", `Error: ${resp.status} ${err.substring(0, 150)}`);
      return;
    }

    const data = await resp.json();
    let content = "";
    if (provider === "anthropic") content = (data.content || []).filter(block => block.type === "text").map(block => block.text).join("\n");
    else if (provider === "google") content = (data.candidates?.[0]?.content?.parts || []).filter(part => !part.thought).map(part => part.text || "").join("\n");
    else content = data.choices?.[0]?.message?.content || "";

    // Strip think blocks and code fences
    content = content.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
    content = content.replace(/<think>[\s\S]*/gi, "").trim();

    const parsed = extractJSON(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)
        || typeof parsed.message !== "string" || !parsed.message.trim()
        || !Object.hasOwn(parsed, "changes")) {
      throw new Error("AI returned an invalid reply. No fields were changed.");
    }
    const reply = parsed.message.trim();
    if (parsed.changes === null) {
      addChatMsg("assistant", reply);
      conversation.push({ role: "assistant", content: JSON.stringify(parsed) });
      return;
    }
    if (typeof parsed.changes !== "object" || Array.isArray(parsed.changes)) {
      throw new Error("AI returned invalid changes. No fields were changed.");
    }
    if (Object.keys(parsed.changes).length === 0) {
      addChatMsg("assistant", reply);
      conversation.push({ role: "assistant", content: JSON.stringify({ message: reply, changes: null }) });
      return;
    }
    const adjusted = validateAdjustment(parsed.changes, currentData);
    if (JSON.stringify(getCurrentFormData()) !== JSON.stringify(currentData)) {
      throw new Error("The draft changed while AI was responding. Send your request again to adjust the current draft.");
    }
    populateFields(adjusted);
    if (adjusted.type !== selectedType) setType(adjusted.type);
    const applied = getCurrentFormData();
    const changes = Object.keys(currentData).filter(key => currentData[key] !== applied[key]);
    const status = changes.length
      ? `Changed: ${changes.join(", ")}. Review the draft and click Create when ready.`
      : "No fields changed.";
    addChatMsg("assistant", `${reply}\n\n${status}`);
    conversation.push({ role: "assistant", content: JSON.stringify({ message: reply, changes: parsed.changes, actualDraft: applied }) });
  } catch (e) {
    addChatMsg("system", `Error: ${e.message}`);
  } finally {
    aiSendBtn.disabled = false;
    aiSendBtn.textContent = "Send";
    document.getElementById("createBtn").disabled = false;
  }
}

async function ensureHostPermission(url) {
  try {
    const origin = new URL(url).origin;
    const origins = [`${origin}/*`];
    if (await browser.permissions.contains({ origins })) return true;
    return await browser.permissions.request({ origins });
  } catch {
    return false;
  }
}

function addChatMsg(role, text) {
  const div = document.createElement("div");
  div.className = `ai-msg ${role}`;
  div.textContent = text;
  aiHistory.appendChild(div);
  aiHistory.scrollTop = aiHistory.scrollHeight;
}

function getCurrentFormData() {
  const start = document.getElementById("start").value;
  const end = document.getElementById("end").value;
  return {
    type: selectedType,
    title: document.getElementById("title").value.trim(),
    start: start ? new Date(start).toISOString() : null,
    end: end ? new Date(end).toISOString() : null,
    location: document.getElementById("location").value.trim() || null,
    description: document.getElementById("description").value.trim() || null
  };
}

// Validate the entire response before changing any controls.
function validateAdjustment(parsed, current) {
  const keys = ["title", "start", "end", "location", "description", "type"];
  if (!keys.some(key => Object.hasOwn(parsed, key))) {
    throw new Error("AI returned no supported event fields. No fields were changed.");
  }
  const next = { ...current };
  for (const key of keys) {
    if (!Object.hasOwn(parsed, key)) continue;
    const value = parsed[key];
    if (key === "type") {
      if (!["event", "task"].includes(value)) throw new Error("AI returned an invalid type. No fields were changed.");
      next[key] = value;
    } else if (key === "start" || key === "end") {
      if (value === null && key === "end") {
        next[key] = null;
      } else {
        if (typeof value !== "string" || !/T.*(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) || !Number.isFinite(new Date(value).getTime())) {
          throw new Error(`AI returned an invalid ${key} time. No fields were changed.`);
        }
        next[key] = new Date(value).toISOString();
      }
    } else {
      if (value !== null && typeof value !== "string") throw new Error(`AI returned an invalid ${key}. No fields were changed.`);
      if (key === "title" && !value?.trim()) throw new Error("AI returned an empty title. No fields were changed.");
      next[key] = value?.trim() || null;
    }
  }
  if (next.type === "event" && next.start && next.end && new Date(next.end) < new Date(next.start)) {
    throw new Error("AI returned an end before the start. No fields were changed.");
  }
  return next;
}

function extractJSON(text) {
  let cleaned = text.replace(/^[\s\S]*?```(?:json)?\s*\n?/i, "").replace(/\n?\s*```[\s\S]*$/i, "").trim();
  try { return JSON.parse(cleaned); } catch { /* Try the next JSON parsing strategy. */ }
  try { return JSON.parse(text.trim()); } catch { /* Try the next JSON parsing strategy. */ }
  const match = text.match(/\{[\s\S]*\}/);
  if (match) { try { return JSON.parse(match[0]); } catch { /* Try the next JSON parsing strategy. */ } }
  return null;
}

// ── Create Button ───────────────────────────────────────
document.getElementById("createBtn").addEventListener("click", async () => {
  const title = document.getElementById("title").value.trim();
  const start = document.getElementById("start").value;
  const end = document.getElementById("end").value;
  const location = document.getElementById("location").value.trim();
  const description = document.getElementById("description").value.trim();
  const calName = document.getElementById("calendar").value;

  if (!title) { showError("Title is required."); return; }
  if (!start) { showError("Start date/time is required."); return; }

  const data = {
    type: selectedType,
    title,
    start: new Date(start).toISOString(),
    end: end ? new Date(end).toISOString() : null,
    location: location || null,
    description: description || null,
    sourceEmail: sourceEmail || null
  };

  await browser.runtime.sendMessage({
    action: "createEvent",
    calendarName: calName,
    eventData: data
  });

  window.close();
});

document.getElementById("cancelBtn").addEventListener("click", () => window.close());

function toLocalDatetimeStr(isoStr) {
  try {
    const d = new Date(isoStr);
    if (!Number.isFinite(d.getTime())) return "";
    const pad = n => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  } catch { return ""; }
}

function showError(msg) {
  const el = document.getElementById("error");
  el.textContent = msg;
  el.style.display = "block";
  setTimeout(() => { el.style.display = "none"; }, 3000);
}
