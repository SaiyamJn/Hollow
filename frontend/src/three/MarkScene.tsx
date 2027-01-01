"use client";

import { useEffect, useRef, useState } from "react";
import { MathUtils } from "three";
import { buildMark } from "./mark";
import { createStage } from "./stage";

interface MarkSceneProps {
  /** How full the core is, 0 to 1. */
  fill?: number;
  /** How strongly it glows, 0 to 1. */
  power?: number;
  /** Goes up by one when something good happens: the light flares. */
  pulse?: number;
  /** Resting angle, in radians. */
  pose?: [x: number, y: number];
}

const POSE: [number, number] = [0.3, -0.52];

/**
 * The mark as an object on the page. It leans toward the pointer, turns when
 * dragged and settles again. Decorative, so it is hidden from screen readers.
 */
export default function MarkScene({ fill = 0.25, power = 1, pulse = 0, pose = POSE }: MarkSceneProps) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const goal = useRef({ fill, power, pose, flare: 0 });
  const wake = useRef<() => void>(undefined);

  useEffect(() => {
    const el = host.current!;
    const now = { fill: 0, power: 0, lean: [0, 0], spin: 0, velocity: 0, flare: 0, x: pose[0] + 0.5, y: pose[1] - 0.9 };
    let drag: number | null = null;
    const stage = createStage(el, {
      fov: 26,
      onTheme: (dark) => {
        mark.paint(dark);
        mark.light(now.power, now.fill);
      },
      onFrame(dt) {
        const ease = (from: number, to: number, speed: number) => (stage!.still ? to : MathUtils.damp(from, to, speed, dt));
        const { current: to } = goal;
        now.fill = ease(now.fill, to.fill, 3);
        now.power = ease(now.power, to.power, 2.2);
        if (to.flare) {
          now.flare = stage!.still ? 0 : to.flare;
          to.flare = 0;
        }
        now.flare = ease(now.flare, 0, 2.6);

        if (drag === null) {
          now.velocity *= Math.exp(-1.8 * dt);
          // Front and back look alike, so it comes to rest at the nearest half turn.
          const rest = Math.round(now.spin / Math.PI) * Math.PI;
          now.spin = ease(now.spin + now.velocity * dt, rest, Math.abs(now.velocity) < 1 ? 2.6 : 0);
        }
        const x = to.pose[0] + now.lean[1] * 0.3;
        const y = to.pose[1] + now.lean[0] * 0.5 + now.spin;
        now.x = ease(now.x, x, 4);
        now.y = ease(now.y, y, 5);
        mark.block.rotation.set(now.x, now.y, 0);
        mark.light(now.power + now.flare * 0.9, now.fill + now.flare * 0.22);

        return (
          drag !== null ||
          Math.abs(now.x - x) + Math.abs(now.y - y) > 0.0008 ||
          Math.abs(now.fill - to.fill) + Math.abs(now.power - to.power) + now.flare > 0.002 ||
          Math.abs(now.velocity) > 0.01
        );
      },
      onResize: (w, h) => {
        // Keep the whole block in view whatever the shape of the space.
        stage!.camera.position.set(0, 0, 7.4 / Math.min(1, (w / h) * 0.92));
      },
    });
    if (!stage) return setFailed(true);
    const mark = buildMark(stage);
    wake.current = stage.wake;

    const onMove = (e: PointerEvent) => {
      if (drag !== null) {
        const step = (e.clientX - drag) * 0.011;
        drag = e.clientX;
        now.spin += step;
        now.velocity = MathUtils.clamp(step * 50, -14, 14);
      } else if (e.pointerType === "mouse" && !stage.still) {
        const box = el.getBoundingClientRect();
        now.lean = [
          MathUtils.clamp((e.clientX - box.x - box.width / 2) / innerWidth, -1, 1),
          MathUtils.clamp((e.clientY - box.y - box.height / 2) / innerHeight, -1, 1),
        ];
      } else return;
      stage.wake();
    };
    const onDown = (e: PointerEvent) => {
      drag = e.clientX;
      now.velocity = 0;
    };
    const onUp = () => {
      drag = null;
      stage.wake();
    };
    const listeners = new AbortController();
    const { signal } = listeners;
    el.addEventListener("pointerdown", onDown, { signal });
    addEventListener("pointermove", onMove, { signal, passive: true });
    addEventListener("pointerup", onUp, { signal });
    addEventListener("pointercancel", onUp, { signal });
    return () => {
      listeners.abort();
      stage.dispose();
    };
    // The scene is built once; changes reach it through `goal`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    Object.assign(goal.current, { fill, power, pose });
    wake.current?.();
  }, [fill, power, pose]);

  useEffect(() => {
    if (!pulse) return;
    goal.current.flare = 1;
    wake.current?.();
  }, [pulse]);

  if (failed) return <Flat />;
  return <div ref={host} aria-hidden className="absolute inset-0 cursor-grab touch-pan-y active:cursor-grabbing" />;
}

/** Without WebGL the logo does the job. */
function Flat() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="absolute inset-0 m-auto h-3/5 text-ink">
      <path
        fill="currentColor"
        fillRule="evenodd"
        d="M4.6 1h14.8A3.6 3.6 0 0 1 23 4.6v14.8a3.6 3.6 0 0 1-3.6 3.6H4.6A3.6 3.6 0 0 1 1 19.4V4.6A3.6 3.6 0 0 1 4.6 1Zm1.5 4A1.1 1.1 0 0 0 5 6.1v11.8A1.1 1.1 0 0 0 6.1 19h11.8a1.1 1.1 0 0 0 1.1-1.1V6.1A1.1 1.1 0 0 0 17.9 5Z"
      />
      <rect x="9" y="9" width="6" height="6" rx=".7" fill="var(--accent)" />
    </svg>
  );
}
