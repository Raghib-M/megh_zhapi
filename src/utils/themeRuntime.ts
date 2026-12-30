export interface PaletteTokens {
  bg: string;
  surface: string;
  primary: string;
  secondary: string;
  accent: string;
  text: string;
  isDark: boolean;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function readCurrentPaletteTokens(): PaletteTokens {
  if (typeof document === 'undefined') {
    return {
      bg: '#0B1026',
      surface: '#10233A',
      primary: '#8C9EFF',
      secondary: '#5FC9BC',
      accent: '#C9A45C',
      text: '#F6F1E7',
      isDark: true,
    };
  }
  const styles = getComputedStyle(document.documentElement);
  const pick = (name: string, fallback: string) =>
    styles.getPropertyValue(name).trim() || fallback;
  const isDark = document.documentElement.classList.contains('dark');
  return {
    bg: pick('--mj-bg', isDark ? '#0B1026' : '#F6F1E7'),
    surface: pick('--mj-surface', isDark ? '#10233A' : '#FFFEF9'),
    primary: pick('--mj-primary', isDark ? '#8C9EFF' : '#4F65D8'),
    secondary: pick('--mj-secondary', isDark ? '#5FC9BC' : '#1F9B8B'),
    accent: pick('--mj-accent', isDark ? '#C9A45C' : '#9B752E'),
    text: pick('--mj-text', isDark ? '#F6F1E7' : '#141B2D'),
    isDark,
  };
}
