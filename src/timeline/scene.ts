import type { Point, TimelineGeometry } from "./geometry";
import type { PlacedCommit, TimelineLayout } from "./layout";
import { getStrandColor, VOID_COLOR } from "./palette";

const PREVIEW_OPACITY = 0.4;
const REVEAL_STAGGER_SECONDS = 0.09;
const TIP_FUTURE_LENGTH = 90;

/** What the UI thread needs to draw one commit and the strands that end in it. */
export interface SceneCommit {
  id: string;
  color: string;
  parents: { id: string; color: string; isMergedIn: boolean }[];
  filamentCount: number;
  opacity: number;
  isUnreachable: boolean;
  isArriving: boolean;
  isHead: boolean;
  seed: number;
  /** The first commit of a history: its strand comes out of nowhere. */
  hasOpenPast: boolean;
  /** How far the strand runs on without a commit. Null when another commit continues it. */
  futureLength: number | "to-the-edge" | null;
}

export interface SceneTarget {
  key: string;
  target: Point;
  /** Where something new grows from. A key of another point, if there is one, or a place. */
  startsAtKey: string | null;
  start: Point;
  /** Seconds before it appears when the whole timeline opens. */
  openingDelay: number;
}

export interface TimelineScene {
  commits: SceneCommit[];
  targets: SceneTarget[];
  contentWidth: number;
  contentHeight: number;
  /** The place that should stay on screen, or null while there is no commit. */
  focus: Point | null;
}

export function createScene(
  layout: TimelineLayout,
  geometry: TimelineGeometry,
  headCommitId: string | null,
  focusedCommitId: string | null,
): TimelineScene {
  const strandByCommit = new Map(layout.commits.map(({ id, strand }) => [id, strand]));
  const continuedIds = new Set(
    layout.commits
      .filter((commit) => !commit.isUnreachable && commit.change !== "arriving")
      .flatMap(({ parents }) => parents),
  );

  const createCommit = (commit: PlacedCommit, position: number): SceneCommit => {
    const { id, isUnreachable, change } = commit;
    const color = isUnreachable ? VOID_COLOR : getStrandColor(layout.strandNames, commit.strand);
    const isTip = !isUnreachable && !continuedIds.has(id) && change !== "arriving";
    return {
      id,
      color,
      parents: commit.parents
        .filter((parentId) => strandByCommit.has(parentId))
        .map((parentId, parentPosition) => ({
          id: parentId,
          color:
            parentPosition > 0 && !isUnreachable
              ? getStrandColor(layout.strandNames, strandByCommit.get(parentId)!)
              : color,
          isMergedIn: parentPosition > 0,
        })),
      filamentCount: isUnreachable ? 2 : commit.lane === 0 ? 8 : 6,
      opacity: isUnreachable ? 0.5 : change ? PREVIEW_OPACITY : 1,
      isUnreachable,
      isArriving: change === "arriving",
      isHead: id === headCommitId,
      seed: position * 1.7,
      hasOpenPast: commit.parents.length === 0 && !isUnreachable,
      futureLength: !isTip ? null : id === headCommitId ? "to-the-edge" : TIP_FUTURE_LENGTH,
    };
  };

  const commitTargets = layout.commits.map((commit): SceneTarget => {
    const target = geometry.commitPositions.get(commit.id)!;
    return {
      key: commit.id,
      target,
      startsAtKey: commit.parents[0] ?? null,
      start: { x: target.x - 60, y: target.y },
      openingDelay: commit.column * REVEAL_STAGGER_SECONDS,
    };
  });
  const labelTargets = [...geometry.labelPositions].map(
    ([key, target]): SceneTarget => ({
      key,
      target,
      startsAtKey: null,
      start: { x: target.x, y: target.y + 12 },
      openingDelay: layout.columnCount * REVEAL_STAGGER_SECONDS,
    }),
  );

  return {
    commits: layout.commits.map(createCommit),
    targets: [...commitTargets, ...labelTargets],
    contentWidth: geometry.contentWidth,
    contentHeight: geometry.contentHeight,
    focus: (focusedCommitId && geometry.commitPositions.get(focusedCommitId)) || null,
  };
}
