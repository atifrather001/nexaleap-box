import { useMemo, useState } from 'react';
import {
  CircleCheck,
  ExternalLink,
  FolderOpen,
  Laptop,
  Monitor,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Wifi
} from 'lucide-react';
import type { ComputerProfile, OsKind } from '@shared/types';
import { REPOSITORY_URL, type BootstrapData } from '@shared/types';
import { profileSearchText, sortProfiles } from '@shared/profiles';
import { ComputerCard } from './ComputerCard';
import { Logo } from './Logo';

const OS_FILTERS: Array<{ id: 'all' | OsKind; label: string }> = [
  { id: 'all', label: 'All computers' },
  { id: 'macos', label: 'Mac' },
  { id: 'windows', label: 'Windows' },
  { id: 'linux', label: 'Linux' }
];

function openExternal(url: string): void {
  void window.nexaleap.openExternal(url).catch(() => undefined);
}

export interface HomeViewProps {
  bootstrap: BootstrapData;
  launchingProfileId: string | null;
  onAdd: () => void;
  onImport: () => void;
  onConnect: (profile: ComputerProfile) => void;
  onEdit: (profile: ComputerProfile) => void;
  onDelete: (profile: ComputerProfile) => void;
}

export function HomeView({
  bootstrap,
  launchingProfileId,
  onAdd,
  onImport,
  onConnect,
  onEdit,
  onDelete
}: HomeViewProps): React.JSX.Element {
  const { profiles } = bootstrap.state;
  const [query, setQuery] = useState('');
  const [osFilter, setOsFilter] = useState<'all' | OsKind>('all');

  const sorted = useMemo(() => sortProfiles(profiles), [profiles]);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return sorted.filter((profile) => {
      if (osFilter !== 'all' && profile.os !== osFilter) return false;
      if (!needle) return true;
      return profileSearchText(profile).includes(needle);
    });
  }, [osFilter, query, sorted]);

  const hasProfiles = profiles.length > 0;
  const summary = useMemo(() => {
    const macs = profiles.filter((profile) => profile.os === 'macos').length;
    const pcs = profiles.length - macs;
    const parts: string[] = [];
    if (macs) parts.push(`${macs} Mac${macs === 1 ? '' : 's'}`);
    if (pcs) parts.push(`${pcs} PC${pcs === 1 ? '' : 's'}`);
    return parts.join(' · ') || 'No computers saved';
  }, [profiles]);

  const macGuideUrl = `${REPOSITORY_URL}/blob/main/docs/macos-setup.md`;

  return (
    <div className={`home ${hasProfiles ? 'home--populated' : 'home--empty'}`}>
      <section className={`hero ${hasProfiles ? 'hero--compact' : ''}`}>
        <div className="hero-copy">
          <div className="eyebrow">
            <Sparkles size={14} />
            Open-source remote desktop
          </div>
          {hasProfiles ? (
            <>
              <h1>
                Ready for your next <span>leap</span>?
              </h1>
              <p>
                Pick a saved computer below. VNC opens inside NexaLeap Box; RDP hands off to the built-in Windows Remote
                Desktop client.
              </p>
            </>
          ) : (
            <>
              <h1>
                Your Mac,
                <br />
                <span>one leap away.</span>
              </h1>
              <p>
                Connect from Windows to a Mac&apos;s built-in Screen Sharing, or open a PC with RDP. Save your computers
                once, carry your configuration anywhere, and sign in only if you want optional cloud backup.
              </p>
              <div className="hero-actions">
                <button type="button" className="btn btn-primary btn-lg" onClick={onAdd}>
                  <Plus size={19} />
                  Add your first computer
                </button>
                <button type="button" className="btn btn-secondary btn-lg" onClick={onImport}>
                  <FolderOpen size={18} />
                  Import configuration
                </button>
              </div>
              <div className="hero-trust">
                <span>
                  <ShieldCheck size={15} /> Passwords stay on this device
                </span>
                <span>
                  <Wifi size={15} /> Direct VNC connection
                </span>
                <span>
                  <Palette size={15} /> 11 colour themes
                </span>
              </div>
            </>
          )}
        </div>

        {!hasProfiles ? (
          <div className="hero-art" aria-hidden="true">
            <div className="hero-orbit hero-orbit-one" />
            <div className="hero-orbit hero-orbit-two" />
            <div className="hero-orbit hero-orbit-three" />
            <div className="hero-logo-halo" />
            <Logo size={188} decorative className="hero-logo" />
            <div className="floating-chip chip-mac">
              <Laptop size={15} />
              macOS Screen Sharing
            </div>
            <div className="floating-chip chip-vnc">
              <ShieldCheck size={15} />
              Embedded VNC
            </div>
            <div className="floating-chip chip-rdp">
              <Monitor size={15} />
              RDP ready
            </div>
          </div>
        ) : null}
      </section>

      {hasProfiles ? (
        <section className="computers-section" aria-labelledby="saved-computers-title">
          <div className="section-head">
            <div>
              <h2 id="saved-computers-title">Saved computers</h2>
              <p>
                {summary} · preferences saved automatically
              </p>
            </div>
            <label className="search-field">
              <Search size={16} aria-hidden="true" />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name, host or username"
                aria-label="Search saved computers"
                spellCheck={false}
              />
            </label>
          </div>

          <div className="filter-row">
            <div className="filter-chips" role="group" aria-label="Filter by operating system">
              {OS_FILTERS.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  className={`chip ${osFilter === filter.id ? 'is-active' : ''}`}
                  aria-pressed={osFilter === filter.id}
                  onClick={() => setOsFilter(filter.id)}
                >
                  {filter.label}
                </button>
              ))}
            </div>
            <span className="filter-count" aria-live="polite">
              Showing {visible.length} of {profiles.length}
            </span>
          </div>

          {visible.length > 0 ? (
            <div className="computer-grid">
              {visible.map((profile) => (
                <ComputerCard
                  key={profile.id}
                  profile={profile}
                  busy={launchingProfileId === profile.id}
                  onConnect={onConnect}
                  onEdit={onEdit}
                  onDelete={onDelete}
                />
              ))}
            </div>
          ) : (
            <div className="no-results">
              <Search size={26} />
              <h3>No computers match those filters</h3>
              <p>Try a different name or clear the search to see every saved computer.</p>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setQuery('');
                  setOsFilter('all');
                }}
              >
                Clear filters
              </button>
            </div>
          )}
        </section>
      ) : (
        <section className="getting-started" aria-labelledby="getting-started-title">
          <div className="section-head">
            <div>
              <h2 id="getting-started-title">Three steps to your first connection</h2>
              <p>No agent, subscription or NexaSecure relay is required for a direct VNC session.</p>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => openExternal(macGuideUrl)}>
              Mac setup guide
              <ExternalLink size={15} />
            </button>
          </div>

          <div className="steps-grid">
            <article className="step-card">
              <div className="step-number">01</div>
              <div className="step-icon">
                <Laptop size={22} />
              </div>
              <h3>Turn on Screen Sharing on your Mac</h3>
              <p>
                In System Settings, open <strong>General → Sharing → Screen Sharing</strong> and switch it on. Then
                enable <strong>VNC viewers may control screen with password</strong> if you want a simple VNC password.
              </p>
              <div className="step-hint">macOS Ventura and later. Older Macs use System Settings → Sharing.</div>
            </article>
            <article className="step-card">
              <div className="step-number">02</div>
              <div className="step-icon">
                <Plus size={22} />
              </div>
              <h3>Add this computer here</h3>
              <p>
                Use the Mac&apos;s hostname, such as <code>mac-mini.local</code>, an IP address, or its Tailscale address.
                Enter your macOS username and password, or the VNC-only password you set on the Mac.
              </p>
              <div className="step-hint">Port 5900 is the default. RDP is available for Windows and third-party servers.</div>
            </article>
            <article className="step-card">
              <div className="step-number">03</div>
              <div className="step-icon">
                <CircleCheck size={22} />
              </div>
              <h3>Connect and leap</h3>
              <p>
                Click Connect to open the remote screen without leaving NexaLeap Box. Send your Windows clipboard to the
                Mac with a toolbar button, and keep your password optional.
              </p>
              <div className="step-hint">The connection runs directly between your computers.</div>
            </article>
          </div>

          <div className="privacy-note">
            <ShieldCheck size={18} />
            <div>
              <strong>Your computers, your rules.</strong>
              <p>
                Profiles are stored locally. Sign-in with Google or Microsoft is optional and only used to back up your
                configuration to your own private cloud app folder. Passwords never leave this PC. Plain VNC traffic is not
                encrypted by itself — use Tailscale, a VPN or an SSH tunnel on untrusted networks.
              </p>
            </div>
          </div>
        </section>
      )}

      <footer className="home-footer">
        <span>NexaLeap Box {bootstrap.version}</span>
        <span className="home-footer-sep">·</span>
        <span>An open-source app by NexaSecure Cloud and AI</span>
        <span className="home-footer-spacer" />
        <button type="button" className="link-button" onClick={() => openExternal(bootstrap.repositoryUrl)}>
          GitHub
        </button>
        <button type="button" className="link-button" onClick={() => openExternal(bootstrap.issuesUrl)}>
          Report an issue
        </button>
      </footer>
    </div>
  );
}
