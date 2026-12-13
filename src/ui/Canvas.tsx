// The design surface: React Flow with drag-and-drop, validation and live overlays.
import {
  Background,
  BackgroundVariant,
  type Connection,
  Controls,
  MiniMap,
  ReactFlow,
  useReactFlow,
} from '@xyflow/react';
import { MousePointerClick } from 'lucide-react';
import { type DragEvent, useCallback, useEffect } from 'react';
import { KINDS } from '../engine/catalog';
import type { ComponentKind } from '../engine/types';
import type { AppEdge, AppNode } from '../lib/design';
import { addComponent } from '../sim/controller';
import { useApp } from '../store/appStore';
import { useDesign } from '../store/designStore';
import { useSim } from '../store/simStore';
import { DRAG_MIME, FIT_OPTIONS, NODE_H, NODE_W } from './canvasConfig';
import { FlowEdge } from './FlowEdge';
import { SystemNode } from './SystemNode';

const nodeTypes = { system: SystemNode };
const edgeTypes = { flow: FlowEdge };


const STATUS_COLORS: Record<string, string> = {
  idle: '#475569',
  ok: '#34d399',
  warn: '#fbbf24',
  hot: '#fb7185',
  down: '#ef4444',
};

export function Canvas({ readOnly = false }: { readOnly?: boolean }) {
  const nodes = useDesign((s) => s.nodes);
  const edges = useDesign((s) => s.edges);
  const onNodesChange = useDesign((s) => s.onNodesChange);
  const onEdgesChange = useDesign((s) => s.onEdgesChange);
  const loadSeq = useDesign((s) => s.loadSeq);
  const { screenToFlowPosition, fitView } = useReactFlow<AppNode, AppEdge>();

  useEffect(() => {
    const id = setTimeout(() => void fitView({ ...FIT_OPTIONS, duration: 450 }), 60);
    return () => clearTimeout(id);
  }, [loadSeq, fitView]);

  const onConnect = useCallback((c: Connection) => {
    const err = useDesign.getState().connect(c);
    if (err) useApp.getState().toast(err, 'warn');
  }, []);

  const onDragOver = useCallback((e: DragEvent) => {
    if (!e.dataTransfer.types.includes(DRAG_MIME)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }, []);

  const onDrop = useCallback(
    (e: DragEvent) => {
      const kind = e.dataTransfer.getData(DRAG_MIME) as ComponentKind;
      if (!kind || !KINDS[kind]) return;
      e.preventDefault();
      const p = screenToFlowPosition({ x: e.clientX, y: e.clientY });
      addComponent(kind, { x: Math.round((p.x - NODE_W / 2) / 10) * 10, y: Math.round((p.y - NODE_H / 2) / 10) * 10 });
    },
    [screenToFlowPosition],
  );

  return (
    <div className="relative h-full w-full" onDragOver={onDragOver} onDrop={onDrop}>
      <ReactFlow<AppNode, AppEdge>
        nodes={nodes}
        edges={edges}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onNodeDragStart={(_, node) => useDesign.getState().checkpoint(`drag:${node.id}`)}
        forceColorMode="dark"
        fitView
        fitViewOptions={FIT_OPTIONS}
        minZoom={0.15}
        maxZoom={2}
        snapToGrid
        snapGrid={[10, 10]}
        connectionRadius={36}
        deleteKeyCode={readOnly ? null : ['Delete', 'Backspace']}
        nodesConnectable={!readOnly}
        nodesDraggable={!readOnly}
        elementsSelectable
        defaultEdgeOptions={{ type: 'flow' }}
        connectionLineStyle={{ stroke: '#38bdf8', strokeWidth: 2, strokeDasharray: '6 4' }}
      >
        <Background variant={BackgroundVariant.Dots} gap={24} size={1.3} color="rgba(148,163,184,0.16)" />
        <Controls position="bottom-left" showInteractive={false} className="stampede-controls" />
        <MiniMapLive />
      </ReactFlow>
      {nodes.length === 0 && !readOnly && <EmptyState />}
    </div>
  );
}

function MiniMapLive() {
  const snapshot = useSim((s) => (s.live ? s.snapshot : null));
  return (
    <MiniMap<AppNode>
      position="bottom-right"
      pannable
      zoomable
      className="stampede-minimap"
      style={{ width: 168, height: 104 }}
      maskColor="rgba(5, 8, 16, 0.72)"
      nodeBorderRadius={8}
      nodeColor={(n) => STATUS_COLORS[snapshot?.nodes[n.id]?.status ?? 'idle']}
      nodeStrokeWidth={0}
    />
  );
}

function EmptyState() {
  const openModal = useApp((s) => s.openModal);
  return (
    <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
      <div className="pointer-events-auto max-w-sm rounded-2xl border border-dashed border-white/15 bg-panel/80 p-6 text-center backdrop-blur">
        <MousePointerClick className="mx-auto mb-3 text-cyan-300" size={28} />
        <h3 className="font-semibold text-white">An empty canvas</h3>
        <p className="mt-1.5 text-sm text-slate-400">
          Drag components from the left panel, then connect them: from the dot on the right of one box to the dot on the left of another.
        </p>
        <button type="button" onClick={() => openModal('templates')} className="mt-4 text-sm font-medium text-cyan-300 hover:text-cyan-200">
          …or start from a template →
        </button>
      </div>
    </div>
  );
}
