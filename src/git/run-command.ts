// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { fail, succeed, toPath, type Command } from "./command-helpers";
import {
  commitChanges,
  initialize,
  listFiles,
  printFile,
  restoreFiles,
  showDiff,
  showStatus,
  stageFiles,
  writeFile,
} from "./file-commands";
import {
  checkOut,
  cherryPick,
  manageBranches,
  manageTags,
  merge,
  rebase,
  reset,
  revert,
  saveEditor,
  showLog,
  showReflog,
  switchBranch,
} from "./history-commands";
import { fetch, manageRemotes, pull, push, runGitHub } from "./remote-commands";
import { manageStashes } from "./stash-commands";
import { CommandError, type CommandResult, type Repository } from "./types";

const GIT_COMMANDS = new Map<string, Command>([
  ["init", initialize],
  ["status", showStatus],
  ["diff", showDiff],
  ["add", stageFiles],
  ["restore", restoreFiles],
  ["commit", commitChanges],
  ["stash", manageStashes],
  ["log", showLog],
  ["reflog", showReflog],
  ["branch", manageBranches],
  ["switch", switchBranch],
  ["checkout", checkOut],
  ["tag", manageTags],
  ["merge", merge],
  ["rebase", rebase],
  ["cherry-pick", cherryPick],
  ["revert", revert],
  ["reset", reset],
  ["remote", manageRemotes],
  ["push", push],
  ["fetch", fetch],
  ["pull", pull],
]);

const HELP_TEXT = [
  `git ${[...GIT_COMMANDS.keys()].join(", ")}`,
  "gh pr create, gh pr list, gh pr merge",
  'echo "text" > file, echo "text" >> file, touch file, cat file, ls, clear',
].join("\n");

/**
 * Runs one line of terminal input, or saves the text of the open editor.
 * The given repository is never modified, and it is returned as it is when nothing changed.
 */
export function runCommand(repository: Repository, input: string): CommandResult {
  try {
    const result = repository.editor
      ? saveEditor(repository, repository.editor, input)
      : dispatch(repository, input.trim());
    return isEqual(result.repository, repository) ? { ...result, repository } : result;
  } catch (error) {
    return fail(repository, error);
  }
}

function isEqual(first: unknown, second: unknown): boolean {
  if (first === second) return true;
  if (typeof first !== "object" || typeof second !== "object" || !first || !second) return false;
  const firstEntries = Object.entries(first);
  return (
    firstEntries.length === Object.keys(second).length &&
    firstEntries.every(
      ([key, value]) =>
        key in second && isEqual(value, (second as Record<string, unknown>)[key]),
    )
  );
}

function dispatch(repository: Repository, input: string): CommandResult {
  const [program, ...programArguments] = splitWords(input);
  // Names like "constructor" collide with built-in object members.
  const reservedName = programArguments.find((word) => word in Object.prototype);
  if (reservedName) throw new CommandError(`'${reservedName}' can't be used as a name here.`);

  switch (program) {
    case undefined:
      return succeed(repository);
    case "help":
      return succeed(repository, HELP_TEXT);
    case "ls":
      return listFiles(repository, programArguments);
    case "cat":
      return printFile(repository, programArguments);
    case "touch":
    case "echo":
      return writeFromShell(repository, program, programArguments);
    case "gh":
      return runGitHub(requireInitialized(repository), programArguments);
    case "git":
      return runGit(repository, programArguments);
    default:
      throw new CommandError(
        `command not found: ${program}`,
        GIT_COMMANDS.has(program) ? `Did you mean git ${input}?` : "Type help to see what works here.",
      );
  }
}

function runGit(repository: Repository, [name, ...commandArguments]: string[]): CommandResult {
  if (!name || name === "help" || name === "--help") return succeed(repository, HELP_TEXT);
  const command = GIT_COMMANDS.get(name);
  if (!command) {
    throw new CommandError(
      `git: '${name}' isn't simulated here`,
      "Type help to see every command that works on this site.",
    );
  }
  return command(name === "init" ? repository : requireInitialized(repository), commandArguments);
}

function requireInitialized(repository: Repository): Repository {
  if (!repository.isInitialized) {
    throw new CommandError(
      "fatal: not a git repository (or any of the parent directories): .git",
      "Start one with git init.",
    );
  }
  return repository;
}

function writeFromShell(
  repository: Repository,
  program: "echo" | "touch",
  words: string[],
): CommandResult {
  if (program === "touch") {
    if (words.length === 0) throw new CommandError("usage: touch <file>");
    return succeed(
      words.reduce(
        (current, name) => writeFile(current, name, current.workingTree[toPath(name)] ?? ""),
        repository,
      ),
    );
  }

  if (/^-[neE]+$/.test(words[0])) {
    throw new CommandError(`error: '${words[0]}' isn't simulated here`, "Leave it out.");
  }
  const isRedirect = (word: string) => word === ">" || word === ">>";
  const redirectPosition = words.findIndex(isRedirect);
  if (redirectPosition === -1) return succeed(repository, words.join(" "));
  const redirect = words[redirectPosition];
  const [name, ...laterWords] = words.slice(redirectPosition + 1);
  if (!name || isRedirect(name)) {
    throw new CommandError(`parse error: name a file after ${redirect}`);
  }
  if (laterWords.some(isRedirect)) {
    throw new CommandError("error: writing to two files at once isn't simulated here");
  }
  const text = [...words.slice(0, redirectPosition), ...laterWords].join(" ");
  const existingText = redirect === ">>" ? repository.workingTree[toPath(name)] : undefined;
  return succeed(writeFile(repository, name, existingText ? `${existingText}\n${text}` : text));
}

/** Splits on spaces, keeps quoted text together, and isolates the `>` or `>>` of an `echo`. */
export function splitWords(input: string): string[] {
  const words: string[] = [];
  let word = "";
  let hasWord = false;
  let openQuote: string | null = null;
  let isEscaped = false;
  let previousCharacter = "";

  const finishWord = () => {
    if (hasWord) words.push(word);
    word = "";
    hasWord = false;
  };

  // Phones like to insert curly quotes.
  for (const character of input.replace(/[“”]/g, '"').replace(/[‘’]/g, "'")) {
    if (isEscaped) {
      // Inside quotes, a backslash only works on a few characters.
      word += openQuote && !/["\\$`]/.test(character) ? `\\${character}` : character;
      hasWord = true;
      isEscaped = false;
    } else if (character === "\\" && openQuote !== "'") {
      isEscaped = true;
    } else if (openQuote) {
      if (character === openQuote) openQuote = null;
      else word += character;
    } else if (character === '"' || character === "'") {
      openQuote = character;
      hasWord = true;
    } else if (/\s/.test(character)) {
      finishWord();
    } else if (/[&|;<>]/.test(character)) {
      finishWord();
      if (character !== ">" || words[0] !== "echo") {
        throw new CommandError(
          `error: '${character}' isn't simulated here`,
          "Run one command at a time, and put quotes around text with special characters.",
        );
      }
      if (previousCharacter === ">" && words.at(-1) === ">") words.pop();
      words.push(previousCharacter === ">" ? ">>" : ">");
    } else {
      word += character;
      hasWord = true;
    }
    previousCharacter = character;
  }
  if (openQuote) throw new CommandError(`Missing closing quote: ${openQuote}`);
  finishWord();
  return words;
}
