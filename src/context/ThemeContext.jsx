import { createContext, useContext, useState, useEffect } from 'react';

const ThemeContext = createContext();

function readThemeCookie() {
  if (typeof document === 'undefined') return 'dark';
  for (const cookie of document.cookie.split(';')) {
    const [name, value] = cookie.trim().split('=');
    if (name === 'app_theme') {
      return decodeURIComponent(value) === 'light' ? 'light' : 'dark';
    }
  }
  return 'dark';
}

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(readThemeCookie);

  // Apply theme on <html> so every page (including public ones) inherits the tokens
  useEffect(() => {
    const html = document.documentElement;
    html.classList.remove('light', 'dark');
    html.classList.add(theme);
  }, [theme]);

  const saveTheme = (newTheme) => {
    const next = newTheme === 'light' ? 'light' : 'dark';
    const date = new Date();
    date.setTime(date.getTime() + 365 * 24 * 60 * 60 * 1000);
    document.cookie = `app_theme=${encodeURIComponent(next)}; expires=${date.toUTCString()}; path=/; SameSite=Lax`;
    setTheme(next);
  };

  return (
    <ThemeContext.Provider value={{ theme, saveTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}
