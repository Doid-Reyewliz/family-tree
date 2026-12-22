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

const MIN_SCALE = 0.15;
const MAX_SCALE = 3.0;
const DRAG_THRESHOLD_PX = 6;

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
  const transformRef = useRef(transform);
  transformRef.current = transform;

  const [isInteracting, setIsInteracting] = useState(false);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);

  const mouseDragRef = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    tx: number;
    ty: number;
    moved: boolean;
  } | null>(null);

  const suppressClickUntilRef = useRef(0);
  const hasAutoFittedRef = useRef(false);

  const layout = useMemo(
    () => computeTreeLayout(people, relationships, viewMode),
    [people, relationships, viewMode],
  );

  const peopleById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const updateTransform = useCallback(
    (next: { x: number; y: number; scale: number }) => {
      transformRef.current = next;
      setTransform(next);
    },
    [],
  );

  const fitToScreen = useCallback(() => {
    const el = containerRef.current;
    if (!el || layout.nodes.length === 0) return;
    const rect = el.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const pad = rect.width < 640 ? 20 : 40;
    const scaleX = (rect.width - pad * 2) / Math.max(layout.bounds.width, 1);
    const scaleY = (rect.height - pad * 2) / Math.max(layout.bounds.height, 1);
    const nextScale = clamp(Math.min(scaleX, scaleY, 1), MIN_SCALE, 1.05);

    const contentCenterX = layout.bounds.minX + layout.bounds.width / 2;
    const contentCenterY = layout.bounds.minY + layout.bounds.height / 2;

    updateTransform({
      scale: nextScale,
      x: rect.width / 2 - contentCenterX * nextScale,
      y: rect.height / 2 - contentCenterY * nextScale,
    });
  }, [layout, updateTransform]);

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
      const curScale = transformRef.current.scale;
      const targetScale = clamp(curScale < 0.75 ? 0.95 : curScale, MIN_SCALE, MAX_SCALE);
      updateTransform({
        scale: targetScale,
        x: rect.width / 2 - (node.x + node.width / 2) * targetScale,
        y: rect.height / 2 - (node.y + node.height / 2) * targetScale,
      });
    },
    [fitToScreen, layout.nodes, updateTransform],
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

  // Native non-passive wheel & touch (pinch-to-zoom, pan, double-tap) listeners
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const zoomFactor = e.deltaY < 0 ? 1.12 : 0.89;
      const prev = transformRef.current;
      const nextScale = clamp(prev.scale * zoomFactor, MIN_SCALE, MAX_SCALE);
      const ratio = nextScale / prev.scale;
      updateTransform({
        scale: nextScale,
        x: mouseX - (mouseX - prev.x) * ratio,
        y: mouseY - (mouseY - prev.y) * ratio,
      });
    };

    // Touch gesture state (works reliably on iOS Safari & Android Chrome even over PersonCard buttons)
    let pinchState: {
      startDist: number;
      startScale: number;
      worldMidX: number;
      worldMidY: number;
    } | null = null;

    let panState: {
      startX: number;
      startY: number;
      tx: number;
      ty: number;
      moved: boolean;
    } | null = null;

    let lastBgTap: { time: number; x: number; y: number } | null = null;

    const isInsideControls = (target: EventTarget | null) =>
      target instanceof HTMLElement && Boolean(target.closest('[data-canvas-controls="true"]'));

    const beginPinch = (t0: Touch, t1: Touch) => {
      const rect = el.getBoundingClientRect();
      const cur = transformRef.current;
      const midX = (t0.clientX + t1.clientX) / 2 - rect.left;
      const midY = (t0.clientY + t1.clientY) / 2 - rect.top;
      const dist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

      pinchState = {
        startDist: Math.max(dist, 1),
        startScale: cur.scale,
        worldMidX: (midX - cur.x) / cur.scale,
        worldMidY: (midY - cur.y) / cur.scale,
      };
      panState = null;
      setIsInteracting(true);
      suppressClickUntilRef.current = Date.now() + 450;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (isInsideControls(e.target)) return;

      if (e.touches.length >= 2) {
        e.preventDefault();
        beginPinch(e.touches[0], e.touches[1]);
        lastBgTap = null;
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        const cur = transformRef.current;
        panState = {
          startX: t.clientX,
          startY: t.clientY,
          tx: cur.x,
          ty: cur.y,
          moved: false,
        };
        pinchState = null;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        e.preventDefault();
        const t0 = e.touches[0];
        const t1 = e.touches[1];
        if (!pinchState) {
          beginPinch(t0, t1);
          return;
        }
        const rect = el.getBoundingClientRect();
        const currMidX = (t0.clientX + t1.clientX) / 2 - rect.left;
        const currMidY = (t0.clientY + t1.clientY) / 2 - rect.top;
        const currDist = Math.hypot(t1.clientX - t0.clientX, t1.clientY - t0.clientY);

        const nextScale = clamp(
          pinchState.startScale * (currDist / pinchState.startDist),
          MIN_SCALE,
          MAX_SCALE,
        );
        updateTransform({
          scale: nextScale,
          x: currMidX - pinchState.worldMidX * nextScale,
          y: currMidY - pinchState.worldMidY * nextScale,
        });
        suppressClickUntilRef.current = Date.now() + 450;
      } else if (e.touches.length === 1 && panState) {
        const t = e.touches[0];
        const dx = t.clientX - panState.startX;
        const dy = t.clientY - panState.startY;
        if (!panState.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
          panState.moved = true;
          setIsInteracting(true);
        }
        if (panState.moved) {
          e.preventDefault();
          updateTransform({
            scale: transformRef.current.scale,
            x: panState.tx + dx,
            y: panState.ty + dy,
          });
          suppressClickUntilRef.current = Date.now() + 350;
        }
      }
    };

    const onTouchEndOrCancel = (e: TouchEvent) => {
      if (e.touches.length >= 2) {
        beginPinch(e.touches[0], e.touches[1]);
        return;
      }

      if (e.touches.length === 1) {
        // Smooth handoff from 2-finger pinch back to 1-finger pan without jumping
        const t = e.touches[0];
        const cur = transformRef.current;
        pinchState = null;
        panState = {
          startX: t.clientX,
          startY: t.clientY,
          tx: cur.x,
          ty: cur.y,
          moved: true,
        };
        suppressClickUntilRef.current = Date.now() + 400;
        return;
      }

      // All fingers lifted: check for double-tap zoom on empty canvas background
      const wasSimpleTap =
        !pinchState &&
        panState &&
        !panState.moved &&
        !(e.target instanceof HTMLElement && e.target.closest('button'));

      if (wasSimpleTap && panState) {
        const now = Date.now();
        if (
          lastBgTap &&
          now - lastBgTap.time < 320 &&
          Math.hypot(panState.startX - lastBgTap.x, panState.startY - lastBgTap.y) < 36
        ) {
          const rect = el.getBoundingClientRect();
          const tapX = panState.startX - rect.left;
          const tapY = panState.startY - rect.top;
          const prev = transformRef.current;
          const nextScale = prev.scale < 1.35 ? clamp(prev.scale * 1.55, MIN_SCALE, MAX_SCALE) : 0.9;
          const ratio = nextScale / prev.scale;
          updateTransform({
            scale: nextScale,
            x: tapX - (tapX - prev.x) * ratio,
            y: tapY - (tapY - prev.y) * ratio,
          });
          lastBgTap = null;
        } else {
          lastBgTap = { time: now, x: panState.startX, y: panState.startY };
        }
      }

      pinchState = null;
      panState = null;
      setIsInteracting(false);
    };

    // Prevent Safari's proprietary gesturestart/gesturechange from fighting canvas pinch
    const preventSafariGesture = (e: Event) => {
      e.preventDefault();
    };

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEndOrCancel, { passive: false });
    el.addEventListener('touchcancel', onTouchEndOrCancel, { passive: false });
    el.addEventListener('gesturestart', preventSafariGesture, { passive: false } as AddEventListenerOptions);
    el.addEventListener('gesturechange', preventSafariGesture, { passive: false } as AddEventListenerOptions);

    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEndOrCancel);
      el.removeEventListener('touchcancel', onTouchEndOrCancel);
      el.removeEventListener('gesturestart', preventSafariGesture);
      el.removeEventListener('gesturechange', preventSafariGesture);
    };
  }, [people.length, updateTransform]);

  // Desktop mouse / pen drag-to-pan (touch is handled natively above)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if ((e.target as HTMLElement).closest('[data-canvas-controls="true"]')) return;
    if ((e.target as HTMLElement).closest('button')) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    const cur = transformRef.current;
    mouseDragRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      tx: cur.x,
      ty: cur.y,
      moved: false,
    };
    setIsInteracting(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const drag = mouseDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) >= DRAG_THRESHOLD_PX) {
      drag.moved = true;
    }
    updateTransform({
      scale: transformRef.current.scale,
      x: drag.tx + dx,
      y: drag.ty + dy,
    });
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (mouseDragRef.current?.pointerId === e.pointerId) {
      if (mouseDragRef.current.moved) {
        suppressClickUntilRef.current = Date.now() + 200;
      }
      mouseDragRef.current = null;
      setIsInteracting(false);
    }
  };

  const handleSelectPerson = useCallback(
    (personId: string) => {
      if (Date.now() < suppressClickUntilRef.current) return;
      onSelectPerson(personId);
    },
    [onSelectPerson],
  );

  const zoomBy = (factor: number) => {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.width / 2;
    const cy = rect.height / 2;
    const prev = transformRef.current;
    const nextScale = clamp(prev.scale * factor, MIN_SCALE, MAX_SCALE);
    const ratio = nextScale / prev.scale;
    updateTransform({
      scale: nextScale,
      x: cx - (cx - prev.x) * ratio,
      y: cy - (cy - prev.y) * ratio,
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
  const zoomPercent = Math.round(transform.scale * 100);

  return (
    <div
      ref={containerRef}
      data-testid="tree-canvas"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUpOrCancel}
      onPointerCancel={handlePointerUpOrCancel}
      className={`relative flex-1 overflow-hidden canvas-paper-bg touch-none select-none ${
        isInteracting ? 'cursor-grabbing' : 'cursor-grab'
      }`}
    >
      <div
        data-testid="tree-canvas-stage"
        style={{
          transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`,
          transformOrigin: '0 0',
        }}
        className={`relative will-change-transform ${
          isInteracting ? '' : 'transition-transform duration-200 ease-out'
        }`}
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
              onSelect={handleSelectPerson}
            />
          );
        })}
      </div>

      {/* Floating Canvas Controls (enlarged touch targets for phones) */}
      <div
        data-canvas-controls="true"
        className="absolute bottom-5 right-4 sm:right-5 flex flex-col items-center gap-1 bg-[var(--bg-card-translucent)] backdrop-blur border border-[var(--border-warm)] rounded-2xl p-1.5 shadow-md"
      >
        <button
          type="button"
          onClick={() => zoomBy(1.22)}
          aria-label="Приблизить"
          title="Приблизить"
          className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition cursor-pointer"
        >
          <Plus className="w-5 h-5 sm:w-4 sm:h-4" />
        </button>
        <button
          type="button"
          onClick={fitToScreen}
          title="По размеру экрана"
          aria-label={`Масштаб ${zoomPercent}%, нажмите чтобы вместить древо`}
          className="px-1.5 py-0.5 rounded-lg text-[11px] font-medium text-[var(--ink-muted)] hover:bg-[var(--bg-elevated)] transition cursor-pointer"
        >
          {zoomPercent}%
        </button>
        <button
          type="button"
          onClick={() => zoomBy(0.82)}
          aria-label="Отдалить"
          title="Отдалить"
          className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition cursor-pointer"
        >
          <Minus className="w-5 h-5 sm:w-4 sm:h-4" />
        </button>
        <div className="w-6 h-px bg-[var(--border-soft)] my-0.5" />
        <button
          type="button"
          onClick={fitToScreen}
          aria-label="По размеру экрана"
          title="По размеру экрана"
          className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
        {rootPersonId && (
          <button
            type="button"
            onClick={() => centerOnPerson(rootPersonId)}
            aria-label="По центру древа"
            title="По центру древа"
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-xl flex items-center justify-center text-[var(--ink-secondary)] hover:bg-[var(--bg-elevated)] active:scale-95 transition cursor-pointer"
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
