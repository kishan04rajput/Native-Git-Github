import { Link, Stack } from "expo-router";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, View, type TextInputInstance } from "react-native";
import { CHAPTERS } from "@/content/chapters";
import type { Chapter } from "@/content/types";
import { useTypist } from "@/hooks/useTypist";
import { markChapterCompleted } from "@/progress/completed-chapters";
import {
  startLesson,
  updateLesson,
  type LessonAction,
  type LessonSession,
} from "@/session/lesson-session";
import { useCommandPreview } from "@/session/use-command-preview";
import { COLORS, SPACE } from "@/theme";
import { AppText } from "./AppText";
import { Button } from "./Button";
import { HeaderButton } from "./HeaderButton";
import { RichText } from "./RichText";
import { Stage } from "./Stage";
import {
  createEntryItems,
  getEntryAnchor,
  TerminalScreen,
  type TranscriptAnchor,
  type TranscriptItem,
} from "./TerminalScreen";

export function LessonPlayer({ chapter }: { chapter: Chapter }) {
  const [session, dispatch] = useReducer(
    (current: LessonSession, action: LessonAction) => updateLesson(chapter, current, action),
    chapter,
    startLesson,
  );
  /** A new key replays the opening of the timeline after a restart. */
  const [attempt, setAttempt] = useState(0);
  /** Commands up to this one belong to earlier steps. */
  const [earlierCount, setEarlierCount] = useState(0);
  const inputRef = useRef<TextInputInstance>(null);
  const submit = useCallback((input: string) => dispatch({ type: "submit", input }), []);
  const { terminal, stepIndex, isStepComplete, isFinished } = session;
  const { repository, entries, commandCount } = terminal;
  const { input, isTyping, changeInput, insertWord, typeCommands, stopTyping } = useTypist(
    submit,
    repository.editor,
  );
  const preview = useCommandPreview(repository, isTyping ? "" : input);
  const step = chapter.steps[stepIndex];

  const [shownStepIndex, setShownStepIndex] = useState(0);
  if (shownStepIndex !== stepIndex) {
    setShownStepIndex(stepIndex);
    setEarlierCount(commandCount);
  }

  const restart = () => {
    changeInput("");
    dispatch({ type: "restart" });
    setEarlierCount(0);
    setAttempt((current) => current + 1);
  };

  const items = useMemo((): TranscriptItem[] => {
    const earlierEntries = entries.filter(({ id }) => id <= earlierCount);
    const stepEntries = entries.filter(({ id }) => id > earlierCount);
    const story: TranscriptItem = {
      key: `story-${stepIndex}`,
      kind: "story",
      content: (
        <View style={styles.block}>
          <AppText variant="small">{`Step ${stepIndex + 1} of ${chapter.steps.length}`}</AppText>
          <AppText>
            <RichText text={step.story} />
          </AppText>
        </View>
      ),
    };
    const task: TranscriptItem = {
      key: `task-${stepIndex}`,
      kind: "task",
      content: (
        <View style={styles.block}>
          <AppText variant="strong" style={styles.task}>
            <RichText text={step.task} />
          </AppText>
          {!isStepComplete && (
            <View style={styles.buttons}>
              <Button
                title="Type it for me"
                disabled={isTyping}
                onPress={() => typeCommands(step.getSolution(repository))}
              />
            </View>
          )}
        </View>
      ),
    };
    const outcome: TranscriptItem = {
      key: `outcome-${stepIndex}`,
      kind: "outcome",
      content: (
        <View style={styles.block}>
          <AppText>
            <RichText text={step.outcome} />
          </AppText>
          {!isFinished && (
            <View style={styles.buttons}>
              <Button
                title="Continue"
                kind="primary"
                onPress={() => {
                  stopTyping();
                  dispatch({ type: "continue" });
                }}
              />
            </View>
          )}
        </View>
      ),
    };
    return [
      ...createEntryItems(earlierEntries),
      story,
      task,
      ...createEntryItems(stepEntries),
      ...(isStepComplete ? [outcome] : []),
      ...(isFinished
        ? [{ key: "summary", kind: "summary", content: <ChapterSummary chapter={chapter} /> }]
        : []),
    ];
  }, [
    entries,
    earlierCount,
    stepIndex,
    chapter,
    step,
    isStepComplete,
    isFinished,
    isTyping,
    typeCommands,
    stopTyping,
    repository,
  ]);

  const lastEntry = entries.at(-1);
  const hasEntryInStep = lastEntry !== undefined && lastEntry.id > earlierCount;
  const getAnchor = (): TranscriptAnchor => {
    if (isFinished) return { key: "summary", edge: "top" };
    if (isStepComplete) {
      return { key: `outcome-${stepIndex}`, edge: "bottom", revision: commandCount };
    }
    return hasEntryInStep
      ? getEntryAnchor(lastEntry)
      : { key: `story-${stepIndex}`, edge: "top", revision: attempt };
  };
  const anchor = getAnchor();

  useEffect(() => {
    if (isStepComplete) AccessibilityInfo.announceForAccessibility(step.outcome.replaceAll("`", ""));
  }, [isStepComplete, step]);
  useEffect(() => {
    if (isFinished) markChapterCompleted(chapter.slug);
  }, [isFinished, chapter.slug]);

  return (
    <>
      <Stack.Screen
        options={{
          title: chapter.title,
          headerRight:
            commandCount > 0 ? () => <HeaderButton title="Start over" onPress={restart} /> : undefined,
        }}
      />
      <TerminalScreen
        stage={
          <Stage
            key={attempt}
            repository={repository}
            previewedRepository={preview?.repository}
            onSelectCommit={(commitId) => {
              insertWord(commitId);
              inputRef.current?.focus();
            }}
          />
        }
        stageShare={repository.remote ? 0.54 : 0.42}
        items={items}
        anchor={anchor}
        typingAnchor={
          hasEntryInStep || isFinished ? anchor : { key: `task-${stepIndex}`, edge: "top" }
        }
        terminal={terminal}
        input={input}
        inputRef={inputRef}
        onInputChange={changeInput}
        onSubmit={(submittedInput) => {
          stopTyping();
          submit(submittedInput);
          if (!repository.editor) changeInput("");
        }}
        preview={preview}
      />
    </>
  );
}

function ChapterSummary({ chapter }: { chapter: Chapter }) {
  const nextChapter = CHAPTERS[CHAPTERS.indexOf(chapter) + 1];
  return (
    <View style={styles.block}>
      <AppText variant="title" accessibilityRole="header">
        Finished
      </AppText>
      <View>
        {chapter.lessons.map(({ command, meaning }) => (
          <View key={command} style={styles.lesson}>
            <AppText variant="mono" style={styles.task}>
              {command}
            </AppText>
            <AppText>{meaning}</AppText>
          </View>
        ))}
      </View>
      <View style={styles.buttons}>
        {nextChapter ? (
          <Link
            replace
            asChild
            href={{ pathname: "/learn/[chapter]", params: { chapter: nextChapter.slug } }}
          >
            <Button title={`Next: ${nextChapter.title}`} kind="primary" />
          </Link>
        ) : (
          <Link dismissTo asChild href="/sandbox">
            <Button title="Play in the sandbox" kind="primary" />
          </Link>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  block: { gap: SPACE.small },
  task: { color: COLORS.gold },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: SPACE.medium, marginTop: 4 },
  lesson: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: COLORS.line },
});
