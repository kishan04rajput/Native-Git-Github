import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useEffect, useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { AppText } from "@/components/AppText";
import {
  CHAPTER_MAP_ROWS,
  ChapterRow,
  JointRow,
  type ChapterMapRow,
} from "@/components/ChapterMap";
import { Hero } from "@/components/Hero";
import { KeyboardArea } from "@/components/KeyboardArea";
import { useCompletedChapters } from "@/progress/completed-chapters";
import { COLORS, SPACE } from "@/theme";

export default function ChaptersScreen() {
  const completedSlugs = useCompletedChapters();
  const [isHeroPassed, setIsHeroPassed] = useState(false);
  const [isPromptFocused, setIsPromptFocused] = useState(false);
  const [promptBottom, setPromptBottom] = useState(0);
  const [listHeight, setListHeight] = useState(0);
  const listRef = useRef<FlashListRef<ChapterMapRow>>(null);

  // The list gets shorter when the keyboard opens. The timeline and the prompt stay in view.
  useEffect(() => {
    if (!isPromptFocused) return;
    listRef.current?.scrollToOffset({
      offset: Math.max(promptBottom - listHeight, 0),
      animated: true,
    });
  }, [isPromptFocused, listHeight, promptBottom]);

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.screen}>
      <KeyboardArea>
        <View
          style={styles.list}
          onLayout={({ nativeEvent }) => setListHeight(nativeEvent.layout.height)}
        >
          <FlashList
            ref={listRef}
            data={CHAPTER_MAP_ROWS}
            keyExtractor={({ key }) => key}
            getItemType={({ kind }) => kind}
            extraData={completedSlugs}
            keyboardShouldPersistTaps="handled"
            onScroll={({ nativeEvent }) => setIsHeroPassed(nativeEvent.contentOffset.y > promptBottom)}
            renderItem={({ item }) =>
              item.kind === "chapter" ? (
                <ChapterRow
                  chapter={item.chapter}
                  isCompleted={completedSlugs.includes(item.chapter.slug)}
                />
              ) : (
                <JointRow kind={item.kind} />
              )
            }
            ListHeaderComponent={
              <>
                <Hero
                  isPaused={isHeroPassed}
                  onFocusChange={setIsPromptFocused}
                  onPromptLayout={setPromptBottom}
                />
                <View style={styles.intro}>
                  <AppText variant="headline" accessibilityRole="header" style={styles.heading}>
                    Fifteen chapters, one evening
                  </AppText>
                  <AppText style={styles.muted}>
                    Someone knocks at the door, and what happens next is up to you. Each chapter
                    takes a few minutes and starts from its own timeline, so you can jump in
                    anywhere.
                  </AppText>
                </View>
              </>
            }
            ListFooterComponent={
              <AppText variant="small" style={styles.footer}>
                gitTimeline simulates Git on your phone to teach how it thinks. It covers the
                everyday commands, not every option. For the full story, read the{" "}
                <AppText
                  variant="small"
                  accessibilityRole="link"
                  onPress={() => Linking.openURL("https://git-scm.com/docs")}
                  style={styles.link}
                >
                  official Git reference
                </AppText>
                .
              </AppText>
            }
          />
        </View>
      </KeyboardArea>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.field },
  list: { flex: 1 },
  intro: { paddingHorizontal: SPACE.large, paddingTop: 40, paddingBottom: 16, gap: SPACE.medium },
  heading: { fontSize: 30, lineHeight: 34 },
  muted: { color: COLORS.inkMuted },
  footer: { paddingHorizontal: SPACE.large, paddingVertical: 40 },
  link: { color: COLORS.ink, textDecorationLine: "underline" },
});
