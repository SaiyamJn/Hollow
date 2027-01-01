import { Color, NeutralToneMapping, PerspectiveCamera, Scene, WebGLRenderer, type Object3D } from "three";

export interface Stage {
  scene: Scene;
  camera: PerspectiveCamera;
  renderer: WebGLRenderer;
  /** The person asked for less motion: change at once instead of animating. */
  still: boolean;
  /** Draw again. Nothing is drawn while nothing changes. */
  wake: () => void;
  dispose: () => void;
}

interface StageOptions {
  fov?: number;
  /** Runs before each frame. Return true while something still moves. */
  onFrame: (dt: number, time: number) => boolean;
  /** Light or dark changed, and once at the start. */
  onTheme: (dark: boolean) => void;
  onResize?: (width: number, height: number) => void;
}

/** A theme token, e.g. "--accent", as a three.js colour. */
export const token = (name: string) =>
  new Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888");

/**
 * A transparent canvas filling `host`. It follows its size and the theme, stops
 * when off screen or settled, and frees the GPU when it goes. Null without WebGL.
 */
export function createStage(host: HTMLElement, { fov = 30, onFrame, onTheme, onResize }: StageOptions): Stage | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = NeutralToneMapping;
  const canvas = renderer.domElement;
  canvas.className = "absolute inset-0 size-full";
  canvas.setAttribute("aria-hidden", "true");
  host.prepend(canvas);

  const scene = new Scene();
  const camera = new PerspectiveCamera(fov, 1, 0.1, 100);
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

  let frame = 0;
  let last = 0;
  let time = 0;
  let visible = true;

  function draw(now: number) {
    frame = 0;
    // A tab that was away for a minute shouldn't jump a minute ahead.
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
    last = now;
    time += dt;
    const moving = onFrame(dt, time);
    renderer.render(scene, camera);
    if (moving && !still) wake();
    else last = 0;
  }
  function wake() {
    if (!frame && visible) frame = requestAnimationFrame(draw);
  }

  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    onResize?.(w, h);
    wake();
  });
  resize.observe(host);

  const onScreen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  onScreen.observe(host);

  const isDark = () => document.documentElement.classList.contains("dark");
  const theme = new MutationObserver(() => {
    onTheme(isDark());
    wake();
  });
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  // The caller is still building the scene.
  queueMicrotask(() => {
    onTheme(isDark());
    wake();
  });

  return {
    scene,
    camera,
    renderer,
    still,
    wake,
    dispose() {
      visible = false;
      cancelAnimationFrame(frame);
      resize.disconnect();
      onScreen.disconnect();
      theme.disconnect();
      scene.traverse((object) => {
        const { geometry, material } = object as Object3D & {
          geometry?: { dispose(): void };
          material?: { dispose(): void; map?: { dispose(): void } | null };
        };
        geometry?.dispose();
        material?.map?.dispose();
        material?.dispose();
      });
      scene.environment?.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
