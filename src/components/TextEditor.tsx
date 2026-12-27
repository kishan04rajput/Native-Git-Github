import { useState, type RefObject } from "react";
import { StyleSheet, View, type TextInputInstance } from "react-native";
import type { OpenEditor } from "@/git/types";
import type { useCaret } from "@/hooks/useCaret";
import { COLORS, RADIUS, SPACE } from "@/theme";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { CommandField } from "./CommandField";
import { HelpKeys } from "./HelpKeys";

const TODO_ACTIONS = ["pick", "squash", "fixup", "reword", "drop"];

type TextEditorProps = {
  editor: OpenEditor;
  text: string;
  inputRef: RefObject<TextInputInstance | null>;
  caretProps: ReturnType<typeof useCaret>["caretProps"];
};

/** Stands in for the editor that Git opens when it needs more than one line from you. */
export function TextEditor({ editor, text, inputRef, caretProps }: TextEditorProps) {
  const [isFocused, setIsFocused] = useState(false);
  return (
    <View style={[styles.editor, isFocused && styles.editorFocused]}>
      <AppText variant="mono" style={styles.file}>
        {editor.file}
      </AppText>
      <CommandField
        fieldRef={inputRef}
        value={text}
        {...caretProps}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        multiline
        // The page around it scrolls instead.
        scrollEnabled={false}
        accessibilityLabel={`Editing ${editor.file}`}
        style={styles.field}
      />
    </View>
  );
}

type EditorBarProps = {
  editor: OpenEditor;
  text: string;
  caret: ReturnType<typeof useCaret>;
  onSave: (text: string) => void;
};

/** Takes the place of the prompt while a file is open. */
export function EditorBar({ editor, text, caret, onSave }: EditorBarProps) {
  /** Changes the first word of the line with the caret. */
  const changeAction = (action: string) => {
    const position = caret.getCaret() ?? 0;
    const lineStart = text.lastIndexOf("\n", position - 1) + 1;
    const lineEnd = `${text}\n`.indexOf("\n", lineStart);
    const line = text.slice(lineStart, lineEnd);
    if (line.trim() === "" || line.startsWith("#")) return;
    const nextLine = line.replace(/^\s*\S+/, action);
    caret.replaceText(
      text.slice(0, lineStart) + nextLine + text.slice(lineEnd),
      lineStart + action.length,
    );
  };

  return (
    <View style={styles.bar}>
      <View style={styles.barLine}>
        <AppText variant="small" style={styles.barText}>
          Git waits for you to save this file.
        </AppText>
        <Button title="Save and close" kind="primary" onPress={() => onSave(text)} />
      </View>
      {editor.file === "git-rebase-todo" && (
        <HelpKeys
          keys={TODO_ACTIONS.map((action) => ({
            title: action,
            label: `Change this line to ${action}`,
            onPress: () => changeAction(action),
          }))}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  editor: {
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS,
    backgroundColor: COLORS.fieldDeep,
  },
  editorFocused: { borderColor: COLORS.gold },
  file: {
    paddingHorizontal: SPACE.medium,
    paddingVertical: 6,
    fontSize: 14,
    color: COLORS.gold,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  field: {
    minHeight: 160,
    paddingHorizontal: SPACE.medium,
    paddingVertical: SPACE.small,
    lineHeight: 24,
    textAlignVertical: "top",
  },
  bar: { borderTopWidth: 1, borderTopColor: COLORS.line, backgroundColor: COLORS.fieldDeep },
  barLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACE.medium,
    paddingLeft: SPACE.large,
    paddingRight: SPACE.medium,
    paddingVertical: 6,
  },
  barText: { flex: 1 },
});
