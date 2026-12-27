import { StyleSheet, View } from "react-native";
import { getFileChanges } from "@/git/file-commands";
import { getChangedPaths } from "@/git/repository";
import type { Repository } from "@/git/types";
import { COLORS, SPACE } from "@/theme";
import { AppText } from "./AppText";

/** Work that isn't in any commit yet, so the timeline itself can't show it. */
export function ChangesTray({ repository }: { repository: Repository }) {
  if (!repository.isInitialized) return null;
  const { stagedPaths, unstagedPaths, conflictedPaths } = getFileChanges(repository);
  const rows = [
    { name: "Edited", paths: [...unstagedPaths, ...conflictedPaths] },
    { name: "Staged", paths: stagedPaths },
    {
      name: "Stashed",
      paths: repository.stashes.flatMap(({ baseCommitId, tree }) =>
        getChangedPaths(repository.commits[baseCommitId].tree, tree),
      ),
    },
  ].filter(({ paths }) => paths.length > 0);
  if (rows.length === 0) return null;

  return (
    <View style={styles.tray}>
      {rows.map(({ name, paths }) => (
        <View key={name} style={styles.row} accessible>
          <AppText variant="small" maxFontSizeMultiplier={1.3} style={styles.name}>
            {name}
          </AppText>
          <AppText variant="mono" numberOfLines={1} maxFontSizeMultiplier={1.3} style={styles.paths}>
            {[...new Set(paths)].join(", ")}
          </AppText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  tray: {
    paddingHorizontal: SPACE.large,
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
  },
  row: { flexDirection: "row", alignItems: "baseline", gap: SPACE.medium },
  name: { fontSize: 14, minWidth: 56 },
  paths: { flex: 1, fontSize: 14 },
});
