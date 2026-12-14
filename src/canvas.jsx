import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Background, Controls, Handle, MarkerType, Position, ReactFlow,
  useNodesInitialized, useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';

function MockupNode({ id, data }) {
  const { node, active, busy, select } = data;
  const slot = useRef(null);
  useLayoutEffect(() => {
    slot.current.appendChild(node.root);
    return () => node.root.remove();
  }, [node.root]);
  const passed = node.checks.filter(check => check.passed).length;

  return (
    <article className="map-node" data-checkpoint={id} aria-label={node.title} aria-current={active ? 'step' : undefined}>
      {node.parent && <Handle type="target" position={Position.Left} isConnectable={false} />}
      <div className="node-bar nopan">
        <button type="button" className="node-select nodrag" onClick={() => select(id)} disabled={busy}
          aria-label={'Select ' + node.title + ' at ' + id}>
          <span className="checkpoint">{id}</span><span>{node.label}</span>
        </button>
        {active && <span className="node-badge">Selected</span>}
      </div>
      <div className="node-screen nodrag nopan nowheel" inert={busy}
        onPointerDownCapture={() => select(id)} onFocusCapture={() => select(id)} ref={slot} />
      {node.checks.length > 0 && (
        <div className={'node-checks ' + (passed === node.checks.length ? 'passed' : 'failed')}>
          {passed}/{node.checks.length} checks passed
        </div>
      )}
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </article>
  );
}

const nodeTypes = { mockup: MockupNode };

function layout(nodes) {
  const children = new Map();
  for (const node of nodes) {
    if (!children.has(node.parent)) children.set(node.parent, []);
    children.get(node.parent).push(node);
  }
  const positions = new Map();
  let lane = 0;

  function place(node, depth) {
    const descendants = children.get(node.id) || [];
    const row = lane;
    positions.set(node.id, { x: depth * 414, y: row * 444 });
    if (descendants.length) descendants.forEach(child => place(child, depth + 1));
    else lane += 1;
  }

  for (const root of children.get(null) || []) place(root, 0);
  return positions;
}

function FollowSelection({ active, canvasRoot }) {
  const flow = useReactFlow();
  const initialized = useNodesInitialized();
  const handled = useRef(null);
  useEffect(() => {
    if (!initialized || !active) return;
    const node = flow.getNode(active);
    const frame = canvasRoot.querySelector('[data-checkpoint="' + active + '"]');
    if (!node || !frame) return;
    const canvas = canvasRoot.getBoundingClientRect();
    const rect = frame.getBoundingClientRect();
    if (handled.current !== active) {
      const first = !handled.current;
      handled.current = active;
      if (first || rect.right > canvas.right - 16 || rect.left < canvas.left + 16
        || rect.bottom > canvas.bottom - 16 || rect.top < canvas.top + 16) {
        const zoom = first ? Math.min(1, (canvas.width - 40) / rect.width) : flow.getZoom();
        flow.setCenter(node.position.x + (node.measured?.width || 306) / 2,
          node.position.y + (node.measured?.height || 280) / 2, { zoom, duration: first ? 0 : 180 });
      }
    }
  }, [active, canvasRoot, flow, initialized]);

  return null;
}

export function StateMap({ view, select, canvasRoot }) {
  const { active, ownership, nodes } = view;
  const busy = ownership === 'Agent';
  const [sizes, setSizes] = useState({});
  const onNodesChange = useCallback(changes => {
    const dimensions = changes.filter(change => change.type === 'dimensions' && change.dimensions);
    if (dimensions.length) {
      setSizes(current => ({
        ...current,
        ...Object.fromEntries(dimensions.map(change => [change.id, change.dimensions])),
      }));
    }
  }, []);
  const positions = useMemo(() => layout(nodes), [nodes]);
  const frames = nodes.map(node => ({
    id: node.id,
    type: 'mockup',
    data: { node, active: node.id === active, busy, select },
    position: positions.get(node.id),
    measured: sizes[node.id],
    draggable: false,
    selectable: false,
    connectable: false,
  }));
  const links = nodes.flatMap(node => node.parent ? [{
    id: node.parent + '-' + node.id,
    source: node.parent,
    target: node.id,
    type: 'smoothstep',
    label: node.label,
    markerEnd: { type: MarkerType.ArrowClosed, color: '#5f7894' },
    style: { stroke: '#5f7894', strokeWidth: node.id === active ? 2 : 1.5 },
    labelStyle: { fill: '#425970', fontSize: 11, fontWeight: 550 },
    labelBgStyle: { fill: '#f3f7fb' },
    labelBgPadding: [6, 4],
  }] : []);

  return (
    <ReactFlow nodes={frames} edges={links} nodeTypes={nodeTypes} onNodesChange={onNodesChange}
      nodesDraggable={false} nodesConnectable={false} elementsSelectable={false}
      onNodeClick={(event, node) => { if (!event.target.closest('.node-screen')) select(node.id); }}
      nodeClickDistance={3} autoPanOnNodeFocus={false} deleteKeyCode={null}
      minZoom={0.15} maxZoom={1.5} zoomOnDoubleClick={false}
      fitViewOptions={{ maxZoom: 1, padding: 0.18 }}
      aria-label="Interactive mock-up map">
      <Background gap={18} size={1.15} color="#b9c9db" />
      <Controls showInteractive={false} position="bottom-left" />
      <FollowSelection active={active} canvasRoot={canvasRoot} />
    </ReactFlow>
  );
}
