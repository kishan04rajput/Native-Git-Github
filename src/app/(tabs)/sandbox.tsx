import { FlashList } from "@shopify/flash-list";
import { useCallback, useMemo, useReducer, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, View, type TextInputInstance } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "@/components/AppText";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { HeaderButton } from "@/components/HeaderButton";
import { RewindSlider } from "@/components/RewindSlider";
import { Stage } from "@/components/Stage";
import {
  createEntryItems,
  getEntryAnchor,
  TerminalScreen,
  type TranscriptItem,
} from "@/components/TerminalScreen";
import {
  COMMAND_REFERENCE,
  createScenarioRepository,
  SANDBOX_SCENARIOS,
  type SandboxScenario,
} from "@/content/sandbox-scenarios";
import { pushAsTeammate } from "@/git/remote-commands";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import { useTypist } from "@/hooks/useTypist";
import {
  addMoment,
  getShownSession,
  startHistory,
  submitToHistory,
  type SandboxHistory,
} from "@/session/sandbox-history";
import { useCommandPreview } from "@/session/use-command-preview";
import { COLORS, SPACE } from "@/theme";

type SandboxAction =
  | { type: "submit"; input: string }
  | { type: "load"; scenario: SandboxScenario }
  | { type: "teammate-push" }
  | { type: "rewind"; position: number };

const REFERENCE_ROWS = COMMAND_REFERENCE.flatMap(({ heading, commands }) => [
  { key: heading, heading },
  ...commands.map(([command, meaning]) => ({ key: `${heading} ${command}`, command, meaning })),
]);

const startScenario = (scenario: SandboxScenario) =>
  startHistory(createScenarioRepository(scenario));

function updateSandbox(history: SandboxHistory, action: SandboxAction): SandboxHistory {
  switch (action.type) {
    case "submit":
      return submitToHistory(history, action.input);
    case "load":
      return startScenario(action.scenario);
    case "teammate-push": {
      const session = getShownSession(history);
      const { repository } = session;
      const commitNumber = repository.sequence + 1;
      const nextRepository = pushAsTeammate(
        repository,
        "main",
        `Teammate's change ${commitNumber}`,
        { path: `teammate-${commitNumber}.txt`, content: "Written by someone else." },
      );
      return addMoment(history, {
        session: { ...session, repository: nextRepository },
        command: null,
      });
    }
    case "rewind":
      return { ...history, position: action.position };
  }
}

export default function SandboxScreen() {
  const [history, dispatch] = useReducer(updateSandbox, SANDBOX_SCENARIOS[0], startScenario);
  const [scenarioName, setScenarioName] = useState(SANDBOX_SCENARIOS[0].name);
  /** A new key replays the opening of the timeline after loading a scenario. */
  const [attempt, setAttempt] = useState(0);
  const [openSheet, setOpenSheet] = useState<"scenarios" | "commands" | null>(null);
  const isKeyboardVisible = useKeyboardVisible();
  const inputRef = useRef<TextInputInstance>(null);
  const submit = useCallback((input: string) => dispatch({ type: "submit", input }), []);
  const session = getShownSession(history);
  const { repository, entries } = session;
  const { input, changeInput, insertWord } = useTypist(submit, repository.editor);
  const preview = useCommandPreview(repository, input);
  const lastPosition = history.moments.length - 1;
  const rewoundCount = lastPosition - history.position;
  const hasRemoteMain = repository.remote?.branches.main !== undefined;

  const openSheetAlone = (sheet: "scenarios" | "commands") => {
    Keyboard.dismiss();
    setOpenSheet(sheet);
  };

  const items = useMemo((): TranscriptItem[] => {
    const greeting = {
      key: "greeting",
      kind: "greeting",
      content: (
        <AppText style={styles.muted}>
          No tasks here. Type help to see every command, or pick one from the list.
        </AppText>
      ),
    };
    const teammate = {
      key: "teammate",
      kind: "teammate",
      content: (
        <View style={styles.buttons}>
          <Button
            title="Have a teammate push to GitHub"
            onPress={() => dispatch({ type: "teammate-push" })}
          />
        </View>
      ),
    };
    return [
      ...(entries.length === 0 ? [greeting] : createEntryItems(entries)),
      ...(hasRemoteMain ? [teammate] : []),
    ];
  }, [entries, hasRemoteMain]);

  const lastEntry = entries.at(-1);

  return (
    <SafeAreaView edges={["top"]} style={styles.screen}>
      <View style={styles.header}>
        <AppText variant="title" accessibilityRole="header" style={styles.title}>
          Sandbox
        </AppText>
        <HeaderButton title="Start from" onPress={() => openSheetAlone("scenarios")} />
        <HeaderButton title="Commands" onPress={() => openSheetAlone("commands")} />
      </View>
      <TerminalScreen
        stage={
          <View style={styles.stage}>
            <Stage
              key={attempt}
              repository={repository}
              previewedRepository={preview?.repository}
              onSelectCommit={(commitId) => {
                insertWord(commitId);
                inputRef.current?.focus();
              }}
            />
            {lastPosition > 0 && !isKeyboardVisible && (
              <RewindSlider
                history={history}
                onRewind={(position) => dispatch({ type: "rewind", position })}
              />
            )}
          </View>
        }
        stageShare={repository.remote ? 0.6 : 0.5}
        items={items}
        anchor={lastEntry ? getEntryAnchor(lastEntry) : { key: "greeting", edge: "top" }}
        terminal={session}
        input={input}
        inputRef={inputRef}
        onInputChange={changeInput}
        onSubmit={(submittedInput) => {
          if (repository.editor || submittedInput.trim() !== "") submit(submittedInput);
          if (!repository.editor) changeInput("");
        }}
        preview={preview}
        notice={
          rewoundCount > 0
            ? `You rewound ${rewoundCount === 1 ? "1 change" : `${rewoundCount} changes`}. Change anything here, and ${rewoundCount === 1 ? "it's" : "they're"} gone for good.`
            : undefined
        }
      />

      <BottomSheet
        title="Start from"
        isOpen={openSheet === "scenarios"}
        onClose={() => setOpenSheet(null)}
      >
        <View style={styles.scenarios}>
          {SANDBOX_SCENARIOS.map((scenario) => (
            <Button
              key={scenario.name}
              title={scenario.name}
              kind={scenario.name === scenarioName ? "primary" : "outlined"}
              accessibilityState={{ selected: scenario.name === scenarioName }}
              onPress={() => {
                dispatch({ type: "load", scenario });
                setScenarioName(scenario.name);
                setAttempt((current) => current + 1);
                changeInput("");
                setOpenSheet(null);
              }}
            />
          ))}
        </View>
      </BottomSheet>

      <BottomSheet
        title="Commands"
        isTall
        isOpen={openSheet === "commands"}
        onClose={() => setOpenSheet(null)}
      >
        <FlashList
          data={REFERENCE_ROWS}
          keyExtractor={({ key }) => key}
          getItemType={(row) => ("heading" in row ? "heading" : "command")}
          contentContainerStyle={styles.commands}
          renderItem={({ item }) =>
            "heading" in item ? (
              <AppText variant="strong" accessibilityRole="header" style={styles.heading}>
                {item.heading}
              </AppText>
            ) : (
              <Pressable
                accessibilityRole="button"
                disabled={repository.editor !== null}
                onPress={() => {
                  changeInput(item.command);
                  setOpenSheet(null);
                }}
                style={({ pressed }) => [
                  styles.command,
                  pressed && styles.commandPressed,
                  repository.editor !== null && styles.commandDisabled,
                ]}
              >
                <AppText variant="mono" style={styles.commandText}>
                  {item.command}
                </AppText>
                <AppText variant="small">{item.meaning}</AppText>
              </Pressable>
            )
          }
        />
      </BottomSheet>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.field },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingLeft: SPACE.large,
    paddingRight: SPACE.medium,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  title: { flex: 1 },
  stage: { flex: 1, borderBottomWidth: 1, borderBottomColor: COLORS.line },
  muted: { color: COLORS.inkMuted },
  buttons: { flexDirection: "row" },
  scenarios: { padding: SPACE.large, gap: SPACE.medium },
  commands: { paddingHorizontal: SPACE.large, paddingBottom: SPACE.large },
  heading: { paddingTop: SPACE.large, paddingBottom: 4 },
  command: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: COLORS.line },
  commandPressed: { opacity: 0.6 },
  commandDisabled: { opacity: 0.55 },
  commandText: { color: COLORS.gold },
});
