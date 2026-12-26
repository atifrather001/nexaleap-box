import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME_ID, THEMES, getTheme, inkFor, relativeLuminance, themeCssVariables } from '@shared/themes';

describe('colour themes', () => {
  it('includes the requested terracotta, pink, blue, olive and sea-green families', () => {
    const ids = THEMES.map((theme) => theme.id);
    expect(ids).toEqual(
      expect.arrayContaining(['terracotta', 'rose-quartz', 'midnight-sapphire', 'olive-grove', 'sea-glass'])
    );
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(10);
  });

  it('includes dark and light palettes and falls back to the default', () => {
    expect(THEMES.some((theme) => theme.dark)).toBe(true);
    expect(THEMES.some((theme) => !theme.dark)).toBe(true);
    expect(getTheme('does-not-exist').id).toBe(DEFAULT_THEME_ID);
    expect(getTheme('terracotta').name).toBe('Terracotta Clay');
  });

  it('exposes CSS variables with readable generated inks', () => {
    for (const theme of THEMES) {
      const variables = themeCssVariables(theme);
      expect(variables['--bg']).toBe(theme.tokens.bg);
      expect(variables['--accent']).toBe(theme.tokens.accent);
      expect(variables['--on-primary']).toMatch(/^#(ffffff|06121f)$/);
      expect(variables['--on-accent']).toMatch(/^#(ffffff|06121f)$/);
      expect(relativeLuminance(theme.tokens.bg)).toBeGreaterThanOrEqual(0);
      expect(relativeLuminance(theme.tokens.bg)).toBeLessThanOrEqual(1);
    }
    expect(inkFor('#000000')).toBe('#ffffff');
    expect(inkFor('#ffffff')).toBe('#06121f');
  });
});
