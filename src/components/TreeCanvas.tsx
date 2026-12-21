import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Maximize2, Minus, Plus, Crosshair, UserPlus } from 'lucide-react';
import { computeTreeLayout } from '../domain/layout';
import type { Person, PhotoFilter, Relationship, ViewMode } from '../domain/types';
import { PersonCard } from './PersonCard';

interface TreeCanvasProps {
  people: Person[];
  relationships: Relationship[];
  portraitUrls: Record<string, string | null>;
  viewMode: ViewMode;
  photoFilter: PhotoFilter;
  selectedPersonId: string | null;
  focusRequest: { personId: string; nonce: number } | null;
  rootPersonId: string | null;
  onSelectPerson: (personId: string) => void;
  onAddFirstPerson: () => void;
}

const MIN_SCALE = 0.28;
const MAX_SCALE = 1.85;

function clamp(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

export function TreeCanvas({
  people,
  relationships,
  portraitUrls,
  viewMode,
  photoFilter,
  selectedPersonId,
  focusRequest,
  rootPersonId,
  onSelectPerson,
  onAddFirstPerson,
}: TreeCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [transform, setTransform] = useState({ x: 40, y: 32, scale: 0.92 });
  const [isDragging, setIsDragging] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const dragOriginRef = useRef<{ x: number; y: number; tx: number; ty: number } | null>(null);
  const pinchStartRef = useRef<{ dist: number; scale: number; midX: number; midY: number; tx: number; ty: number } | null>(null);
  const hasAutoFittedRef = useRef(false);

  const layout = useMemo(
    () => computeTreeLayout(people, relationships, viewMode),
    [people, relationships, viewMode],
  );

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const fitToScreen = useCallback(() => {
    const el = containerRef.current;
    if (!el || layout.nodes.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const pad = 40;
    const scaleX = (rect.width - pad * 2) / Math.max(layout.bounds.width, 1);
    const scaleY = (rect.height - pad * 2) / Math.max(layout.bounds.height, 1);
    const nextScale = clamp(Math.min(scaleX, scaleY, 1), MIN_SCALE, 1.05);

    const contentCenterX = layout.bounds.minX + layout.bounds.width / 2;
    const contentCenterY = layout.bounds.minY + layout.bounds.height / 2;

    setTransform({
      scale: nextScale,
      x: rect.width / 2 - contentCenterX * nextScale,
      y: rect.height / 2 - contentCenterY * nextScale,
    });
  }, [layout]);

  const centerOnPerson = useCallback(
    (personId: string) => {
      const el = containerRef.current;
      const node = layout.nodes.find((n) => n.personId === personId);
      if (!el || !node) {
        fitToScreen();
        return;
      }
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const targetScale = clamp(transform.scale < 0.75 ? 0.95 : transform.scale, MIN_SCALE, MAX_SCALE);
      setTransform({
        scale: targetScale,
        x: rect.width / 2 - (node.x + node.width / 2) * targetScale,
        y: rect.height / 2 - (node.y + node.height / 2) * targetScale,
      });
    },
    [fitToScreen, layout.nodes, transform.scale],
  );

  // Auto-fit once when tree first appears
  useEffect(() => {
    if (layout.nodes.length > 0 && !hasAutoFittedRef.current) {
      hasAutoFittedRef.current = true;
      fitToScreen();
    }
  }, [layout.nodes.length, fitToScreen]);

  // Jump to searched person
  useEffect(() => {
    if (!focusRequest) return;
    centerOnPerson(focusRequest.personId);
    setHighlightedId(focusRequest.personId);
    const timer = window.setTimeout(() => setHighlightedId(null), 2400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusRequest]);

  // Native non-passive wheel listener so trackpad/mouse wheel zoom cleanly calls preventDefault()
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const zoomFactor = e.deltaY < 0 ? 1.1 : 0.91;
      setTransform((prev) => {
        const nextScale = clamp(prev.scale * zoomFactor, MIN_SCALE, MAX_SCALE);
        const ratio = nextScale / prev.scale;
        return {
          scale: nextScale,
          x: mouseX - (mouseX - prev.x) * ratio,
          y: mouseY - (mouseY - prev.y) * ratio,
        };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
    };
  }, [people.length]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 1) {
      setIsDragging(true);
      dragOriginRef.current = {
        x: e.clientX,
        y: e.clientY,
        tx: transform.x,
        ty: transform.y,
      };
      pinchStartRef.current = null;
    } else if (pointersRef.current.size === 2) {
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const rect = e.currentTarget.getBoundingClientRect();
      pinchStartRef.current = {
        dist: Math.max(dist, 1),
        scale: transform.scale,
        midX: (pts[0].x + pts[1].x) / 2 - rect.left,
        midY: (pts[0].y + pts[1].y) / 2 - rect.top,
        tx: transform.x,
        ty: transform.y,
      };
      dragOriginRef.current = null;
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointersRef.current.has(e.pointerId)) return;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2 && pinchStartRef.current) {
      const pts = [...pointersRef.current.values()];
      const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
      const start = pinchStartRef.current;
      const nextScale = clamp(start.scale * (dist / start.dist), MIN_SCALE, MAX_SCALE);
      const ratio = nextScale / start.scale;
      setTransform({
        scale: nextScale,
        x: start.midX - (start.midX - start.tx) * ratio,
        y: start.midY - (start.midY - start.ty) * ratio,
      });
    } else if (pointersRef.current.size === 1 && dragOriginRef.current) {
      const origin = dragOriginRef.current;
      setTransform((prev) => ({
        ...prev,
        x: origin.tx + (e.clientX - origin.x),
        y: origin.ty + (e.clientY - origin.y),
      }));
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) pinchStartRef.current = null;
    if (pointersRef.current.size === 0) {
      dragOriginRef.current = null;
      setIsDragging(false);
    }
  };

  const zoomBy = (factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    setTransform((prev) => {
      const nextScale = clamp(prev.scale * factor, MIN_SCALE, MAX_SCALE);
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        x: cx - (cx - prev.x) * ratio,
        y: cy - (cy - prev.y) * ratio,
      };
    });
  };

  if (people.length === 0) {
    return (
      <div className="flex-1 canvas-paper-bg flex items-center justify-center p-6">
        <div className="max-w-md text-center bg-[var(--bg-card)] border border-[var(--border-warm)] rounded-2xl p-8 shadow-sm">
          <div className="w-14 h-14 mx-auto rounded-full bg-[var(--bg-elevated)] border border-[var(--border-input)] flex items-center justify-center text-[var(--accent-sage)] mb-4">
            <UserPlus className="w-6 h-6" />
          </div>
          <h2 className="font-serif-heirloom text-2xl font-semibold text-[var(--ink-primary)]">
            Древо пока пустое
          </h2>
          <p className="text-sm text-[var(--ink-muted)] mt-2 leading-relaxed">
            Добавьте первого человека — например, себя, бабушку или прабабушку. Фото добавлять необязательно.
          </p>
          <button
            type="button"
            onClick={onAddFirstPerson}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--accent-sage)] hover:bg-[var(--accent-sage-dark)] text-[#FFFDF9] text-sm font-medium transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            Добавить первого родственника
          </button>
        </div>
      </div>
    );
  }

  const svgWidth = Math.max(layout.bounds.minX + layout.bounds.width + 200, 1200);
  const svgHeight = Math.max(layout.bounds.minY + layout.bounds.height + 200, 900);

  return (
    <div
      ref={containerRef}
      data-testid="tree-canvas"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      className={`relative flex-1 overflow-hidden canvas-paper-bg touch-none select-none ${
        isDragging ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      <div
        style={{
          transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          transformOrigin: '0 0',
        }}
        className={`relative ${isDragging ? '' : 'transition-transform duration-200 ease-out'}`}
      >
        {/* Connectors Layer */}
        <svg
          width={svgWidth}
          height={svgHeight}
          className="absolute left-0 top-0 pointer-events-none overflow-visible"
        >
          {/* Parent -> Child smooth cubic Bézier curves */}
          {layout.parentChildEdges.map((edge) => {
            const midY = edge.fromY + (edge.toY - edge.fromY) * 0.52;
            const d = `M ${edge.fromX} ${edge.fromY} C ${edge.fromX} ${midY}, ${edge.toX} ${midY}, ${edge.toX} ${edge.toY}`;
            return (
              <path
                key={edge.id}
                d={d}
                fill="none"
                stroke="var(--connector-parent)"
                strokeWidth="2"
                strokeLinecap="round"
              />
            );
          })}

          {/* Spouse connectors */}
          {layout.spouseEdges.map((edge) => {
            const isDivorced = edge.status === 'divorced';
            const d = edge.curved
              ? `M ${edge.x1} ${edge.y1} Q ${(edge.x1 + edge.x2) / 2} ${Math.min(edge.y1, edge.y2) - 40}, ${edge.x2} ${edge.y2}`
              : `M ${edge.x1} ${edge.y1} L ${edge.x2} ${edge.y2}`;
            const midX = (edge.x1 + edge.x2) / 2;
            const midY = edge.curved ? Math.min(edge.y1, edge.y2) - 22 : (edge.y1 + edge.y2) / 2;

            return (
              <g key={edge.id}>
                <path
                  d={d}
                  fill="none"
                  stroke="var(--connector-spouse)"
                  strokeWidth="2.2"
                  strokeDasharray={isDivorced ? '5 4' : undefined}
                />
                {!edge.curved && (
                  <circle
                    cx={midX}
                    cy={midY}
                    r="4"
                    fill="var(--bg-card)"
                    stroke="var(--connector-spouse)"
                    strokeWidth="2"
                  />
                )}
                {edge.year && (
                  <text
                    x={midX}
                    y={midY - 8}
                    textAnchor="middle"
                    className="fill-[var(--ink-gold)] text-[10px] font-medium"
                  >
                    {edge.year}
                  </text>
                )}
              </g>
            );
          })}
        </svg>

        {/* Cards Layer */}
        {layout.nodes.map((node) => {
          const person = peopleById.get(node.personId);
          if (!person) return null;
          return (
            <PersonCard
              key={person.id}
              person={person}
              photoUrl={portraitUrls[person.id] ?? null}
              mode={viewMode}
              photoFilter={photoFilter}
              selected={selectedPersonId === person.id}
              highlighted={highlightedId === person.id}
              x={node.x}
              y={node.y}
              width={node.width}
              height={node.height}
              onSelect={onSelectPerson}
            />
          );
        })}
      </div>

      {/* Floating Canvas Controls */}
      <div className="absolute bottom-5 right-5 flex flex-col gap-1.5 bg-[var(--bg-card-translucent)] backdrop-blur border border-[var(--border-warm)] rounded-2xl p-1.5 shadow-md">
        <button
          type="button"
          onClick={() => zoomBy(1.18)}
          aria-label="Приблизить"
          title="Приблизить"
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
        >
          <Plus className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => zoomBy(0.84)}
          aria-label="Отдалить"
          title="Отдалить"
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
        >
          <Minus className="w-4 h-4" />
        </button>
        <div className="h-px bg-[var(--border-soft)] mx-1.5" />
        <button
          type="button"
          onClick={fitToScreen}
          aria-label="По размеру экрана"
          title="По размеру экрана"
          className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        {rootPersonId && (
          <button
            type="button"
            onClick={() => centerOnPerson(rootPersonId)}
            aria-label="По центру древа"
            title="По центру древа"
            className="w-9 h-9 rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
          >
            <Crosshair className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Subtle hint badge on bottom-left */}
      <div className="hidden sm:flex absolute bottom-5 left-5 items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--bg-card-translucent)] backdrop-blur border border-[var(--border-warm)] text-xs text-[var(--ink-muted)] shadow-xs">
        <span>Людей в древе: <strong className="text-[var(--ink-primary)]">{people.length}</strong></span>
        <span className="text-[var(--border-input)]">•</span>
        <span>
          Без фото: <strong className="text-[var(--ink-gold)]">{people.filter((p) => !p.photoPath).length}</strong>
        </span>
      </div>
    </div>
  );
}
