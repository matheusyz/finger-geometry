import type { EdgeInfo, LandmarkPoint, ShapeAnalysisResult, VertexInfo } from "./types";

const FOUR_FINGERS: ReadonlyArray<[number, number, number, number]> = [
  [5, 6, 7, 8],
  [9, 10, 11, 12],
  [13, 14, 15, 16],
  [17, 18, 19, 20],
];

const CROSS_HAND_MERGE_PX = 16;
const RIGHT_ANGLE_TOL_DEG = 10;
const SIDE_EQ_TOL = 0.18;
const PARALLEL_TOL_DEG = 12;

export const EMPTY_ANALYSIS: ShapeAnalysisResult = {
  shapeName: "Nenhuma forma",
  shapeCategory: "none",
  description: "Estenda 3 ou mais dedos para medir ângulos.",
  vertexCount: 0,
  vertices: [],
  edges: [],
  interiorAngleSumDegrees: 0,
  perimeterPx: 0,
  areaPx2: 0,
};

export interface TrackedFingertip {
  key: string;
  handIndex: number;
  normX: number;
  normY: number;
}

interface Vec3 {
  x: number;
  y: number;
  z: number;
}

interface GeoPoint {
  normX: number;
  normY: number;
  px: number;
  py: number;
}

interface FingerTrackState {
  normX: number;
  normY: number;
  handIndex: number;
  seenStreak: number;
  missedStreak: number;
  active: boolean;
}

export class PointSmoother {
  private readonly tracks = new Map<string, FingerTrackState>();
  private readonly alpha: number;
  private readonly minSeenFrames = 2;
  private readonly maxMissedFrames = 3;

  constructor(alpha = 0.45) {
    this.alpha = alpha;
  }

  smooth(tips: TrackedFingertip[]): Array<{ normX: number; normY: number }> {
    const presentKeys = new Set<string>();

    for (const tip of tips) {
      presentKeys.add(tip.key);
      const existing = this.tracks.get(tip.key);

      if (existing) {
        existing.normX += (tip.normX - existing.normX) * this.alpha;
        existing.normY += (tip.normY - existing.normY) * this.alpha;
        existing.handIndex = tip.handIndex;
        existing.seenStreak += 1;
        existing.missedStreak = 0;
        if (existing.seenStreak >= this.minSeenFrames) {
          existing.active = true;
        }
      } else {
        this.tracks.set(tip.key, {
          normX: tip.normX,
          normY: tip.normY,
          handIndex: tip.handIndex,
          seenStreak: 1,
          missedStreak: 0,
          active: false,
        });
      }
    }

    for (const [key, state] of this.tracks.entries()) {
      if (!presentKeys.has(key)) {
        state.missedStreak += 1;
        state.seenStreak = 0;
        if (state.missedStreak > this.maxMissedFrames) {
          this.tracks.delete(key);
        }
      }
    }

    const activeTips: Array<{ normX: number; normY: number }> = [];
    for (const state of this.tracks.values()) {
      if (state.active) {
        activeTips.push({ normX: state.normX, normY: state.normY });
      }
    }

    return activeTips;
  }

  reset(): void {
    this.tracks.clear();
  }
}

export function extractExtendedFingertips(
  hands: LandmarkPoint[][],
  frameWidth: number,
  frameHeight: number
): TrackedFingertip[] {
  const validHands = hands
    .filter((lm) => lm.length === 21)
    .sort((a, b) => a[0].x - b[0].x);

  const raw: Array<TrackedFingertip & { px: number; py: number }> = [];

  for (let handIdx = 0; handIdx < validHands.length; handIdx++) {
    const lm = validHands[handIdx];
    const wrist = toVec3(lm[0], frameWidth, frameHeight);
    const indexMcp = toVec3(lm[5], frameWidth, frameHeight);
    const middleMcp = toVec3(lm[9], frameWidth, frameHeight);
    const pinkyMcp = toVec3(lm[17], frameWidth, frameHeight);

    const palmSize = dist3d(wrist, middleMcp);
    if (palmSize < 14) continue;

    const thumbCmc = toVec3(lm[1], frameWidth, frameHeight);
    const thumbMcp = toVec3(lm[2], frameWidth, frameHeight);
    const thumbIp = toVec3(lm[3], frameWidth, frameHeight);
    const thumbTip = toVec3(lm[4], frameWidth, frameHeight);

    const thumbMcpAngle = jointAngle3d(thumbCmc, thumbMcp, thumbIp);
    const thumbIpAngle = jointAngle3d(thumbMcp, thumbIp, thumbTip);
    const thumbAwayFromIndex = dist3d(thumbTip, indexMcp) > dist3d(thumbIp, indexMcp) * 1.03;
    const thumbAwayFromPinky = dist3d(thumbTip, pinkyMcp) > palmSize * 0.78;
    const thumbFarFromIndex = dist3d(thumbTip, indexMcp) > palmSize * 0.42;

    if (
      thumbMcpAngle >= 138 &&
      thumbIpAngle >= 140 &&
      thumbAwayFromIndex &&
      thumbAwayFromPinky &&
      thumbFarFromIndex
    ) {
      raw.push({
        key: `H${handIdx}:4`,
        handIndex: handIdx,
        normX: lm[4].x,
        normY: lm[4].y,
        px: thumbTip.x,
        py: thumbTip.y,
      });
    }

    for (const [mcpIdx, pipIdx, dipIdx, tipIdx] of FOUR_FINGERS) {
      const mcp = toVec3(lm[mcpIdx], frameWidth, frameHeight);
      const pip = toVec3(lm[pipIdx], frameWidth, frameHeight);
      const dip = toVec3(lm[dipIdx], frameWidth, frameHeight);
      const tip = toVec3(lm[tipIdx], frameWidth, frameHeight);

      const pipAngle = jointAngle3d(mcp, pip, dip);
      const dipAngle = jointAngle3d(pip, dip, tip);
      const tipFurtherThanPip = dist3d(wrist, tip) > dist3d(wrist, pip) * 1.08;
      const tipFurtherThanMcp = dist3d(wrist, tip) > dist3d(wrist, mcp) * 1.25;

      if (pipAngle >= 145 && dipAngle >= 145 && tipFurtherThanPip && tipFurtherThanMcp) {
        raw.push({
          key: `H${handIdx}:${tipIdx}`,
          handIndex: handIdx,
          normX: lm[tipIdx].x,
          normY: lm[tipIdx].y,
          px: tip.x,
          py: tip.y,
        });
      }
    }
  }

  // une pontas em pinça apenas entre mãos diferentes
  const merged: Array<TrackedFingertip & { px: number; py: number }> = [];
  for (const tip of raw) {
    const idx = merged.findIndex(
      (m) =>
        m.handIndex !== tip.handIndex &&
        Math.hypot(m.px - tip.px, m.py - tip.py) < CROSS_HAND_MERGE_PX
    );

    if (idx >= 0) {
      const e = merged[idx];
      merged[idx] = {
        key: `${e.key}+${tip.key}`,
        handIndex: e.handIndex,
        normX: (e.normX + tip.normX) / 2,
        normY: (e.normY + tip.normY) / 2,
        px: (e.px + tip.px) / 2,
        py: (e.py + tip.py) / 2,
      };
    } else {
      merged.push(tip);
    }
  }

  return merged.map(({ key, handIndex, normX, normY }) => ({ key, handIndex, normX, normY }));
}

export function analyzePointsLocally(
  points: Array<{ normX: number; normY: number }>,
  frameWidth: number,
  frameHeight: number
): ShapeAnalysisResult {
  const safeW = frameWidth > 10 ? frameWidth : 1280;
  const safeH = frameHeight > 10 ? frameHeight : 720;

  if (points.length === 0) return EMPTY_ANALYSIS;

  const pts: GeoPoint[] = points.map((p) => ({
    normX: p.normX,
    normY: p.normY,
    px: p.normX * safeW,
    py: p.normY * safeH,
  }));

  if (pts.length === 1) {
    return {
      shapeName: "Ponto",
      shapeCategory: "point",
      description: "Estenda mais dedos para formar um polígono.",
      vertexCount: 1,
      vertices: [
        {
          label: "A",
          normalizedX: pts[0].normX,
          normalizedY: pts[0].normY,
          pixelX: pts[0].px,
          pixelY: pts[0].py,
          angleDegrees: 0,
          isRightAngle: false,
        },
      ],
      edges: [],
      interiorAngleSumDegrees: 0,
      perimeterPx: 0,
      areaPx2: 0,
    };
  }

  if (pts.length === 2) {
    const length = Math.hypot(pts[1].px - pts[0].px, pts[1].py - pts[0].py);
    let inclination = Math.abs((Math.atan2(pts[0].py - pts[1].py, pts[1].px - pts[0].px) * 180) / Math.PI);
    if (inclination > 90) inclination = 180 - inclination;
    inclination = Math.round(inclination * 10) / 10;

    return {
      shapeName: "Segmento",
      shapeCategory: "line",
      description: `Inclinação de ${inclination.toFixed(1)}°`,
      vertexCount: 2,
      vertices: [
        { label: "A", normalizedX: pts[0].normX, normalizedY: pts[0].normY, pixelX: pts[0].px, pixelY: pts[0].py, angleDegrees: inclination, isRightAngle: false },
        { label: "B", normalizedX: pts[1].normX, normalizedY: pts[1].normY, pixelX: pts[1].px, pixelY: pts[1].py, angleDegrees: inclination, isRightAngle: false },
      ],
      edges: [{ fromLabel: "A", toLabel: "B", lengthPx: Math.round(length * 10) / 10 }],
      interiorAngleSumDegrees: 0,
      perimeterPx: Math.round(length * 10) / 10,
      areaPx2: 0,
    };
  }

  const ordered = pts.length >= 5 ? convexHull(pts) : sortAroundCentroid(pts);
  if (ordered.length < 3) return EMPTY_ANALYSIS;

  const n = ordered.length;
  const angles: number[] = [];
  const sides: number[] = [];
  const vertices: VertexInfo[] = [];
  const edges: EdgeInfo[] = [];

  for (let i = 0; i < n; i++) {
    const prev = ordered[(i - 1 + n) % n];
    const curr = ordered[i];
    const next = ordered[(i + 1) % n];

    const angle = computeAngleDeg(prev, curr, next);
    const side = Math.hypot(next.px - curr.px, next.py - curr.py);
    angles.push(angle);
    sides.push(side);

    const label = String.fromCharCode(65 + i);
    const nextLabel = String.fromCharCode(65 + ((i + 1) % n));
    const isRight = Math.abs(angle - 90) <= RIGHT_ANGLE_TOL_DEG;

    vertices.push({
      label,
      normalizedX: curr.normX,
      normalizedY: curr.normY,
      pixelX: curr.px,
      pixelY: curr.py,
      angleDegrees: Math.round(angle * 10) / 10,
      isRightAngle: isRight,
    });

    edges.push({
      fromLabel: label,
      toLabel: nextLabel,
      lengthPx: Math.round(side * 10) / 10,
    });
  }

  const angleSum = Math.round(angles.reduce((a, b) => a + b, 0) * 10) / 10;
  const perimeter = Math.round(sides.reduce((a, b) => a + b, 0) * 10) / 10;
  const area = Math.round(shoelaceArea(ordered) * 10) / 10;
  const { name, category, description } = classifyPolygon(ordered, angles, sides);

  return {
    shapeName: name,
    shapeCategory: category,
    description,
    vertexCount: n,
    vertices,
    edges,
    interiorAngleSumDegrees: angleSum,
    perimeterPx: perimeter,
    areaPx2: area,
  };
}

function classifyPolygon(
  pts: GeoPoint[],
  angles: number[],
  sides: number[]
): { name: string; category: ShapeAnalysisResult["shapeCategory"]; description: string } {
  const n = pts.length;

  if (n === 3) {
    const hasRight = angles.some((a) => Math.abs(a - 90) <= 8);
    const isEquilateral = angles.every((a) => Math.abs(a - 60) <= 8) && allNearlyEqual(sides, 0.16);
    const isObtuse = angles.some((a) => a > 98);
    const isIsosceles =
      nearlyEqual(sides[0], sides[1], 0.14) ||
      nearlyEqual(sides[1], sides[2], 0.14) ||
      nearlyEqual(sides[2], sides[0], 0.14);

    if (isEquilateral) return { name: "Triângulo Equilátero", category: "triangle", description: "3 lados iguais · ângulos ≈ 60°" };
    if (hasRight) {
      return isIsosceles
        ? { name: "Triângulo Retângulo Isósceles", category: "triangle", description: "Ângulo reto (90°) · 2 catetos iguais" }
        : { name: "Triângulo Retângulo", category: "triangle", description: "Possui 1 ângulo reto (≈ 90°)" };
    }
    if (isObtuse) return { name: "Triângulo Obtusângulo", category: "triangle", description: "Possui 1 ângulo maior que 90°" };
    if (isIsosceles) return { name: "Triângulo Isósceles", category: "triangle", description: "2 lados e 2 ângulos equivalentes" };
    return { name: "Triângulo Escaleno", category: "triangle", description: "3 lados e ângulos distintos" };
  }

  if (n === 4) {
    const allRight = angles.every((a) => Math.abs(a - 90) <= 13);
    const allSidesEq = allNearlyEqual(sides, SIDE_EQ_TOL);
    const oppSidesEq = nearlyEqual(sides[0], sides[2], SIDE_EQ_TOL) && nearlyEqual(sides[1], sides[3], SIDE_EQ_TOL);
    const oppAnglesEq = Math.abs(angles[0] - angles[2]) <= 14 && Math.abs(angles[1] - angles[3]) <= 14;
    const p02 = areParallel(pts[0], pts[1], pts[2], pts[3]);
    const p13 = areParallel(pts[1], pts[2], pts[3], pts[0]);

    if (allRight && allSidesEq) return { name: "Quadrado", category: "quadrilateral", description: "4 ângulos retos · 4 lados iguais" };
    if (allRight) return { name: "Retângulo", category: "quadrilateral", description: "4 ângulos retos (≈ 90°)" };
    if (allSidesEq && oppAnglesEq) return { name: "Losango", category: "quadrilateral", description: "4 lados iguais · opostos congruentes" };
    if ((p02 && p13) || (oppSidesEq && oppAnglesEq)) return { name: "Paralelogramo", category: "quadrilateral", description: "Lados opostos paralelos e iguais" };
    if (p02 || p13) return { name: "Trapézio", category: "quadrilateral", description: "1 par de lados paralelos" };
    return { name: "Quadrilátero", category: "quadrilateral", description: "Polígono de 4 lados" };
  }

  const base = n === 5 ? "Pentágono" : n === 6 ? "Hexágono" : n === 7 ? "Heptágono" : n === 8 ? "Octógono" : `Polígono (${n})`;
  const expected = ((n - 2) * 180) / n;
  const regular = angles.every((a) => Math.abs(a - expected) <= 12) && allNearlyEqual(sides, 0.22);
  return regular
    ? { name: `${base} Regular`, category: "polygon", description: `${n} vértices · ângulos ≈ ${expected.toFixed(0)}°` }
    : { name: base, category: "polygon", description: `${n} vértices · soma ${(n - 2) * 180}°` };
}

function toVec3(p: LandmarkPoint, w: number, h: number): Vec3 {
  // no MediaPipe o Z usa a mesma escala do X (largura do frame)
  return { x: p.x * w, y: p.y * h, z: p.z * w };
}

function dist3d(a: Vec3, b: Vec3): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

function jointAngle3d(a: Vec3, b: Vec3, c: Vec3): number {
  const v1x = a.x - b.x;
  const v1y = a.y - b.y;
  const v1z = a.z - b.z;
  const v2x = c.x - b.x;
  const v2y = c.y - b.y;
  const v2z = c.z - b.z;

  const l1 = Math.hypot(v1x, v1y, v1z);
  const l2 = Math.hypot(v2x, v2y, v2z);
  if (l1 < 1e-6 || l2 < 1e-6) return 0;

  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y + v1z * v2z) / (l1 * l2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function sortAroundCentroid(pts: GeoPoint[]): GeoPoint[] {
  const cx = pts.reduce((s, p) => s + p.px, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.py, 0) / pts.length;
  return [...pts].sort((a, b) => Math.atan2(a.py - cy, a.px - cx) - Math.atan2(b.py - cy, b.px - cx));
}

function convexHull(pts: GeoPoint[]): GeoPoint[] {
  const sorted = [...pts].sort((a, b) => (a.px !== b.px ? a.px - b.px : a.py - b.py));
  const cross = (o: GeoPoint, a: GeoPoint, b: GeoPoint) =>
    (a.px - o.px) * (b.py - o.py) - (a.py - o.py) * (b.px - o.px);

  const lower: GeoPoint[] = [];
  for (const p of sorted) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) {
      lower.pop();
    }
    lower.push(p);
  }

  const upper: GeoPoint[] = [];
  for (let i = sorted.length - 1; i >= 0; i--) {
    const p = sorted[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) {
      upper.pop();
    }
    upper.push(p);
  }

  lower.pop();
  upper.pop();
  return [...lower, ...upper];
}

function computeAngleDeg(prev: GeoPoint, curr: GeoPoint, next: GeoPoint): number {
  const v1x = prev.px - curr.px;
  const v1y = prev.py - curr.py;
  const v2x = next.px - curr.px;
  const v2y = next.py - curr.py;
  const l1 = Math.hypot(v1x, v1y);
  const l2 = Math.hypot(v2x, v2y);
  if (l1 < 1e-6 || l2 < 1e-6) return 0;
  const cos = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)));
  return (Math.acos(cos) * 180) / Math.PI;
}

function areParallel(a1: GeoPoint, a2: GeoPoint, b1: GeoPoint, b2: GeoPoint): boolean {
  const ax = a2.px - a1.px;
  const ay = a2.py - a1.py;
  const bx = b2.px - b1.px;
  const by = b2.py - b1.py;
  const la = Math.hypot(ax, ay);
  const lb = Math.hypot(bx, by);
  if (la < 1e-6 || lb < 1e-6) return false;
  const absCos = Math.max(0, Math.min(1, Math.abs(ax * bx + ay * by) / (la * lb)));
  return (Math.acos(absCos) * 180) / Math.PI <= PARALLEL_TOL_DEG;
}

function shoelaceArea(pts: GeoPoint[]): number {
  let sum = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    sum += a.px * b.py - b.px * a.py;
  }
  return Math.abs(sum) / 2;
}

function nearlyEqual(a: number, b: number, tol: number): boolean {
  const m = Math.max(a, b);
  return m < 1e-6 ? true : Math.abs(a - b) / m <= tol;
}

function allNearlyEqual(vals: number[], tol: number): boolean {
  const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
  return avg < 1e-6 ? true : vals.every((v) => Math.abs(v - avg) / avg <= tol);
}
