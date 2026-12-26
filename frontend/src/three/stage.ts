import { Color, PerspectiveCamera, Scene, WebGLRenderer, type Object3D } from "three";

export interface Stage {
  scene: Scene;
  camera: PerspectiveCamera;
  renderer: WebGLRenderer;
  /** True when the user asked for reduced motion: frames render only on demand. */
  still: boolean;
  invalidate: () => void;
  dispose: () => void;
}

/** Reads a theme token (e.g. "--accent") as a three.js color. */
export function token(name: string) {
  return new Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim());
}

export const isDark = () => document.documentElement.classList.contains("dark");

/**
 * Transparent canvas that fills `host`: handles sizing, theme changes, pausing
 * off screen and GPU cleanup. Returns null when WebGL is unavailable.
 */
export function createStage(
  host: HTMLElement,
  {
    fov = 35,
    onFrame,
    onTheme,
  }: { fov?: number; onFrame: (dt: number, time: number) => void; onTheme: () => void }
): Stage | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.className = "absolute inset-0 h-full w-full";
  host.prepend(renderer.domElement);

  const scene = new Scene();
  const camera = new PerspectiveCamera(fov, 1, 0.1, 200);
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  let frame = 0;
  let last = 0;
  let time = 0;
  let visible = true;

  function render(now: number) {
    frame = 0;
    // Clamp so returning to a background tab doesn't jump the animation.
    const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
    last = now;
    time += dt;
    onFrame(dt, time);
    renderer.render(scene, camera);
    if (!still) invalidate();
  }
  function invalidate() {
    if (!frame && visible) frame = requestAnimationFrame(render);
  }

  const resize = new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = host;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    invalidate();
  });
  resize.observe(host);

  const onScreen = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    last = 0;
    invalidate();
  });
  onScreen.observe(host);

  const themeWatch = new MutationObserver(() => {
    onTheme();
    invalidate();
  });
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

  return {
    scene,
    camera,
    renderer,
    still,
    invalidate,
    dispose() {
      cancelAnimationFrame(frame);
      visible = false;
      resize.disconnect();
      onScreen.disconnect();
      themeWatch.disconnect();
      scene.traverse((object) => {
        const { geometry, material } = object as Object3D & {
          geometry?: { dispose(): void };
          material?: { dispose(): void } | { dispose(): void }[];
        };
        geometry?.dispose();
        if (material) [material].flat().forEach((m) => m.dispose());
      });
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    },
  };
}
