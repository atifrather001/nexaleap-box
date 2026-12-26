import { ExternalLink } from 'lucide-react';
import type { BootstrapData } from '@shared/types';
import { Modal } from './Modal';

const THIRD_PARTY = [
  { name: 'Electron', license: 'MIT', role: 'Desktop runtime', url: 'https://github.com/electron/electron' },
  { name: 'Chromium', license: 'BSD-style and others', role: 'Rendering engine', url: 'https://www.chromium.org/' },
  { name: 'Node.js', license: 'MIT', role: 'Main-process runtime', url: 'https://nodejs.org/' },
  { name: 'React', license: 'MIT', role: 'User interface', url: 'https://react.dev/' },
  { name: 'noVNC', license: 'MPL-2.0', role: 'Embedded VNC client (unmodified)', url: 'https://github.com/novnc/noVNC' },
  { name: 'ws', license: 'MIT', role: 'Loopback WebSocket bridge', url: 'https://github.com/websockets/ws' },
  { name: 'Lucide', license: 'ISC', role: 'Interface icons', url: 'https://lucide.dev/' },
  { name: 'Vite / electron-vite', license: 'MIT', role: 'Build tooling', url: 'https://vite.dev/' },
  { name: 'electron-builder', license: 'MIT', role: 'Windows packaging', url: 'https://www.electron.build/' },
  { name: 'TypeScript', license: 'Apache-2.0', role: 'Type checking and build tooling', url: 'https://www.typescriptlang.org/' },
  { name: 'Vitest / Playwright', license: 'MIT / Apache-2.0', role: 'Tests', url: 'https://vitest.dev/' }
];

export interface LicensesDialogProps {
  bootstrap: BootstrapData;
  onClose: () => void;
}

export function LicensesDialog({ bootstrap, onClose }: LicensesDialogProps): React.JSX.Element {
  const year = new Date().getFullYear();
  const openLink = (url: string): void => {
    void window.nexaleap.openExternal(url).catch(() => undefined);
  };

  return (
    <Modal
      title="Licenses & third-party notices"
      subtitle="NexaLeap Box is MIT-licensed. Its dependencies remain under their own licenses."
      size="lg"
      onClose={onClose}
      footer={
        <>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => openLink(`${bootstrap.repositoryUrl}/blob/main/THIRD-PARTY-NOTICES.md`)}
          >
            <ExternalLink size={15} />
            Read full notices
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </>
      }
    >
      <div className="license-body">
        <section className="license-app-card">
          <div className="license-app-mark">N</div>
          <div>
            <h3>NexaLeap Box</h3>
            <p>© {year} NexaSecure Cloud and AI Inc. All rights reserved.</p>
            <p>
              Free and open source under the <strong>MIT License</strong>. You may use, study, share and improve it,
              provided the copyright notice and permission notice are included in copies or substantial portions.
            </p>
          </div>
        </section>

        <div className="license-list-heading">
          <h3>Third-party components</h3>
          <span>Bundled runtime and build-time tools</span>
        </div>

        <div className="license-list">
          {THIRD_PARTY.map((item) => (
            <button key={item.name} type="button" className="license-row" onClick={() => openLink(item.url)}>
              <span className="license-name">
                <strong>{item.name}</strong>
                <small>{item.role}</small>
              </span>
              <span className="license-badge">{item.license}</span>
            </button>
          ))}
        </div>

        <div className="notice">
          <div>
            <strong>Source and notices</strong>
            <p>
              noVNC is used unmodified and is available under the Mozilla Public License 2.0 at{' '}
              <button type="button" className="inline-link" onClick={() => openLink('https://github.com/novnc/noVNC')}>
                github.com/novnc/noVNC
              </button>
              . Full license texts and build-tool notices are in THIRD-PARTY-NOTICES.md in the source repository.
            </p>
          </div>
        </div>
      </div>
    </Modal>
  );
}
