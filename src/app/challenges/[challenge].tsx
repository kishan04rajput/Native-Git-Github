import { useLocalSearchParams } from "expo-router";
import { ChallengePlayer } from "@/components/ChallengePlayer";
import { NotFound } from "@/components/NotFound";
import { findChallenge } from "@/content/challenges";

export default function ChallengeScreen() {
  const { challenge: slug } = useLocalSearchParams<{ challenge: string }>();
  const challenge = findChallenge(slug);
  return challenge ? <ChallengePlayer key={slug} challenge={challenge} /> : <NotFound />;
}
