import { useRef, useState, type RefObject } from "react";
import { StyleSheet, View, type TextInputInstance } from "react-native";
import type { Repository } from "@/git/types";
import { straightenPunctuation, useCaret } from "@/hooks/useCaret";
import { describeLocation, type TerminalEntry } from "@/session/terminal-session";
import { COLORS, SPACE, TOUCH_SIZE } from "@/theme";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { CommandField } from "./CommandField";
import { HelpKeys, type HelpKey } from "./HelpKeys";

type PromptProps = {
  repository: Repository;
  entries: TerminalEntry[];
  input: string;
  inputRef: RefObject<TextInputInstance | null>;
  onInputChange: (input: string) => void;
  onSubmit: (input: string) => void;
};

export function Prompt({
  repository,
  entries,
  input,
  inputRef,
  onInputChange,
  onSubmit,
}: PromptProps) {
  const [isFocused, setIsFocused] = useState(false);
  /** How many commands back the arrow keys have gone. 0 is the line being typed. */
  const [recalled, setRecalled] = useState({ offset: 0, entries });
  /** The unfinished line, kept while the arrow keys show older commands. */
  const draftRef = useRef("");
  const { getCaret, replaceText, caretProps } = useCaret(input, onInputChange, inputRef);
  // Any new command, or starting over, begins at the end of the list again.
  const historyOffset = recalled.entries === entries ? recalled.offset : 0;
  const location = describeLocation(repository);

  const submit = (command: string) => {
    setRecalled({ offset: 0, entries });
    onSubmit(command);
  };

  const recallCommand = (nextOffset: number) => {
    if (historyOffset === 0) draftRef.current = input;
    setRecalled({ offset: nextOffset, entries });
    const command =
      nextOffset === 0 ? draftRef.current : entries[entries.length - nextOffset].command;
    replaceText(command, command.length);
  };

  /** Puts a space in front where one is missing, so words don't run together. */
  const insert = (text: string, { isWord = true, caretFromEnd = 0 } = {}) => {
    const caret = getCaret() ?? input.length;
    const before = input.slice(0, caret);
    const nextBefore = `${before}${isWord && /[\w"'-]$/.test(before) ? " " : ""}${text}`;
    replaceText(nextBefore + input.slice(caret), nextBefore.length - caretFromEnd);
  };

  const keys: HelpKey[] = [
    {
      title: "↑",
      label: "Older command",
      isDisabled: historyOffset === entries.length,
      onPress: () => recallCommand(historyOffset + 1),
    },
    {
      title: "↓",
      label: "Newer command",
      isDisabled: historyOffset === 0,
      onPress: () => recallCommand(historyOffset - 1),
    },
    { title: "git", onPress: () => insert("git ") },
    { title: "--", label: "Two dashes", onPress: () => insert("--") },
    { title: '""', label: "Quotes", onPress: () => insert('""', { caretFromEnd: 1 }) },
    { title: "~1", label: "Tilde 1", onPress: () => insert("~1", { isWord: false }) },
    { title: "HEAD", onPress: () => insert("HEAD") },
    ...Object.keys(repository.branches)
      .filter((name) => name !== "HEAD" && name !== "git")
      .map((name) => ({ title: name, onPress: () => insert(name) })),
  ];

  return (
    <View style={styles.prompt}>
      <View style={styles.line}>
        {location !== "" && (
          <AppText
            variant="mono"
            numberOfLines={1}
            maxFontSizeMultiplier={1.5}
            accessibilityLabel={`You are on ${location}`}
            style={styles.location}
          >
            {location}
          </AppText>
        )}
        <AppText variant="mono" maxFontSizeMultiplier={1.5} accessible={false} style={styles.sign}>
          $
        </AppText>
        <CommandField
          fieldRef={inputRef}
          value={input}
          {...caretProps}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          // The field can be ahead of `input` when someone types fast.
          onSubmitEditing={({ nativeEvent }) => submit(straightenPunctuation(nativeEvent.text))}
          submitBehavior="submit"
          returnKeyType="go"
          accessibilityLabel="Type a command"
          placeholder="Type a command"
          style={styles.field}
        />
        <Button title="Run" kind="primary" onPress={() => submit(input)} />
      </View>
      {isFocused && <HelpKeys keys={keys} />}
    </View>
  );
}

const styles = StyleSheet.create({
  prompt: { borderTopWidth: 1, borderTopColor: COLORS.line, backgroundColor: COLORS.fieldDeep },
  line: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.small,
    paddingLeft: SPACE.large,
    paddingRight: SPACE.medium,
    paddingVertical: 6,
  },
  location: { flexShrink: 1, maxWidth: "35%", color: COLORS.inkMuted },
  sign: { color: COLORS.gold },
  field: { flex: 1, minHeight: TOUCH_SIZE, paddingVertical: 0 },
});
