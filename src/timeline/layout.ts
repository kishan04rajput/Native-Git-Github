// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { getAncestors, getSubject, sortByAge } from "@/git/repository";
import type { CommitStore } from "@/git/types";
import { getStrandName, type GraphLabel, type GraphView } from "./graph-view";

export interface PlacedCommit {
  id: string;
  parents: string[];
  message: string;
  column: number;
  /** 0 is the main line, negative lanes sit above it, positive lanes below. */
  lane: number;
  /** Name of the branch whose colour this commit wears. */
  strand: string;
  isUnreachable: boolean;
  /** Only set while a command is being previewed. */
  change: "arriving" | "leaving" | null;
}

export interface TimelineLayout {
  commits: PlacedCommit[];
  /** Lanes from top to bottom, without the void. */
  lanes: number[];
  /** Rows of the void from top to bottom. Empty while nothing is unreachable. */
  voidLanes: number[];
  columnCount: number;
  /** Labels grouped by commit, ordered from the commit outwards. */
  labelStacks: Map<string, GraphLabel[]>;
  /** Strand names in the order they appeared, which decides their colour. */
  strandNames: string[];
}

interface Chain {
  strand: string;
  commitIds: string[];
  startColumn: number;
  endColumn: number;
}

const MAIN_BRANCH = "main";

export function layOutTimeline(view: GraphView): TimelineLayout {
  const { commits } = view;
  const orderedIds = sortByAge(commits, Object.keys(commits));
  const columns = assignColumns(commits, orderedIds);
  const reachableIds = collectReachableIds(view);
  const claimedIds = new Set<string>();

  const collectChain = (tipId: string, strand: string): Chain | null => {
    const commitIds: string[] = [];
    let currentId: string | undefined = tipId;
    while (currentId && !claimedIds.has(currentId)) {
      claimedIds.add(currentId);
      commitIds.unshift(currentId);
      currentId = commits[currentId].parents[0];
    }
    if (commitIds.length === 0) return null;
    const firstColumn = columns.get(commitIds[0])!;
    return {
      strand,
      commitIds,
      startColumn: currentId ? columns.get(currentId)! : firstColumn - 1,
      endColumn: columns.get(tipId)! + 0.5,
    };
  };

  const laneByCommit = new Map<string, number>();
  const strandByCommit = new Map<string, string>();
  const chainsByLane = new Map<number, Chain[]>();
  /** Previewed commits stay on the line they grow from when they are its new tip. */
  const findLaneToContinue = ({ strand, commitIds }: Chain): number | undefined => {
    const parentId: string | undefined = commits[commitIds[0]].parents[0];
    if (!parentId || strandByCommit.get(parentId) !== strand) return undefined;
    const lane = laneByCommit.get(parentId)!;
    const isTip = chainsByLane.get(lane)!.some((chain) => chain.commitIds.at(-1) === parentId);
    return isTip ? lane : undefined;
  };
  const place = (chain: Chain, candidateLanes: Iterable<number>): boolean => {
    for (const lane of candidateLanes) {
      const occupants = chainsByLane.get(lane) ?? [];
      const isFree = occupants.every(
        (occupant) =>
          occupant.endColumn <= chain.startColumn || chain.endColumn <= occupant.startColumn,
      );
      if (!isFree) continue;
      chainsByLane.set(lane, [...occupants, chain]);
      for (const commitId of chain.commitIds) {
        laneByCommit.set(commitId, lane);
        strandByCommit.set(commitId, chain.strand);
      }
      return true;
    }
    return false;
  };

  for (const label of orderLabels(view.labels)) {
    const { commitId, kind, change } = label;
    const strand = getStrandName(label);
    const chain = collectChain(commitId, kind === "tag" ? commits[commitId].bornOn : strand);
    if (!chain) continue;
    const parentLane = change === "arriving" ? findLaneToContinue(chain) : undefined;
    const continuedChain = { ...chain, startColumn: chain.startColumn + 0.5 };
    if (parentLane !== undefined && place(continuedChain, [parentLane])) continue;
    // Fetched commits that main hasn't reached yet simply continue the main line.
    if (kind === "remote-branch" && strand === MAIN_BRANCH) chain.startColumn += 0.5;
    place(chain, strand === MAIN_BRANCH ? lanesFrom(0) : lanesFrom(1));
  }
  for (const commitId of [...orderedIds].reverse()) {
    if (!reachableIds.has(commitId)) continue;
    const chain = collectChain(commitId, commits[commitId].bornOn);
    if (chain) place(chain, lanesFrom(1));
  }

  // Everything still unclaimed can't be reached from any label: it is in the void.
  const VOID_OFFSET = 1000;
  for (const commitId of [...orderedIds].reverse()) {
    const chain = collectChain(commitId, commits[commitId].bornOn);
    if (chain) place(chain, countFrom(VOID_OFFSET));
  }

  const usedLanes = [...chainsByLane.keys()].sort((first, second) => first - second);
  const lanes = usedLanes.filter((lane) => lane < VOID_OFFSET);
  return {
    commits: orderedIds.map((commitId) => ({
      id: commitId,
      parents: commits[commitId].parents,
      message: getSubject(commits[commitId].message),
      column: columns.get(commitId)!,
      lane: laneByCommit.get(commitId)!,
      strand: strandByCommit.get(commitId)!,
      isUnreachable: !reachableIds.has(commitId),
      change: view.preview?.arrivingCommitIds.has(commitId)
        ? "arriving"
        : view.preview?.leavingCommitIds.has(commitId)
          ? "leaving"
          : null,
    })),
    lanes: lanes.length > 0 ? lanes : [0],
    voidLanes: usedLanes.filter((lane) => lane >= VOID_OFFSET),
    columnCount: Math.max(0, ...columns.values()) + (orderedIds.length > 0 ? 1 : 0),
    labelStacks: stackLabels(view),
    strandNames: nameStrands(view, orderedIds),
  };
}

function assignColumns(commits: CommitStore, orderedIds: string[]): Map<string, number> {
  const columns = new Map<string, number>();
  for (const commitId of orderedIds) {
    const parentColumns = commits[commitId].parents.map((parentId) => columns.get(parentId)!);
    columns.set(commitId, Math.max(-1, ...parentColumns) + 1);
  }
  return columns;
}

export function collectReachableIds({ commits, labels, head, preview }: GraphView): Set<string> {
  const startIds = [
    ...labels.map((label) => label.commitId),
    ...(head ? [head.commitId] : []),
    ...(preview?.headCommitId ? [preview.headCommitId] : []),
  ];
  return new Set(startIds.flatMap((commitId) => [...getAncestors(commits, commitId)]));
}

/**
 * main claims its commits first, then GitHub's main, then the rest in creation order.
 * Previewed labels come last, so they can't pull existing commits into another lane.
 */
function orderLabels(labels: GraphLabel[]): GraphLabel[] {
  const rank = (label: GraphLabel) => {
    const isMain = getStrandName(label) === MAIN_BRANCH;
    if (label.change === "arriving") return 5;
    if (label.kind === "branch") return isMain ? 0 : 2;
    if (label.kind === "remote-branch") return isMain ? 1 : 3;
    return 4;
  };
  return [...labels].sort((first, second) => rank(first) - rank(second));
}

/** 0, -1, 1, -2, 2 and so on: branches alternate above and below the main line. */
function* lanesFrom(start: number): Generator<number> {
  if (start === 0) yield 0;
  for (let distance = 1; ; distance += 1) {
    yield -distance;
    yield distance;
  }
}

function* countFrom(start: number): Generator<number> {
  for (let lane = start; ; lane += 1) yield lane;
}

function stackLabels({ labels, head }: GraphView): Map<string, GraphLabel[]> {
  const stacks = new Map<string, GraphLabel[]>();
  const isCurrent = (label: GraphLabel) => label.kind === "branch" && label.name === head?.branch;
  const rank = (label: GraphLabel) => {
    if (isCurrent(label)) return 3;
    return { tag: 0, "remote-branch": 1, branch: 2 }[label.kind];
  };
  for (const label of [...labels].sort((first, second) => rank(first) - rank(second))) {
    stacks.set(label.commitId, [...(stacks.get(label.commitId) ?? []), label]);
  }
  return stacks;
}

function nameStrands(view: GraphView, orderedIds: string[]): string[] {
  return [
    ...new Set([
      MAIN_BRANCH,
      ...orderedIds.map((commitId) => view.commits[commitId].bornOn),
      ...view.labels.filter(({ kind }) => kind === "branch").map(({ name }) => name),
    ]),
  ];
}
