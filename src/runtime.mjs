const controlsSelector = '[data-map-control]';

function available(element) {
  return element.getClientRects().length > 0 && getComputedStyle(element).visibility === 'visible'
    && !element.matches(':disabled, [aria-disabled=true]');
}

function describeControl(element) {
  const fillable = element.matches('textarea, input:is([type=text], [type=email], [type=search], [type=tel], [type=url], :not([type]))');
  return {
    id: element.dataset.mapControl,
    label: element.getAttribute('aria-label') || element.labels?.[0]?.textContent.trim() || element.textContent.trim(),
    action: fillable ? 'fill' : 'click',
    ...(fillable ? { value: element.value } : {}),
  };
}

function keyFor(state) {
  return JSON.stringify(state, (_, value) => {
    if (value && Object.getPrototypeOf(value) === Object.prototype) {
      return Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]]));
    }
    return value;
  });
}

export function createRuntime({ mount, stateKey = keyFor, onUpdate }) {
  const nodes = new Map();
  let active;
  let nextId = 1;
  let actor = 'You';
  let revision = 0;
  let ownership = 'You';
  let forcedFork;

  function observe(node = active) {
    const controls = Array.from(node.root.querySelectorAll(controlsSelector))
      .filter(available)
      .map(describeControl);
    return {
      checkpoint: node.id,
      revision,
      ...node.app.describe(),
      controls,
      children: node.children.map(child => ({ checkpoint: child.id, action: child.label, title: child.app.describe().title })),
    };
  }

  function publish(stateChanged = true, focus) {
    if (stateChanged) revision += 1;
    onUpdate({
      active: active.id,
      ownership,
      focus,
      nodes: Array.from(nodes.values()).map(node => ({
        id: node.id,
        parent: node.parent,
        label: node.label,
        actor: node.actor,
        title: node.app.describe().title,
        root: node.root,
        checks: node.checks.slice(),
      })),
    });
  }

  function createNode(parent, label, entry) {
    const root = document.createElement('div');
    root.className = 'node-app';
    const node = {
      id: 's' + nextId++,
      root,
      parent: parent?.id ?? null,
      label,
      actor,
      entry,
      children: [],
      checks: [],
    };
    node.app = mount(root, { changed: options => {
      if (nodes.has(node.id) && !node.restoring) node.lastTransition = changed(node, options);
    } });
    root.addEventListener('click', event => reopenFromClick(node, event), { capture: true });
    if (entry) node.app.restore(structuredClone(entry.state));
    node.state = structuredClone(node.app.snapshot());
    if (parent) parent.children.push(node);
    nodes.set(node.id, node);
    return node;
  }

  function reopenFromClick(source, event) {
    const control = event.target.closest(controlsSelector);
    if (!control || control.dataset.mapReplay === 'evaluate' || forcedFork === source) return;
    const from = stateKey(source.state);
    const action = control.dataset.mapControl;
    const existing = source.children.find(child => child.entry.from === from && child.entry.action === action);
    if (!existing) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    source.lastTransition = { from: source.id, to: existing.id, action, reused: true };
    select(existing);
  }

  function changed(source, { label = 'Update', action = label, checkpoint = true } = {}) {
    const after = structuredClone(source.app.snapshot());
    const to = stateKey(after);
    const from = stateKey(source.state);
    const force = forcedFork === source;
    if (force) forcedFork = undefined;
    if (from === to && !force) {
      select(source);
      return undefined;
    }

    if (!checkpoint && !force && !source.children.length && !source.checks.length) {
      source.state = after;
      active = source;
      publish();
      return undefined;
    }

    const focused = document.activeElement;
    const focus = actor === 'You' && !checkpoint && source.root.contains(focused)
      ? { control: focused.dataset.mapControl, start: focused.selectionStart, end: focused.selectionEnd }
      : undefined;
    const existing = !force && source.children.find(child =>
      child.entry.from === from && child.entry.to === to && child.entry.action === action,
    );
    source.restoring = true;
    try {
      source.app.restore(structuredClone(source.state));
    } finally {
      source.restoring = false;
    }
    active = existing || createNode(source, label, { from, to, action, state: after });
    publish(true, focus);
    return { from: source.id, to: active.id, action, reused: Boolean(existing) };
  }

  function select(node, force = false) {
    if (force) forcedFork = node;
    if (active !== node || force) {
      active = node;
      publish();
    }
  }

  function getNode(id) {
    const node = id === undefined ? active : nodes.get(id);
    if (!node) throw new Error('Unknown checkpoint: ' + id);
    return node;
  }

  function selectCheckpoint(id, force = false) {
    const node = getNode(id);
    forcedFork = undefined;
    select(node, force);
    return observe();
  }

  function expect({ field, value, checkpoint }) {
    const node = getNode(checkpoint);
    const { title, values = {} } = node.app.describe();
    let actual;
    if (field === 'title') {
      actual = title;
    } else if (typeof field === 'string' && field.startsWith('value.')) {
      const key = field.slice(6);
      actual = Object.hasOwn(values, key) ? values[key] : undefined;
    } else {
      throw new Error('Use title or value.<key> from observe.');
    }
    const passed = actual !== undefined && Object.is(actual, value);
    const check = { field, expected: value, actual: actual ?? null, passed };
    node.checks.push(check);
    publish(false);
    return { checkpoint: node.id, ...check };
  }

  async function act({ control, action = 'click', value, checkpoint, atRevision }) {
    if (atRevision !== undefined && atRevision !== revision) {
      throw new Error('The app changed. Observe it again before acting.');
    }
    const node = getNode(checkpoint);
    const element = Array.from(node.root.querySelectorAll(controlsSelector)).find(
      item => item.dataset.mapControl === control && available(item),
    );
    if (!element) throw new Error('Control is unavailable: ' + control);
    const spec = describeControl(element);
    if (action !== spec.action || (action === 'fill' && typeof value !== 'string')) {
      throw new Error('Invalid action for ' + control);
    }
    select(node);
    const before = revision;
    node.lastTransition = undefined;
    if (action === 'fill') {
      const prototype = element.matches('textarea') ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(prototype, 'value').set.call(element, value);
      element.dispatchEvent(new Event('input', { bubbles: true }));
      element.dispatchEvent(new Event('change', { bubbles: true }));
    } else {
      element.click();
    }
    await node.app.settle?.();
    if (revision === before) {
      node.lastTransition ??= changed(node, { label: spec.label, action: control, checkpoint: false });
    }
    return { ...observe(), ...(node.lastTransition ? { transition: node.lastTransition } : {}) };
  }

  const handlers = {
    observe: ({ checkpoint }) => observe(getNode(checkpoint)),
    act,
    expect,
    restore: ({ checkpoint }) => selectCheckpoint(checkpoint),
    fork: ({ checkpoint }) => selectCheckpoint(checkpoint, true),
  };
  let queue = Promise.resolve();

  function invoke(tool, args = {}, caller = 'Agent') {
    const operation = queue.then(async () => {
      if (!Object.hasOwn(handlers, tool)) throw new Error('Unknown tool: ' + tool);
      actor = caller;
      try {
        return await handlers[tool](args);
      } finally {
        actor = 'You';
      }
    });
    queue = operation.catch(() => {});
    return operation;
  }

  active = createNode(null, 'Start');
  publish();
  return {
    invoke,
    select(id) {
      select(getNode(id));
    },
    setOwnership(value) {
      ownership = value;
      publish(false);
    },
  };
}
