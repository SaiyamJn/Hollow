"use client";

import { useEffect, useRef } from "react";
import { MathUtils } from "three";
import { buildMark } from "./mark";
import { createStage } from "./stage";
import { useThreshold, type Standing } from "./useThreshold";

interface View {
  /** Centre of the block, from -1 to 1 across the window. */
  x: number;
  y: number;
  /** Height of the block, as a share of the window's. */
  size: number;
  turn: [x: number, y: number];
  power: number;
  fill: number;
}

const FOV = 24;
const TAN = Math.tan(MathUtils.degToRad(FOV / 2));
/** Height of the block in the scene. */
const BLOCK = 2;

function viewFor(standing: Standing, lit: boolean, w: number, h: number, scrolled: number): View {
  const wide = w >= 1024;
  if (standing === "in") return { x: 0, y: 0, size: 5.2, turn: [0, 0], power: 1, fill: 0.9 };
  if (standing === "door")
    return wide
      ? {
          x: -0.45,
          y: 0,
          size: Math.min(0.64, (0.36 * w) / h),
          turn: [0.16, 0.58],
          power: lit ? 0.9 : 0.12,
          fill: lit ? 0.35 : 0.05,
        }
      : { x: 0, y: 0.72, size: Math.min(0.2, (0.34 * w) / h), turn: [0.26, -0.42], power: lit ? 0.9 : 0.12, fill: 0.3 };
  // Scrolling walks toward it.
  const p = MathUtils.smoothstep(scrolled, 0, 1);
  const from: View = wide
    ? { x: 0.43, y: 0, size: Math.min(0.62, (0.4 * w) / h), turn: [0.3, -0.56], power: 1, fill: 0.34 }
    : { x: 0, y: 0.4, size: Math.min(0.36, (0.66 * w) / h), turn: [0.3, -0.5], power: 1, fill: 0.34 };
  return {
    ...from,
    x: MathUtils.lerp(from.x, 0, p),
    y: MathUtils.lerp(from.y, 0, p),
    size: MathUtils.lerp(from.size, wide ? 1.5 : 0.9, p),
    turn: [MathUtils.lerp(from.turn[0], 0.05, p), MathUtils.lerp(from.turn[1], 0, p)],
    fill: MathUtils.lerp(0.34, 0.7, p),
  };
}

/** The block behind the pages outside the app. It stays while they change, so moving between them is one walk. */
export default function Threshold() {
  const host = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = host.current!;
    let now: View | null = null;
    let lean = [0, 0];
    const stage = createStage(el, {
      fov: FOV,
      onTheme: (dark) => mark.paint(dark),
      onFrame(dt, time) {
        const { standing, lit } = useThreshold.getState();
        const { clientWidth: w, clientHeight: h } = el;
        const to = viewFor(standing, lit, w, h, scrollY / innerHeight);
        const entering = standing === "in";
        if (!now)
          now = {
            ...to,
            size: to.size * (stage!.still ? 1 : 0.9),
            turn: [to.turn[0] + 0.3, to.turn[1] - 0.5],
            power: 0,
            fill: 0,
          };
        const ease = (from: number, goal: number, speed: number) => (stage!.still ? goal : MathUtils.damp(from, goal, speed, dt));
        const speed = entering ? 5 : 3.4;
        now.x = ease(now.x, to.x, speed);
        now.y = ease(now.y, to.y, speed);
        // Sizes grow by a share, so the walk has an even pace.
        now.size = Math.exp(ease(Math.log(now.size), Math.log(to.size), speed));
        now.power = ease(now.power, to.power, 2);
        now.fill = ease(now.fill, to.fill, 2.4);
        now.turn = [ease(now.turn[0], to.turn[0] + lean[1] * 0.2, speed), ease(now.turn[1], to.turn[1] + lean[0] * 0.34, speed)];

        const sway = stage!.still || entering ? 0 : 1;
        mark.block.rotation.set(
          now.turn[0] + Math.sin(time * 0.5) * 0.035 * sway,
          now.turn[1] + Math.sin(time * 0.37) * 0.06 * sway,
          0,
        );
        mark.light(now.power * (1 - (0.06 - Math.sin(time * 1.1) * 0.06) * sway), now.fill);

        const { camera } = stage!;
        camera.position.z = BLOCK / (now.size * 2 * TAN);
        // Slides the picture instead of the block, which keeps its perspective.
        camera.setViewOffset(w, h, (-now.x * w) / 2, (now.y * h) / 2, w, h);
        return true;
      },
    });
    if (!stage) return;
    const mark = buildMark(stage);
    stage.camera.near = 0.02;

    const listeners = new AbortController();
    const { signal } = listeners;
    addEventListener(
      "pointermove",
      (e) => {
        if (e.pointerType !== "mouse") return;
        lean = [(e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1];
      },
      { signal, passive: true },
    );
    addEventListener("scroll", stage.wake, { signal, passive: true });
    const stop = useThreshold.subscribe(stage.wake);
    return () => {
      stop();
      listeners.abort();
      stage.dispose();
    };
  }, []);

  return <div ref={host} aria-hidden className="pointer-events-none fixed inset-0" />;
}
