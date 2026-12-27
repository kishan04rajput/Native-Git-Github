export const COLORS = {
  field: "#0a3a32",
  fieldDeep: "#04201b",
  fieldRaised: "#135046",
  line: "#2c7264",
  ink: "#eef5e9",
  inkMuted: "#a9cabd",
  gold: "#f7bd48",
  alarm: "#ffa28e",
  relief: "#b7ec98",
} as const;

export const FONTS = {
  text: "AtkinsonHyperlegibleNext_400Regular",
  textStrong: "AtkinsonHyperlegibleNext_600SemiBold",
  mono: "AtkinsonHyperlegibleMono_400Regular",
  monoStrong: "AtkinsonHyperlegibleMono_600SemiBold",
  display: "Anybody",
} as const;

export const SPACE = { small: 8, medium: 12, large: 20 } as const;

export const RADIUS = 6;

/** The smallest size that a finger hits reliably. */
export const TOUCH_SIZE = 44;
