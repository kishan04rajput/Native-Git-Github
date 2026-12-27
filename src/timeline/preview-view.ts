// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import type { CommitStore } from "@/git/types";
import type { GraphLabel, GraphView } from "./graph-view";
import { collectReachableIds } from "./layout";

/** Draws the history after a command on top of the current one, which stays where it is. */
export function createPreviewView(current: GraphView, next: GraphView): GraphView {
  const currentIds = collectReachableIds(current);
  const nextIds = collectReachableIds(next);
  const arrivingCommitIds = new Set([...nextIds].filter((commitId) => !currentIds.has(commitId)));
  const commits: CommitStore = {
    ...current.commits,
    ...Object.fromEntries([...arrivingCommitIds].map((commitId) => [commitId, next.commits[commitId]])),
  };

  const findLabel = (labels: GraphLabel[], { kind, name }: GraphLabel) =>
    labels.find((label) => label.kind === kind && label.name === name);
  const currentLabels = current.labels.map((label): GraphLabel =>
    findLabel(next.labels, label) ? label : { ...label, change: "leaving" },
  );
  const arrivingLabels = next.labels
    .filter((label) => findLabel(current.labels, label)?.commitId !== label.commitId)
    .map((label): GraphLabel => ({ ...label, change: "arriving" }));

  const nextHeadId = next.head?.commitId ?? null;
  return {
    commits,
    labels: [...currentLabels, ...arrivingLabels],
    head: current.head,
    preview: {
      arrivingCommitIds,
      leavingCommitIds: new Set([...currentIds].filter((commitId) => !nextIds.has(commitId))),
      headCommitId: nextHeadId === current.head?.commitId ? null : nextHeadId,
    },
  };
}
