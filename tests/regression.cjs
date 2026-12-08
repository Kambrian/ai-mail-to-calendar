const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
process.env.TZ = 'UTC';
const root = path.resolve(__dirname, '..');
const source = name => fs.readFileSync(path.join(root, name), 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));

function contextApi() {
  const ctx = vm.createContext({});
  vm.runInContext(source('shared/url-security.js'), ctx);
  vm.runInContext(source('shared/mail-context.js'), ctx);
  return vm.runInContext('MailContext', ctx);
}

test('network endpoints require HTTPS except for loopback services', () => {
  const ctx = vm.createContext({ URL });
  vm.runInContext(source('shared/url-security.js'), ctx);
  const validate = vm.runInContext('validateSecureUrl', ctx);
  for (const url of ['https://ai.example.org/v1', 'http://localhost:11434/v1', 'http://127.0.0.1:8080', 'http://[::1]:8080']) {
    assert.doesNotThrow(() => validate(url));
  }
  for (const url of ['http://ai.example.org', 'ftp://ai.example.org', 'ws://ai.example.org', 'not a URL']) {
    assert.throws(() => validate(url), /must use HTTPS|must be a valid HTTPS URL/);
  }
});

const accounts = [{ id: 'work', identities: [
  { name: 'Alex', email: 'alex@example.org' },
  { name: 'Alex alias', email: 'alias@example.org' }
] }, { id: 'private', identities: [{ name: 'Other', email: 'private@example.net' }] }];
const api = { accounts: { list: async () => accounts } };

test('reading-pane and standalone-tab clicks use the displayed email without a selection cache', async () => {
  const calls = [];
  let displayed = { messages: [{ id: 42 }] };
  const ctx = vm.createContext({ browser: {
    menus: { create() {}, onClicked: { addListener() {} } },
    runtime: { onMessage: { addListener() {} } },
    messageDisplay: { getDisplayedMessages: async id => { calls.push(id); return displayed; } },
    mailTabs: { getSelectedMessages: async () => ({ messages: [{ id: 17 }] }) }
  } });
  vm.runInContext(source('background/background.js'), ctx);
  const resolve = vm.runInContext('resolveSourceMessage', ctx);
  for (const tab of [{ id: 3, type: 'mail' }, { id: 4, type: 'messageDisplay' }]) {
    assert.equal((await resolve({ menuItemId: 'email-to-event-content', selectionText: 'selected excerpt', selectedMessages: { messages: [{ id: 999 }] } }, tab)).id, 42);
  }
  assert.deepEqual(calls, [3, 4]);
  displayed = { messages: [] };
  assert.equal(await resolve({ menuItemId: 'email-to-event-content' }, { id: 3 }), null);
  displayed = { messages: [{ id: 42 }, { id: 43 }] };
  assert.equal(await resolve({ menuItemId: 'email-to-event-content' }, { id: 3 }), null);
  assert.equal((await resolve({ menuItemId: 'email-to-event-list', selectedMessages: { messages: [{ id: 9 }] } }, { id: 3 })).id, 9);
  assert.equal((await resolve({ menuItemId: 'email-to-event-list' }, { id: 3 })).id, 17);
});

test('initial extraction sends perspective rules and full context for every provider', async () => {
  for (const provider of ['openai', 'anthropic', 'google']) {
    let request;
    const ctx = vm.createContext({ URL, console, browser: {
      menus: { create() {}, onClicked: { addListener() {} } },
      mailTabs: { onSelectedMessagesChanged: { addListener() {} } },
      runtime: { onMessage: { addListener() {} } },
      permissions: { contains: async () => true }
    }, fetch: async (url, options) => {
      request = JSON.parse(options.body);
      const text = JSON.stringify({ title: 'Send slides to Sam', type: 'task' });
      return { ok: true, json: async () => provider === 'google'
        ? { candidates: [{ content: { parts: [{ thought: true, text: 'reasoning' }, { text }] } }] }
        : provider === 'anthropic' ? { content: [{ type: 'thinking', text: 'reasoning' }, { type: 'text', text }] }
          : { choices: [{ message: { content: text } }] } };
    } });
    vm.runInContext(source('shared/mail-context.js'), ctx);
    vm.runInContext(source('shared/url-security.js'), ctx);
    vm.runInContext(source('background/background.js'), ctx);
    ctx.settings = { aiProvider: provider, aiBaseUrl: 'https://ai.example.org', aiModel: 'test', remoteServicesEnabled: true };
    ctx.email = { from: 'sam@example.net', to: ['alias@example.org'], currentUserRoles: ['to recipient'], text: 'Please send me your slides.' };
    const result = await vm.runInContext('callAI(settings, email)', ctx);
    assert.equal(result.title, 'Send slides to Sam');
    assert.match(JSON.stringify(request), /current user's perspective/);
    assert.match(JSON.stringify(request), /alias@example.org/);
    assert.match(JSON.stringify(request), /to recipient/);
  }
});

test('incoming email identifies recipient alias and excludes unrelated identities', async () => {
  const context = await contextApi().build(api, {
    author: 'Sam <sam@example.net>', recipients: ['Alex <alias@example.org>'],
    folder: { accountId: 'work' }
  }, { headers: {} }, 'Please send me your slides.', null);
  assert.deepEqual(plain(context.currentUserRoles), ['to recipient']);
  assert.equal(context.currentUser.length, 2);
  assert.equal(context.from, 'Sam <sam@example.net>');
  assert.equal(context.text, 'Please send me your slides.');
});

test('outgoing, self-addressed, copied and unknown roles remain distinct', async () => {
  const build = contextApi().build;
  for (const [msg, expected] of [
    [{ author: 'alex@example.org', recipients: ['sam@example.net'] }, ['sender']],
    [{ author: 'alex@example.org', recipients: ['alias@example.org'] }, ['sender', 'to recipient']],
    [{ author: 'sam@example.net', ccList: ['alias@example.org'] }, ['cc recipient']],
    [{ author: 'sam@example.net', bccList: ['alias@example.org'] }, ['bcc recipient']],
    [{ author: 'sam@example.net', recipients: ['someone@example.net'] }, ['unknown']]
  ]) assert.deepEqual(plain((await build(api, msg, { headers: {} }, 'text', null)).currentUserRoles), expected);
});

test('headers provide fallback; selected text excludes unselected body; missing permission is explicit', async () => {
  const helper = contextApi();
  const context = await helper.build({ accounts: { list: async () => { throw new Error('denied'); } } }, {},
    { headers: { from: ['sam@example.net'], to: ['alex@example.org'], cc: ['other@example.net'] } },
    'UNSELECTED PRIVATE BODY', 'selected text');
  assert.deepEqual(plain(context.to), ['alex@example.org']);
  assert.deepEqual(plain(context.currentUserRoles), ['unknown']);
  assert.match(context.identityStatus, /unavailable/);
  assert.doesNotMatch(helper.prompt(context), /UNSELECTED/);
  assert.match(helper.prompt(context), /Quoted or forwarded/);
});

class Element {
  constructor() { this.value = ''; this.children = []; this.listeners = {}; this.dataset = {}; this.classList = { toggle() {} }; this.style = {}; }
  addEventListener(name, handler) { this.listeners[name] = handler; }
  replaceChildren() { this.children = []; }
  appendChild(child) { this.children.push(child); if (!this.value && child.value) this.value = child.value; }
  querySelectorAll() { return []; }
  focus() {}
}

async function dialog(provider = 'openai') {
  const elements = new Map();
  const el = id => { if (!elements.has(id)) elements.set(id, new Element()); return elements.get(id); };
  const initial = { type: 'event', title: 'Meeting', start: '2026-12-02T10:00:00Z', end: '2026-12-02T11:00:00Z', location: 'Room 1', description: 'Original' };
  const params = new URLSearchParams({ data: JSON.stringify(initial), calendars: JSON.stringify([
    { name: 'One', type: 'both' }, { name: 'Two', type: 'both' }
  ]), emailContext: JSON.stringify({ from: 'sam@example.net', to: ['alex@example.org'], currentUserRoles: ['to recipient'], text: 'Please send me your slides.' }) });
  const requests = [];
  const runtimeMessages = [];
  let response = '{}';
  let pending;
  const ctx = vm.createContext({ URL, URLSearchParams, setTimeout, console,
    window: { location: { search: '?' + params }, close() {} },
    document: { getElementById: el, querySelectorAll: () => [], createElement: () => new Element() },
    browser: {
      storage: { local: { get: async () => ({ aiProvider: provider, aiBaseUrl: 'https://ai.example.org/v1', aiModel: 'test', remoteServicesEnabled: true }) } },
      permissions: { contains: async () => true },
      runtime: { sendMessage: async message => runtimeMessages.push(message) }
    },
    fetch: async (url, options) => {
      requests.push(JSON.parse(options.body));
      if (pending) await pending;
      return { ok: true, json: async () => provider === 'google'
        ? { candidates: [{ content: { parts: [{ thought: true, text: 'not JSON' }, { text: response }] } }] }
        : provider === 'anthropic' ? { content: [{ type: 'thinking', text: 'not JSON' }, { type: 'text', text: response }] }
          : { choices: [{ message: { content: response } }] } };
    }
  });
  vm.runInContext(source('shared/mail-context.js'), ctx);
  vm.runInContext(source('shared/url-security.js'), ctx);
  vm.runInContext(source('confirm/confirm.js'), ctx);
  await new Promise(resolve => setImmediate(resolve));
  return { el, requests, runtimeMessages,
    send: async (message, result) => { response = typeof result === 'string' ? result : JSON.stringify(result && !Array.isArray(result) && !Object.hasOwn(result, 'message') ? { message: 'Here is the revised draft.', changes: result } : result); el('aiInput').value = message; return vm.runInContext('sendAiMessage()', ctx); },
    state: () => plain(vm.runInContext('getCurrentFormData()', ctx)),
    messages: () => el('aiChatHistory').children.map(child => child.textContent),
    pause: promise => { pending = promise; }
  };
}

for (const provider of ['openai', 'anthropic', 'google']) {
  test(`${provider}: ordinary chat and clarification preserve fields and carry into the next edit`, async () => {
    const d = await dialog(provider);
    const before = d.state();
    await d.send('Who am I meeting?', { message: 'Sam is the other participant. Is that who you mean?', changes: null });
    assert.equal(d.messages().at(-1), 'Sam is the other participant. Is that who you mean?');
    assert.deepEqual(d.state(), before);
    await d.send('Yes, use that name in the title', { message: 'I have used Sam in the title.', changes: { title: 'Meet with Sam' } });
    assert.equal(d.state().title, 'Meet with Sam');
    assert.match(d.messages().at(-1), /I have used Sam in the title/);
    const turns = provider === 'google' ? d.requests[1].contents : d.requests[1].messages.filter(turn => turn.role !== 'system');
    assert.equal(turns.length, 3);
    assert.match(JSON.stringify(turns[1]), /Is that who you mean/);
    assert.equal(d.requests.length, 2);
  });

  test(`${provider}: applies corrections, clears optional fields, retains context and conversation, submits edited values`, async () => {
    const d = await dialog(provider);
    d.el('calendar').value = 'Two';
    await d.send('Clear end and location, make a task', { type: 'task', end: null, location: null });
    assert.equal(d.el('end').value, '');
    assert.equal(d.state().end, null);
    assert.equal(d.state().location, null);
    assert.equal(d.el('calendar').value, 'Two');
    assert.match(d.messages().at(-1), /Changed: type, end, location/);
    await d.send('Use the sender in the title', { title: 'Send slides to Sam' });
    const request = d.requests[1];
    const turns = provider === 'google' ? request.contents : request.messages.filter(turn => turn.role !== 'system');
    assert.equal(turns.length, 3);
    assert.match(JSON.stringify(request), /Please send me your slides/);
    assert.match(JSON.stringify(request), /Clear end and location/);
    assert.match(JSON.stringify(request), /sam@example.net/);
    await d.el('createBtn').listeners.click();
    assert.equal(d.runtimeMessages[0].eventData.title, 'Send slides to Sam');
    assert.equal(d.runtimeMessages[0].eventData.type, 'task');
    assert.equal(d.runtimeMessages[0].eventData.end, null);
  });
}

test('unchanged data never claims success; malformed responses are atomic; clarification is shown', async () => {
  const d = await dialog();
  const before = d.state();
  await d.send('Keep the title', { title: 'Meeting' });
  assert.match(d.messages().at(-1), /No fields changed/);
  for (const result of [{ title: 'Wrong', start: 'bad' }, { title: 'Wrong', end: '2026-12-01T11:00:00Z' }, { event: { title: 'Wrong' } }, [], 'not JSON']) {
    await d.send('Change it', result);
    assert.deepEqual(d.state(), before);
    assert.match(d.messages().at(-1), /No fields were changed/);
    assert.equal(d.el('aiSendBtn').disabled, false);
    assert.equal(d.el('createBtn').disabled, false);
  }
  await d.send('Move it', { message: 'Which day?', changes: null });
  assert.equal(d.messages().at(-1), 'Which day?');
  assert.deepEqual(d.state(), before);
});

test('repeated Enter sends one request and manual edits during a request are preserved', async () => {
  const d = await dialog();
  let resolve;
  d.pause(new Promise(done => { resolve = done; }));
  const first = d.send('Change title', { title: 'AI title' });
  await d.send('duplicate', { title: 'AI title' });
  assert.equal(d.el('createBtn').disabled, true);
  d.el('title').value = 'Manual title';
  resolve();
  await first;
  assert.equal(d.requests.length, 1);
  assert.equal(d.state().title, 'Manual title');
  assert.match(d.messages().at(-1), /draft changed/);
});
