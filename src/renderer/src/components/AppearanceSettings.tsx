import { useState, type CSSProperties } from 'react';
import { Check, LoaderCircle, Palette } from 'lucide-react';
import { THEMES, getTheme, type ThemeDefinition } from '@shared/themes';

function previewStyle(theme: ThemeDefinition): CSSProperties {
  return {
    '--preview-bg': theme.tokens.bg,
    '--preview-panel': theme.tokens.panel,
    '--preview-raised': theme.tokens.raised,
    '--preview-border': theme.tokens.border,
    '--preview-text': theme.tokens.text,
    '--preview-muted': theme.tokens.muted,
    '--preview-accent': theme.tokens.accent,
    '--preview-accent-2': theme.tokens.accent2,
    '--preview-primary': theme.tokens.primary
  } as CSSProperties;
}

export interface AppearanceSettingsProps {
  currentThemeId: string;
  onThemeChange: (themeId: string) => Promise<boolean>;
}

export function AppearanceSettings({ currentThemeId, onThemeChange }: AppearanceSettingsProps): React.JSX.Element {
  const [savingThemeId, setSavingThemeId] = useState<string | null>(null);
  const current = getTheme(currentThemeId);
  const darkThemes = THEMES.filter((theme) => theme.dark);
  const lightThemes = THEMES.filter((theme) => !theme.dark);

  const choose = async (themeId: string): Promise<void> => {
    if (savingThemeId || themeId === currentThemeId) return;
    setSavingThemeId(themeId);
    try {
      await onThemeChange(themeId);
    } finally {
      setSavingThemeId(null);
    }
  };

  const renderTheme = (theme: ThemeDefinition): React.JSX.Element => {
    const active = theme.id === currentThemeId;
    return (
      <button
        key={theme.id}
        type="button"
        className={`theme-card ${active ? 'is-active' : ''}`}
        aria-pressed={active}
        onClick={() => void choose(theme.id)}
        disabled={savingThemeId !== null}
      >
        <div className="theme-preview" style={previewStyle(theme)} aria-hidden="true">
          <div className="theme-preview-side">
            <span className="theme-preview-brand" />
            <span className="theme-preview-nav is-active" />
            <span className="theme-preview-nav" />
            <span className="theme-preview-nav" />
          </div>
          <div className="theme-preview-main">
            <div className="theme-preview-top">
              <span />
              <span />
            </div>
            <div className="theme-preview-heading" />
            <div className="theme-preview-line" />
            <div className="theme-preview-line short" />
            <div className="theme-preview-cards">
              <div className="theme-preview-card">
                <span className="theme-preview-card-dot" />
                <span className="theme-preview-card-line" />
              </div>
              <div className="theme-preview-card">
                <span className="theme-preview-card-dot" />
                <span className="theme-preview-card-line" />
              </div>
            </div>
          </div>
          <span className="theme-preview-mode">{theme.dark ? 'Dark' : 'Light'}</span>
        </div>
        <div className="theme-card-copy">
          <div>
            <strong>{theme.name}</strong>
            <p>{theme.description}</p>
          </div>
          <span className={`theme-check ${active ? 'is-active' : ''}`}>
            {savingThemeId === theme.id ? <LoaderCircle size={15} className="spin" /> : active ? <Check size={15} /> : null}
          </span>
        </div>
      </button>
    );
  };

  return (
    <div className="settings-tab-content">
      <section className="panel">
        <div className="panel-heading">
          <span className="panel-icon">
            <Palette size={19} />
          </span>
          <div>
            <h2>Colour themes</h2>
            <p>Pick a mood. The whole workspace updates instantly and follows you in backups.</p>
          </div>
        </div>

        <div className="current-theme-banner" style={previewStyle(current)}>
          <div className="current-theme-swatch" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <div className="current-theme-copy">
            <span className="current-theme-label">Current theme</span>
            <strong>{current.name}</strong>
            <p>{current.description}</p>
          </div>
          <div className="current-theme-mode">
            <Palette size={15} />
            {current.dark ? 'Dark' : 'Light'}
          </div>
        </div>

        <div className="theme-group">
          <div className="theme-group-heading">
            <h3>Dark palettes</h3>
            <span>{darkThemes.length} themes</span>
          </div>
          <div className="theme-grid">{darkThemes.map(renderTheme)}</div>
        </div>

        <div className="theme-group">
          <div className="theme-group-heading">
            <h3>Light palettes</h3>
            <span>{lightThemes.length} themes</span>
          </div>
          <div className="theme-grid">{lightThemes.map(renderTheme)}</div>
        </div>

        <div className="notice">
          <Palette size={17} />
          <div>
            <strong>Terracotta, Rose Quartz, Midnight Sapphire, Olive Grove and Sea Glass</strong>
            <p>
              The five requested colour families are joined by Royal Amethyst, Solar Bronze, Graphite Noir, Crimson
              Velvet, Polar Pearl and Sage &amp; Ivory. Theme changes never alter remote-screen colours or document
              content.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
