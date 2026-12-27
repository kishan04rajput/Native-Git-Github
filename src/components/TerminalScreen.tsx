import { FlashList, type FlashListRef } from "@shopify/flash-list";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import {
  AccessibilityInfo,
  Keyboard,
  StyleSheet,
  useWindowDimensions,
  View,
  type TextInputInstance,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { OutputLine } from "@/git/types";
import { useCaret } from "@/hooks/useCaret";
import { useKeyboardVisible } from "@/hooks/useKeyboardVisible";
import type { CommandPreview } from "@/session/command-preview";
import type { TerminalEntry, TerminalSession } from "@/session/terminal-session";
import { COLORS, SPACE } from "@/theme";
import { AppText } from "./AppText";
import { KeyboardArea } from "./KeyboardArea";
import { PreviewNote } from "./PreviewNote";
import { Prompt } from "./Prompt";
import { EditorBar, TextEditor } from "./TextEditor";

export type TranscriptItem = {
  key: string;
  /** Items of one kind look alike, so the list can reuse their views. */
  kind: string;
  content: ReactNode;
};

/** Items that always stay at the end: the state of a challenge, and the sandbox's teammate button. */
const FOOTER_KINDS = ["status", "teammate"];

/** The item to bring into view, whenever this changes. */
export type TranscriptAnchor = { key: string; edge: "top" | "bottom"; revision?: number };

type TerminalScreenProps = {
  stage: ReactNode;
  /** How much of the height the stage gets, from 0 to 1. */
  stageShare: number;
  items: TranscriptItem[];
  anchor: TranscriptAnchor;
  /** Where to look when the keyboard opens. */
  typingAnchor?: TranscriptAnchor;
  terminal: TerminalSession;
  input: string;
  inputRef: RefObject<TextInputInstance | null>;
  onInputChange: (input: string) => void;
  onSubmit: (input: string) => void;
  preview?: CommandPreview | null;
  /** Something to know before typing. */
  notice?: string;
};

/** The timeline above, the conversation with Git below it, and the prompt at the bottom. */
export function TerminalScreen({
  stage,
  stageShare,
  items,
  anchor,
  typingAnchor = anchor,
  terminal,
  input,
  inputRef,
  onInputChange,
  onSubmit,
  preview,
  notice,
}: TerminalScreenProps) {
  const { width, height } = useWindowDimensions();
  const isWide = width > height && width >= 640;
  const isKeyboardVisible = useKeyboardVisible();
  const listRef = useRef<FlashListRef<TranscriptItem>>(null);
  const { repository, entries } = terminal;
  const { editor } = repository;
  const caret = useCaret(input, onInputChange, inputRef);

  const shownItems = [...items];
  if (editor) {
    // At the end, but above a footer, which would push it out of view.
    const hasFooter = FOOTER_KINDS.includes(items.at(-1)?.kind ?? "");
    shownItems.splice(hasFooter ? -1 : items.length, 0, {
      key: "editor",
      kind: "editor",
      content: (
        <TextEditor
          editor={editor}
          text={input}
          inputRef={inputRef}
          caretProps={caret.caretProps}
        />
      ),
    });
  }

  const latestRef = useRef({ shownItems, typingAnchor });
  /** Set for a moment after the anchor changes, to scroll again when the list grows. */
  const pendingScrollRef = useRef<{
    scroll: () => void;
    timer: ReturnType<typeof setTimeout>;
  } | null>(null);
  const scrollTo = ({ key, edge }: TranscriptAnchor) => {
    const index = latestRef.current.shownItems.findIndex((item) => item.key === key);
    if (index === -1) return;
    listRef.current?.scrollToIndex({
      index,
      viewPosition: edge === "top" ? 0 : 1,
      viewOffset: edge === "top" ? -SPACE.medium : 0,
      animated: true,
    });
  };

  useEffect(() => {
    latestRef.current = { shownItems, typingAnchor };
  });

  useEffect(() => {
    const scroll = () => {
      clearTimeout(pendingScrollRef.current?.timer);
      const timer = setTimeout(() => scrollTo({ key: anchor.key, edge: anchor.edge }), 60);
      pendingScrollRef.current = { scroll, timer };
    };
    scroll();
    // By then the new item has its height, also on slow phones.
    const settled = setTimeout(() => {
      pendingScrollRef.current = null;
    }, 1000);
    return () => {
      clearTimeout(pendingScrollRef.current?.timer);
      clearTimeout(settled);
    };
  }, [anchor.key, anchor.edge, anchor.revision]);

  useEffect(() => {
    const subscription = Keyboard.addListener("keyboardDidShow", () => {
      const { shownItems: currentItems, typingAnchor: currentAnchor } = latestRef.current;
      const isEditing = currentItems.some(({ key }) => key === "editor");
      setTimeout(() => scrollTo(isEditing ? { key: "editor", edge: "top" } : currentAnchor), 60);
    });
    return () => subscription.remove();
  }, []);

  const announcedEntriesRef = useRef(entries);
  useEffect(() => {
    if (announcedEntriesRef.current === entries) return;
    announcedEntriesRef.current = entries;
    const output = entries.at(-1)?.output.map(({ text }) => text).join("\n");
    if (output) AccessibilityInfo.announceForAccessibility(output);
  }, [entries]);

  return (
    <KeyboardArea>
      <SafeAreaView
        edges={isKeyboardVisible ? ["left", "right"] : ["left", "right", "bottom"]}
        style={[styles.screen, isWide && styles.screenWide]}
      >
        <View style={[styles.stage, { flex: isWide ? 1 : stageShare }]}>{stage}</View>
        <View style={[styles.lower, { flex: isWide ? 1 : 1 - stageShare }]}>
          <View style={styles.list}>
            <FlashList
              ref={listRef}
              data={shownItems}
              keyExtractor={({ key }) => key}
              getItemType={({ kind }) => kind}
              renderItem={({ item }) => <View style={styles.item}>{item.content}</View>}
              keyboardShouldPersistTaps="handled"
              onContentSizeChange={() => pendingScrollRef.current?.scroll()}
              contentContainerStyle={styles.listContent}
            />
          </View>
          {notice && (
            <AppText variant="small" accessibilityLiveRegion="polite" style={styles.notice}>
              {notice}
            </AppText>
          )}
          {preview && (
            <PreviewNote
              condition={editor ? "If you save this:" : "If you press Run:"}
              preview={preview}
            />
          )}
          {editor ? (
            <EditorBar editor={editor} text={input} caret={caret} onSave={onSubmit} />
          ) : (
            <Prompt
              repository={repository}
              entries={entries}
              input={input}
              inputRef={inputRef}
              onInputChange={onInputChange}
              onSubmit={onSubmit}
            />
          )}
        </View>
      </SafeAreaView>
    </KeyboardArea>
  );
}

const TONE_COLORS: Record<OutputLine["tone"], string> = {
  plain: COLORS.inkMuted,
  success: COLORS.relief,
  error: COLORS.alarm,
  hint: COLORS.ink,
};

export function createEntryItems(entries: TerminalEntry[]): TranscriptItem[] {
  return entries.map((entry) => ({
    key: `entry-${entry.id}`,
    kind: "entry",
    content: <Entry entry={entry} />,
  }));
}

/** Brings the newest command into view, also when saving a file adds to its output. */
export function getEntryAnchor(entry: TerminalEntry): TranscriptAnchor {
  return { key: `entry-${entry.id}`, edge: "top", revision: entry.output.length };
}

function Entry({ entry: { branch, command, output } }: { entry: TerminalEntry }) {
  return (
    <View>
      <AppText variant="mono" selectable>
        {branch !== "" && <AppText variant="mono" style={styles.branch}>{`${branch} `}</AppText>}
        <AppText variant="mono" style={styles.sign}>
          ${" "}
        </AppText>
        {command}
      </AppText>
      {output.map(({ text, tone }, position) => (
        <AppText
          key={position}
          variant={tone === "hint" ? "small" : "mono"}
          selectable
          style={{ color: TONE_COLORS[tone] }}
        >
          {text}
        </AppText>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.fieldDeep },
  screenWide: { flexDirection: "row", backgroundColor: COLORS.field },
  stage: { backgroundColor: COLORS.field },
  lower: { backgroundColor: COLORS.fieldDeep },
  list: { flex: 1 },
  listContent: { paddingTop: SPACE.medium, paddingBottom: SPACE.small },
  item: { paddingHorizontal: SPACE.large, paddingBottom: SPACE.medium },
  notice: {
    paddingHorizontal: SPACE.large,
    paddingVertical: SPACE.small,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    color: COLORS.gold,
  },
  branch: { color: COLORS.inkMuted },
  sign: { color: COLORS.gold },
});
