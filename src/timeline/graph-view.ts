// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { getAncestors, getCurrentBranch, getHeadCommitId, getSubject } from "@/git/repository";
import type { CommitStore, RemoteRepository, Repository } from "@/git/types";

export interface GraphLabel {
  name: string;
  commitId: string;
  kind: "branch" | "remote-branch" | "tag";
  /** Set while a command is being previewed: where a label would land, or that it would go. */
  change?: "arriving" | "leaving";
}

/** What the command in the prompt would change, drawn on top of the current history. */
export interface GraphPreview {
  arrivingCommitIds: ReadonlySet<string>;
  /** Commits that no label would lead to any more. */
  leavingCommitIds: ReadonlySet<string>;
  headCommitId: string | null;
}

/** Everything the timeline needs to draw one copy of the history. */
export interface GraphView {
  commits: CommitStore;
  labels: GraphLabel[];
  /** Null for GitHub's copy: nobody is standing in it. */
  head: { commitId: string; branch: string | null } | null;
  preview?: GraphPreview;
  /** Set for a goal: its hashes would never match the ones people get. */
  hidesHashes?: boolean;
}

export function createLocalView(repository: Repository): GraphView {
  const headCommitId = getHeadCommitId(repository);
  return {
    commits: repository.commits,
    labels: [
      ...toLabels(repository.branches, "branch"),
      ...toLabels(repository.remoteTracking, "remote-branch"),
      ...toLabels(repository.tags, "tag"),
    ],
    head: headCommitId
      ? { commitId: headCommitId, branch: getCurrentBranch(repository) }
      : null,
  };
}

export function createRemoteView({ commits, branches }: RemoteRepository): GraphView {
  return {
    // GitHub only shows what its branches can reach.
    commits: keepReachable(commits, Object.values(branches)),
    labels: toLabels(branches, "branch"),
    head: null,
  };
}

/** The branch a label belongs to: `main` for `origin/main` and `upstream/main`. */
export function getStrandName({ name, kind }: GraphLabel): string {
  return kind === "remote-branch" ? name.slice(name.indexOf("/") + 1) : name;
}

/** What a challenge asks for, without the void that its answer may leave behind. */
export function createGoalView(goal: Repository): GraphView {
  const view = createLocalView(goal);
  return {
    ...view,
    commits: keepReachable(view.commits, Object.values(goal.branches)),
    hidesHashes: true,
  };
}

function keepReachable(commits: CommitStore, startIds: string[]): CommitStore {
  const reachableIds = new Set(startIds.flatMap((commitId) => [...getAncestors(commits, commitId)]));
  return Object.fromEntries(
    Object.entries(commits).filter(([commitId]) => reachableIds.has(commitId)),
  );
}

function toLabels(
  targets: Readonly<Record<string, string>>,
  kind: GraphLabel["kind"],
): GraphLabel[] {
  return Object.entries(targets).map(([name, commitId]) => ({ name, commitId, kind }));
}

/** One sentence for people who can't see the drawing. */
export function describeView(view: GraphView): string {
  const commitCount =
    Object.keys(view.commits).length - (view.preview?.arrivingCommitIds.size ?? 0);
  if (commitCount === 0) return "An empty timeline. There are no commits yet.";
  const nameCommit = (commitId: string) =>
    view.hidesHashes ? `"${getSubject(view.commits[commitId].message)}"` : commitId;
  const position = view.head
    ? view.head.branch
      ? ` You are on ${view.head.branch}, at commit ${nameCommit(view.head.commitId)}${view.hidesHashes ? "" : `: ${getSubject(view.commits[view.head.commitId].message)}`}.`
      : ` You are at commit ${view.head.commitId}, without a branch.`
    : "";
  const labels = view.labels
    .filter(({ change }) => change !== "arriving")
    .map(({ name, commitId }) => `${name} points at ${nameCommit(commitId)}`)
    .join(", ");
  return `A timeline with ${commitCount} ${commitCount === 1 ? "commit" : "commits"}.${position} ${labels}.`;
}
