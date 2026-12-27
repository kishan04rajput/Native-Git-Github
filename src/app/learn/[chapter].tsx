import { useLocalSearchParams } from "expo-router";
import { LessonPlayer } from "@/components/LessonPlayer";
import { NotFound } from "@/components/NotFound";
import { findChapter } from "@/content/chapters";

export default function ChapterScreen() {
  const { chapter: slug } = useLocalSearchParams<{ chapter: string }>();
  const chapter = findChapter(slug);
  return chapter ? <LessonPlayer key={slug} chapter={chapter} /> : <NotFound />;
}
