import { FlashList } from "@shopify/flash-list";
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "@/components/AppText";
import { CHALLENGES } from "@/content/challenges";
import { useBestResults } from "@/progress/solved-challenges";
import { countShortestAnswer, describeCommandCount } from "@/session/challenge-session";
import { COLORS, SPACE } from "@/theme";

const ROWS = CHALLENGES.map((challenge) => ({
  ...challenge,
  shortestCount: countShortestAnswer(challenge),
}));

function describeBest(bestCount: number | undefined, shortestCount: number): string {
  if (bestCount === undefined) return `Can be done in ${describeCommandCount(shortestCount)}`;
  return bestCount <= shortestCount
    ? `Solved in ${describeCommandCount(bestCount)}, the fewest we know`
    : `Solved in ${describeCommandCount(bestCount)}, can be done in ${shortestCount}`;
}

export default function ChallengesScreen() {
  const bestResults = useBestResults();
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <FlashList
        data={ROWS}
        keyExtractor={({ slug }) => slug}
        extraData={bestResults}
        renderItem={({ item: { slug, title, summary, shortestCount } }) => {
          const bestCount = bestResults.get(slug);
          return (
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.push({ pathname: "/challenges/[challenge]", params: { challenge: slug } })
              }
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <AppText variant="title">{title}</AppText>
              <AppText style={styles.muted}>{summary}</AppText>
              <AppText variant="small" style={bestCount !== undefined && styles.solved}>
                {describeBest(bestCount, shortestCount)}
              </AppText>
            </Pressable>
          );
        }}
        ListHeaderComponent={
          <View style={styles.intro}>
            <AppText variant="headline" accessibilityRole="header">
              Challenges
            </AppText>
            <AppText style={styles.muted}>
              You get two timelines: yours and the goal. Use any commands you like to make them
              match, in as few as you can. They get harder from top to bottom.
            </AppText>
          </View>
        }
        contentContainerStyle={styles.content}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.field },
  content: { paddingBottom: SPACE.large },
  intro: { padding: SPACE.large, gap: SPACE.medium },
  muted: { color: COLORS.inkMuted },
  row: {
    marginHorizontal: SPACE.large,
    paddingVertical: 18,
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  pressed: { opacity: 0.6 },
  solved: { color: COLORS.relief },
});
