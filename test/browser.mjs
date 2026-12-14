import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import strict from 'node:assert/strict';
const profile = await mkdtemp(join(tmpdir(), 'mockup-maps-chrome-'));
const executable = process.env.MOCKUP_MAPS_CHROME || (process.platform === 'darwin'
  ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  : 'google-chrome');
const chrome = spawn(executable, [
  '--headless=new', '--remote-debugging-pipe', '--no-first-run', '--disable-background-networking',
  '--window-size=1440,1000',
  '--user-data-dir=' + profile, 'about:blank',
], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
let id = 0;
let buffer = '';
const pending = new Map();
const errors = [];
chrome.stdio[4].setEncoding('utf8');
chrome.stdio[4].on('data', data => {
  buffer += data;
  const messages = buffer.split('\0');
  buffer = messages.pop();
  for (const value of messages) {
    const message = JSON.parse(value);
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails);
    const call = pending.get(message.id);
    if (!call) continue;
    pending.delete(message.id);
    if (message.error) call.reject(new Error(message.error.message));
    else call.resolve(message.result);
  }
});
function send(method, params = {}, sessionId) {
  return new Promise((resolve, reject) => {
    const callId = ++id;
    pending.set(callId, { resolve, reject });
    chrome.stdio[3].write(JSON.stringify({ id: callId, method, params, sessionId }) + '\0');
  });
}
const hosted = Boolean(process.env.MOCKUP_MAPS_URL);
const base = process.env.MOCKUP_MAPS_URL || 'http://127.0.0.1:' + (process.env.MOCKUP_MAPS_PORT || '4173');
const timeout = setTimeout(() => { chrome.kill(); process.exit(1); }, 20000);
try {
  await once(chrome, 'spawn');
  const health = await fetch(base + '/health');
  strict.deepEqual(await health.json(), { ok: true });
  const { targetInfos } = await send('Target.getTargets');
  const { sessionId } = await send('Target.attachToTarget', { targetId: targetInfos.find(target => target.type === 'page').targetId, flatten: true });
  await send('Runtime.enable', {}, sessionId);
  await send('Page.navigate', { url: base }, sessionId);
  async function evaluate(expression) {
    const result = await send('Runtime.evaluate', { expression, returnByValue: true }, sessionId);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
    return result.result.value;
  }
  async function until(expression) {
    for (let i = 0; i < 100; i++) {
      if (await evaluate(expression)) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('Timed out waiting for ' + expression);
  }
  await until("document.querySelector('#connection')?.textContent.includes('API ready')");
  await evaluate("document.querySelector('#run').click()");
  await until("document.querySelector('#status').textContent.includes('restored and ready')");
  const selected = '.map-node[aria-current=step]';
  const value = field => evaluate('document.querySelector(' + JSON.stringify(selected + ' input[name=' + field + ']') + ')?.value');
  const activeId = () => evaluate('document.querySelector(' + JSON.stringify(selected) + ')?.dataset.checkpoint');
  const nodes = () => evaluate("document.querySelectorAll('.map-node').length");
  const click = (id, control) => evaluate('document.querySelector('
    + JSON.stringify('[data-checkpoint=' + id + '] [data-map-control=' + control + ']') + ').click()');
  async function pointerClick(id, control) {
    const selector = JSON.stringify('[data-checkpoint=' + id + '] [data-map-control=' + control + ']');
    const center = `(() => {
      const button = document.querySelector(${selector});
      const bounds = button.getBoundingClientRect();
      const x = bounds.x + bounds.width / 2, y = bounds.y + bounds.height / 2;
      return button.contains(document.elementFromPoint(x, y)) && { x, y };
    })()`;
    await until(center);
    const position = await evaluate(center);
    await send('Input.dispatchMouseEvent', { type: 'mousePressed', button: 'left', clickCount: 1, ...position }, sessionId);
    await send('Input.dispatchMouseEvent', { type: 'mouseReleased', button: 'left', clickCount: 1, ...position }, sessionId);
  }

  strict.equal(await evaluate("document.querySelectorAll('#events [data-kind=Pass]').length"), 7);
  strict.equal(await value('name'), 'Alex Rivera');
  strict.equal(await value('email'), 'alex@example.com');
  await until("document.activeElement.name === 'name'");
  strict.equal(await nodes(), 4);
  await until("document.querySelectorAll('.react-flow__edge').length === 3");
  const form = await activeId();
  console.log('PASS: agent drove the live map, verified the review and restored the form with a handoff.');

  await evaluate("document.querySelector('.react-flow__controls-fitview').click()");
  await evaluate("window.originalWorkshopButton = document.querySelector('[data-checkpoint=s1] [data-map-control=choose-ticket]')");
  await pointerClick('s1', 'choose-ticket');
  strict.equal(await activeId(), 's2');
  strict.equal(await nodes(), 4);
  strict.equal(await evaluate("window.originalWorkshopButton === document.querySelector('[data-checkpoint=s1] [data-map-control=choose-ticket]')"), true);
  await click('s2', 'online');
  const onlineNode = await activeId();
  strict.notEqual(form, onlineNode);
  strict.equal(await nodes(), 5);
  await until("document.querySelectorAll('.react-flow__edge').length === 4");
  await click('s2', 'online');
  strict.equal(await activeId(), onlineNode);
  strict.equal(await nodes(), 5);
  await click(form, 'review');
  strict.equal(await activeId(), 's4');
  strict.equal(await nodes(), 5);
  console.log('PASS: controls inside earlier nodes opened existing states and added one distinct checkout branch.');

  await evaluate("const edit = document.querySelector('[data-checkpoint=s3] input[name=name]'); edit.focus(); edit.value = 'Taylor'; edit.dispatchEvent(new Event('input', {bubbles:true}));");
  await until("document.activeElement.value === 'Taylor'");
  const draft = await activeId();
  strict.notEqual(form, draft);
  strict.equal(await evaluate("document.querySelector('[data-checkpoint=s3] input[name=name]').value"), 'Alex Rivera');
  await click(draft, 'review');
  strict.equal(await evaluate("document.querySelector('[aria-current=step] [data-value=name]').textContent"), 'Taylor');
  strict.equal(await evaluate("document.querySelector('[data-checkpoint=s4] [data-value=name]').textContent"), 'Alex Rivera');
  console.log('PASS: editing from an earlier tested card preserved it and mounted an editable draft branch.');

  await evaluate("Object.defineProperty(navigator.clipboard, 'writeText', { value: value => { window.copiedSession = value; return Promise.resolve(); } }); document.querySelector('#copy-session').click()");
  const session = await evaluate('window.copiedSession');
  strict.match(session, /^[0-9a-f-]{36}$/);
  const listing = await fetch(base + '/api/sessions');
  if (hosted) {
    strict.equal(listing.status, 404);
    strict.equal((await listing.text()).includes(session), false);
    const crossOrigin = await fetch(base + '/api/tools', {
      method: 'POST',
      headers: { Origin: 'https://example.com', 'Content-Type': 'application/json' },
      body: JSON.stringify({ session, tool: 'observe' }),
    });
    strict.equal(crossOrigin.status, 403);
  } else {
    strict.ok((await listing.json()).sessions.includes(session));
  }
  async function tool(tool, args = {}, status = 200) {
    const response = await fetch(base + '/api/tools', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ session, tool, args }),
    });
    const payload = await response.json();
    strict.equal(response.status, status, payload.error);
    return payload;
  }
  const { result: observed } = await tool('observe', { checkpoint: draft });
  strict.equal(observed.values.name, 'Taylor');
  const restored = await tool('restore', { checkpoint: 's2' });
  strict.equal(restored.result.title, 'Choose a ticket');
  await tool('act', { control: 'online', atRevision: observed.revision }, 422);
  const reused = await tool('act', { control: 'online', checkpoint: 's2', atRevision: restored.result.revision });
  strict.equal(reused.result.checkpoint, onlineNode);
  strict.equal(reused.result.values.attendance, 'Online');
  strict.equal(reused.result.transition.reused, true);
  await tool('fork', { checkpoint: 's2' });
  const duplicate = await tool('act', { control: 'online' });
  strict.notEqual(duplicate.result.checkpoint, onlineNode);
  strict.equal(duplicate.result.transition.reused, false);
  const result = await tool('expect', { field: 'value.attendance', value: 'Online' });
  strict.equal(result.result.passed, true);
  const failed = await tool('expect', { field: 'value.attendance', value: 'In person' });
  strict.equal(failed.result.passed, false);
  await tool('restore', { checkpoint: draft });
  strict.equal(await value('name'), 'Taylor');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true }, sessionId);
  strict.equal(await evaluate("document.documentElement.scrollWidth === innerWidth"), true);
  strict.deepEqual(errors, []);
  console.log('PASS: external agent API observed, forked, rejected a stale action, drove online registration, checked pass/fail, and restored the user’s draft.');
  console.log('PASS: 390px layout had no page overflow, and Chrome reported no uncaught application errors.');
} finally {
  clearTimeout(timeout);
  if (chrome.exitCode === null && chrome.signalCode === null && chrome.pid) {
    const exited = once(chrome, 'exit');
    chrome.kill();
    await exited;
  }
  await rm(profile, { recursive: true, force: true });
}
