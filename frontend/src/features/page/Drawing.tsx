"use client";

import { defaultProps } from "@blocknote/core";
import { createReactBlockSpec } from "@blocknote/react";
import clsx from "clsx";
import { Check, Eraser, Highlighter, PenLine, Redo2, Trash2, Undo2 } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { create } from "zustand";

interface Point {
  x: number;
  y: number;
  pressure?: number;
}
interface Stroke {
  points: Point[];
  color: string;
  width: number;
  isHighlighter?: boolean;
}

/** Strokes keep the colour they were drawn in; on screen it follows the theme. */
const INKS = [
  { name: "Ink", light: "#18181b", dark: "#f4f4f5" },
  { name: "Green", light: "#0cb879", dark: "#5ee9b5" },
  { name: "Red", light: "#f43f5e", dark: "#fb7185" },
  { name: "Blue", light: "#0284c7", dark: "#38bdf8" },
  { name: "Amber", light: "#d97706", dark: "#fbbf24" },
  { name: "Violet", light: "#7c3aed", dark: "#a78bfa" },
];
const inkOf = (color: string) => INKS.findIndex((ink) => ink.light === color || ink.dark === color);
const onScreen = (color: string) => (inkOf(color) < 0 ? color : `var(--draw-${inkOf(color)})`);
const onPaper = (color: string) => INKS[inkOf(color)]?.light ?? color;

const SIZES = [
  { name: "Fine", width: 2 },
  { name: "Medium", width: 4 },
  { name: "Bold", width: 8 },
];
const MIN_HEIGHT = 160;
/** Room kept free under the lowest line. */
const MARGIN = 60;

function readStrokes(drawing: string): Stroke[] {
  try {
    const list = JSON.parse(drawing);
    return Array.isArray(list) ? list.filter((s) => Array.isArray(s?.points) && s.points.length) : [];
  } catch {
    return [];
  }
}

const furthest = (strokes: Stroke[], axis: "x" | "y") =>
  strokes.reduce((max, s) => s.points.reduce((m, p) => Math.max(m, p[axis]), max), 0);

/** A smooth line through the points. */
function path(points: Point[]) {
  const [first] = points;
  let d = `M${first.x} ${first.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    d += `Q${a.x} ${a.y} ${(a.x + b.x) / 2} ${(a.y + b.y) / 2}`;
  }
  const last = points[points.length - 1];
  return points.length === 1 ? `${d}h0.01` : `${d}L${last.x} ${last.y}`;
}

const Line = memo(function Line({ stroke, color }: { stroke: Stroke; color: (c: string) => string }) {
  return (
    <path
      d={path(stroke.points)}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth={stroke.isHighlighter ? stroke.width * 2.8 : stroke.width}
      strokeOpacity={stroke.isHighlighter ? 0.32 : undefined}
      style={{ stroke: color(stroke.color) }}
    />
  );
});

/** Distance from a point to the line between two others. */
function distance(p: Point, a: Point, b: Point) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}
const touches = (stroke: Stroke, p: Point) =>
  stroke.points.some((a, i) => distance(p, a, stroke.points[i + 1] ?? a) < 10 + stroke.width);

/** Width the drawing was made at. Older drawings didn't keep it. */
const naturalWidth = (canvasWidth: number, strokes: Stroke[]) =>
  canvasWidth || Math.max(640, Math.ceil(furthest(strokes, "x") + 24));

/** The drawing with its tools out. One at a time. */
const useDrawing = create<{ active: string | null }>()(() => ({ active: null }));
export const startDrawing = (blockId: string | null) => useDrawing.setState({ active: blockId });

interface Props {
  drawing: string;
  canvasWidth: number;
  canvasHeight: number;
}

function DrawingBlock({ id, props, save, editable }: { id: string; props: Props; save: (next: Partial<Props>) => void; editable: boolean }) {
  const strokes = useMemo(() => readStrokes(props.drawing), [props.drawing]);
  const active = useDrawing((s) => s.active === id) && editable;
  const [tool, setTool] = useState<"pen" | "marker" | "eraser">("pen");
  const [ink, setInk] = useState(0);
  const [size, setSize] = useState(1);
  const [line, setLine] = useState<Stroke | null>(null);
  const [erased, setErased] = useState<Stroke[] | null>(null);
  /** Height while it is being changed, before it is saved. */
  const [stretch, setStretch] = useState<number | null>(null);
  const [startWidth, setStartWidth] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<SVGSVGElement>(null);
  const usesPen = useRef(false);

  const empty = strokes.length === 0;
  const sized = !empty || props.canvasWidth > 0 || startWidth > 0;
  const width = (empty && startWidth) || naturalWidth(props.canvasWidth, strokes);
  const height = Math.max(
    MIN_HEIGHT,
    stretch ?? props.canvasHeight,
    Math.ceil(Math.max(empty ? 0 : furthest(strokes, "y"), line ? furthest([line], "y") : 0) + (empty && !line ? 0 : MARGIN))
  );
  const shown = erased ? strokes.filter((s) => !erased.includes(s)) : strokes;

  // Steps back and forward, until the drawing changes somewhere else.
  const history = useRef({ past: [] as string[], future: [] as string[], ours: props.drawing });
  if (history.current.ours !== props.drawing) history.current = { past: [], future: [], ours: props.drawing };

  function commit(next: string, step: "draw" | "undo" | "redo" = "draw") {
    const { past, future } = history.current;
    (step === "undo" ? future : past).push(props.drawing);
    if (step === "draw") future.length = 0;
    history.current.ours = next;
    save({ drawing: next, canvasWidth: next ? width : 0, canvasHeight: height });
  }
  const undo = () => history.current.past.length && commit(history.current.past.pop()!, "undo");
  const redo = () => history.current.future.length && commit(history.current.future.pop()!, "redo");

  function at(e: { clientX: number; clientY: number; pointerType: string; pressure: number }, natural = width): Point {
    const box = canvas.current!.getBoundingClientRect();
    const scale = natural / box.width;
    const round = (n: number) => Math.round(n * 10) / 10;
    return {
      x: round((e.clientX - box.left) * scale),
      y: round((e.clientY - box.top) * scale),
      ...(e.pointerType === "pen" && { pressure: round(e.pressure) }),
    };
  }
  const erase = (p: Point) =>
    setErased((list) => [...(list ?? []), ...strokes.filter((s) => !list?.includes(s) && touches(s, p))]);

  function onDown(e: PointerEvent<SVGSVGElement>) {
    if (!active || e.button !== 0) return;
    usesPen.current ||= e.pointerType === "pen";
    // A hand resting on the screen while writing with a pen.
    if (usesPen.current && e.pointerType === "touch") return;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (tool === "eraser") return erase(at(e));
    const natural = empty && !startWidth ? Math.round(canvas.current!.getBoundingClientRect().width) : width;
    if (empty) setStartWidth(natural);
    setLine({
      points: [at(e, natural)],
      color: INKS[ink].light,
      width: SIZES[size].width,
      ...(tool === "marker" && { isHighlighter: true }),
    });
  }
  function onMove(e: PointerEvent<SVGSVGElement>) {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    if (erased) return erase(at(e));
    if (!line) return;
    const events = e.nativeEvent.getCoalescedEvents?.() ?? [];
    const points = [...line.points];
    for (const event of events.length ? events : [e.nativeEvent]) {
      const p = at(event);
      const last = points[points.length - 1];
      // A mouse only knows whole pixels: points that close together would wobble.
      if (Math.hypot(p.x - last.x, p.y - last.y) > (e.pointerType === "pen" ? 1.5 : 3)) points.push(p);
    }
    if (points.length > line.points.length) setLine({ ...line, points });
  }
  function onUp() {
    if (line) commit(JSON.stringify([...strokes, line]));
    if (erased?.length) commit(shown.length ? JSON.stringify(shown) : "");
    setLine(null);
    setErased(null);
  }

  const resizing = useRef<{ from: number; height: number; scale: number } | null>(null);
  const resize = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      resizing.current = { from: e.clientY, height, scale: sized ? width / canvas.current!.getBoundingClientRect().width : 1 };
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const start = resizing.current;
      if (start) setStretch(Math.max(MIN_HEIGHT, Math.round(start.height + (e.clientY - start.from) * start.scale)));
    },
    onPointerUp: () => {
      if (resizing.current && stretch !== null) save({ canvasHeight: height });
      resizing.current = null;
      setStretch(null);
    },
  };

  // The text editor must not act on what happens in here, or it would select
  // the block and replace it with the next key that is pressed.
  useEffect(() => {
    if (!editable) return;
    const el = root.current!;
    const keep = (e: Event) => e.stopPropagation();
    const ignore = (e: Event) => e.preventDefault(); // it skips presses that are already handled
    const events = ["keypress", "beforeinput", "paste", "cut", "copy"];
    for (const name of events) el.addEventListener(name, keep);
    el.addEventListener("mousedown", ignore);
    return () => {
      for (const name of events) el.removeEventListener(name, keep);
      el.removeEventListener("mousedown", ignore);
    };
  }, [editable]);

  const undoRef = useRef(undo);
  const redoRef = useRef(redo);
  useEffect(() => {
    undoRef.current = undo;
    redoRef.current = redo;
  });
  useEffect(() => {
    if (!active) return;
    const el = root.current!;
    el.focus({ preventScroll: true });
    const leave = (e: globalThis.PointerEvent) => !el.contains(e.target as Node) && startDrawing(null);
    const onKey = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === "escape") startDrawing(null);
      else if ((e.ctrlKey || e.metaKey) && key === "z") (e.shiftKey ? redoRef : undoRef).current();
      else if ((e.ctrlKey || e.metaKey) && key === "y") redoRef.current();
      else if (key === "tab" || key === "enter" || key === " ") return e.stopPropagation();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    document.addEventListener("pointerdown", leave);
    el.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", leave);
      el.removeEventListener("keydown", onKey);
    };
  }, [active]);
  return (
    <div
      ref={root}
      tabIndex={-1}
      contentEditable={false}
      className={clsx("relative my-2 w-full outline-none select-none", active && "z-10")}
    >
      {active && (
        <div
          role="toolbar"
          aria-label="Drawing tools"
          className="absolute bottom-full left-1/2 mb-2 flex w-max max-w-full -translate-x-1/2 animate-pop flex-wrap items-center justify-center gap-0.5 rounded-[13px] bg-raised p-1 shadow-raise"
        >
          <Tool label="Pen" pressed={tool === "pen"} onClick={() => setTool("pen")} icon={<PenLine />} />
          <Tool label="Marker" pressed={tool === "marker"} onClick={() => setTool("marker")} icon={<Highlighter />} />
          <Tool label="Eraser" pressed={tool === "eraser"} onClick={() => setTool("eraser")} icon={<Eraser />} />
          <Divider />
          {INKS.map((i, n) => (
            <Tool
              key={i.name}
              label={i.name}
              pressed={ink === n && tool !== "eraser"}
              onClick={() => {
                setInk(n);
                if (tool === "eraser") setTool("pen");
              }}
              narrow
              icon={<span className="size-3.5 rounded-[4px]" style={{ background: `var(--draw-${n})` }} />}
            />
          ))}
          <Divider />
          {SIZES.map((s, n) => (
            <Tool
              key={s.name}
              label={s.name}
              pressed={size === n}
              onClick={() => setSize(n)}
              narrow
              icon={<span className="rounded-full bg-current" style={{ width: s.width + 3, height: s.width + 3 }} />}
            />
          ))}
          <Divider />
          <Tool label="Undo" disabled={!history.current.past.length} onClick={undo} icon={<Undo2 />} />
          <Tool label="Redo" disabled={!history.current.future.length} onClick={redo} icon={<Redo2 />} />
          <Tool label="Clear" disabled={empty} onClick={() => commit("")} icon={<Trash2 />} />
          <Divider />
          <Tool label="Done" onClick={() => startDrawing(null)} icon={<Check />} />
        </div>
      )}
      <div
        className={clsx(
          "relative overflow-hidden rounded-card transition-[background-color,box-shadow] duration-200",
          active ? "draw-dots bg-well shadow-[inset_0_0_0_1px_var(--line)]" : empty ? "bg-well" : "hover:bg-well"
        )}
      >
        <svg
          ref={canvas}
          role="img"
          aria-label={empty ? "Empty drawing" : "Drawing"}
          viewBox={sized ? `0 0 ${width} ${height}` : undefined}
          className={clsx("block w-full", active ? "cursor-crosshair touch-none" : editable && "cursor-pointer")}
          style={sized ? { aspectRatio: `${width} / ${height}` } : { height }}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onClick={() => !active && editable && startDrawing(id)}
        >
          {shown.map((stroke, i) => (
            <Line key={i} stroke={stroke} color={onScreen} />
          ))}
          {line && <Line stroke={line} color={onScreen} />}
        </svg>
        {empty && !line && (
          <button
            type="button"
            tabIndex={active ? -1 : 0}
            disabled={!editable}
            onClick={() => startDrawing(id)}
            className="pointer-events-none absolute inset-0 grid w-full place-items-center text-sm text-ink-3"
          >
            <span className="flex items-center gap-2">
              <PenLine size={16} />
              {active ? "Draw with a pen, a finger or the mouse" : "Empty drawing"}
            </span>
          </button>
        )}
        {active && (
          <div
            {...resize}
            role="separator"
            aria-orientation="horizontal"
            aria-label="Drag to change the height"
            className="group absolute inset-x-0 bottom-0 grid h-4 cursor-ns-resize touch-none place-items-center"
          >
            <span className="h-1 w-10 rounded-full bg-line-strong transition-colors group-hover:bg-ink-3" />
          </div>
        )}
      </div>
    </div>
  );
}

const Divider = () => <span className="mx-1 h-5 w-px bg-line" />;

function Tool({
  label,
  icon,
  pressed,
  narrow,
  ...props
}: {
  label: string;
  icon: ReactNode;
  pressed?: boolean;
  narrow?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      className={clsx(
        "grid h-8 place-items-center rounded-[9px] transition-colors disabled:opacity-35 pointer-coarse:h-10 [&_svg]:size-4",
        narrow ? "w-6.5 pointer-coarse:w-8" : "w-8 pointer-coarse:w-10",
        pressed ? "bg-well-strong text-ink" : "text-ink-2 hover:bg-well hover:text-ink"
      )}
      {...props}
    >
      {icon}
    </button>
  );
}

// The type and the first props are what existing pages contain.
export const Drawing = createReactBlockSpec(
  {
    type: "annotation",
    propSchema: {
      ...defaultProps,
      drawing: { default: "" },
      caption: { default: "" },
      canvasHeight: { default: 360 },
      canvasWidth: { default: 0 },
    },
    content: "none",
  },
  {
    render: ({ block, editor }) => (
      <DrawingBlock
        id={block.id}
        props={block.props}
        editable={editor.isEditable}
        save={(next) => editor.updateBlock(block.id, { props: next })}
      />
    ),
    toExternalHTML: ({ block }) => {
      const strokes = readStrokes(block.props.drawing);
      const width = naturalWidth(block.props.canvasWidth, strokes);
      const height = Math.ceil(furthest(strokes, "y") + 16);
      if (!strokes.length) return <p />;
      return (
        <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Drawing">
          {strokes.map((stroke, i) => (
            <Line key={i} stroke={stroke} color={onPaper} />
          ))}
        </svg>
      );
    },
  }
);
