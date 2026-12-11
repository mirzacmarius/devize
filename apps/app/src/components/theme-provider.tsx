import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";

export type Theme = "light" | "dark" | "system";

// Where the theme picked on this device is kept: the same key index.html
// reads to set the theme before the first paint.
const STORAGE_KEY = "theme";
const DARK = "(prefers-color-scheme: dark)";

function stored(): Theme {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

const systemTheme = (): "light" | "dark" =>
  matchMedia(DARK).matches ? "dark" : "light";

/** Puts a theme on the page, without the colours fading into it. */
function apply(resolved: "light" | "dark") {
  const root = document.documentElement;
  const still = document.createElement("style");
  still.textContent = "*,*::before,*::after{transition:none!important}";
  document.head.append(still);
  root.classList.remove("light", "dark");
  root.classList.add(resolved);
  root.style.colorScheme = resolved;
  // Styles are worked out once without transitions before they come back.
  getComputedStyle(document.body);
  setTimeout(() => still.remove(), 1);
}

type ThemeState = {
  /** What was picked: light, dark or whatever the system shows. */
  theme: Theme;
  /** What the page shows. */
  resolvedTheme: "light" | "dark";
  setTheme: (theme: Theme) => void;
};

const ThemeContext = createContext<ThemeState>({
  theme: "system",
  resolvedTheme: "light",
  setTheme: () => {},
});

/** The theme picked on this device and the one the page shows. */
export function useTheme() {
  return useContext(ThemeContext);
}

/**
 * Light, dark or the system's, kept on this device and followed in every tab
 * (in place of next-themes, whose inline script the app never ran: index.html
 * sets the theme before the app loads, ADR 0063).
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState(stored);
  const [system, setSystem] = useState(systemTheme);
  const resolvedTheme = theme === "system" ? system : theme;

  useEffect(() => {
    const media = matchMedia(DARK);
    const onChange = () => setSystem(systemTheme());
    media.addEventListener("change", onChange);
    // Picked in another tab.
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        setThemeState(stored());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      media.removeEventListener("change", onChange);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    if (!document.documentElement.classList.contains(resolvedTheme)) {
      apply(resolvedTheme);
    }
  }, [resolvedTheme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState(next);
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }, []);

  const value = useMemo(
    () => ({ theme, resolvedTheme, setTheme }),
    [theme, resolvedTheme, setTheme],
  );
  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}
