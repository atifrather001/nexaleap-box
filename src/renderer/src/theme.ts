import { getTheme, themeCssVariables } from '@shared/themes';

/** Apply a shared theme's design tokens to the document root. */
export function applyTheme(themeId: string): void {
  const theme = getTheme(themeId);
  const root = document.documentElement;
  for (const [property, value] of Object.entries(themeCssVariables(theme))) {
    root.style.setProperty(property, value);
  }
  root.dataset.theme = theme.id;
  root.style.colorScheme = theme.dark ? 'dark' : 'light';
}
