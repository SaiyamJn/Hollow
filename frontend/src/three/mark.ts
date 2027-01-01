import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NormalBlending,
  Path,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Scene,
  Shape,
  Sprite,
  SpriteMaterial,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { toCreasedNormals } from "three/addons/utils/BufferGeometryUtils.js";
import { token, type Stage } from "./stage";

// The proportions of the logo: a frame, its opening, and the core inside.
const FRAME = { width: 2, height: 2, radius: 0.33 };
const OPENING = { width: 1.27, height: 1.27, radius: 0.1 };
const CORE = 0.55;
const DEPTH = 0.86;

/** A rectangle with round corners, centred on the origin. */
export function rounded<T extends Path>(
  path: T,
  { width, height, radius: r }: { width: number; height: number; radius: number },
): T {
  const w = width / 2;
  const h = height / 2;
  path.moveTo(-w + r, -h);
  path.lineTo(w - r, -h).quadraticCurveTo(w, -h, w, -h + r);
  path.lineTo(w, h - r).quadraticCurveTo(w, h, w - r, h);
  path.lineTo(-w + r, h).quadraticCurveTo(-w, h, -w, h - r);
  path.lineTo(-w, -h + r).quadraticCurveTo(-w, -h, -w + r, -h);
  return path;
}

function frameGeometry() {
  const shape = rounded(new Shape(), FRAME);
  shape.holes.push(rounded(new Path(), OPENING));
  const bevel = 0.045;
  const block = new ExtrudeGeometry(shape, {
    depth: DEPTH - bevel * 2,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 6,
    curveSegments: 32,
  }).translate(0, 0, -DEPTH / 2 + bevel);
  // Round corners without facets. The steps of the bevel are wider than this, so faces stay flat.
  return toCreasedNormals(block, 0.1);
}

/** A soft round glow, drawn once. */
export function glowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const gradient = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.35, "rgba(255,255,255,0.32)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

/** A photo studio: a dim room with a few long lights, so edges catch clean highlights. */
function studio(stage: Stage, dark: boolean) {
  const room = new Scene();
  room.background = new Color(dark ? 0x17181a : 0xb9bcbf);
  const box = new BoxGeometry();
  const lamp = (power: number, size: [number, number, number], at: [number, number, number]) => {
    const mesh = new Mesh(box, new MeshBasicMaterial({ color: new Color(power, power, power) }));
    mesh.scale.set(...size);
    mesh.position.set(...at);
    mesh.lookAt(0, 0, 0);
    room.add(mesh);
  };
  const k = dark ? 1 : 0.5;
  lamp(16 * k, [8, 1.6, 0.1], [0, 6, 2]);
  lamp(11 * k, [1, 7, 0.1], [-6, 1.5, 3]);
  lamp(9 * k, [0.8, 6, 0.1], [6, 0.5, -0.5]);
  lamp(1.5 * k, [5, 2, 0.1], [1, 2, 8]);
  const pmrem = new PMREMGenerator(stage.renderer);
  const { texture } = pmrem.fromScene(room, 0.025);
  pmrem.dispose();
  box.dispose();
  room.traverse((o) => o instanceof Mesh && o.material.dispose());
  return texture;
}

/** What everything in Hollow is made of: dark metal at night, porcelain by day. */
export function finish(
  stage: Stage,
  { body, wall, dark }: { body: MeshPhysicalMaterial; wall: MeshStandardMaterial; dark: boolean },
) {
  stage.scene.environment?.dispose();
  stage.scene.environment = studio(stage, dark);
  stage.scene.environmentIntensity = dark ? 1 : 0.92;
  body.color.set(dark ? "#5b5f66" : "#f6f7f7");
  body.metalness = dark ? 0.92 : 0.05;
  body.roughness = dark ? 0.3 : 0.34;
  body.clearcoat = dark ? 0 : 0.5;
  body.clearcoatRoughness = 0.3;
  wall.color.set(dark ? "#1a1c1e" : "#d9dcdd");
}

/**
 * The Hollow mark as a solid object: a milled block with a niche cut into it
 * and a light inside. `power` is how strongly the light burns, `size` how much
 * of the niche it fills, both 0 to 1.
 */
export function buildMark(stage: Stage) {
  const body = new MeshPhysicalMaterial();
  const wall = new MeshStandardMaterial({ roughness: 0.9, metalness: 0 });
  const light = new MeshStandardMaterial({ roughness: 0.4 });
  // Lies over everything, like glare in a lens: inside the block it would be cut by its faces.
  const halo = new SpriteMaterial({ map: glowTexture(), transparent: true, depthWrite: false, depthTest: false });
  const shade = new MeshBasicMaterial({ map: glowTexture(), transparent: true, depthWrite: false, color: 0x000000 });

  const frame = new Mesh(frameGeometry(), body);
  const back = new Mesh(new BoxGeometry(1.34, 1.34, 0.06), wall);
  back.position.z = -DEPTH / 2 + 0.06;
  const core = new Mesh(new RoundedBoxGeometry(CORE, CORE, CORE, 4, 0.06), light);
  const glow = new Sprite(halo);
  const inner = new PointLight(0xffffff, 0, 5, 1.4);
  const spill = new PointLight(0xffffff, 0, 4, 1.8);
  spill.position.z = 1.1;
  const key = new DirectionalLight(0xffffff, 1);
  key.position.set(-2.5, 5, 4);

  const shadow = new Mesh(new PlaneGeometry(3.1, 0.62), shade);
  shadow.position.set(0, -1.42, -0.4);

  const block = new Group().add(frame, back, core, glow, inner, spill);
  stage.scene.add(block, shadow, key);

  let dark = false;
  return {
    block,
    core,
    paint(next: boolean) {
      dark = next;
      const accent = token("--accent");
      finish(stage, { body, wall, dark });
      light.color.copy(accent).multiplyScalar(0.5);
      light.emissive.copy(accent);
      halo.color.copy(accent);
      halo.blending = dark ? AdditiveBlending : NormalBlending;
      inner.color.copy(accent);
      spill.color.copy(accent);
      key.intensity = dark ? 0.5 : 1.5;
      shade.opacity = dark ? 0.6 : 0.2;
    },
    light(power: number, size: number) {
      const scale = 0.62 + size * 1.08;
      core.scale.setScalar(scale);
      light.emissiveIntensity = (dark ? 0.3 : 0.4) + power * (dark ? 0.55 : 0.6);
      inner.intensity = power * (dark ? 7 : 2.4);
      spill.intensity = power * (dark ? 3.2 : 0.7);
      halo.opacity = power * (dark ? 0.34 : 0.13);
      glow.scale.setScalar(1.7 + scale * 0.9);
    },
  };
}
