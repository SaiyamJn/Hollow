import { Vector3 } from "three";

/**
 * Small force layout in 3D. Pages start near their section's anchor, then links
 * pull them together while everything repels. Depth is squeezed so pages separate
 * across the screen first. Deterministic for the same input.
 */
export function layoutGraph(sectionOf: number[], links: [number, number][]): Vector3[] {
  const n = sectionOf.length;
  const sections = Math.max(1, ...sectionOf.map((s) => s + 1));
  const spread = 2.2 * Math.cbrt(n);

  // Golden-angle points give even spacing on a sphere without randomness.
  const onSphere = (i: number, count: number, radius: number) => {
    const y = count === 1 ? 0 : 1 - (2 * i) / (count - 1);
    const ring = Math.sqrt(1 - y * y);
    const angle = i * 2.399963;
    return new Vector3(Math.cos(angle) * ring, y, Math.sin(angle) * ring).multiplyScalar(radius);
  };
  const anchors = Array.from({ length: sections }, (_, i) =>
    sections === 1 ? new Vector3() : onSphere(i, sections, spread * 0.6)
  );
  const points = sectionOf.map((s, i) => onSphere(i, n, spread * 0.6).add(anchors[s]));
  const push = points.map(() => new Vector3());
  const delta = new Vector3();

  // Repulsion is O(n²) per step, so large notebooks get fewer steps.
  const steps = Math.min(160, Math.ceil(6_000_000 / (n * n + 1)));
  for (let step = 0; step < steps; step++) {
    const heat = 0.3 * (1 - step / steps);
    for (let a = 0; a < n; a++) {
      for (let b = a + 1; b < n; b++) {
        delta.subVectors(points[a], points[b]);
        delta.multiplyScalar(7 / Math.max(delta.lengthSq(), 0.2) / Math.max(delta.length(), 0.2));
        push[a].add(delta);
        push[b].sub(delta);
      }
    }
    for (const [a, b] of links) {
      delta.subVectors(points[b], points[a]).multiplyScalar(0.28);
      push[a].add(delta);
      push[b].sub(delta);
    }
    for (let i = 0; i < n; i++) {
      push[i].addScaledVector(delta.subVectors(anchors[sectionOf[i]], points[i]), 0.16);
      points[i].add(push[i].multiplyScalar(heat).clampLength(0, 1.2));
      points[i].z *= 0.94;
      push[i].set(0, 0, 0);
    }
  }

  const center = points.reduce((sum, p) => sum.add(p), new Vector3()).divideScalar(Math.max(n, 1));
  return points.map((p) => p.sub(center));
}
