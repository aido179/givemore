export const THEMES = [
  {
    id: "atlantic",
    label: "Atlantic",
    blurb: "Irish coastal green",
  },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];

const STORAGE_KEY = "givemore-ui-theme";

export function isThemeId(value: string): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

export function readStoredTheme(): ThemeId {
  return "atlantic";
}

export function applyTheme(theme: ThemeId = "atlantic") {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(STORAGE_KEY, theme);
  } catch {
    /* private mode */
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", "#1a5c52");
}
