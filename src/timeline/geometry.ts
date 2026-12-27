// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import type { GraphLabel, GraphView } from "./graph-view";
import type { TimelineLayout } from "./layout";

export interface Point {
  x: number;
  y: number;
}

export interface TimelineGeometry {
  commitPositions: Map<string, Point>;
  /** Keyed by `getLabelKey`, plus the two HEAD keys. */
  labelPositions: Map<string, Point>;
  columnWidth: number;
  contentWidth: number;
  contentHeight: number;
  /** Where the void begins, or null while it is empty. */
  voidTop: number | null;
}

export const HEAD_KEY = "HEAD";
export const ARRIVING_HEAD_KEY = "arriving:HEAD";
export const getLabelKey = ({ kind, name, change }: GraphLabel) =>
  `${change === "arriving" ? "arriving:" : ""}${kind}:${name}`;

const PADDING_LEFT = 110;
const PADDING_RIGHT = 190;
const MIN_COLUMN_WIDTH = 104;
const MAX_COLUMN_WIDTH = 210;
const LABEL_HEIGHT = 25;
const FIRST_LABEL_OFFSET = 30;
const SPACE_ABOVE_KNOT = 18;
const SPACE_BELOW_KNOT = 50;
const HASH_LINE_HEIGHT = 16;
const VOID_PADDING = 10;
const MAX_LANE_GAP = 36;

export function measureTimeline(
  view: GraphView,
  layout: TimelineLayout,
  stage: { width: number; height: number },
): TimelineGeometry {
  const isNarrow = stage.width < 640;
  const minimumPaddingLeft = isNarrow ? 64 : PADDING_LEFT;
  const paddingRight = isNarrow ? 96 : PADDING_RIGHT;
  const gapCount = Math.max(layout.columnCount - 1, 0);
  const columnWidth = clamp(
    (stage.width - minimumPaddingLeft - paddingRight) / Math.max(gapCount, 1),
    MIN_COLUMN_WIDTH,
    MAX_COLUMN_WIDTH,
  );
  // A short history sits left of the middle, with more room for the future than the past.
  const freeWidth = stage.width - minimumPaddingLeft - paddingRight - gapCount * columnWidth;
  const paddingLeft = minimumPaddingLeft + Math.max(freeWidth, 0) * 0.36;

  const spaceBelowKnot = SPACE_BELOW_KNOT - (view.hidesHashes ? HASH_LINE_HEIGHT : 0);
  const labelCountByLane = new Map<number, number>();
  const labelledColumnsByLane = new Map<number, number[]>();
  const columnsByLane = new Map<number, number[]>();
  const headCommitIds = [view.head?.commitId, view.preview?.headCommitId];
  for (const commit of layout.commits) {
    const labelCount =
      (layout.labelStacks.get(commit.id)?.length ?? 0) + (headCommitIds.includes(commit.id) ? 1 : 0);
    labelCountByLane.set(
      commit.lane,
      Math.max(labelCountByLane.get(commit.lane) ?? 0, labelCount),
    );
    columnsByLane.set(commit.lane, [...(columnsByLane.get(commit.lane) ?? []), commit.column]);
    if (labelCount > 0) {
      labelledColumnsByLane.set(commit.lane, [
        ...(labelledColumnsByLane.get(commit.lane) ?? []),
        commit.column,
      ]);
    }
  }
  /** Labels only need room of their own where the lane above has something in the way. */
  const spaceAbove = (lane: number, row: number) => {
    const columnsAbove = row > 0 ? (columnsByLane.get(layout.lanes[row - 1]) ?? []) : [];
    const areLabelsClear =
      row > 0 &&
      (labelledColumnsByLane.get(lane) ?? []).every(
        (column) => column < Math.min(...columnsAbove) || column > Math.max(...columnsAbove) + 1,
      );
    return (
      SPACE_ABOVE_KNOT + (areLabelsClear ? 0 : (labelCountByLane.get(lane) ?? 0) * LABEL_HEIGHT)
    );
  };

  const lanesHeight = layout.lanes.reduce(
    (height, lane, row) => height + spaceAbove(lane, row) + spaceBelowKnot,
    0,
  );
  const voidHeight =
    layout.voidLanes.length > 0
      ? VOID_PADDING * 2 + layout.voidLanes.length * (SPACE_ABOVE_KNOT + SPACE_BELOW_KNOT)
      : 0;
  const contentHeight = Math.max(stage.height, lanesHeight + voidHeight);
  const freeHeight = contentHeight - lanesHeight - voidHeight;
  const laneGap = Math.min(freeHeight / (layout.lanes.length + 1), MAX_LANE_GAP);

  const laneY = new Map<number, number>();
  let currentY = (freeHeight - laneGap * (layout.lanes.length - 1)) / 2;
  layout.lanes.forEach((lane, row) => {
    laneY.set(lane, currentY + spaceAbove(lane, row));
    currentY += spaceAbove(lane, row) + spaceBelowKnot + laneGap;
  });
  const voidTop = voidHeight > 0 ? contentHeight - voidHeight : null;
  layout.voidLanes.forEach((lane, row) => {
    laneY.set(
      lane,
      contentHeight -
        voidHeight +
        VOID_PADDING +
        SPACE_ABOVE_KNOT +
        row * (SPACE_ABOVE_KNOT + SPACE_BELOW_KNOT),
    );
  });

  const commitPositions = new Map<string, Point>(
    layout.commits.map((commit) => [
      commit.id,
      { x: paddingLeft + commit.column * columnWidth, y: laneY.get(commit.lane)! },
    ]),
  );
  return {
    commitPositions,
    labelPositions: placeLabels(view, layout, commitPositions),
    columnWidth,
    contentWidth: Math.max(stage.width, paddingLeft + gapCount * columnWidth + paddingRight),
    contentHeight,
    voidTop,
  };
}

function placeLabels(
  view: GraphView,
  layout: TimelineLayout,
  commitPositions: Map<string, Point>,
): Map<string, Point> {
  const labelPositions = new Map<string, Point>();
  const placeInStack = (key: string, commitId: string, stackPosition: number) => {
    const { x, y } = commitPositions.get(commitId)!;
    labelPositions.set(key, { x, y: y - FIRST_LABEL_OFFSET - stackPosition * LABEL_HEIGHT });
  };
  for (const [commitId, labels] of layout.labelStacks) {
    labels.forEach((label, position) => placeInStack(getLabelKey(label), commitId, position));
  }
  const placeHead = (key: string, commitId: string) =>
    placeInStack(key, commitId, layout.labelStacks.get(commitId)?.length ?? 0);
  if (view.head) placeHead(HEAD_KEY, view.head.commitId);
  if (view.preview?.headCommitId) placeHead(ARRIVING_HEAD_KEY, view.preview.headCommitId);
  return labelPositions;
}

function clamp(value: number, minimum: number, maximum: number): number {
  return Math.min(Math.max(value, minimum), maximum);
}
