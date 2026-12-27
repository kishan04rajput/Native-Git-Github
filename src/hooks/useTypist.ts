import { useCallback, useEffect, useRef, useState } from "react";
import type { OpenEditor } from "@/git/types";
import { useReducedMotion } from "./useReducedMotion";

const CHARACTER_DELAY = 26;
const SUBMIT_DELAY = 260;
const COMMAND_DELAY = 750;

/** Controls a command line, or the editor in its place, that can also type and submit by itself. */
export function useTypist(submit: (input: string) => void, editor: OpenEditor | null = null) {
  const [typed, setTyped] = useState<{ text: string; editor: OpenEditor | null } | null>(null);
  const [isTyping, setIsTyping] = useState(false);
  const isStill = useReducedMotion();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Typed text belongs to one prompt or editor. The next one starts with its own.
  const input = typed?.editor === editor ? typed.text : (editor?.text ?? "");
  const latestRef = useRef({ input, editor, isStill });

  useEffect(() => {
    latestRef.current = { input, editor, isStill };
  }, [input, editor, isStill]);

  const setInput = useCallback(
    (text: string) => setTyped({ text, editor: latestRef.current.editor }),
    [],
  );

  const stopTyping = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = null;
    setIsTyping(false);
  }, []);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    [],
  );

  const typeCommands = useCallback(
    (commands: string[]) => {
      stopTyping();
      if (latestRef.current.isStill) {
        commands.forEach(submit);
        setTyped(null);
        return;
      }

      const wait = (delay: number, next: () => void) => {
        timerRef.current = setTimeout(next, delay);
      };
      const typeCommand = (commandPosition: number) => {
        const command = commands[commandPosition];
        const { input: currentInput, editor: currentEditor } = latestRef.current;
        const keystrokes = createKeystrokes(currentEditor ? currentInput : "", command);
        const typeCharacter = (position: number) => {
          setInput(keystrokes[position]);
          if (position < keystrokes.length - 1) {
            wait(CHARACTER_DELAY, () => typeCharacter(position + 1));
            return;
          }
          wait(SUBMIT_DELAY, () => {
            submit(command);
            setTyped(null);
            if (commandPosition === commands.length - 1) stopTyping();
            else wait(COMMAND_DELAY, () => typeCommand(commandPosition + 1));
          });
        };
        typeCharacter(0);
      };
      setIsTyping(true);
      typeCommand(0);
    },
    [setInput, stopTyping, submit],
  );

  /** Starts after a pause, unless the person does something first. */
  const typeCommandsLater = useCallback(
    (commands: string[], delay: number) => {
      stopTyping();
      timerRef.current = setTimeout(() => typeCommands(commands), delay);
    },
    [stopTyping, typeCommands],
  );

  /** The person takes over, so the typist lets go. */
  const changeInput = useCallback(
    (nextInput: string) => {
      stopTyping();
      setInput(nextInput);
    },
    [setInput, stopTyping],
  );

  const insertWord = useCallback(
    (word: string) => {
      const { input: currentInput, editor: currentEditor } = latestRef.current;
      if (currentEditor) return;
      stopTyping();
      setInput(`${currentInput.trimEnd()}${currentInput.trim() ? " " : ""}${word}`);
    },
    [setInput, stopTyping],
  );

  return {
    input,
    isTyping,
    changeInput,
    insertWord,
    typeCommands,
    typeCommandsLater,
    stopTyping,
  };
}

/** Every text on the way from one to the other, changing one line after the other. */
function createKeystrokes(from: string, to: string): string[] {
  const lines = from.split("\n");
  const nextLines = to.split("\n");
  if (lines.length !== nextLines.length) return typeDifference(from, to);
  const keystrokes = nextLines.flatMap((nextLine, position) =>
    lines[position] === nextLine
      ? []
      : typeDifference(lines[position], nextLine).map((line) =>
          [...nextLines.slice(0, position), line, ...lines.slice(position + 1)].join("\n"),
        ),
  );
  return keystrokes.length > 0 ? keystrokes : [to];
}

/** Keeps what both texts start and end with, and types what is in between. */
function typeDifference(from: string, to: string): string[] {
  const shortestLength = Math.min(from.length, to.length);
  let sameAtStart = 0;
  while (sameAtStart < shortestLength && from[sameAtStart] === to[sameAtStart]) sameAtStart += 1;
  let sameAtEnd = 0;
  while (
    sameAtEnd < shortestLength - sameAtStart &&
    from[from.length - 1 - sameAtEnd] === to[to.length - 1 - sameAtEnd]
  ) {
    sameAtEnd += 1;
  }
  const typedLength = to.length - sameAtStart - sameAtEnd;
  return Array.from(
    { length: Math.max(typedLength, 1) },
    (_, position) => to.slice(0, sameAtStart + position + 1) + to.slice(to.length - sameAtEnd),
  );
}
