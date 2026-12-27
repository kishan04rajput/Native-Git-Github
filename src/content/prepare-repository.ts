// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { createRepository } from "@/git/repository";
import { runCommand } from "@/git/run-command";
import type { Repository } from "@/git/types";

/** Builds a starting point by running commands. Commits without edits get a made-up file. */
export function prepareRepository(commands: string[]): Repository {
  return commands.reduce(
    (repository, command) => runCommand(repository, command).repository,
    createRepository({ isInitialized: true, stagesChangesAutomatically: true }),
  );
}

export function findCommitId(repository: Repository, message: string): string {
  return Object.values(repository.commits).find((commit) => commit.message === message)!.id;
}

/**
 * What is left to type for an interactive rebase, whatever Git has open right now.
 * `actions` says which commits get another word than `pick`, by their message.
 */
export function typeInteractiveRebase(
  repository: Repository,
  command: string,
  actions: Record<string, string>,
  newMessage?: string,
): string[] {
  const { editor } = repository;
  const messages = newMessage ? [newMessage] : [];
  if (editor?.file === "COMMIT_EDITMSG") return messages;

  const list = editor ?? runCommand(repository, command).repository.editor;
  const editedText = (list?.text ?? "").replace(
    /^pick (\S+) (.+)$/gm,
    (line, commitId: string, message: string) =>
      message in actions ? `${actions[message]} ${commitId} ${message}` : line,
  );
  return [...(editor ? [] : [command]), editedText, ...messages];
}
