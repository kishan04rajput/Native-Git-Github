// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import { runCommand } from "@/git/run-command";
import type { OutputLine, Repository } from "@/git/types";

export interface TerminalEntry {
  id: number;
  branch: string;
  command: string;
  output: OutputLine[];
}

export interface TerminalSession {
  repository: Repository;
  entries: TerminalEntry[];
  /** Counts every command, so entry ids stay unique after `clear`. */
  commandCount: number;
  lastCommand: string;
  lastCommandSucceeded: boolean;
}

export function createSession(repository: Repository): TerminalSession {
  return {
    repository,
    entries: [],
    commandCount: 0,
    lastCommand: "",
    lastCommandSucceeded: true,
  };
}

export function describeLocation({ isInitialized, head }: Repository): string {
  if (!isInitialized) return "";
  return head.kind === "branch" ? head.name : head.commitId;
}

export function submitCommand(session: TerminalSession, input: string): TerminalSession {
  if (session.repository.editor) return saveToEditor(session, input);
  const command = input.trim().replace(/\s+/g, " ");
  const commandCount = session.commandCount + 1;
  if (command === "clear") {
    return { ...session, entries: [], commandCount, lastCommand: command, lastCommandSucceeded: true };
  }
  const { repository, output, succeeded } = runCommand(session.repository, input);
  return {
    repository,
    commandCount,
    lastCommand: command,
    lastCommandSucceeded: succeeded,
    entries: [
      ...session.entries,
      {
        id: commandCount,
        branch: describeLocation(session.repository),
        command: input.trim(),
        output,
      },
    ],
  };
}

/** Git picks up where it was waiting, so the output belongs to the command that opened the editor. */
function saveToEditor(session: TerminalSession, text: string): TerminalSession {
  const { repository, output, succeeded } = runCommand(session.repository, text);
  const waitingEntry = session.entries.at(-1)!;
  return {
    ...session,
    repository,
    lastCommandSucceeded: succeeded,
    entries: [
      ...session.entries.slice(0, -1),
      { ...waitingEntry, output: [...waitingEntry.output, ...output] },
    ],
  };
}
