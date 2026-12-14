import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import { StateMap } from './canvas.jsx';
import { createRuntime } from './runtime.mjs';

const get = id => document.getElementById(id);
const run = get('run');
const status = get('status');
const canvasRoot = get('map');
const map = createRoot(canvasRoot);
const activity = get('events');
let view;
let initialCheckpoint;
let running = false;
let pendingExternal = false;
let runtime;
let handoff = false;

function element(tag, text, className) {
  const result = document.createElement(tag);
  if (text) result.textContent = text;
  if (className) result.className = className;
  return result;
}

function log(kind, message) {
  get('empty-log').hidden = true;
  const entry = element('li', null, 'entry');
  entry.dataset.kind = kind;
  entry.append(element('b', kind), element('span', message));
  activity.prepend(entry);
}

function select(checkpoint) {
  if (!running && !pendingExternal) runtime.select(checkpoint);
}

function focusWhenRendered(node, selection) {
  let attempts = 0;
  function apply() {
    if (view.active !== node.id || view.ownership !== 'You') return;
    const controls = Array.from(node.root.querySelectorAll('[data-map-control]'));
    const control = selection ? controls.find(item => item.dataset.mapControl === selection.control) : controls[0];
    if (!control) return;
    control.focus({ preventScroll: true });
    if (document.activeElement === control) {
      if (typeof selection?.start === 'number') control.setSelectionRange(selection.start, selection.end);
    } else if (++attempts < 12) {
      requestAnimationFrame(apply);
    }
  }
  requestAnimationFrame(apply);
}

function draw(nextView) {
  view = nextView;
  initialCheckpoint ??= view.active;
  run.disabled = running || pendingExternal;
  const active = view.nodes.find(node => node.id === view.active);
  get('active-label').textContent = active.title + ' · ' + view.ownership + ' in control';
  get('map-count').textContent = view.nodes.length + (view.nodes.length === 1 ? ' state' : ' states');
  flushSync(() => map.render(<StateMap view={view} select={select} canvasRoot={canvasRoot} />));
  if (handoff || view.focus) focusWhenRendered(active, view.focus);
  handoff = false;
}

async function invokeAgent(tool, args = {}) {
  try {
    const result = await runtime.invoke(tool, args);
    if (tool === 'expect') {
      log(result.passed ? 'Pass' : 'Fail', args.field + ' = ' + JSON.stringify(args.value)
        + (result.passed ? '' : ' · saw ' + JSON.stringify(result.actual)) + ' · ' + result.checkpoint);
    } else {
      const action = { act: args.control, restore: 'Restored', fork: 'Forked from', observe: 'Observed' }[tool];
      const reuse = result.transition?.reused ? ' · Existing state' : '';
      log('Agent', action + ' → ' + result.title + ' · ' + result.checkpoint + reuse);
    }
    return result;
  } catch (error) {
    log('Error', error.message);
    throw error;
  }
}

function connect() {
  const stream = new EventSource('/api/connect');
  const copySession = get('copy-session');
  let session;
  stream.addEventListener('ready', event => {
    session = JSON.parse(event.data).session;
    copySession.disabled = false;
    copySession.textContent = 'Copy agent session';
    get('connection').textContent = 'Agent API ready · ' + session.slice(0, 8);
  });
  stream.onerror = () => {
    copySession.disabled = true;
    get('connection').textContent = 'Agent API reconnecting…';
  };
  copySession.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(session);
      copySession.textContent = 'Agent session copied';
    } catch {
      status.textContent = 'Could not copy the agent session.';
    }
  });
  stream.addEventListener('command', async event => {
    const command = JSON.parse(event.data);
    let response;
    if (running || pendingExternal) {
      response = { error: 'The workspace is busy. Retry after the current action.' };
    } else {
      pendingExternal = true;
      runtime.setOwnership('Agent');
      try {
        response = { result: await invokeAgent(command.tool, command.args) };
      } catch (error) {
        response = { error: error.message };
      } finally {
        pendingExternal = false;
        runtime.setOwnership('You');
      }
    }
    try {
      await fetch('/api/result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ session: command.session, id: command.id, ...response }),
      });
    } catch {
      log('Error', 'Could not return the result to the agent API.');
    }
  });
}

async function start() {
  const path = new URLSearchParams(location.search).get('app') || '/apps/workshop.mjs';
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin || !url.pathname.startsWith('/apps/')) {
    throw new Error('Use an app module served under /apps/.');
  }
  const app = await import(url.href);
  get('app-title').textContent = app.title;
  runtime = createRuntime({ mount: app.mount, stateKey: app.stateKey, onUpdate: draw });
  status.textContent = 'You’re in control.';
  if (app.runExample) {
    run.hidden = false;
    run.addEventListener('click', async () => {
      running = true;
      runtime.setOwnership('Agent');
      status.textContent = 'Agent is testing the flow…';
      try {
        const handoff = await app.runExample(async (tool, args) => {
          const result = await invokeAgent(tool, args);
          await new Promise(resolve => setTimeout(resolve, 240));
          return result;
        }, initialCheckpoint);
        status.textContent = handoff || 'Agent test complete. You’re in control.';
      } catch (error) {
        status.textContent = 'Agent test stopped. ' + error.message;
      } finally {
        running = false;
        handoff = true;
        runtime.setOwnership('You');
      }
    });
  }
  connect();
}

start().catch(error => {
  get('app-title').textContent = 'App unavailable';
  status.textContent = error.message;
});
