import { useEffect, useRef } from "react";
import {
  BufferGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  LineBasicMaterial,
  LineLoop,
  MathUtils,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Path,
  PMREMGenerator,
  PointLight,
  Shape,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { CORE, FRAME, frameShape, roundedSquare } from "./shapes";
import { createStage, isDark, token } from "./stage";

const ECHOES = 5;

function extrude(shape: Shape, depth: number, bevel: number) {
  return new ExtrudeGeometry(shape, {
    depth,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 5,
    curveSegments: 14,
  }).translate(0, 0, -depth / 2);
}

/**
 * The Hollow mark as an object: a frame lit from its core, trailed by echoes.
 * It leans toward the pointer and spins when dragged. Each `pulse` increment
 * drops a tile into the core.
 */
export default function HollowScene({ pulse = 0 }: { pulse?: number }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const dropRef = useRef<() => void>(() => {});

  useEffect(() => {
    const host = hostRef.current!;
    const lean = { x: 0, y: 0 };
    let spin = 0;
    let spinVelocity = 0;
    let dragX: number | null = null;
    /** 0→1 while a tile is falling in; `glow` is the flash it leaves behind. */
    let fall = 1;
    let glow = 0;

    const stage = createStage(host, { onFrame, onTheme: paint });
    if (!stage) return;
    const { scene, camera, renderer } = stage;
    renderer.toneMapping = NeutralToneMapping;
    camera.position.z = 6.4;

    const pmrem = new PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const environment = pmrem.fromScene(room, 0.04);
    scene.environment = environment.texture;
    room.dispose();
    pmrem.dispose();

    const frameMaterial = new MeshPhysicalMaterial({ clearcoat: 1, clearcoatRoughness: 0.2 });
    const frame = new Mesh(extrude(frameShape(), 0.42, 0.06), frameMaterial);

    const coreMaterial = new MeshStandardMaterial({ roughness: 0.35 });
    const coreGeometry = extrude(roundedSquare(new Shape(), CORE), 0.4, 0.05);
    const core = new Mesh(coreGeometry, coreMaterial);
    const tile = new Mesh(coreGeometry, coreMaterial);
    tile.visible = false;

    const light = new PointLight(0xffffff, 0, 6, 1.6);
    const rim = new DirectionalLight(0xffffff, 1.2);
    rim.position.set(-3, 4, 3);

    const outline = new BufferGeometry().setFromPoints(
      roundedSquare(new Path(), FRAME).getPoints(12)
    );
    const echoes = Array.from({ length: ECHOES }, (_, i) => {
      const material = new LineBasicMaterial({ transparent: true, depthWrite: false });
      const line = new LineLoop(outline, material);
      line.scale.setScalar(1.16 + i * 0.2);
      line.position.z = -0.3 - i * 0.42;
      return line;
    });

    const mark = new Group().add(frame, core, light);
    scene.add(mark, tile, rim, ...echoes);

    function paint() {
      const dark = isDark();
      const accent = token("--accent");
      frameMaterial.color.set(dark ? "#2a4a3f" : "#ffffff");
      frameMaterial.metalness = dark ? 0.55 : 0.05;
      frameMaterial.roughness = dark ? 0.36 : 0.4;
      scene.environmentIntensity = dark ? 0.3 : 0.75;
      coreMaterial.color.copy(accent).multiplyScalar(0.35);
      coreMaterial.emissive.copy(accent);
      light.color.copy(accent);
      rim.color.copy(accent).lerp(token("--surface-1"), dark ? 0 : 0.8);
      echoes.forEach((line, i) => {
        line.material.color.copy(accent);
        line.material.opacity = (dark ? 0.42 : 0.6) * (1 - i / ECHOES);
      });
    }
    paint();

    function onFrame(dt: number, time: number) {
      if (dragX === null) {
        spinVelocity *= Math.exp(-1.6 * dt);
        // Settle facing forward: the frame looks the same every half turn.
        const rest = Math.round(spin / Math.PI) * Math.PI;
        spin = MathUtils.damp(spin + spinVelocity * dt, rest, Math.abs(spinVelocity) < 1 ? 2.5 : 0, dt);
      }
      const targetX = lean.y * 0.35 + Math.sin(time * 0.6) * 0.08 + 0.12;
      const targetY = lean.x * 0.55 + Math.sin(time * 0.45) * 0.22 - 0.3;
      mark.rotation.x = MathUtils.damp(mark.rotation.x, targetX, 4, dt || 1);
      mark.rotation.y = MathUtils.damp(mark.rotation.y, targetY + spin, 6, dt || 1);
      core.rotation.z = time * 0.35;
      core.position.z = Math.sin(time * 1.1) * 0.08;

      // Each echo follows a little later than the one before it.
      echoes.forEach((line, i) => {
        const lag = 3.2 / (i + 1);
        line.rotation.x = MathUtils.damp(line.rotation.x, targetX, lag, dt || 1);
        line.rotation.y = MathUtils.damp(line.rotation.y, targetY, lag, dt || 1);
        line.scale.setScalar(1.16 + i * 0.2 + glow * 0.05 * (i + 1));
      });

      if (fall < 1) {
        fall = Math.min(fall + dt / 0.75, 1);
        const eased = fall * fall * (3 - 2 * fall);
        tile.visible = fall < 1;
        tile.position.set(Math.sin(fall * Math.PI) * 0.7, -1.9 * (1 - eased), 1.9 * (1 - eased));
        tile.rotation.set(eased * 5, eased * 4, 0);
        tile.scale.setScalar(MathUtils.lerp(0.75, 0.25, eased));
        if (fall === 1) glow = 1;
      }
      glow = MathUtils.damp(glow, 0, 2.4, dt);
      core.scale.setScalar(1 + glow * 0.35);
      const breath = 1 + Math.sin(time * 1.1) * 0.12;
      coreMaterial.emissiveIntensity = (isDark() ? 0.62 : 0.6) * breath + glow * 0.9;
      light.intensity = (isDark() ? 9 : 3) * breath + glow * 30;
    }

    dropRef.current = () => {
      if (stage.still) return;
      fall = 0;
    };

    function onMove(e: PointerEvent) {
      if (dragX !== null) {
        const dx = (e.clientX - dragX) * 0.012;
        dragX = e.clientX;
        spin += dx;
        spinVelocity = MathUtils.clamp(dx * 45, -14, 14);
      } else if (e.pointerType === "mouse" && !stage!.still) {
        const box = host.getBoundingClientRect();
        lean.x = MathUtils.clamp((e.clientX - box.left - box.width / 2) / window.innerWidth, -1, 1);
        lean.y = MathUtils.clamp((e.clientY - box.top - box.height / 2) / window.innerHeight, -1, 1);
      }
      if (stage!.still) stage!.invalidate();
    }
    function onDown(e: PointerEvent) {
      dragX = e.clientX;
      spinVelocity = 0;
    }
    function onUp() {
      dragX = null;
    }
    host.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);

    return () => {
      host.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      dropRef.current = () => {};
      environment.dispose();
      stage.dispose();
    };
  }, []);

  useEffect(() => {
    if (pulse) dropRef.current();
  }, [pulse]);

  return (
    <div
      ref={hostRef}
      aria-hidden
      className="absolute inset-0 animate-fade-in cursor-grab touch-pan-y select-none active:cursor-grabbing"
    />
  );
}
