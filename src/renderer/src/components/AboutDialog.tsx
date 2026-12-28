import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw } from 'lucide-react';
import { getTheme } from '@shared/themes';
import type { BootstrapData } from '@shared/types';
import { call } from '../lib/api';
import { GitHubMark } from './BrandMarks';
import { Logo } from './Logo';
import { Modal } from './Modal';

export interface AboutDialogProps {
  bootstrap: BootstrapData;
  onClose: () => void;
  onShowLicenses: () => void;
  onCheckForUpdates: () => void;
}

export function AboutDialog({ bootstrap, onClose, onShowLicenses, onCheckForUpdates }: AboutDialogProps): React.JSX.Element {
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef<number | null>(null);
  const theme = getTheme(bootstrap.state.settings.theme);
  const year = new Date().getFullYear();

  const versionInfo = useMemo(
    () =>
      [
        `NexaLeap Box ${bootstrap.version}`,
        `Electron ${bootstrap.runtime.electron} · Chromium ${bootstrap.runtime.chromium}`,
        bootstrap.runtime.osLabel,
        `Node ${bootstrap.runtime.node} · noVNC ${bootstrap.runtime.noVnc}`,
        `Theme: ${theme.name}`
      ].join('\n'),
    [bootstrap, theme.name]
  );

  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const openLink = (url: string): void => {
    void window.nexaleap.openExternal(url).catch(() => undefined);
  };

  const copyInfo = async (): Promise<void> => {
    try {
      await call(window.nexaleap.copyText(versionInfo));
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal title="About NexaLeap Box" size="md" onClose={onClose} className="about-modal">
      <div className="about-body">
        <div className="about-logo-wrap">
          <div className="about-logo-glow" aria-hidden="true" />
          <Logo size={128} className="about-logo" />
        </div>
        <h1>NexaLeap Box</h1>
        <p className="about-version">Version {bootstrap.version}</p>
        <p className="about-company">An App by NexaSecure Cloud and AI</p>
        <p className="about-description">
          A free, local-first remote desktop client for Windows. Connect to Mac Screen Sharing and other VNC servers,
          open Windows PCs with RDP, save portable computer profiles and make the workspace yours with eleven colour
          themes.
        </p>

        <button type="button" className="btn btn-primary" onClick={onCheckForUpdates}>
          <RefreshCw size={16} />
          Check for updates
        </button>

        <div className="about-links">
          <button type="button" className="btn btn-secondary" onClick={() => openLink(bootstrap.repositoryUrl)}>
            <GitHubMark size={16} />
            GitHub
          </button>
          <button type="button" className="btn btn-secondary" onClick={() => openLink(bootstrap.issuesUrl)}>
            <ExternalLink size={15} />
            Report issue
          </button>
          <button type="button" className="btn btn-secondary" onClick={onShowLicenses}>
            Licenses
          </button>
        </div>

        <pre className="about-tech-info">{versionInfo}</pre>

        <button type="button" className={`btn btn-secondary about-copy ${copied ? 'is-copied' : ''}`} onClick={() => void copyInfo()}>
          {copied ? <Check size={16} /> : <Copy size={16} />}
          {copied ? 'Version info copied' : 'Copy version info'}
        </button>

        <div className="about-legal">
          <p>© {year} NexaSecure Cloud and AI Inc.</p>
          <p>Free and open source under the MIT License.</p>
          <p>Includes Electron, Chromium, Node.js, React, noVNC and Lucide icons. See Third-Party Notices.</p>
        </div>

        <div className="about-bottom-row">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </Modal>
  );
}
