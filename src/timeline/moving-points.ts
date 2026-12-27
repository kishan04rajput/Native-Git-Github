import type { Point } from "./geometry";
import type { TimelineScene } from "./scene";

const MOVE_SPEED = 6.5;
const APPEAR_SPEED = 5;

export interface MovingPoint extends Point {
  target: Point;
  /** Seconds left before this point starts to move. */
  delay: number;
  /** 0 when just created, 1 when fully visible. */
  presence: number;
}

/** Every commit and label by its key, as they are on this frame. */
export type MovingPoints = Record<string, MovingPoint>;

/** Keeps what is already on screen where it is and lets it move to its new place from there. */
export function retarget(
  points: MovingPoints,
  { targets }: TimelineScene,
  isOpening: boolean,
): MovingPoints {
  "worklet";
  const nextPoints: MovingPoints = {};
  for (const { key, target, startsAtKey, start, openingDelay } of targets) {
    const current = points[key];
    if (current) {
      nextPoints[key] = { ...current, target };
      continue;
    }
    const { x, y } = (startsAtKey !== null && nextPoints[startsAtKey]) || start;
    nextPoints[key] = { x, y, target, delay: isOpening ? openingDelay : 0, presence: 0 };
  }
  return nextPoints;
}

/** Moves every point a little closer to its target. Returns null once all of them are there. */
export function movePoints(
  points: MovingPoints,
  deltaSeconds: number,
  isStill: boolean,
): MovingPoints | null {
  "worklet";
  const moveRatio = isStill ? 1 : 1 - Math.exp(-MOVE_SPEED * deltaSeconds);
  const appearRatio = isStill ? 1 : 1 - Math.exp(-APPEAR_SPEED * deltaSeconds);
  const nextPoints: MovingPoints = {};
  let hasMoved = false;
  for (const key in points) {
    const point = points[key];
    const { target } = point;
    if (point.delay > 0 && !isStill) {
      nextPoints[key] = { ...point, delay: point.delay - deltaSeconds };
      hasMoved = true;
      continue;
    }
    if (point.x === target.x && point.y === target.y && point.presence === 1) {
      nextPoints[key] = point;
      continue;
    }
    const x = point.x + (target.x - point.x) * moveRatio;
    const y = point.y + (target.y - point.y) * moveRatio;
    const presence = point.presence + (1 - point.presence) * appearRatio;
    const isThere =
      Math.abs(target.x - x) < 0.05 && Math.abs(target.y - y) < 0.05 && presence > 0.995;
    nextPoints[key] = isThere
      ? { x: target.x, y: target.y, target, delay: 0, presence: 1 }
      : { x, y, target, delay: 0, presence };
    hasMoved = true;
  }
  return hasMoved ? nextPoints : null;
}
