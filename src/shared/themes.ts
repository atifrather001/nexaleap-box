import type { ThemeSwatch } from './types';

export interface ThemeTokens {
  bg: string;
  panel: string;
  raised: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accent2: string;
  primary: string;
  primaryEnd: string;
  desk: string;
  ruler: string;
  margin: string;
  danger: string;
  success: string;
  warning: string;
}

export interface ThemeDefinition {
  id: string;
  name: string;
  dark: boolean;
  description: string;
  tokens: ThemeTokens;
}

/**
 * Eleven coordinated palettes. The first five cover the requested terracotta,
 * pink, blue, olive and sea-green families; the rest round out the collection.
 */
export const THEMES: readonly ThemeDefinition[] = [
  {
    id: 'terracotta',
    name: 'Terracotta Clay',
    dark: true,
    description: 'Sun-baked clay, warm plaster and soft firelight.',
    tokens: {
      bg: '#211613',
      panel: '#2f1e19',
      raised: '#402a22',
      border: '#5f4034',
      text: '#fff0e7',
      muted: '#d0b4a5',
      accent: '#f18f6b',
      accent2: '#d96c4f',
      primary: '#a4472c',
      primaryEnd: '#873722',
      desk: '#38241f',
      ruler: '#291a16',
      margin: '#5a3a2f',
      danger: '#ff9a8a',
      success: '#a8d987',
      warning: '#ffd07a'
    }
  },
  {
    id: 'rose-quartz',
    name: 'Rose Quartz',
    dark: true,
    description: 'A soft modern pink with plum shadows and warm light.',
    tokens: {
      bg: '#26131e',
      panel: '#351f2a',
      raised: '#482c38',
      border: '#6c4854',
      text: '#fff1f4',
      muted: '#d6b1be',
      accent: '#ff9eab',
      accent2: '#f472b6',
      primary: '#a23951',
      primaryEnd: '#873a64',
      desk: '#402830',
      ruler: '#321e28',
      margin: '#633e4c',
      danger: '#ff9aa9',
      success: '#8fd9b6',
      warning: '#ffd08a'
    }
  },
  {
    id: 'midnight-sapphire',
    name: 'Midnight Sapphire',
    dark: true,
    description: 'Deep ocean blue, the signature NexaSecure workspace.',
    tokens: {
      bg: '#101827',
      panel: '#192537',
      raised: '#22334a',
      border: '#34465c',
      text: '#ecf3fa',
      muted: '#9fb0c8',
      accent: '#79baff',
      accent2: '#5b9df3',
      primary: '#275cb9',
      primaryEnd: '#266a9b',
      desk: '#202b3d',
      ruler: '#182437',
      margin: '#30445d',
      danger: '#ff7b72',
      success: '#5cd68d',
      warning: '#ffc857'
    }
  },
  {
    id: 'olive-grove',
    name: 'Olive Grove',
    dark: true,
    description: 'Quiet olive greens, moss and afternoon shade.',
    tokens: {
      bg: '#141a11',
      panel: '#1e2618',
      raised: '#2a3521',
      border: '#43513a',
      text: '#f4f7ec',
      muted: '#b6c2a5',
      accent: '#c0d48a',
      accent2: '#a3b18a',
      primary: '#566b3a',
      primaryEnd: '#4a5d36',
      desk: '#252e1d',
      ruler: '#1a2115',
      margin: '#3e4c35',
      danger: '#ff9484',
      success: '#a5d68f',
      warning: '#e8c46a'
    }
  },
  {
    id: 'sea-glass',
    name: 'Sea Glass',
    dark: true,
    description: 'Cool sea green and teal with a glassy evening glow.',
    tokens: {
      bg: '#071d20',
      panel: '#102d30',
      raised: '#1a3a3b',
      border: '#315653',
      text: '#e6faf3',
      muted: '#a0c8bd',
      accent: '#74e6b7',
      accent2: '#2dd4bf',
      primary: '#147552',
      primaryEnd: '#116778',
      desk: '#173537',
      ruler: '#10282a',
      margin: '#2b5150',
      danger: '#ff8f8f',
      success: '#74e6b7',
      warning: '#ffd166'
    }
  },
  {
    id: 'royal-amethyst',
    name: 'Royal Amethyst',
    dark: true,
    description: 'Velvet violet with orchid highlights.',
    tokens: {
      bg: '#1b142e',
      panel: '#28213e',
      raised: '#382d50',
      border: '#534469',
      text: '#f6efff',
      muted: '#c5b3db',
      accent: '#d6a7ff',
      accent2: '#a78bfa',
      primary: '#7751b8',
      primaryEnd: '#5e4199',
      desk: '#302841',
      ruler: '#262038',
      margin: '#48395d',
      danger: '#ff8fa3',
      success: '#85dbb0',
      warning: '#ffd166'
    }
  },
  {
    id: 'solar-bronze',
    name: 'Solar Bronze',
    dark: true,
    description: 'Golden bronze and honeyed amber on espresso brown.',
    tokens: {
      bg: '#231b19',
      panel: '#302420',
      raised: '#44332a',
      border: '#654a39',
      text: '#fff2e2',
      muted: '#ceb8a2',
      accent: '#ffc685',
      accent2: '#f59e0b',
      primary: '#9b5425',
      primaryEnd: '#815033',
      desk: '#3c2e28',
      ruler: '#2d231f',
      margin: '#5c4435',
      danger: '#ff9a8a',
      success: '#b4d98d',
      warning: '#ffd98a'
    }
  },
  {
    id: 'graphite-noir',
    name: 'Graphite Noir',
    dark: true,
    description: 'Editorial graphite with a pale ice-blue accent.',
    tokens: {
      bg: '#141619',
      panel: '#202328',
      raised: '#2c3037',
      border: '#444b54',
      text: '#eef1f4',
      muted: '#b7c0c9',
      accent: '#b7d9ef',
      accent2: '#7fb5d6',
      primary: '#41687e',
      primaryEnd: '#315d73',
      desk: '#292d33',
      ruler: '#20242a',
      margin: '#424b56',
      danger: '#ff8a88',
      success: '#83d6ab',
      warning: '#f4c96b'
    }
  },
  {
    id: 'crimson-velvet',
    name: 'Crimson Velvet',
    dark: true,
    description: 'Rich red velvet, dark wine and porcelain text.',
    tokens: {
      bg: '#26131e',
      panel: '#351f2a',
      raised: '#482c38',
      border: '#6c4854',
      text: '#fff1f4',
      muted: '#d6b1be',
      accent: '#ff9eab',
      accent2: '#f43f5e',
      primary: '#a23951',
      primaryEnd: '#873a64',
      desk: '#402830',
      ruler: '#321e28',
      margin: '#633e4c',
      danger: '#ff9aa9',
      success: '#8fd9b6',
      warning: '#ffd08a'
    }
  },
  {
    id: 'polar-pearl',
    name: 'Polar Pearl',
    dark: false,
    description: 'A bright, airy blue-white workspace for daytime.',
    tokens: {
      bg: '#eef2f8',
      panel: '#ffffff',
      raised: '#e5ecf6',
      border: '#c8d3e2',
      text: '#24334a',
      muted: '#52627a',
      accent: '#235eac',
      accent2: '#0ea5e9',
      primary: '#2b61b4',
      primaryEnd: '#236b9e',
      desk: '#dbe2ed',
      ruler: '#e8edf5',
      margin: '#c4d2e5',
      danger: '#c62839',
      success: '#137a4d',
      warning: '#9a5b00'
    }
  },
  {
    id: 'sage-ivory',
    name: 'Sage & Ivory',
    dark: false,
    description: 'Calm ivory paper with muted sage-green details.',
    tokens: {
      bg: '#f2efe7',
      panel: '#fffdf5',
      raised: '#e9ede1',
      border: '#c5cebd',
      text: '#23362e',
      muted: '#50695d',
      accent: '#24674e',
      accent2: '#4f8c6d',
      primary: '#30684c',
      primaryEnd: '#2e665b',
      desk: '#d8dfd0',
      ruler: '#e9ede1',
      margin: '#bfd2bc',
      danger: '#b4232f',
      success: '#276b46',
      warning: '#8a5c00'
    }
  }
] as const;

export const DEFAULT_THEME_ID = 'midnight-sapphire';

const THEME_MAP = new Map(THEMES.map((theme) => [theme.id, theme]));

export function getTheme(id: string | null | undefined): ThemeDefinition {
  return THEME_MAP.get(id ?? '') ?? THEME_MAP.get(DEFAULT_THEME_ID)!;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16)
  ];
}

function channelLuminance(value: number): number {
  const channel = value / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

/** Pick readable ink for a filled button in the given background color. */
export function inkFor(hex: string): '#ffffff' | '#06121f' {
  return relativeLuminance(hex) > 0.42 ? '#06121f' : '#ffffff';
}

export function themeSwatch(theme: ThemeDefinition): ThemeSwatch {
  return [theme.tokens.bg, theme.tokens.panel, theme.tokens.accent];
}

export function themeCssVariables(theme: ThemeDefinition): Record<string, string> {
  const { tokens } = theme;
  return {
    '--bg': tokens.bg,
    '--panel': tokens.panel,
    '--raised': tokens.raised,
    '--border': tokens.border,
    '--text': tokens.text,
    '--muted': tokens.muted,
    '--accent': tokens.accent,
    '--accent-2': tokens.accent2,
    '--primary': tokens.primary,
    '--primary-end': tokens.primaryEnd,
    '--desk': tokens.desk,
    '--ruler': tokens.ruler,
    '--margin': tokens.margin,
    '--danger': tokens.danger,
    '--success': tokens.success,
    '--warning': tokens.warning,
    '--on-accent': inkFor(tokens.accent),
    '--on-primary': inkFor(tokens.primary)
  };
}
