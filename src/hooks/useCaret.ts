import { useEffect, useRef, type RefObject } from "react";
import type { TextInputInstance, TextInputSelectionChangeEvent } from "react-native";

/** iPhones turn `--` and `"` into typographic characters, which Git doesn't understand. */
export const straightenPunctuation = (text: string) =>
  text
    .replace(/[“”„]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/—/g, "--")
    .replace(/–/g, "-");

/** Lets the keys above the keyboard write where the caret is. */
export function useCaret(
  text: string,
  onTextChange: (text: string) => void,
  inputRef: RefObject<TextInputInstance | null>,
) {
  const caretRef = useRef(0);
  /** The text that `caretRef` belongs to. Any other text came from the app. */
  const caretTextRef = useRef<string | null>(null);
  const nextCaretRef = useRef<number | null>(null);

  /** Null while nobody has put the caret anywhere in this text. */
  const getCaret = () =>
    caretTextRef.current === text ? Math.min(caretRef.current, text.length) : null;

  const replaceText = (nextText: string, caret: number) => {
    caretTextRef.current = nextText;
    caretRef.current = caret;
    nextCaretRef.current = caret;
    onTextChange(nextText);
  };

  useEffect(() => {
    const caret = nextCaretRef.current;
    if (caret === null) return;
    nextCaretRef.current = null;
    // The native field gets its new text first.
    const frame = requestAnimationFrame(() => inputRef.current?.setSelection(caret, caret));
    return () => cancelAnimationFrame(frame);
  }, [text, inputRef]);

  return {
    getCaret,
    replaceText,
    caretProps: {
      onChangeText: (typedText: string) => {
        const nextText = straightenPunctuation(typedText);
        caretTextRef.current = nextText;
        onTextChange(nextText);
      },
      onSelectionChange: ({ nativeEvent }: TextInputSelectionChangeEvent) => {
        caretRef.current = nativeEvent.selection.end;
        caretTextRef.current ??= text;
      },
    },
  };
}
