/** Toolbar icons that lucide does not have, drawn on the same grid. */
function Icon({ children }: { children: React.ReactNode }): React.JSX.Element {
  return (
    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

export function MissionControlIcon(): React.JSX.Element {
  return (
    <Icon>
      <rect x="2" y="4" width="11" height="8" rx="1.5" />
      <rect x="5" y="16" width="8" height="5" rx="1.5" />
      <rect x="17" y="7" width="5" height="11" rx="1.5" />
    </Icon>
  );
}

export function DesktopIcon(): React.JSX.Element {
  return (
    <Icon>
      <rect x="2" y="4" width="20" height="16" rx="2.5" />
      <path d="M6.5 16h11" strokeWidth={3} />
    </Icon>
  );
}

export function ActualSizeIcon(): React.JSX.Element {
  return (
    <Icon>
      <circle cx="11" cy="11" r="8" />
      <path d="m21 21-4.35-4.35M9.5 9 11.5 7.5v7" />
    </Icon>
  );
}
