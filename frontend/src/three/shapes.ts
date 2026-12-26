import { Path, Shape } from "three";

/** Proportions of public/hollow-logo.png: frame, opening, core. */
export const FRAME = { size: 2, radius: 0.33 };
const OPENING = { size: 1.27, radius: 0.1 };
export const CORE = { size: 0.55, radius: 0.06 };

export function roundedSquare<T extends Path>(path: T, { size, radius: r }: { size: number; radius: number }): T {
  const h = size / 2;
  path.moveTo(-h + r, -h);
  path.lineTo(h - r, -h).quadraticCurveTo(h, -h, h, -h + r);
  path.lineTo(h, h - r).quadraticCurveTo(h, h, h - r, h);
  path.lineTo(-h + r, h).quadraticCurveTo(-h, h, -h, h - r);
  path.lineTo(-h, -h + r).quadraticCurveTo(-h, -h, -h + r, -h);
  return path;
}

export function frameShape() {
  const shape = roundedSquare(new Shape(), FRAME);
  shape.holes.push(roundedSquare(new Path(), OPENING));
  return shape;
}
