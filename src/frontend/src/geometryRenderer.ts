import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import type { LandmarkPoint, ShapeAnalysisResult } from "./types";

const HAND_CONNECTIONS: ReadonlyArray<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const WASM_CDN = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";

export async function createHandLandmarker(): Promise<HandLandmarker> {
  const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
  return HandLandmarker.createFromOptions(vision, {
    baseOptions: {
      modelAssetPath: MODEL_URL,
      delegate: "GPU",
    },
    runningMode: "VIDEO",
    numHands: 2,
    minHandDetectionConfidence: 0.55,
    minHandPresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

export function drawGeometryOverlay(
  ctx: CanvasRenderingContext2D,
  hands: LandmarkPoint[][],
  analysis: ShapeAnalysisResult,
  width: number,
  height: number,
  mirrored: boolean,
  showHandSkeleton: boolean
): void {
  ctx.clearRect(0, 0, width, height);

  const toScreen = (nx: number, ny: number) => ({
    x: (mirrored ? 1 - nx : nx) * width,
    y: ny * height,
  });

  if (showHandSkeleton && hands.length > 0) {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.22)";
    ctx.lineWidth = 1.25;
    for (const landmarks of hands) {
      for (const [s, e] of HAND_CONNECTIONS) {
        const a = toScreen(landmarks[s].x, landmarks[s].y);
        const b = toScreen(landmarks[e].x, landmarks[e].y);
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  const verts = analysis.vertices;
  if (verts.length === 0) return;

  const screenVerts = verts.map((v) => ({
    ...v,
    sx: (mirrored ? 1 - v.normalizedX : v.normalizedX) * width,
    sy: v.normalizedY * height,
  }));

  if (screenVerts.length >= 2) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(screenVerts[0].sx, screenVerts[0].sy);
    for (let i = 1; i < screenVerts.length; i++) {
      ctx.lineTo(screenVerts[i].sx, screenVerts[i].sy);
    }
    if (screenVerts.length >= 3) {
      ctx.closePath();
      ctx.fillStyle = "rgba(255, 255, 255, 0.07)";
      ctx.fill();
    }

    ctx.strokeStyle = "rgba(250, 250, 250, 0.92)";
    ctx.lineWidth = 1.75;
    ctx.lineJoin = "miter";
    ctx.stroke();
    ctx.restore();
  }

  const cx = screenVerts.reduce((acc, v) => acc + v.sx, 0) / screenVerts.length;
  const cy = screenVerts.reduce((acc, v) => acc + v.sy, 0) / screenVerts.length;

  const n = screenVerts.length;
  for (let i = 0; i < n; i++) {
    const curr = screenVerts[i];

    if (n >= 3) {
      const prev = screenVerts[(i - 1 + n) % n];
      const next = screenVerts[(i + 1) % n];
      const a1 = Math.atan2(prev.sy - curr.sy, prev.sx - curr.sx);
      const a2 = Math.atan2(next.sy - curr.sy, next.sx - curr.sx);

      if (curr.isRightAngle) {
        drawRightAngleSquare(ctx, curr.sx, curr.sy, a1, a2, 14);
      } else {
        drawAngleArc(ctx, curr.sx, curr.sy, a1, a2, 20);
      }
    }

    ctx.save();
    ctx.beginPath();
    ctx.arc(curr.sx, curr.sy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#050505";
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = curr.isRightAngle ? "#eab308" : "#fafafa";
    ctx.stroke();
    ctx.restore();

    const dirX = curr.sx - cx;
    const dirY = curr.sy - cy;
    const len = Math.hypot(dirX, dirY) || 1;
    const offset = n >= 3 ? 30 : 24;
    const lx = Math.max(44, Math.min(width - 44, curr.sx + (dirX / len) * offset));
    const ly = Math.max(20, Math.min(height - 20, curr.sy + (dirY / len) * offset));

    const labelText =
      n >= 3
        ? `${curr.label} ${curr.angleDegrees.toFixed(1)}°`
        : curr.label;

    drawTechTag(ctx, lx, ly, labelText, curr.isRightAngle);
  }
}

function drawAngleArc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  a1: number,
  a2: number,
  radius: number
): void {
  let diff = a2 - a1;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;

  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, radius, a1, a1 + diff, diff < 0);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.55)";
  ctx.lineWidth = 1.25;
  ctx.stroke();
  ctx.restore();
}

function drawRightAngleSquare(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  a1: number,
  a2: number,
  size: number
): void {
  const p1x = x + Math.cos(a1) * size;
  const p1y = y + Math.sin(a1) * size;
  const p2x = x + Math.cos(a2) * size;
  const p2y = y + Math.sin(a2) * size;
  const cornerX = p1x + Math.cos(a2) * size;
  const cornerY = p1y + Math.sin(a2) * size;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p1x, p1y);
  ctx.lineTo(cornerX, cornerY);
  ctx.lineTo(p2x, p2y);
  ctx.strokeStyle = "#eab308";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawTechTag(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  text: string,
  isRight: boolean
): void {
  ctx.save();
  ctx.font = '600 12px "Cascadia Code", "JetBrains Mono", Consolas, monospace';
  const metrics = ctx.measureText(text);
  const padX = 7;
  const w = metrics.width + padX * 2;
  const h = 21;
  const rx = x - w / 2;
  const ry = y - h / 2;

  ctx.fillStyle = "rgba(5, 5, 5, 0.88)";
  ctx.beginPath();
  ctx.roundRect(rx, ry, w, h, 3);
  ctx.fill();

  ctx.strokeStyle = isRight ? "rgba(234, 179, 8, 0.65)" : "rgba(255, 255, 255, 0.22)";
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.fillStyle = isRight ? "#facc15" : "#f4f4f5";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}
