// Copied from the website by scripts/sync-from-website.mjs. Change it there, not here.
import type { Chapter } from "@/content/types";
import { createSession, submitCommand, type TerminalSession } from "./terminal-session";

export interface LessonSession {
  terminal: TerminalSession;
  stepIndex: number;
  isStepComplete: boolean;
  isFinished: boolean;
}

export type LessonAction =
  | { type: "submit"; input: string }
  | { type: "continue" }
  | { type: "restart" };

export function startLesson(chapter: Chapter): LessonSession {
  return enterStep(createSession(chapter.createRepository()), chapter, 0);
}

export function updateLesson(
  chapter: Chapter,
  session: LessonSession,
  action: LessonAction,
): LessonSession {
  switch (action.type) {
    case "restart":
      return startLesson(chapter);
    case "continue":
      if (!session.isStepComplete || session.isFinished) return session;
      return session.stepIndex === chapter.steps.length - 1
        ? { ...session, isFinished: true }
        : enterStep(session.terminal, chapter, session.stepIndex + 1);
    case "submit": {
      // Enter on an empty prompt moves the story along.
      if (action.input.trim() === "" && !session.terminal.repository.editor) {
        return updateLesson(chapter, session, { type: "continue" });
      }
      const terminal = submitCommand(session.terminal, action.input);
      const isStepComplete =
        session.isStepComplete || chapter.steps[session.stepIndex].isComplete(terminal);
      return { ...session, terminal, isStepComplete };
    }
  }
}

function enterStep(terminal: TerminalSession, chapter: Chapter, stepIndex: number): LessonSession {
  const { prepare } = chapter.steps[stepIndex];
  return {
    terminal: prepare
      ? { ...terminal, repository: prepare(terminal.repository) }
      : terminal,
    stepIndex,
    isStepComplete: false,
    isFinished: false,
  };
}
