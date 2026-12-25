export type ThemeId =
  | "midnight-teal"
  | "arctic-blue"
  | "royal-amethyst"
  | "solar-amber"
  | "pearl-light";

export type ThemeMeta = {
  id: ThemeId;
  name: string;
  bg: string;
  surface: string;
  primary: string;
  accent: string;
  text: string;
  light: boolean;
};

export const THEMES: ThemeMeta[] = [
  {
    id: "midnight-teal",
    name: "Midnight Teal",
    bg: "#080F1C",
    surface: "#132436",
    primary: "#2DD4BF",
    accent: "#F59E0B",
    text: "#E9F5FF",
    light: false,
  },
  {
    id: "arctic-blue",
    name: "Arctic Blue",
    bg: "#091221",
    surface: "#152941",
    primary: "#38BDF8",
    accent: "#818CF8",
    text: "#E9F5FF",
    light: false,
  },
  {
    id: "royal-amethyst",
    name: "Royal Amethyst",
    bg: "#100D20",
    surface: "#251D39",
    primary: "#A78BFA",
    accent: "#F472B6",
    text: "#F4EEFF",
    light: false,
  },
  {
    id: "solar-amber",
    name: "Solar Amber",
    bg: "#18130E",
    surface: "#2C2318",
    primary: "#FBBF24",
    accent: "#FB923C",
    text: "#FFF4DF",
    light: false,
  },
  {
    id: "pearl-light",
    name: "Pearl Light",
    bg: "#F1F5F9",
    surface: "#FFFFFF",
    primary: "#0F766E",
    accent: "#2563EB",
    text: "#142235",
    light: true,
  },
];

export const THEME_IDS = new Set<string>(THEMES.map((t) => t.id));

export function normalizeTheme(value: string | null | undefined): ThemeId {
  if (value === "light") return "pearl-light";
  if (value && THEME_IDS.has(value)) return value as ThemeId;
  return "midnight-teal";
}

export function applyTheme(id: ThemeId) {
  document.documentElement.setAttribute("data-theme", id);
  const meta = THEMES.find((t) => t.id === id) ?? THEMES[0]!;
  const tag = document.querySelector('meta[name="theme-color"]');
  if (tag) tag.setAttribute("content", meta.bg);
  try {
    localStorage.setItem("krik_theme", id);
    localStorage.setItem("theme", id);
  } catch {
    /* Storage unavailable */
  }
}

export function readStoredTheme(): ThemeId {
  try {
    return normalizeTheme(
      localStorage.getItem("krik_theme") ?? localStorage.getItem("theme"),
    );
  } catch {
    return "midnight-teal";
  }
}
