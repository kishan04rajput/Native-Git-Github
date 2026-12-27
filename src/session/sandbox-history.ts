// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import type { Repository } from "@/git/types";
import { createSession, submitCommand, type TerminalSession } from "./terminal-session";

/** The sandbox right after something changed. */
export interface Moment {
  session: TerminalSession;
  /** What caused the change. Null at the start, and when a teammate pushed. */
  command: string | null;
}

export interface SandboxHistory {
  moments: Moment[];
  /** The moment on screen. Anything after it has been rewound. */
  position: number;
}

export function startHistory(repository: Repository): SandboxHistory {
  return { moments: [{ session: createSession(repository), command: null }], position: 0 };
}

export function getShownSession({ moments, position }: SandboxHistory): TerminalSession {
  return moments[position].session;
}

/** A change after a rewind replaces the moments that came later. */
export function addMoment({ moments, position }: SandboxHistory, moment: Moment): SandboxHistory {
  return { moments: [...moments.slice(0, position + 1), moment], position: position + 1 };
}

export function submitToHistory(history: SandboxHistory, input: string): SandboxHistory {
  const { moments, position } = history;
  const shownMoment = moments[position];
  const session = submitCommand(shownMoment.session, input);
  if (session.repository !== shownMoment.session.repository) {
    const command = shownMoment.session.repository.editor ? session.lastCommand : input.trim();
    return addMoment(history, { session, command });
  }
  // Only looking around, so the later moments can stay.
  return { moments: moments.with(position, { ...shownMoment, session }), position };
}
