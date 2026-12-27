import {
  BlendMode,
  PaintStyle,
  Skia,
  StrokeCap,
  TileMode,
  type SkCanvas,
  type SkPicture,
  type SkPictureRecorder,
} from "@shopify/react-native-skia";
import { COLORS } from "@/theme";
import type { Point } from "./geometry";
import type { MovingPoints } from "./moving-points";
import { MAIN_COLOR } from "./palette";
import type { SceneCommit, TimelineScene } from "./scene";

const FILAMENT_SPREAD = 6.5;
const BEND_WIDTH = 120;
const MAX_FRAY = 62;
/** Three soft layers read as a glow and are far cheaper than a blur. */
const GLOW_LAYERS = [
  { width: 26, alpha: 0.035 },
  { width: 16, alpha: 0.05 },
  { width: 8, alpha: 0.08 },
];

const KNOT_RADIUS = 6;
const KNOT_RING_RADIUS = 9.75;
const HEAD_RING_RADIUS = 10.5;
const HEAD_GLOW_RADIUS = 28;

export interface Viewport {
  scrollX: number;
  scrollY: number;
  zoom: number;
  width: number;
  height: number;
}

interface Bundle {
  from: Point;
  to: Point;
  bendsAt: "start" | "end";
  /** Open ends fan out and fade away. The others tighten into a knot on both sides. */
  isOpen: boolean;
  color: string;
  filamentCount: number;
  opacity: number;
  isDashed: boolean;
  seed: number;
}

const strandPaint = Skia.Paint();
strandPaint.setAntiAlias(true);
strandPaint.setStyle(PaintStyle.Stroke);
strandPaint.setStrokeCap(StrokeCap.Round);

const knotPaint = Skia.Paint();
knotPaint.setAntiAlias(true);

const strandDashes = Skia.PathEffect.MakeDash([3, 7], 0);
const knotDashes = Skia.PathEffect.MakeDash([4, 3], 0);

const FIELD = Skia.Color(COLORS.field);
const FIELD_DEEP = Skia.Color(COLORS.fieldDeep);
const INK = Skia.Color(COLORS.ink);

// Worklets only see functions that are written above them.

/** A few filaments that wind around each other between two places. */
function drawBundle(canvas: SkCanvas, elapsedSeconds: number, bundle: Bundle): void {
  "worklet";
  const { from, to, bendsAt, isOpen, color, filamentCount, opacity, isDashed, seed } = bundle;
  const width = to.x - from.x;
  const length = Math.hypot(width, to.y - from.y);
  if (length < 1) return;

  // Branches bend soon after their parent; merges stay in their lane until the end.
  const bendShare = Math.min(0.72, BEND_WIDTH / Math.max(Math.abs(width), 1));
  // Leaves room for the caption under the knot before the strand dives past it.
  const bendStart = bendsAt === "start" ? Math.min(0.2, 1 - bendShare) : 1 - bendShare;
  const spread = isOpen
    ? Math.min(length * 0.13, MAX_FRAY)
    : isDashed
      ? 2
      : FILAMENT_SPREAD * Math.min(1, length / 70);

  // The curves between samples are smooth, so a wave needs only a few of them.
  const sampleCount = Math.max(8, Math.min(18, Math.round(length / 9)));
  const samples: { x: number; y: number; progress: number; spread: number }[] = [];
  for (let position = 0; position <= sampleCount; position += 1) {
    const progress = position / sampleCount;
    const bend = Math.min(Math.max((progress - bendStart) / bendShare, 0), 1);
    samples.push({
      x: from.x + width * progress,
      y: from.y + (to.y - from.y) * bend * bend * (3 - 2 * bend),
      progress,
      spread: spread * (isOpen ? progress ** 1.35 : Math.sin(progress * Math.PI) ** 0.75),
    });
  }

  strandPaint.setPathEffect(isDashed ? strandDashes : null);
  strandPaint.setColor(Skia.Color(color));
  strandPaint.setShader(
    isOpen
      ? Skia.Shader.MakeLinearGradient(
          { x: from.x, y: 0 },
          { x: to.x, y: 0 },
          [Skia.Color(color), Skia.Color(`${color}00`)],
          null,
          TileMode.Clamp,
        )
      : null,
  );

  const strokeFilament = (getWave: ((progress: number) => number) | null) => {
    const path = Skia.PathBuilder.Make();
    let previousX = samples[0].x;
    let previousY = samples[0].y;
    path.moveTo(previousX, previousY);
    for (let position = 1; position <= sampleCount; position += 1) {
      const sample = samples[position];
      const y = getWave ? sample.y + getWave(sample.progress) * sample.spread : sample.y;
      path.quadTo(previousX, previousY, (previousX + sample.x) / 2, (previousY + y) / 2);
      previousX = sample.x;
      previousY = y;
    }
    path.lineTo(previousX, previousY);
    canvas.drawPath(path.detach(), strandPaint);
  };

  if (!isDashed) {
    for (const layer of GLOW_LAYERS) {
      strandPaint.setAlphaf(layer.alpha * opacity);
      strandPaint.setStrokeWidth(layer.width);
      strokeFilament(null);
    }
  }
  for (let filament = 0; filament < filamentCount; filament += 1) {
    const phase = seed + filament * 2.4 + elapsedSeconds * (0.35 + (filament % 3) * 0.16);
    const waveCount = 2.2 + (filament % 4) * 0.7;
    const isCore = filament === 0;
    strandPaint.setAlphaf((isCore ? 0.95 : 0.42) * opacity);
    strandPaint.setStrokeWidth(isCore ? 1.9 : 1);
    strokeFilament(
      (progress) => Math.sin(progress * waveCount * Math.PI + phase) * (isCore ? 0.35 : 1),
    );
  }
}

function drawKnot(canvas: SkCanvas, commit: SceneCommit, { x, y }: Point, presence: number): void {
  "worklet";
  const color = Skia.Color(commit.color);
  const fill = (fillColor: Float32Array, radius: number) => {
    knotPaint.setStyle(PaintStyle.Fill);
    knotPaint.setColor(fillColor);
    knotPaint.setAlphaf(presence);
    canvas.drawCircle(x, y, radius, knotPaint);
  };
  knotPaint.setShader(null);
  knotPaint.setPathEffect(null);

  if (commit.isUnreachable || commit.isArriving) {
    // Covers the end of the strand, so only the dashes are left.
    fill(commit.isUnreachable ? FIELD_DEEP : FIELD, KNOT_RADIUS + 1);
    knotPaint.setStyle(PaintStyle.Stroke);
    knotPaint.setStrokeWidth(1.5);
    knotPaint.setPathEffect(knotDashes);
    knotPaint.setColor(color);
    knotPaint.setAlphaf(presence);
    canvas.drawCircle(x, y, KNOT_RADIUS, knotPaint);
    return;
  }
  if (commit.isHead) {
    knotPaint.setStyle(PaintStyle.Fill);
    knotPaint.setShader(
      Skia.Shader.MakeRadialGradient(
        { x, y },
        HEAD_GLOW_RADIUS,
        [Skia.Color(`${commit.color}8c`), Skia.Color(`${commit.color}00`)],
        [0.35, 1],
        TileMode.Clamp,
      ),
    );
    knotPaint.setAlphaf(presence);
    canvas.drawCircle(x, y, HEAD_GLOW_RADIUS, knotPaint);
    knotPaint.setShader(null);
  }
  fill(color, commit.isHead ? HEAD_RING_RADIUS + 1.5 : KNOT_RING_RADIUS + 0.75);
  fill(FIELD, 9);
  fill(commit.isHead ? INK : color, KNOT_RADIUS);
}

/** Before the first commit nothing is tied together yet. */
function drawLooseFilaments(
  canvas: SkCanvas,
  width: number,
  height: number,
  elapsedSeconds: number,
  emptiness: number,
): void {
  "worklet";
  strandPaint.setBlendMode(BlendMode.SrcOver);
  strandPaint.setPathEffect(null);
  strandPaint.setShader(null);
  strandPaint.setColor(Skia.Color(MAIN_COLOR));
  strandPaint.setStrokeWidth(1);
  for (let filament = 0; filament < 9; filament += 1) {
    const phase = filament * 1.9;
    const drift = elapsedSeconds * (0.16 + (filament % 3) * 0.05);
    strandPaint.setAlphaf(emptiness * (0.16 + (filament % 4) * 0.07));
    const path = Skia.PathBuilder.Make();
    for (let x = -20; x <= width + 20; x += 14) {
      const wave =
        Math.sin(x / (150 + filament * 13) + phase + drift) * 0.7 +
        Math.sin(x / 61 + phase * 2 - drift) * 0.18;
      const y = height / 2 + wave * height * 0.24;
      if (x === -20) path.moveTo(x, y);
      else path.lineTo(x, y);
    }
    canvas.drawPath(path.detach(), strandPaint);
  }
}

/** Records one frame of the timeline: strands first, knots on top of them. */
export function drawTimeline(
  recorder: SkPictureRecorder,
  scene: TimelineScene,
  points: MovingPoints,
  viewport: Viewport,
  elapsedSeconds: number,
  emptiness: number,
): SkPicture {
  "worklet";
  const { width, height, zoom, scrollX, scrollY } = viewport;
  const canvas = recorder.beginRecording(Skia.XYWHRect(0, 0, width, height));
  if (emptiness > 0.01) drawLooseFilaments(canvas, width, height, elapsedSeconds, emptiness);

  canvas.save();
  canvas.translate(-scrollX, -scrollY);
  canvas.scale(zoom, zoom);
  const visibleLeft = scrollX / zoom;
  const visibleRight = (scrollX + width) / zoom;
  const isVisible = (firstX: number, secondX: number) =>
    Math.max(firstX, secondX) > visibleLeft - 30 && Math.min(firstX, secondX) < visibleRight + 30;

  // Crossing strands get brighter, like light.
  strandPaint.setBlendMode(BlendMode.Plus);
  for (const commit of scene.commits) {
    const point = points[commit.id];
    if (!point) continue;
    const bundle = {
      to: point,
      bendsAt: "start" as const,
      isOpen: false,
      color: commit.color,
      filamentCount: commit.filamentCount,
      opacity: commit.opacity * point.presence,
      isDashed: commit.isUnreachable,
      seed: commit.seed,
    };
    for (const parent of commit.parents) {
      const parentPoint = points[parent.id];
      if (!parentPoint || !isVisible(parentPoint.x, point.x)) continue;
      drawBundle(canvas, elapsedSeconds, {
        ...bundle,
        from: parentPoint,
        color: parent.color,
        bendsAt: parent.isMergedIn ? "end" : "start",
      });
    }
    if (commit.hasOpenPast && isVisible(0, point.x)) {
      drawBundle(canvas, elapsedSeconds, {
        ...bundle,
        from: point,
        to: { x: 0, y: point.y },
        isOpen: true,
      });
    }
    if (commit.futureLength !== null) {
      const endX =
        commit.futureLength === "to-the-edge" ? scene.contentWidth : point.x + commit.futureLength;
      if (isVisible(point.x, endX)) {
        drawBundle(canvas, elapsedSeconds, {
          ...bundle,
          from: point,
          to: { x: endX, y: point.y },
          isOpen: true,
        });
      }
    }
  }
  for (const commit of scene.commits) {
    const point = points[commit.id];
    if (point && isVisible(point.x, point.x)) drawKnot(canvas, commit, point, point.presence);
  }
  canvas.restore();
  return recorder.finishRecordingAsPicture();
}
