// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { toPathExpression } from "./ignore";
import { getChangedPaths, getHeadTree } from "./repository";
import {
  CommandError,
  type CommandResult,
  type FileTree,
  type OutputLine,
  type Repository,
} from "./types";

export type Command = (repository: Repository, commandArguments: string[]) => CommandResult;

export function toOutput(text: string, tone: OutputLine["tone"] = "plain"): OutputLine[] {
  return text === "" ? [] : text.split("\n").map((line) => ({ text: line, tone }));
}

export function succeed(
  repository: Repository,
  text = "",
  tone: OutputLine["tone"] = "plain",
): CommandResult {
  return { repository, output: toOutput(text, tone), succeeded: true };
}

/** Turns a refusal into output. Any other error is a mistake in this site. */
export function fail(repository: Repository, error: unknown): CommandResult {
  if (!(error instanceof CommandError)) throw error;
  return {
    repository,
    output: [...toOutput(error.message, "error"), ...toOutput(error.hint ?? "", "hint")],
    succeeded: false,
  };
}

export interface ParsedArguments {
  flags: Set<string>;
  values: Record<string, string>;
  positionals: string[];
}

/**
 * Splits arguments into flags, flags with a value, and positionals.
 * `aliases` maps short spellings to the long flag that commands check for.
 */
export function parseArguments(
  commandArguments: string[],
  options: { flags?: string[]; valueFlags?: string[]; aliases?: Record<string, string> },
): ParsedArguments {
  const parsed: ParsedArguments = { flags: new Set(), values: {}, positionals: [] };
  const toFlag = (spelling: string) => options.aliases?.[spelling] ?? spelling;
  const waitingArguments = [...commandArguments];

  while (waitingArguments.length > 0) {
    // Phones like to turn two dashes into a long one.
    const argument = waitingArguments.shift()!.replace(/^[—–](?=[a-z])/i, "--");
    if (!argument.startsWith("-") || argument === "-") {
      parsed.positionals.push(argument);
      continue;
    }

    // One dash can be followed by several letters, and by the value: -am"message".
    const shortFlag = toFlag(argument.slice(0, 2));
    const hasMoreLetters = /^-[^-][^=]/.test(argument);
    if (hasMoreLetters && options.flags?.includes(shortFlag)) {
      parsed.flags.add(shortFlag);
      waitingArguments.unshift(`-${argument.slice(2)}`);
      continue;
    }

    const equalsPosition = argument.indexOf("=");
    const [spelling, attachedValue] =
      hasMoreLetters && options.valueFlags?.includes(shortFlag)
        ? [argument.slice(0, 2), argument.slice(2)]
        : equalsPosition === -1
          ? [argument]
          : [argument.slice(0, equalsPosition), argument.slice(equalsPosition + 1)];
    const flag = toFlag(spelling);

    if (options.valueFlags?.includes(flag)) {
      const value = attachedValue ?? waitingArguments.shift();
      if (value === undefined) throw new CommandError(`error: '${spelling}' needs a value`);
      // Every further -m adds a paragraph to the message.
      parsed.values[flag] =
        flag === "--message" && flag in parsed.values
          ? `${parsed.values[flag]}\n\n${value}`
          : value;
    } else if (options.flags?.includes(flag)) {
      parsed.flags.add(flag);
    } else {
      throw new CommandError(
        `error: '${spelling}' isn't simulated here`,
        "It may well exist in real Git. Type help to see what works on this site.",
      );
    }
  }
  return parsed;
}

/** Says so when a command uses fewer names than it got, instead of dropping the rest. */
export function refuseExtraNames(names: string[], limit: number): void {
  if (names.length <= limit) return;
  throw new CommandError(
    `error: the extra '${names[limit]}' isn't simulated here`,
    "It may well work in real Git. On this site, leave it out.",
  );
}

export function refuseArguments(commandArguments: string[]): void {
  refuseExtraNames(parseArguments(commandArguments, {}).positionals, 0);
}

/** `./story.txt` is the same file as `story.txt`. */
export function toPath(name: string): string {
  return name
    .split("/")
    .filter((part) => part !== ".")
    .join("/");
}

/**
 * Whether a path is the named file, lies in the named folder, or matches a name with wildcards.
 * `.` is the whole project.
 */
export function isNamedBy(path: string, name: string): boolean {
  const namedPath = toPath(name);
  return (
    (name !== "" && namedPath === "") ||
    path === namedPath ||
    path.startsWith(`${namedPath.replace(/\/$/, "")}/`) ||
    // Unlike in .gitignore, * goes through folders here, and the name starts at the top folder.
    (/[*?]/.test(namedPath) &&
      toPathExpression(`/${namedPath.replace(/\*+/g, "**/*")}`).test(path))
  );
}

export function requireNoPendingOperation(repository: Repository): void {
  const { pendingOperation } = repository;
  if (!pendingOperation) return;
  throw new CommandError(
    `fatal: a ${pendingOperation.kind} is still in progress`,
    `Finish it with git ${pendingOperation.kind} --continue, or back out with git ${pendingOperation.kind} --abort.`,
  );
}

/** Tracked files that were edited since they were last staged. */
export function getEditedPaths({ index, workingTree }: Repository): string[] {
  return getChangedPaths(index, workingTree).filter((path) => path in index);
}

/** Untracked files are fine; edits to tracked files are not. */
export function requireCleanTrackedFiles(repository: Repository, action: string): void {
  const headTree = getHeadTree(repository);
  const hasStagedChanges = getChangedPaths(headTree, repository.index).length > 0;
  if (hasStagedChanges || getEditedPaths(repository).length > 0) {
    throw new CommandError(
      `error: cannot ${action}: you have uncommitted changes`,
      "Commit them first, put them aside with git stash, or throw them away with git reset --hard.",
    );
  }
}

/** No commit has the content of an untracked file, so writing over one would lose it for good. */
export function requireNoOverwrittenFiles(
  { index, workingTree }: Repository,
  tree: FileTree,
  action: "merge" | "checkout",
): void {
  const overwrittenPaths = Object.keys(tree).filter(
    (path) => path in workingTree && !(path in index),
  );
  if (overwrittenPaths.length === 0) return;
  throw new CommandError(
    [
      `error: The following untracked working tree files would be overwritten by ${action}:`,
      ...overwrittenPaths.map((path) => `        ${path}`),
      "Aborting",
    ].join("\n"),
    "Commit them first, or stage them with git add and put them aside with git stash.",
  );
}

/** The rules of `git check-ref-format`. */
export function isValidName(name: string): boolean {
  return (
    /^[^-/\s~^:?*[\\][^\s~^:?*[\\]*$/.test(name) &&
    !/\.\.|\/\/|@\{|[./]$|(^|\/)\.|\.lock(\/|$)/.test(name) &&
    !["HEAD", "@"].includes(name)
  );
}

export function requireValidName(
  name: string,
  kind: "branch" | "tag",
  existingNames: string[],
): void {
  if (!isValidName(name)) {
    throw new CommandError(
      `fatal: '${name}' is not a valid ${kind} name`,
      "Use letters, numbers, dashes and slashes, without spaces.",
    );
  }
  // Git keeps every name in a file, and a file can't have the same name as a folder.
  const blockingName = existingNames.find(
    (existingName) => existingName.startsWith(`${name}/`) || name.startsWith(`${existingName}/`),
  );
  if (blockingName !== undefined) {
    const folder = kind === "branch" ? "refs/heads" : "refs/tags";
    throw new CommandError(
      `fatal: cannot lock ref '${folder}/${name}': '${folder}/${blockingName}' exists; cannot create '${folder}/${name}'`,
      `Git can't have both ${blockingName} and ${name}. Choose another name.`,
    );
  }
}
