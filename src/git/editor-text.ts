// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { getSubject, resolveRevision } from "./repository";
import { CommandError, type ReplayStep, type Repository } from "./types";

const TODO_HELP = [
  "# p, pick = use commit",
  "# r, reword = use commit, but edit its message",
  "# s, squash = use commit, but fold it into the one above",
  "# f, fixup = like squash, but drop its message",
  "# d, drop = remove commit",
  "# Lines can be reordered. An empty list cancels the rebase.",
].join("\n");

const MESSAGE_HELP = "# Write the message for this commit. Lines starting with '#' are ignored.";

const TODO_ACTIONS = new Map<string, ReplayStep["action"] | "drop">([
  ["p", "pick"],
  ["pick", "pick"],
  ["r", "reword"],
  ["reword", "reword"],
  ["s", "squash"],
  ["squash", "squash"],
  ["f", "fixup"],
  ["fixup", "fixup"],
  ["d", "drop"],
  ["drop", "drop"],
]);

/** Words that real Git understands in the list, but this site doesn't. */
const MISSING_ACTIONS =
  /^(e|edit|x|exec|b|break|l|label|t|reset|m|merge|u|update-ref|noop)$/;

/** The list that `git rebase -i` opens, oldest commit first. */
export function createTodoText(repository: Repository, commitIds: string[]): string {
  const lines = commitIds.map(
    (commitId) => `pick ${commitId} ${getSubject(repository.commits[commitId].message)}`,
  );
  return `${lines.join("\n")}\n\n${TODO_HELP}`;
}

/** Null when the list is empty, which calls the rebase off. */
export function parseTodoList(repository: Repository, text: string): ReplayStep[] | null {
  const lines = removeComments(text)
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
  if (lines.length === 0) return null;

  const steps = lines.flatMap((line) => parseTodoLine(repository, line) ?? []);
  if (steps.length > 0 && foldsIntoPrevious(steps[0])) {
    throw new CommandError(
      `error: cannot '${steps[0].action}' without a previous commit`,
      "It folds a commit into the one above it, and nothing is above the first line.",
    );
  }
  return steps.map((step, position) => ({
    ...step,
    opensEditor: step.action === "reword" || isEndOfSquash(steps, position),
  }));
}

function parseTodoLine(repository: Repository, line: string): Omit<ReplayStep, "opensEditor"> | null {
  const [word, revision] = line.split(/\s+/);
  const action = TODO_ACTIONS.get(word);
  if (!action) {
    throw MISSING_ACTIONS.test(word)
      ? new CommandError(
          `'${word}' isn't simulated here`,
          "Use pick, reword, squash, fixup or drop.",
        )
      : new CommandError(
          `error: invalid command '${word}'`,
          "Every line starts with pick, reword, squash, fixup or drop.",
        );
  }

  const commitId = revision ? resolveRevision(repository, revision) : null;
  if (!commitId) {
    throw new CommandError(
      `error: invalid line: ${line}`,
      "After the first word comes the hash of a commit.",
    );
  }
  if (repository.commits[commitId].parents.length > 1) {
    throw new CommandError(`error: commit ${commitId} is a merge, and can't be in this list`);
  }
  return action === "drop" ? null : { action, commitId };
}

export function foldsIntoPrevious(step: Pick<ReplayStep, "action"> | undefined): boolean {
  return step?.action === "squash" || step?.action === "fixup";
}

/** Git asks for one message per group of folded commits, unless all of them are fixups. */
function isEndOfSquash(steps: Pick<ReplayStep, "action">[], position: number): boolean {
  if (!foldsIntoPrevious(steps[position]) || foldsIntoPrevious(steps[position + 1])) return false;
  const groupStart = steps.slice(0, position).findLastIndex((step) => !foldsIntoPrevious(step));
  return steps.slice(groupStart, position + 1).some(({ action }) => action === "squash");
}

export function createMessageText(message: string): string {
  return `${message}\n\n${MESSAGE_HELP}`;
}

export function parseMessage(text: string): string {
  const message = removeComments(text).replace(/\n{3,}/g, "\n\n").trim();
  if (!message) {
    throw new CommandError(
      "Aborting commit due to empty commit message.",
      "Write a message, then save again.",
    );
  }
  return message;
}

function removeComments(text: string): string {
  return text
    .split("\n")
    .filter((line) => !line.startsWith("#"))
    .join("\n");
}
