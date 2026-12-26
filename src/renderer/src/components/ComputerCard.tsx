import { ArrowRight, LoaderCircle, Pencil, Play, Trash2 } from 'lucide-react';
import type { ComputerProfile } from '@shared/types';
import { OS_LABELS } from '@shared/profiles';
import { shortAddress, timeAgo, truncate } from '../lib/format';
import { OsIcon } from './OsIcon';

export interface ComputerCardProps {
  profile: ComputerProfile;
  busy?: boolean;
  onConnect: (profile: ComputerProfile) => void;
  onEdit: (profile: ComputerProfile) => void;
  onDelete: (profile: ComputerProfile) => void;
}

export function ComputerCard({ profile, busy = false, onConnect, onEdit, onDelete }: ComputerCardProps): React.JSX.Element {
  const isVnc = profile.protocol === 'vnc';
  return (
    <article className={`computer-card ${isVnc ? 'is-vnc' : 'is-rdp'}`}>
      <div className="card-visual" aria-hidden="true">
        <div className="card-visual-grid" />
        <div className="card-visual-glow" />
        <span className="card-os-tag">
          <OsIcon os={profile.os} size={14} />
          {OS_LABELS[profile.os]}
        </span>
        <span className="card-protocol-tag">{isVnc ? 'VNC' : 'RDP'}</span>
        <div className="card-device">
          <OsIcon os={profile.os} size={54} />
        </div>
        <div className="card-host-tag">{truncate(shortAddress(profile), 32)}</div>
      </div>

      <div className="card-body">
        <div className="card-heading">
          <div>
            <h3 title={profile.name}>{profile.name}</h3>
            <p className="card-location">
              {shortAddress(profile)}
              {profile.username ? <span> · {profile.username}</span> : null}
            </p>
          </div>
          <div className="card-actions">
            <button
              type="button"
              className="icon-button btn-sm-icon"
              aria-label={`Edit ${profile.name}`}
              title="Edit computer"
              onClick={() => onEdit(profile)}
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              className="icon-button btn-sm-icon danger-hover"
              aria-label={`Delete ${profile.name}`}
              title="Delete computer"
              onClick={() => onDelete(profile)}
            >
              <Trash2 size={15} />
            </button>
          </div>
        </div>

        {profile.notes ? <p className="card-note">{profile.notes}</p> : null}

        <div className="card-footer">
          <span className="card-last-used">
            <span className={`card-status-dot ${profile.lastConnectedAt ? 'is-used' : ''}`} aria-hidden="true" />
            {profile.lastConnectedAt ? `Last connected ${timeAgo(profile.lastConnectedAt)}` : 'Not connected yet'}
          </span>
          <button type="button" className="btn btn-primary btn-sm card-connect" onClick={() => onConnect(profile)} disabled={busy}>
            {busy ? <LoaderCircle size={15} className="spin" /> : isVnc ? <Play size={15} /> : <ArrowRight size={15} />}
            {busy ? 'Opening…' : isVnc ? 'Connect' : 'Open RDP'}
          </button>
        </div>
      </div>
    </article>
  );
}
