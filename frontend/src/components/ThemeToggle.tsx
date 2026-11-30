import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

export default function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>('light');
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const stored = localStorage.getItem('hb-theme') as Theme | null;
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    const current: Theme = stored ?? (prefersDark ? 'dark' : 'light');
    setTheme(current);
  }, []);

  const apply = (next: Theme) => {
    setTheme(next);
    localStorage.setItem('hb-theme', next);
    if (next === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  };

  if (!mounted) {
    return (
      <div className="h-9 w-[5.5rem] rounded-full bg-surface-muted" aria-hidden="true" />
    );
  }

  return (
    <div
      role="group"
      aria-label="Theme"
      className="inline-flex items-center rounded-full border border-border bg-surface-muted p-0.5 text-xs font-semibold"
    >
      <button
        type="button"
        onClick={() => apply('light')}
        aria-pressed={theme === 'light'}
        className={`h-7 px-2.5 rounded-full transition-colors ${
          theme === 'light' ? 'bg-surface text-foreground shadow-sm' : 'text-muted hover:text-foreground'
        }`}
      >
        Light
      </button>
      <button
        type="button"
        onClick={() => apply('dark')}
        aria-pressed={theme === 'dark'}
        className={`h-7 px-2.5 rounded-full transition-colors ${
          theme === 'dark' ? 'bg-surface text-foreground shadow-sm' : 'text-muted hover:text-foreground'
        }`}
      >
        Dark
      </button>
    </div>
  );
}
