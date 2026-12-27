import { useCallback, useEffect, useMemo, useReducer, useRef } from "react";
import {
  Pressable,
  StyleSheet,
  useWindowDimensions,
  View,
  type TextInputInstance,
} from "react-native";
import { createRepository } from "@/git/repository";
import { useCaret } from "@/hooks/useCaret";
import { useTypist } from "@/hooks/useTypist";
import { suggestCommands } from "@/session/suggest-commands";
import { createSession, submitCommand, type TerminalSession } from "@/session/terminal-session";
import { COLORS, RADIUS, SPACE, TOUCH_SIZE } from "@/theme";
import { createLocalView } from "@/timeline/graph-view";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { CommandField } from "./CommandField";
import { Timeline } from "./Timeline";

const OPENING_COMMANDS = [
  'git commit -m "Light the lamp"',
  "git switch -c what-if",
  'git commit -m "Open the door"',
  "git switch main",
  'git commit -m "Stay very quiet"',
  "git merge what-if",
];
const OPENING_DELAY = 900;

const createOpeningSession = () =>
  createSession(createRepository({ isInitialized: true, stagesChangesAutomatically: true }));

/** The demo has no room for an editor, so nothing here may open one. */
function submitToDemo(session: TerminalSession, input: string): TerminalSession {
  const nextSession = submitCommand(session, input);
  if (!nextSession.repository.editor) return nextSession;
  const lastEntry = nextSession.entries.at(-1)!;
  return {
    ...nextSession,
    repository: session.repository,
    entries: [
      ...session.entries,
      {
        ...lastEntry,
        output: [{ text: "This one opens an editor. Try it in the sandbox.", tone: "plain" }],
      },
    ],
  };
}

type HeroProps = {
  /** Set while the demo is scrolled out of sight. */
  isPaused: boolean;
  onFocusChange: (isFocused: boolean) => void;
  /** Reports where the prompt ends, so the page can keep it above the keyboard. */
  onPromptLayout: (bottom: number) => void;
};

export function Hero({ isPaused, onFocusChange, onPromptLayout }: HeroProps) {
  const [session, submit] = useReducer(submitToDemo, null, createOpeningSession);
  const inputRef = useRef<TextInputInstance>(null);
  const terminalTopRef = useRef(0);
  const promptBottomOffsetRef = useRef(TOUCH_SIZE + 2 * SPACE.medium);
  const { height } = useWindowDimensions();
  const { input, isTyping, changeInput, insertWord, typeCommandsLater, stopTyping } =
    useTypist(submit);
  const { caretProps } = useCaret(input, changeInput, inputRef);
  const { repository } = session;
  const view = useMemo(() => createLocalView(repository), [repository]);
  const lastLine = session.entries.at(-1)?.output[0];

  const run = useCallback(
    (command: string) => {
      stopTyping();
      if (command.trim() !== "") submit(command);
      changeInput("");
    },
    [changeInput, stopTyping],
  );

  useEffect(() => {
    typeCommandsLater(OPENING_COMMANDS, OPENING_DELAY);
    return stopTyping;
  }, [stopTyping, typeCommandsLater]);

  return (
    <View>
      <View style={styles.intro}>
        <AppText variant="headline" accessibilityRole="header">
          Learn Git by splitting time
        </AppText>
        <AppText style={styles.muted}>
          Every commit is a moment. Every branch is another version of events. Type real commands
          and watch what they do to the timeline.
        </AppText>
      </View>
      <Timeline
        view={view}
        name="Demo timeline"
        onlyPansSideways
        isPaused={isPaused}
        onSelectCommit={(commitId) => {
          insertWord(commitId);
          inputRef.current?.focus();
        }}
        style={[styles.timeline, { height: Math.min(Math.max(height * 0.38, 250), 400) }]}
      />
      <View
        style={styles.terminal}
        onLayout={({ nativeEvent }) => {
          terminalTopRef.current = nativeEvent.layout.y;
          onPromptLayout(terminalTopRef.current + promptBottomOffsetRef.current);
        }}
      >
        <View
          onLayout={({ nativeEvent }) => {
            promptBottomOffsetRef.current =
              nativeEvent.layout.y + nativeEvent.layout.height + SPACE.large;
            onPromptLayout(terminalTopRef.current + promptBottomOffsetRef.current);
          }}
        >
          <View style={styles.line}>
            <AppText variant="mono" accessible={false} style={styles.sign}>
              $
            </AppText>
            <CommandField
              fieldRef={inputRef}
              value={input}
              {...caretProps}
              onFocus={() => {
                stopTyping();
                onFocusChange(true);
              }}
              onBlur={() => onFocusChange(false)}
              onSubmitEditing={() => run(input)}
              submitBehavior="submit"
              returnKeyType="go"
              accessibilityLabel="Type a Git command"
              placeholder={isTyping ? "" : "Type a Git command"}
              style={styles.field}
            />
            <Button title="Run" kind="primary" onPress={() => run(input)} />
          </View>
          <AppText
            variant="mono"
            numberOfLines={1}
            accessibilityLiveRegion="polite"
            style={[styles.output, lastLine?.tone === "error" && styles.error]}
          >
            {lastLine?.text ?? " "}
          </AppText>
        </View>
        <View style={styles.chips}>
          {suggestCommands(repository).map((command) => (
            <Pressable
              key={command}
              accessibilityRole="button"
              onPress={() => run(command)}
              style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
            >
              <AppText variant="mono" style={styles.chipText}>
                {command}
              </AppText>
            </Pressable>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  intro: { padding: SPACE.large, gap: SPACE.medium },
  muted: { color: COLORS.inkMuted },
  timeline: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: COLORS.line },
  terminal: { padding: SPACE.large, paddingTop: SPACE.medium, backgroundColor: COLORS.fieldDeep },
  line: { flexDirection: "row", alignItems: "center", gap: SPACE.small },
  sign: { color: COLORS.gold },
  field: { flex: 1, minHeight: TOUCH_SIZE, paddingVertical: 0 },
  output: { marginTop: 4, fontSize: 14, color: COLORS.inkMuted },
  error: { color: COLORS.alarm },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: SPACE.small, marginTop: SPACE.medium },
  chip: {
    minHeight: TOUCH_SIZE,
    justifyContent: "center",
    paddingHorizontal: SPACE.medium,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: RADIUS,
  },
  chipPressed: { backgroundColor: COLORS.fieldRaised },
  chipText: { fontSize: 14 },
});
