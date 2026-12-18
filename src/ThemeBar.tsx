import { THEMES, type ThemeId } from "./lib/themes";

export function ThemeBar({
  theme,
  onThemeChange,
}: {
  theme: ThemeId;
  onThemeChange: (theme: ThemeId) => void;
}) {
  return (
    <div className="theme-bar" role="group" aria-label="UI theme">
      <span className="theme-bar-label">Look</span>
      <div className="theme-bar-options">
        {THEMES.map((item) => (
          <button
            key={item.id}
            type="button"
            className={
              "theme-chip" + (theme === item.id ? " is-active" : "")
            }
            aria-pressed={theme === item.id}
            title={item.blurb}
            onClick={() => onThemeChange(item.id)}
          >
            <i className={"theme-swatch theme-swatch-" + item.id} aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
