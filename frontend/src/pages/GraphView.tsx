import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Waypoints } from "lucide-react";
import clsx from "clsx";
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  MeshBasicMaterial,
  Shape,
  ShapeGeometry,
  Vector3,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EmptyState } from "../components/EmptyState";
import { fetchGraph, fetchNotebooks } from "../lib/api";
import { useUiStore } from "../stores/ui";
import { layoutGraph } from "../three/graphLayout";
import { CORE, FRAME, frameShape, roundedSquare } from "../three/shapes";
import { createStage, token } from "../three/stage";

// One hue per section so clusters read at a glance; works on light and dark.
const SECTION_COLORS = ["#34d399", "#60a5fa", "#c084fc", "#f59e0b", "#f472b6", "#22d3ee", "#f87171", "#a3e635"];

interface GraphPage {
  id: string;
  title: string;
  sectionId?: string;
  section: number;
  degree: number;
}

export default function GraphView() {
  const { notebookId } = useParams() as { notebookId: string };
  const navigate = useNavigate();
  const setActiveNotebook = useUiStore((s) => s.setActiveNotebook);
  /** Section the legend is highlighting. */
  const [section, setSection] = useState<number | null>(null);

  const { data: graph, isLoading } = useQuery({
    queryKey: ["graph", notebookId],
    queryFn: () => fetchGraph(notebookId),
  });
  const { data: notebooks } = useQuery({ queryKey: ["notebooks"], queryFn: fetchNotebooks });
  const notebook = notebooks?.find((nb) => nb.id === notebookId);

  const { pages, links } = useMemo(() => {
    const sectionByPage = new Map<string, { id: string; index: number }>();
    (notebook?.sections ?? []).forEach((sec, index) =>
      sec.pages.forEach((page) => sectionByPage.set(page.id, { id: sec.id, index }))
    );
    const indexById = new Map((graph?.nodes ?? []).map((n, i) => [n.id, i]));
    const links = (graph?.edges ?? []).flatMap((e): [number, number][] => {
      const a = indexById.get(e.source);
      const b = indexById.get(e.target);
      return a === undefined || b === undefined ? [] : [[a, b]];
    });
    const pages = (graph?.nodes ?? []).map((n, i): GraphPage => {
      const sec = sectionByPage.get(n.id);
      return {
        id: n.id,
        title: n.title,
        sectionId: sec?.id,
        section: sec?.index ?? 0,
        degree: links.filter(([a, b]) => a === i || b === i).length,
      };
    });
    return { pages, links };
  }, [graph, notebook]);

  function openPage(page: GraphPage) {
    if (page.sectionId) navigate(`/notebooks/${notebookId}/sections/${page.sectionId}/pages/${page.id}`);
  }

  const switcher = (notebooks ?? []).length > 1 && (
    <select
      className="field py-1.5"
      value={notebookId}
      onChange={(e) => {
        setActiveNotebook(e.target.value);
        navigate(`/notebooks/${e.target.value}/graph`);
      }}
      aria-label="Notebook"
    >
      {notebooks!.map((nb) => (
        <option key={nb.id} value={nb.id}>
          {nb.title}
        </option>
      ))}
    </select>
  );

  if (isLoading) return <p className="page text-sm text-secondary">Loading…</p>;
  if (pages.length === 0)
    return (
      <div className="page max-w-md">
        <EmptyState
          icon={Waypoints}
          title="Nothing to map yet"
          subtitle="Write a few pages, then type [[ in the editor to link them. Linked pages show up here."
          action={switcher}
        />
      </div>
    );

  const unlinked = pages.filter((p) => p.degree === 0).length;

  return (
    <div className="relative h-full overflow-hidden animate-fade-in">
      <Constellation pages={pages} links={links} section={section} onOpen={openPage} />

      <aside className="absolute left-4 top-3 sm:left-6 w-56 space-y-3">
        <div>
          <h1 className="text-2xl font-medium tracking-tight truncate">{notebook?.title ?? "Notebook"}</h1>
          <p className="mt-1 text-xs text-secondary">
            {pages.length} {pages.length === 1 ? "page" : "pages"} · {links.length}{" "}
            {links.length === 1 ? "link" : "links"}
            {unlinked > 0 && ` · ${unlinked} unlinked`}
          </p>
        </div>
        {switcher}
        <ul onMouseLeave={() => setSection(null)}>
          {(notebook?.sections ?? []).map((sec, i) => (
            <li key={sec.id}>
              <button
                type="button"
                className={clsx(
                  "flex w-full items-center gap-2 rounded-lg py-1 text-left text-xs hover:text-primary",
                  section === i ? "text-primary" : "text-secondary"
                )}
                onMouseEnter={() => setSection(i)}
                onFocus={() => setSection(i)}
                onBlur={() => setSection(null)}
              >
                <span
                  className="h-2 w-2 shrink-0 rounded-[3px]"
                  style={{ background: SECTION_COLORS[i % SECTION_COLORS.length] }}
                />
                <span className="truncate">{sec.title}</span>
              </button>
            </li>
          ))}
        </ul>
        {links.length === 0 && (
          <p className="text-xs text-secondary">
            Type <span className="text-primary">[[</span> in a page to link it to another.
          </p>
        )}
      </aside>
    </div>
  );
}

/** Pages as points in space. Labels are real buttons, so they take focus and clicks. */
function Constellation({
  pages,
  links,
  section,
  onOpen,
}: {
  pages: GraphPage[];
  links: [number, number][];
  section: number | null;
  onOpen: (page: GraphPage) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const sectionRef = useRef(section);
  const repaintRef = useRef<() => void>(() => {});
  const hoverRef = useRef<number | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    sectionRef.current = section;
    repaintRef.current();
  }, [section]);

  useEffect(() => {
    const host = hostRef.current!;
    const points = layoutGraph(
      pages.map((p) => p.section),
      links
    );
    const radius = Math.max(3, ...points.map((p) => p.length()));

    const stage = createStage(host, { fov: 45, onFrame, onTheme: paint });
    if (!stage) {
      setFailed(true);
      return;
    }
    const { scene, camera } = stage;
    // Tall, narrow screens need to stand further back to fit the same width.
    const fit = Math.max(1, (0.85 * host.clientHeight) / host.clientWidth);
    camera.position.set(0.7, 0.5, 2.7).multiplyScalar(radius * fit);

    const controls = new OrbitControls(camera, host);
    controls.enableDamping = !stage.still;
    controls.enablePan = false;
    controls.minDistance = radius * 0.6;
    controls.maxDistance = radius * 5 * fit;
    controls.autoRotate = !stage.still;
    controls.autoRotateSpeed = 0.5;
    controls.addEventListener("change", stage.invalidate);

    // Each page is a small Hollow mark, backed so links don't show through it.
    const marks = new InstancedMesh(
      new ShapeGeometry([frameShape(), roundedSquare(new Shape(), CORE)]),
      new MeshBasicMaterial(),
      pages.length
    );
    const backing = new InstancedMesh(
      new ShapeGeometry(roundedSquare(new Shape(), FRAME)).translate(0, 0, -0.03),
      new MeshBasicMaterial(),
      pages.length
    );
    // Instances spread past the glyph's own bounds, which would cull them early.
    marks.frustumCulled = backing.frustumCulled = false;
    const sizes = pages.map((page) => new Vector3().setScalar(0.12 + Math.min(page.degree, 8) * 0.02));
    const matrix = new Matrix4();

    const lineGeometry = new BufferGeometry().setFromPoints(links.flatMap(([a, b]) => [points[a], points[b]]));
    const lineColors = new BufferAttribute(new Float32Array(links.length * 6), 3);
    lineGeometry.setAttribute("color", lineColors);
    scene.add(marks, backing, new LineSegments(lineGeometry, new LineBasicMaterial({ vertexColors: true })));

    /** Fades everything outside the hovered page's neighbourhood or the legend's section. */
    function paint() {
      const hover = hoverRef.current;
      const background = token("--surface-0");
      const near = new Set(links.filter((link) => hover !== null && link.includes(hover)).flat());
      const lit = (i: number) =>
        hover !== null
          ? i === hover || near.has(i)
          : sectionRef.current === null || pages[i].section === sectionRef.current;
      const colors = pages.map((page, i) =>
        new Color(SECTION_COLORS[page.section % SECTION_COLORS.length]).lerp(background, lit(i) ? 0 : 0.82)
      );
      colors.forEach((color, i) => {
        marks.setColorAt(i, color);
        if (labelsRef.current[i]) labelsRef.current[i]!.dataset.dim = String(!lit(i));
      });
      marks.instanceColor!.needsUpdate = true;
      backing.material.color.copy(background);
      links.forEach(([a, b], i) => {
        const active = hover === null ? lit(a) && lit(b) : a === hover || b === hover;
        const fade = active ? (hover === null ? 0.55 : 0.1) : 0.9;
        colors[a].clone().lerp(background, fade).toArray(lineColors.array, i * 6);
        colors[b].clone().lerp(background, fade).toArray(lineColors.array, i * 6 + 3);
      });
      lineColors.needsUpdate = true;
      stage?.invalidate();
    }
    repaintRef.current = paint;
    paint();

    const projected = new Vector3();
    const widths: number[] = [];
    function onFrame() {
      controls.autoRotate = !stage!.still && hoverRef.current === null;
      // Sway around the front, where the layout is widest, instead of circling.
      const azimuth = controls.getAzimuthalAngle();
      if (Math.abs(azimuth) > 0.6) controls.autoRotateSpeed = Math.sign(azimuth) * 0.5;
      controls.update();
      const { clientWidth: w, clientHeight: h } = host;
      const distance = camera.position.length();
      points.forEach((point, i) => {
        matrix.compose(point, camera.quaternion, sizes[i]);
        marks.setMatrixAt(i, matrix);
        backing.setMatrixAt(i, matrix);
        const label = labelsRef.current[i];
        if (!label) return;
        const depth = (camera.position.distanceTo(point) - distance) / radius;
        projected.copy(point).project(camera);
        const x = ((projected.x + 1) * w) / 2;
        widths[i] ??= label.offsetWidth;
        const flip = x + widths[i] > w;
        label.dataset.flip = String(flip);
        label.style.transform = `translate(${x}px, ${((1 - projected.y) * h) / 2}px)${flip ? " translateX(calc(-100% + 1.5rem))" : ""}`;
        label.style.zIndex = String(Math.round(100 - depth * 50));
        label.style.setProperty("--depth", String(Math.min(1, Math.max(0.35, 0.8 - depth * 0.45))));
      });
      marks.instanceMatrix.needsUpdate = true;
      backing.instanceMatrix.needsUpdate = true;
    }

    return () => {
      repaintRef.current = () => {};
      controls.dispose();
      stage.dispose();
    };
  }, [pages, links]);

  function hover(i: number | null) {
    hoverRef.current = i;
    repaintRef.current();
  }

  if (failed)
    return (
      <ul className="h-full overflow-y-auto px-6 pb-28 pt-56 space-y-1">
        {pages.map((page) => (
          <li key={page.id}>
            <button type="button" className="text-sm text-secondary hover:text-accent" onClick={() => onOpen(page)}>
              {page.title}
            </button>
          </li>
        ))}
      </ul>
    );

  return (
    <div ref={hostRef} className="absolute inset-0 cursor-grab touch-none active:cursor-grabbing">
      {pages.map((page, i) => (
        <button
          key={page.id}
          ref={(el) => {
            labelsRef.current[i] = el;
          }}
          type="button"
          className="graph-label"
          onClick={() => onOpen(page)}
          onMouseEnter={() => hover(i)}
          onMouseLeave={() => hover(null)}
          onFocus={() => hover(i)}
          onBlur={() => hover(null)}
        >
          {page.title}
        </button>
      ))}
    </div>
  );
}
