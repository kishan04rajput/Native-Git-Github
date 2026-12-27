import { Link, Stack } from "expo-router";
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { StyleSheet, View, type TextInputInstance } from "react-native";
import { CHALLENGES } from "@/content/challenges";
import type { Challenge } from "@/content/types";
import { useTypist } from "@/hooks/useTypist";
import { saveChallengeResult } from "@/progress/solved-challenges";
import {
  countShortestAnswer,
  createGoal,
  describeCommandCount,
  startChallenge,
  updateChallenge,
  type ChallengeAction,
  type ChallengeSession,
} from "@/session/challenge-session";
import { describeDifferences } from "@/session/compare-repositories";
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

export function ChallengePlayer({ challenge }: { challenge: Challenge }) {
  const [session, dispatch] = useReducer(
    (current: ChallengeSession, action: ChallengeAction) =>
      updateChallenge(challenge, current, action),
    challenge,
    startChallenge,
  );
  /** A new key replays the opening of the timeline after a restart. */
  const [attempt, setAttempt] = useState(0);
  /** How many commands were typed when the hint opened. Null while it's closed. */
  const [hintShownAt, setHintShownAt] = useState<number | null>(null);
  const inputRef = useRef<TextInputInstance>(null);
  const submit = useCallback((input: string) => dispatch({ type: "submit", input }), []);
  const { terminal, changeCount, solvedIn, isAnswerShown } = session;
  const { repository, entries, commandCount } = terminal;
  const { input, isTyping, changeInput, insertWord, typeCommands, stopTyping } = useTypist(
    submit,
    repository.editor,
  );
  const goal = useMemo(() => createGoal(challenge), [challenge]);
  const differences = useMemo(() => describeDifferences(repository, goal), [repository, goal]);

  const startOver = useCallback(
    (type: "restart" | "show-answer") => {
      changeInput("");
      dispatch({ type });
      setAttempt((current) => current + 1);
    },
    [changeInput],
  );

  const items = useMemo((): TranscriptItem[] => {
    const describeProgress = () => {
      if (solvedIn === null) return `${describeCommandCount(changeCount)} so far`;
      return isAnswerShown ? "Answer shown" : "Solved";
    };
    return [
      {
        key: "brief",
        kind: "brief",
        content: (
          <AppText>
            <RichText text={challenge.brief} />
          </AppText>
        ),
      },
      ...createEntryItems(entries),
      {
        key: "status",
        kind: "status",
        content: (
          <View style={styles.block}>
            <AppText variant="small">{describeProgress()}</AppText>
            {solvedIn === null ? (
              <View accessibilityLiveRegion="polite">
                <AppText variant="strong" style={styles.gold}>
                  Not there yet
                </AppText>
                {differences.map((difference) => (
                  <View key={difference} style={styles.difference}>
                    <AppText style={styles.gold} accessible={false}>
                      •
                    </AppText>
                    <AppText style={styles.differenceText}>
                      <RichText text={difference} />
                    </AppText>
                  </View>
                ))}
              </View>
            ) : (
              <AppText variant="strong" accessibilityLiveRegion="polite" style={styles.solved}>
                {describeResult(challenge, solvedIn, isAnswerShown)}
              </AppText>
            )}
            {hintShownAt !== null && solvedIn === null && (
              <AppText style={styles.hint}>
                <RichText text={challenge.hint} />
              </AppText>
            )}
            <View style={styles.buttons}>
              {solvedIn !== null && <NextChallengeLink challenge={challenge} />}
              {solvedIn === null && hintShownAt === null && (
                <Button title="Give me a hint" onPress={() => setHintShownAt(commandCount)} />
              )}
              {solvedIn === null && (
                <Button
                  title="Show the answer"
                  disabled={isTyping}
                  onPress={() => {
                    startOver("show-answer");
                    typeCommands(challenge.getSolution(challenge.createRepository()));
                  }}
                />
              )}
            </View>
          </View>
        ),
      },
    ];
  }, [
    challenge,
    changeCount,
    commandCount,
    differences,
    entries,
    hintShownAt,
    isAnswerShown,
    isTyping,
    solvedIn,
    startOver,
    typeCommands,
  ]);

  const lastEntry = entries.at(-1);
  const getAnchor = (): TranscriptAnchor => {
    if (solvedIn !== null || hintShownAt === commandCount) {
      return { key: "status", edge: "bottom", revision: commandCount };
    }
    return lastEntry ? getEntryAnchor(lastEntry) : { key: "brief", edge: "top", revision: attempt };
  };
  const anchor = getAnchor();

  useEffect(() => {
    if (solvedIn !== null && !isAnswerShown) saveChallengeResult(challenge.slug, solvedIn);
  }, [solvedIn, isAnswerShown, challenge.slug]);

  return (
    <>
      <Stack.Screen
        options={{
          title: challenge.title,
          headerRight:
            commandCount > 0
              ? () => <HeaderButton title="Start over" onPress={() => startOver("restart")} />
              : undefined,
        }}
      />
      <TerminalScreen
        stage={
          <Stage
            key={attempt}
            repository={repository}
            goal={goal}
            onSelectCommit={(commitId) => {
              insertWord(commitId);
              inputRef.current?.focus();
            }}
          />
        }
        stageShare={0.54}
        items={items}
        anchor={anchor}
        typingAnchor={lastEntry ? anchor : { key: "status", edge: "top" }}
        terminal={terminal}
        input={input}
        inputRef={inputRef}
        onInputChange={changeInput}
        onSubmit={(submittedInput) => {
          stopTyping();
          if (repository.editor || submittedInput.trim() !== "") submit(submittedInput);
          if (!repository.editor) changeInput("");
        }}
      />
    </>
  );
}

function describeResult(challenge: Challenge, solvedIn: number, isAnswerShown: boolean): string {
  const shortestCount = countShortestAnswer(challenge);
  if (isAnswerShown) {
    return `That's the shortest answer we know: ${describeCommandCount(shortestCount)}. Start over to try it yourself.`;
  }
  return solvedIn <= shortestCount
    ? `Solved in ${describeCommandCount(solvedIn)}. We don't know a shorter answer.`
    : `Solved in ${describeCommandCount(solvedIn)}. It can be done in ${shortestCount}.`;
}

function NextChallengeLink({ challenge }: { challenge: Challenge }) {
  const nextChallenge = CHALLENGES[CHALLENGES.indexOf(challenge) + 1];
  return nextChallenge ? (
    <Link
      replace
      asChild
      href={{ pathname: "/challenges/[challenge]", params: { challenge: nextChallenge.slug } }}
    >
      <Button title={`Next: ${nextChallenge.title}`} kind="primary" />
    </Link>
  ) : (
    <Link dismissTo asChild href="/challenges">
      <Button title="Back to all challenges" kind="primary" />
    </Link>
  );
}

const styles = StyleSheet.create({
  block: { gap: SPACE.small },
  gold: { color: COLORS.gold },
  difference: { flexDirection: "row", gap: SPACE.small, marginTop: 4 },
  differenceText: { flex: 1 },
  solved: { color: COLORS.relief },
  hint: {
    marginTop: 4,
    paddingTop: SPACE.medium,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    color: COLORS.inkMuted,
  },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: SPACE.medium, marginTop: 4 },
});
