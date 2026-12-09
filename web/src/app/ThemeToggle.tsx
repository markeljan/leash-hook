import { Moon, Sun } from 'lucide-react';
import { useState } from 'react';
import { IconButton } from '../ui';

export type Theme = 'light' | 'dark';

const KEY = 'leash-theme';

/** The theme the pre-paint script in index.html already applied (falls back to the OS setting). */
export function currentTheme(): Theme {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  try {
    localStorage.setItem(KEY, theme);
  } catch {
    // Private mode: the choice lasts for this page only.
  }
}

/** Sun / moon switch in the header. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(currentTheme);
  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  return (
    <IconButton
      tone="plain"
      label={`Switch to ${next} mode`}
      onClick={() => {
        applyTheme(next);
        setTheme(next);
      }}
    >
      {theme === 'dark' ? (
        <Sun size={18} strokeWidth={2.2} aria-hidden="true" />
      ) : (
        <Moon size={18} strokeWidth={2.2} aria-hidden="true" />
      )}
    </IconButton>
  );
}
