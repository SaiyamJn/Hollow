"use client";

import clsx from "clsx";
import { Lock } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import {
  AdditiveBlending,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  MOUSE,
  NormalBlending,
  Path,
  PlaneGeometry,
  QuadraticBezierCurve3,
  Quaternion,
  Ray,
  Raycaster,
  Shape,
  Vector2,
  Vector3,
  type Material,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import { arrange, at, CELL, spot, type Niche } from "./cabinet";
import { finish, glowTexture, rounded } from "./mark";
import { createStage, token } from "./stage";

export interface CabinetPage {
  id: string;
  title: string;
  href: string;
  /** Index into the sections. Pages of one section follow each other. */
  section: number;
  /** How brightly it is lit, 0 to 1. */
  light: number;
}

export interface CabinetSection {
  id: string;
  title: string;
  sealed: boolean;
}

export interface CabinetHandle {
  zoom: (factor: number) => void;
  fit: () => void;
}

interface Props {
  sections: CabinetSection[];
  pages: CabinetPage[];
  /** Pairs of indexes into the pages, each pair once. */
  links: [number, number][];
  /** The page chosen by touch. */
  picked: number | null;
  onPick: (page: number | null) => void;
  onOpen: (page: number, newTab: boolean) => void;
  onUnlock: (section: number) => void;
  /** What lies over the edges of the canvas, in pixels. */
  inset: { top: number; bottom: number; side: number };
  handle?: Ref<CabinetHandle>;
  onFail?: () => void;
  /** Part of a page that scrolls: it answers to the pointer but stays where it is. */
  fixed?: boolean;
}

const FOV = 17;
const DEPTH = 0.84;
const FLOOR = -DEPTH + 0.05;
/** Blocks float a little above the floor of their niche. */
const BLOCK_Z = -0.36;
/** The largest a unit gets when everything fits, in pixels, and when zoomed in. */
const UNIT = { fit: 116, max: 250, readable: 62 };
const STEPS = 26;
const GROW = { base: 1.4, active: 0.42 };

/** Seen a little from above and from the right, so the niches show their depth. */
const POSE = { x: 0.2, y: -0.2 };

const TAN = Math.tan(MathUtils.degToRad(FOV / 2));

/** Lets every instance have its own strength: of the light it gives, or else of its opacity. */
function perInstance(material: Material, light?: { value: Color }) {
  const [chunk, line] = light
    ? ["#include <emissivemap_fragment>", "totalEmissiveRadiance += uLight * vStrength;"]
    : ["#include <alphamap_fragment>", "diffuseColor.a *= vStrength;"];
  material.onBeforeCompile = (shader) => {
    if (light) shader.uniforms.uLight = light;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float aStrength;\nvarying float vStrength;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvStrength = aStrength;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vStrength;\nuniform vec3 uLight;")
      .replace(chunk, `${chunk}\n${line}`);
  };
}

function nicheGeometry({ w, h }: Niche) {
  const shape = rounded(new Shape(), { width: w, height: h, radius: 0.26 });
  shape.holes.push(rounded(new Path(), { width: w - 0.34, height: h - 0.34, radius: 0.11 }));
  const bevel = 0.035;
  return new ExtrudeGeometry(shape, {
    depth: DEPTH - bevel * 2,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 4,
    curveSegments: 14,
  }).translate(0, 0, -DEPTH + bevel);
}

/** The pages of a notebook as blocks in niches, with the links between them as threads of light. */
export default function CabinetScene(props: Props) {
  const { sections, pages, links, picked } = props;
  const host = useRef<HTMLDivElement>(null);
  const pageLabels = useRef<(HTMLAnchorElement | null)[]>([]);
  const sectionLabels = useRef<(HTMLButtonElement | null)[]>([]);
  const latest = useRef(props);
  const controls = useRef<CabinetHandle & { focus: (page: number | null) => void; section: (i: number | null) => void; visit: (i: number) => void }>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => void (latest.current = props));
  useImperativeHandle(props.handle, () => ({
    zoom: (factor) => controls.current?.zoom(factor),
    fit: () => controls.current?.fit(),
  }));

  useEffect(() => {
    const el = host.current!;
    const count = pages.length;
    const first = sections.map((_, s) => pages.findIndex((p) => p.section === s));
    const counts = sections.map((_, s) => pages.filter((p) => p.section === s).length);
    const { top, bottom, side } = latest.current.inset;
    const room = { w: el.clientWidth - side * 2, h: el.clientHeight - top - bottom };
    const cabinet = arrange(counts, room.w / Math.max(room.h, 1));

    const near = pages.map(() => new Set<number>());
    for (const [a, b] of links) {
      near[a].add(b);
      near[b].add(a);
    }
    const size = near.map((n) => 0.4 + Math.min(n.size, 8) * 0.024);
    const home = pages.map((p, i) => {
      const [x, y] = spot(cabinet.niches[p.section], i - first[p.section]);
      return new Vector3(x, y + 0.13, BLOCK_Z);
    });

    let hovered: number | null = null;
    let chosen: number | null = latest.current.picked;
    let section: number | null = null;
    let untouched = true;
    let settled = false;
    let flight: { x: number; y: number; distance: number } | null = null;
    const now = { intro: 0, grown: 0, active: 0, calm: 1, lean: [0, 0], x: 0, y: 0 };
    const light = new Float32Array(count);
    const dim = new Float32Array(count);
    const lift = new Float32Array(count);
    const shine = new InstancedBufferAttribute(new Float32Array(count), 1);
    const shade = new InstancedBufferAttribute(new Float32Array(count), 1);

    const stage = createStage(el, { fov: FOV, onFrame, onTheme: paint, onResize: () => untouched && show(whole(), true) });
    if (!stage) return latest.current.onFail?.();
    const { scene, camera, renderer, still } = stage;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    camera.near = 1;
    camera.far = 400;

    // ── What is in the scene ──
    const wall = new Group();
    scene.add(wall);
    const body = new MeshPhysicalMaterial();
    const floor = new MeshStandardMaterial({ roughness: 0.95, metalness: 0 });
    const door = new MeshStandardMaterial({ roughness: 0.6, metalness: 0.1 });
    cabinet.niches.forEach((niche, s) => {
      const block = new Mesh(nicheGeometry(niche), body);
      const back = new Mesh(new PlaneGeometry(niche.w - 0.3, niche.h - 0.3), sections[s].sealed ? door : floor);
      // A locked section is shut.
      back.position.z = sections[s].sealed ? -0.16 : FLOOR;
      block.castShadow = block.receiveShadow = back.receiveShadow = true;
      const group = new Group().add(block, back);
      group.position.set(niche.x, niche.y, 0);
      wall.add(group);
    });

    const accent = { value: new Color() };
    const lamp = new Color();
    const ground = new Color();
    const ink = new Color();
    const stone = new Color();
    const faded = new Color();
    const blockMaterial = new MeshStandardMaterial();
    perInstance(blockMaterial, accent);
    const blocks = new InstancedMesh(new RoundedBoxGeometry(1, 1, 1, 4, 0.13), blockMaterial, count);
    blocks.geometry.setAttribute("aStrength", shine);
    blocks.castShadow = blocks.receiveShadow = true;
    const glowMaterial = new MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false });
    perInstance(glowMaterial);
    const glows = new InstancedMesh(new PlaneGeometry(1, 1), glowMaterial, count);
    glows.geometry.setAttribute("aStrength", shade);
    // Instances reach past the first one's bounds, which would hide them early.
    blocks.frustumCulled = glows.frustumCulled = false;
    wall.add(glows, blocks);

    const sun = new DirectionalLight(0xffffff, 1);
    sun.position.set(-7, 11, 20);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.radius = 5;
    sun.shadow.normalBias = 0.03;
    const reach = Math.hypot(cabinet.width, cabinet.height) / 2 + 1;
    Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 0.1, far: reach * 4 + 60 });
    sun.position.multiplyScalar(1 + reach / 20);
    wall.add(sun, sun.target);

    // ── Threads ──
    const curve = new QuadraticBezierCurve3();
    const end = new Vector3();
    /** All threads grow together: the first step of each, then the second step of each, and so on. */
    function threads(list: [number, number][]) {
      const points = new Float32Array(list.length * STEPS * 6);
      list.forEach(([a, b], i) => {
        curve.v0.copy(home[a]).setZ(BLOCK_Z + size[a] * 0.4);
        curve.v2.copy(home[b]).setZ(BLOCK_Z + size[b] * 0.4);
        const far = curve.v0.distanceTo(curve.v2);
        curve.v1.addVectors(curve.v0, curve.v2).multiplyScalar(0.5);
        curve.v1.z = 0.7 + Math.min(far * 0.42, 3.4);
        curve.v1.y += far * 0.06;
        for (let step = 0; step < STEPS; step++) {
          const o = (step * list.length + i) * 6;
          curve.getPoint(step / STEPS, end).toArray(points, o);
          curve.getPoint((step + 1) / STEPS, end).toArray(points, o + 3);
        }
      });
      const geometry = new LineSegmentsGeometry();
      if (list.length) geometry.setPositions(points);
      return geometry;
    }
    // Solid, because see-through pieces show a dot wherever they overlap.
    const thread = (width: number) => new LineMaterial({ linewidth: width });
    const all = new LineSegments2(threads(links), thread(1.3));
    const active = new LineSegments2(threads([]), thread(2.2));
    all.visible = links.length > 0;
    active.visible = false;
    all.frustumCulled = active.frustumCulled = false;
    wall.add(all, active);

    const focus = () => hovered ?? chosen;

    /** What should stand out changed. */
    function aim() {
      const f = focus();
      const list =
        f !== null
          ? [...near[f]].map((other): [number, number] => [f, other])
          : section !== null
            ? links.filter(([a, b]) => pages[a].section === section || pages[b].section === section)
            : [];
      active.geometry.dispose();
      active.geometry = threads(list);
      active.visible = list.length > 0;
      now.active = 0;
      settled = false;
      stage!.wake();
    }

    function paint(dark: boolean) {
      finish(stage!, { body, wall: floor, dark });
      if (dark) {
        // Seen flat on, bare metal would only mirror the dark room.
        body.color.set("#3d4046");
        body.metalness = 0.5;
        body.roughness = 0.42;
      }
      door.color.set(dark ? "#2a2c30" : "#eceeef");
      ground.copy(floor.color).lerp(token("--opening"), 0.5);
      lamp.copy(token("--accent"));
      accent.value.copy(lamp).multiplyScalar(dark ? 0.95 : 0.3);
      stone.set(dark ? "#6a6f77" : "#ffffff");
      faded.set(dark ? "#26282b" : "#dfe2e3");
      blockMaterial.metalness = dark ? 0.55 : 0;
      blockMaterial.roughness = dark ? 0.38 : 0.5;
      glowMaterial.color.copy(token("--accent"));
      glowMaterial.blending = dark ? AdditiveBlending : NormalBlending;
      ink.copy(token(dark ? "--accent" : "--accent-ink"));
      active.material.color.copy(ink);
      sun.intensity = dark ? 1.3 : 2.3;
      sun.shadow.intensity = dark ? 0.9 : 0.3;
      settled = false;
      renderer.shadowMap.needsUpdate = true;
    }

    const listeners = new AbortController();
    const on = <K extends keyof HTMLElementEventMap>(type: K, run: (e: HTMLElementEventMap[K]) => void) =>
      el.addEventListener(type, run, { signal: listeners.signal });

    // ── The camera ──
    // Names are buttons. Listening first keeps the camera from taking their clicks.
    on("pointerdown", (e) => (e.target as Element).closest("button") && e.stopImmediatePropagation());
    const orbit = new OrbitControls(camera, el);
    Object.assign(orbit, {
      enabled: !latest.current.fixed,
      enableDamping: !still,
      dampingFactor: 0.12,
      zoomToCursor: true,
      mouseButtons: { LEFT: MOUSE.PAN, MIDDLE: MOUSE.DOLLY, RIGHT: MOUSE.ROTATE },
      minAzimuthAngle: -0.7,
      maxAzimuthAngle: 0.7,
      minPolarAngle: Math.PI / 2 - 0.5,
      maxPolarAngle: Math.PI / 2 + 0.5,
    });
    // One finger moves the map, two pinch and tilt it.
    orbit.touches = { ONE: 1, TWO: 2 } as OrbitControls["touches"];
    orbit.addEventListener("start", () => {
      untouched = false;
      flight = null;
    });
    orbit.addEventListener("change", stage.wake);

    const distanceFor = (unit: number) => el.clientHeight / (2 * TAN * unit);
    const unitNow = () => el.clientHeight / (2 * TAN * camera.position.distanceTo(orbit.target));
    /** Where the camera has to be for an area to fill the free part of the screen. */
    function view(x: number, y: number, w: number, h: number) {
      const { top, bottom, side } = latest.current.inset;
      const unit = Math.min((el.clientWidth - side * 2) / w, (el.clientHeight - top - bottom) / h, UNIT.fit);
      return { x, y: y + (top - bottom) / 2 / unit, distance: distanceFor(unit) };
    }
    const whole = () => view(0, 0, cabinet.width, cabinet.height);
    const aside = new Vector3();
    function stand(x: number, y: number, distance: number) {
      aside.subVectors(camera.position, orbit.target).normalize();
      if (!aside.lengthSq()) aside.set(0, 0, 1);
      orbit.target.set(x, y, 0);
      camera.position.copy(orbit.target).addScaledVector(aside, distance);
    }
    function show(to: { x: number; y: number; distance: number }, atOnce = false) {
      const widest = whole().distance;
      orbit.maxDistance = widest * 1.25;
      orbit.minDistance = Math.min(distanceFor(UNIT.max), widest);
      if (atOnce || still) stand(to.x, to.y, to.distance);
      else flight = to;
      stage!.wake();
    }
    camera.position.set(0, 0, 1);

    // ── Each frame ──
    const matrix = new Matrix4();
    const upright = new Quaternion();
    const place = new Vector3();
    const scale = new Vector3();
    const color = new Color();

    function onFrame(dt: number): boolean {
      let moving = false;
      const ease = (from: number, to: number, speed: number, close = 0.002) => {
        const next = still ? to : MathUtils.damp(from, to, speed, dt);
        if (Math.abs(next - to) < close) return to;
        moving = true;
        return next;
      };
      const grow = (from: number, seconds: number) => {
        if (from >= 1 || still) return 1;
        moving = true;
        return Math.min(1, from + dt / seconds);
      };

      if (flight) {
        const { target } = orbit;
        const distance = camera.position.distanceTo(target);
        const k = still ? 1 : 1 - Math.exp(-6 * dt);
        stand(
          MathUtils.lerp(target.x, flight.x, k),
          MathUtils.lerp(target.y, flight.y, k),
          MathUtils.lerp(distance, flight.distance, k)
        );
        if (Math.abs(distance - flight.distance) + target.distanceTo(aside.set(flight.x, flight.y, 0)) < 0.01) flight = null;
        else moving = true;
      }
      if (orbit.update()) moving = true;
      const over = [
        orbit.target.x - MathUtils.clamp(orbit.target.x, -cabinet.width / 2, cabinet.width / 2),
        orbit.target.y - MathUtils.clamp(orbit.target.y, -cabinet.height / 2 - 1, cabinet.height / 2 + 1),
      ];
      if (over[0] || over[1]) {
        orbit.target.x -= over[0];
        camera.position.x -= over[0];
        orbit.target.y -= over[1];
        camera.position.y -= over[1];
      }

      now.intro = grow(now.intro, 1.2);
      const rest = (1 - now.intro) ** 3;
      now.x = ease(now.x, now.lean[0] * 0.085, 4, 0.0004);
      now.y = ease(now.y, now.lean[1] * 0.06, 4, 0.0004);
      wall.rotation.set(POSE.x + now.y - rest * 0.45, POSE.y + now.x + rest * 0.7, 0);
      wall.position.z = -rest * 7;

      // Threads
      const f = focus();
      const quiet = f !== null || section !== null;
      if (now.intro > 0.55) now.grown = grow(now.grown, GROW.base);
      now.calm = ease(now.calm, quiet ? 0.16 : 1, 9);
      const dark = glowMaterial.blending === AdditiveBlending;
      all.material.color.lerpColors(ground, ink, 0.5 * now.calm);
      all.geometry.instanceCount = Math.ceil(now.grown * STEPS) * links.length;
      if (active.visible) {
        now.active = grow(now.active, GROW.active);
        active.geometry.instanceCount = Math.ceil(now.active * STEPS) * (active.geometry.attributes.instanceStart.count / STEPS);
      }

      // Blocks
      if (!settled || now.intro < 1) {
        const before = moving;
        moving = false;
        for (let i = 0; i < count; i++) {
          const on = f !== null ? i === f || near[f].has(i) : section === null || pages[i].section === section;
          const goal = i === f ? 1 : f !== null && on ? Math.max(0.4, pages[i].light * 0.7) : on ? pages[i].light : 0;
          const arrived = MathUtils.smoothstep(now.intro, 0.35 + (i / count) * 0.4, 0.6 + (i / count) * 0.4);
          light[i] = ease(light[i], goal * arrived, 8);
          dim[i] = ease(dim[i], on ? 0 : 1, 9);
          lift[i] = ease(lift[i], i === f ? 1 : 0, 10);
          place.copy(home[i]).z += lift[i] * 0.42;
          matrix.compose(place, upright, scale.setScalar(size[i] * (1 + lift[i] * 0.1)));
          blocks.setMatrixAt(i, matrix);
          matrix.compose(place.setZ(FLOOR + 0.02), upright, scale.setScalar(1.1 + light[i] * 0.95));
          glows.setMatrixAt(i, matrix);
          blocks.setColorAt(i, color.copy(stone).lerp(faded, dim[i] * 0.85).lerp(lamp, light[i] * (dark ? 0.5 : 0.85)));
          shine.setX(i, light[i]);
          shade.setX(i, light[i] * (dark ? 0.5 : 0.3));
        }
        settled = !moving;
        moving ||= before;
        shine.needsUpdate = shade.needsUpdate = blocks.instanceMatrix.needsUpdate = glows.instanceMatrix.needsUpdate = true;
        if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true;
        renderer.shadowMap.needsUpdate = true;
      }

      camera.updateMatrixWorld();
      wall.updateMatrixWorld();
      names(f);
      return moving;
    }

    /** Moves the titles, which are ordinary text over the canvas, to where their blocks are. */
    function names(f: number | null) {
      const { clientWidth: w, clientHeight: h } = el;
      const unit = unitNow();
      const put = (label: HTMLElement, x: number, y: number, z: number, anchor: string) => {
        place.set(x, y, z).applyMatrix4(wall.matrixWorld).project(camera);
        label.style.transform = `translate(${(((place.x + 1) * w) / 2).toFixed(1)}px, ${(((1 - place.y) * h) / 2).toFixed(1)}px) ${anchor}`;
      };
      const roomy = unit >= UNIT.readable * 0.9;
      pages.forEach((_, i) => {
        const label = pageLabels.current[i];
        if (!label) return;
        const on = i === f;
        const shown = on || (roomy && now.intro > 0.8) || (f !== null && near[f].has(i) && unit * CELL.w > 46);
        label.dataset.state = on ? "on" : shown ? (dim[i] > 0.5 ? "dim" : "shown") : "off";
        if (!shown) return;
        label.style.maxWidth = on ? "" : `${Math.round(unit * CELL.w - 3)}px`;
        label.style.fontSize = !on && unit < 90 ? "0.6875rem" : "";
        put(label, home[i].x, home[i].y - size[i] / 2 - 0.09, BLOCK_Z + size[i] / 2 + lift[i] * 0.42, "translateX(-50%)");
      });
      cabinet.niches.forEach((n, s) => {
        const label = sectionLabels.current[s];
        if (!label) return;
        label.style.maxWidth = `${Math.round(unit * n.w)}px`;
        put(label, n.x - n.w / 2, n.y + n.h / 2 + 0.07, 0, "translateY(-100%)");
      });
    }

    // ── Pointer ──
    const caster = new Raycaster();
    const spotAt = (e: PointerEvent | MouseEvent) => {
      const box = el.getBoundingClientRect();
      caster.setFromCamera(new Vector2(((e.clientX - box.x) / box.width) * 2 - 1, 1 - ((e.clientY - box.y) / box.height) * 2), camera);
      const ray = new Ray().copy(caster.ray).applyMatrix4(matrix.copy(wall.matrixWorld).invert());
      const t = (BLOCK_Z + 0.2 - ray.origin.z) / ray.direction.z;
      const hit = at(cabinet, ray.origin.x + ray.direction.x * t, ray.origin.y + ray.direction.y * t);
      if (!hit) return null;
      const page = hit.index >= 0 && hit.index < counts[hit.section] ? first[hit.section] + hit.index : null;
      return { section: hit.section, page };
    };
    const hover = (page: number | null) => {
      if (page === hovered) return;
      hovered = page;
      aim();
    };
    let pressed = { x: 0, y: 0 };
    on("pointerdown", (e) => {
      pressed = { x: e.clientX, y: e.clientY };
      if (e.pointerType !== "mouse") hover(null);
    });
    on("pointermove", (e) => {
      if (e.pointerType !== "mouse") return;
      const box = el.getBoundingClientRect();
      now.lean = still ? [0, 0] : [((e.clientX - box.x) / box.width) * 2 - 1, ((e.clientY - box.y) / box.height) * 2 - 1];
      stage.wake();
      if (e.buttons) return;
      const hit = spotAt(e);
      hover(hit?.page ?? null);
      el.style.cursor = hit && (hit.page !== null || sections[hit.section].sealed) ? "pointer" : "";
    });
    on("pointerleave", () => {
      now.lean = [0, 0];
      hover(null);
      stage.wake();
    });
    const touch = (e: MouseEvent) => "pointerType" in e && e.pointerType !== "mouse";
    const click = (e: MouseEvent) => {
      if ((e.target as Element).closest("button, a") || Math.hypot(e.clientX - pressed.x, e.clientY - pressed.y) > 6) return;
      const hit = spotAt(e);
      if (hit && sections[hit.section].sealed) return latest.current.onUnlock(hit.section);
      if (touch(e)) return latest.current.onPick(hit?.page ?? null);
      if (hit && hit.page !== null) latest.current.onOpen(hit.page, e.ctrlKey || e.metaKey || e.button === 1);
    };
    on("click", click);
    on("auxclick", (e) => e.button === 1 && click(e));
    on("contextmenu", (e) => e.preventDefault());

    controls.current = {
      zoom(factor) {
        untouched = false;
        const from = flight ?? { x: orbit.target.x, y: orbit.target.y, distance: camera.position.distanceTo(orbit.target) };
        show({ ...from, distance: MathUtils.clamp(from.distance / factor, orbit.minDistance, orbit.maxDistance) });
      },
      fit() {
        untouched = true;
        show(whole());
      },
      focus(page) {
        chosen = page;
        aim();
        if (page === null) return;
        // Bring it into view if it isn't there, and close enough to read.
        place.copy(home[page]).applyMatrix4(wall.matrixWorld).project(camera);
        const unit = Math.max(unitNow(), 72);
        if (Math.abs(place.x) < 0.8 && Math.abs(place.y) < 0.66 && unit === unitNow()) return;
        untouched = false;
        show({ x: home[page].x, y: home[page].y, distance: distanceFor(unit) });
      },
      section(i) {
        section = i;
        aim();
      },
      visit(i) {
        const n = cabinet.niches[i];
        const to = view(n.x, n.y, n.w + 0.6, n.h + 1.2);
        untouched = false;
        // Too large to read as a whole: start at its first page.
        const unit = Math.max(el.clientHeight / (2 * TAN * to.distance), UNIT.readable);
        const { top, bottom, side } = latest.current.inset;
        const w = (el.clientWidth - side * 2) / unit;
        const h = (el.clientHeight - top - bottom) / unit;
        show({
          x: n.w + 0.6 > w ? n.x - n.w / 2 - 0.3 + w / 2 : n.x,
          y: (n.h + 1.2 > h ? n.y + n.h / 2 + 0.6 - h / 2 : n.y) + (top - bottom) / 2 / unit,
          distance: distanceFor(unit),
        });
      },
    };
    setReady(true);
    aim();

    return () => {
      listeners.abort();
      controls.current = null;
      orbit.dispose();
      blocks.dispose();
      glows.dispose();
      stage.dispose();
    };
    // Built again only when what it shows changes.
  }, [sections, pages, links]);

  useEffect(() => controls.current?.focus(picked), [picked]);

  const pick = (i: number | null) => controls.current?.focus(i);
  return (
    <div
      ref={host}
      className={clsx(
        "absolute inset-0 overflow-hidden outline-none select-none",
        !props.fixed && "cursor-grab touch-none active:cursor-grabbing"
      )}
    >
      <div className={ready ? "" : "invisible"}>
        {sections.map((s, i) => (
          <button
            key={s.id}
            ref={(el) => void (sectionLabels.current[i] = el)}
            type="button"
            title={s.sealed ? `Open ${s.title}` : `Look at ${s.title}`}
            onClick={() => (s.sealed ? props.onUnlock(i) : controls.current?.visit(i))}
            onPointerEnter={() => controls.current?.section(i)}
            onPointerLeave={() => controls.current?.section(null)}
            onFocus={() => controls.current?.section(i)}
            onBlur={() => controls.current?.section(null)}
            className="absolute top-0 left-0 flex items-center gap-1.5 rounded-[6px] text-left text-[0.8125rem] leading-tight font-medium text-ink-2 hover:text-ink"
          >
            {s.sealed && <Lock size={12} className="shrink-0" aria-label="Locked" />}
            <span className="truncate">{s.title}</span>
          </button>
        ))}
        {pages.map((p, i) => (
          <a
            key={p.id}
            ref={(el) => void (pageLabels.current[i] = el)}
            href={p.href}
            data-state="off"
            onFocus={(e) => e.currentTarget.matches(":focus-visible") && pick(i)}
            onBlur={() => pick(null)}
            onClick={(e) => {
              if (e.ctrlKey || e.metaKey || e.shiftKey) return;
              e.preventDefault();
              props.onOpen(i, false);
            }}
            className="pointer-events-none absolute top-0 left-0 line-clamp-2 w-max max-w-64 text-center text-xs leading-[1.25] text-balance wrap-break-word text-ink-2 transition-opacity duration-200 data-[state=dim]:opacity-25 data-[state=off]:opacity-0 data-[state=on]:z-10 data-[state=on]:rounded-[7px] data-[state=on]:bg-raised data-[state=on]:px-2 data-[state=on]:py-1 data-[state=on]:font-medium data-[state=on]:text-ink data-[state=on]:shadow-lift"
          >
            {p.title}
          </a>
        ))}
      </div>
    </div>
  );
}
