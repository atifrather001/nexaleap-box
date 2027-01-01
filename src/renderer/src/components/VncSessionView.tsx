import { useCallback, useEffect, useRef, useState } from 'react';
import RFB, { type RfbCredentials } from '@novnc/novnc';
import {
  Activity,
  ArrowLeft,
  ClipboardPaste,
  Grip,
  KeyRound,
  LoaderCircle,
  Maximize2,
  Minimize2,
  RotateCw,
  Scan,
  ShieldCheck,
  SquareMousePointer,
  TriangleAlert,
  ZoomIn,
  ZoomOut
} from 'lucide-react';
import type { AppSettings, ComputerProfile, StateSnapshot, VncQuality } from '@shared/types';
import { call, messageFrom } from '../lib/api';
import { shortAddress } from '../lib/format';
import { requestFewerColours, usesFewerColours } from '../lib/fewerColours';
import { showFallbackCursor } from '../lib/fallbackCursor';
import { installFastZrle } from '../lib/fastZrle';
import { sendMacAction, type MacAction } from '../lib/macActions';
import { MacClipboard } from '../lib/macClipboard';
import { MacPointer } from '../lib/macPointer';
import { installMacScroll } from '../lib/macScroll';
import { installPointerSize } from '../lib/pointerSize';
import { ReducedResolution, resolutionScale } from '../lib/reducedResolution';
import { SessionStats } from '../lib/sessionStats';
import { nextZoom, RemoteZoom, type Zoom } from '../lib/zoom';
import type { ToastTone } from '../ui';
import { Logo } from './Logo';
import { Modal } from './Modal';
import { ActualSizeIcon, DesktopIcon, MissionControlIcon } from './SessionIcons';
import { SessionStatsPanel } from './SessionStatsPanel';
import { VncCredentialsDialog, type VncCredentialValues } from './VncCredentialsDialog';

type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'failed';

interface AccessRequest {
  mode: 'handshake' | 'retry';
  types: string[];
  reason?: string;
}

interface VerificationRequest {
  type: string;
  fingerprint: string;
}

const QUALITY_LEVELS: Record<VncQuality, { quality: number; compression: number }> = {
  auto: { quality: 7, compression: 2 },
  best: { quality: 9, compression: 6 },
  balanced: { quality: 6, compression: 4 },
  fast: { quality: 2, compression: 1 }
};

/** How long a Mac gets to answer the request for a smaller picture. */
const RESOLUTION_ANSWER_MS = 10_000;

const STATUS_LABELS: Record<ConnectionStatus, string> = {
  connecting: 'Connecting',
  connected: 'Connected',
  disconnected: 'Session ended',
  failed: 'Connection failed'
};

function applyQuality(rfb: RFB, quality: VncQuality): void {
  const levels = QUALITY_LEVELS[quality];
  rfb.qualityLevel = levels.quality;
  rfb.compressionLevel = levels.compression;
}

function applyZoom(rfb: RFB, remoteZoom: RemoteZoom | null, zoom: Zoom): void {
  if (remoteZoom) {
    remoteZoom.set(zoom);
    return;
  }
  rfb.scaleViewport = zoom === 'fit';
  rfb.clipViewport = zoom !== 'fit';
  rfb.dragViewport = zoom !== 'fit';
}

async function fingerprintPublicKey(publicKey: Uint8Array | undefined): Promise<string> {
  if (!publicKey || publicKey.length === 0) return '';
  try {
    const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(publicKey));
    return Array.from(new Uint8Array(digest))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join(':');
  } catch {
    return '';
  }
}

export interface VncSessionViewProps {
  profile: ComputerProfile;
  settings: AppSettings;
  secureStorageAvailable: boolean;
  onBack: () => void;
  onSnapshot: (snapshot: StateSnapshot) => void;
  onToast: (tone: ToastTone, message: string) => void;
}

export function VncSessionView({
  profile,
  settings,
  secureStorageAvailable,
  onBack,
  onSnapshot,
  onToast
}: VncSessionViewProps): React.JSX.Element {
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [errorMessage, setErrorMessage] = useState('');
  const [desktopName, setDesktopName] = useState('');
  const [accessRequest, setAccessRequest] = useState<AccessRequest | null>(null);
  const [verificationRequest, setVerificationRequest] = useState<VerificationRequest | null>(null);
  const [zoom, setZoom] = useState<Zoom>(settings.fitRemoteToWindow ? 'fit' : 1);
  const [observing, setObserving] = useState(profile.vnc.viewOnly);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sendingClipboard, setSendingClipboard] = useState(false);
  const [resolutionReduced, setResolutionReduced] = useState<boolean | null>(null);
  const [showStats, setShowStats] = useState(false);

  const screenRef = useRef<HTMLDivElement>(null);
  const rfbRef = useRef<RFB | null>(null);
  const statsRef = useRef<SessionStats | null>(null);
  const pointerRef = useRef<MacPointer | null>(null);
  const macClipboardRef = useRef<MacClipboard | null>(null);
  const bridgeIdRef = useRef<string | null>(null);
  const generationRef = useRef(0);
  const remoteZoomRef = useRef<RemoteZoom | null>(null);
  const zoomRef = useRef(zoom);
  const observingRef = useRef(observing);
  const mountedRef = useRef(true);
  const profileRef = useRef(profile);
  const settingsRef = useRef(settings);
  const callbacksRef = useRef({ onBack, onSnapshot, onToast });

  profileRef.current = profile;
  settingsRef.current = settings;
  callbacksRef.current = { onBack, onSnapshot, onToast };

  const releaseCurrent = useCallback((invalidate: boolean): void => {
    if (invalidate) generationRef.current += 1;
    const rfb = rfbRef.current;
    rfbRef.current = null;
    if (rfb) {
      try {
        rfb.disconnect();
      } catch {
        // The connection may already be closed.
      }
    }
    const bridgeId = bridgeIdRef.current;
    bridgeIdRef.current = null;
    if (bridgeId) void window.nexaleap.stopVnc(bridgeId).catch(() => undefined);
  }, []);

  const connect = useCallback(
    async (credentials?: VncCredentialValues, fullResolution = false): Promise<void> => {
      const generation = ++generationRef.current;
      releaseCurrent(false);
      setStatus('connecting');
      setErrorMessage('');
      setAccessRequest(null);
      setVerificationRequest(null);
      setResolutionReduced(null);
      const currentProfile = profileRef.current;

      try {
        const descriptor = await call(
          window.nexaleap.startVnc({
            profileId: currentProfile.id,
            ...(credentials
              ? {
                  username: credentials.username,
                  password: credentials.password,
                  rememberPassword: credentials.remember
                }
              : {})
          })
        );
        if (generation !== generationRef.current) {
          void window.nexaleap.stopVnc(descriptor.sessionId).catch(() => undefined);
          return;
        }
        bridgeIdRef.current = descriptor.sessionId;

        const target = screenRef.current;
        if (!target) throw new Error('The remote screen is not ready. Close the session and try again.');

        const rfbCredentials: RfbCredentials = {};
        if (descriptor.username) rfbCredentials.username = descriptor.username;
        if (descriptor.password) rfbCredentials.password = descriptor.password;

        // noVNC accepts an open channel, which lets the stats count received bytes.
        const channel = new WebSocket(descriptor.wsUrl);
        const rfb = new RFB(target, channel, {
          shared: currentProfile.vnc.shared,
          credentials: rfbCredentials
        });
        rfbRef.current = rfb;
        if (currentProfile.os === 'macos') installPointerSize(rfb, () => settingsRef.current.macPointerSize);
        pointerRef.current = MacPointer.install(rfb, currentProfile);
        macClipboardRef.current =
          currentProfile.os === 'macos'
            ? MacClipboard.install(
                rfb,
                async () => (await call(window.nexaleap.readText())).text,
                () => settingsRef.current.clipboardSync
              )
            : null;
        if (!usesFewerColours(currentProfile) || !requestFewerColours(rfb)) installFastZrle(rfb);
        const scale = fullResolution ? 1 : resolutionScale(currentProfile);
        const reduced = scale < 1 ? ReducedResolution.install(rfb, scale) : null;
        let awaitingResolution = false;
        statsRef.current = new SessionStats(rfb, channel);
        rfb.background = '#04070d';
        rfb.viewOnly = observingRef.current;
        rfb.resizeSession = false;
        rfb.focusOnClick = true;
        showFallbackCursor(rfb);
        applyQuality(rfb, currentProfile.vnc.quality);
        remoteZoomRef.current = RemoteZoom.install(rfb);
        applyZoom(rfb, remoteZoomRef.current, zoomRef.current);

        rfb.addEventListener('connect', () => {
          if (rfbRef.current !== rfb) return;
          setStatus('connected');
          setAccessRequest(null);
          setVerificationRequest(null);
          setErrorMessage('');
          void macClipboardRef.current?.sync();
          if (reduced) {
            reduced.request();
            awaitingResolution = true;
            window.setTimeout(() => {
              awaitingResolution = false;
              if (rfbRef.current !== rfb) return;
              setResolutionReduced(reduced.applied);
              if (!reduced.applied) {
                callbacksRef.current.onToast('info', 'This Mac did not accept the lower resolution, so it is shown at full size.');
              }
            }, RESOLUTION_ANSWER_MS);
          }
          try {
            rfb.focus();
          } catch {
            // Focus is best-effort.
          }
          window.setTimeout(() => {
            if (rfbRef.current === rfb) {
              try {
                rfb.focus();
              } catch {
                // Focus is best-effort.
              }
            }
          }, 50);
          void call(window.nexaleap.markConnected(currentProfile.id))
            .then((snapshot) => {
              if (mountedRef.current && rfbRef.current === rfb) callbacksRef.current.onSnapshot(snapshot);
            })
            .catch(() => undefined);
        });

        rfb.addEventListener('disconnect', (event) => {
          if (rfbRef.current !== rfb) return;
          rfbRef.current = null;
          const bridgeId = bridgeIdRef.current;
          bridgeIdRef.current = null;
          if (bridgeId) void window.nexaleap.stopVnc(bridgeId).catch(() => undefined);
          setAccessRequest(null);
          setVerificationRequest(null);
          if (awaitingResolution && !reduced?.applied) {
            // Some servers may close the connection on a message they do not know.
            callbacksRef.current.onToast('info', 'Reconnecting at full resolution because the Mac closed the connection.');
            void connect(credentials, true);
            return;
          }
          const detail = (event as CustomEvent<{ clean: boolean }>).detail;
          if (detail?.clean) {
            setStatus('disconnected');
            setErrorMessage('The remote computer ended the session. You can reconnect when you are ready.');
          } else {
            setStatus('failed');
            setErrorMessage(
              'The connection closed unexpectedly. Check that Screen Sharing is on, the Mac is awake, and the address and port are correct.'
            );
          }
        });

        rfb.addEventListener('credentialsrequired', (event) => {
          if (rfbRef.current !== rfb) return;
          const detail = (event as CustomEvent<{ types: string[] }>).detail;
          setAccessRequest({ mode: 'handshake', types: detail?.types?.length ? detail.types : ['username', 'password'] });
        });

        rfb.addEventListener('securityfailure', (event) => {
          if (rfbRef.current !== rfb) return;
          const detail = (event as CustomEvent<{ status: number; reason?: string }>).detail;
          const message = detail?.reason
            ? `This computer rejected the credentials: ${detail.reason}`
            : 'This computer rejected the credentials. Check your Mac username and Screen Sharing password.';
          releaseCurrent(true);
          setStatus('failed');
          setErrorMessage(message);
          setAccessRequest({
            mode: 'retry',
            types: ['username', 'password'],
            reason: message
          });
        });

        rfb.addEventListener('clipboard', (event) => {
          if (rfbRef.current !== rfb) return;
          if (!settingsRef.current.clipboardSync) return;
          const detail = (event as CustomEvent<{ text: string }>).detail;
          if (!detail?.text) return;
          macClipboardRef.current?.received(detail.text);
          void window.nexaleap
            .copyText(detail.text)
            .then((result) => {
              if (result.ok) callbacksRef.current.onToast('info', 'Copied text from the remote computer to Windows.');
            })
            .catch(() => undefined);
        });

        rfb.addEventListener('desktopname', (event) => {
          if (rfbRef.current !== rfb) return;
          const detail = (event as CustomEvent<{ name: string }>).detail;
          if (detail?.name) setDesktopName(detail.name);
        });

        rfb.addEventListener('serververification', (event) => {
          if (rfbRef.current !== rfb) return;
          const detail = (event as CustomEvent<{ type: string; publickey?: Uint8Array }>).detail;
          void fingerprintPublicKey(detail?.publickey).then((fingerprint) => {
            if (rfbRef.current !== rfb) return;
            setVerificationRequest({ type: detail?.type || 'unknown', fingerprint });
          });
        });
      } catch (error) {
        if (generation !== generationRef.current) return;
        releaseCurrent(false);
        setStatus('failed');
        setErrorMessage(messageFrom(error, 'Could not start the VNC connection.'));
      }
    },
    [releaseCurrent]
  );

  useEffect(() => {
    mountedRef.current = true;
    const onFullscreenChange = (): void => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFullscreenChange);
    onFullscreenChange();
    void connect();

    return () => {
      mountedRef.current = false;
      document.removeEventListener('fullscreenchange', onFullscreenChange);
      releaseCurrent(true);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    };
  }, [connect, profile.id, releaseCurrent]);

  useEffect(() => {
    const screen = screenRef.current;
    if (!screen || profile.os !== 'macos') return undefined;
    return installMacScroll(screen, () => settingsRef.current.macScrollSpeed);
  }, [profile.os]);

  useEffect(() => {
    const screen = screenRef.current;
    if (!screen || profile.os !== 'macos') return undefined;
    const onFocus = (): void => void macClipboardRef.current?.sync();
    const onKeyDown = (event: KeyboardEvent): void => macClipboardRef.current?.handleKeyDown(event);
    window.addEventListener('focus', onFocus);
    screen.addEventListener('keydown', onKeyDown, { capture: true });
    return () => {
      window.removeEventListener('focus', onFocus);
      screen.removeEventListener('keydown', onKeyDown, { capture: true });
    };
  }, [profile.os]);

  const goBack = (): void => callbacksRef.current.onBack();

  const changeZoom = (next: Zoom | null): void => {
    const rfb = rfbRef.current;
    if (next === null || !rfb) return;
    zoomRef.current = next;
    setZoom(next);
    applyZoom(rfb, remoteZoomRef.current, next);
    rfb.focus();
  };

  const stepZoom = (direction: 'in' | 'out'): void => changeZoom(nextZoom(remoteZoomRef.current?.scale ?? 1, direction));

  const toggleObserve = (): void => {
    const next = !observing;
    observingRef.current = next;
    setObserving(next);
    const rfb = rfbRef.current;
    if (!rfb) return;
    rfb.viewOnly = next;
    if (next) return;
    void macClipboardRef.current?.sync();
    rfb.focus();
  };

  const openOnMac = (action: MacAction): void => {
    const rfb = rfbRef.current;
    if (!rfb) return;
    sendMacAction(rfb, action);
    // Otherwise the next key press would go to the button instead of the Mac.
    rfb.focus();
  };

  const toggleFullscreen = async (): Promise<void> => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (error) {
      callbacksRef.current.onToast('error', messageFrom(error, 'Full screen is not available.'));
    }
  };

  const sendClipboard = async (): Promise<void> => {
    const rfb = rfbRef.current;
    if (!rfb || status !== 'connected' || sendingClipboard) return;
    setSendingClipboard(true);
    try {
      const result = await call(window.nexaleap.readText());
      if (!result.text) {
        callbacksRef.current.onToast('info', 'Your Windows clipboard is empty.');
        return;
      }
      const macClipboard = macClipboardRef.current;
      if (macClipboard?.available) {
        macClipboard.send(result.text);
        const how = settingsRef.current.clipboardSync ? 'Press Ctrl+V to paste it.' : 'Choose Edit > Paste on the Mac.';
        callbacksRef.current.onToast('success', `Clipboard sent to the Mac. ${how}`);
      } else {
        rfb.clipboardPasteFrom(result.text);
        callbacksRef.current.onToast('success', 'Clipboard sent. Paste it on the remote computer with ⌘V or Ctrl+V.');
      }
    } catch (error) {
      callbacksRef.current.onToast('error', messageFrom(error, 'Could not read the Windows clipboard.'));
    } finally {
      setSendingClipboard(false);
    }
  };

  const submitCredentials = async (values: VncCredentialValues): Promise<void> => {
    const request = accessRequest;
    if (!request) return;
    const currentProfile = profileRef.current;
    if (request.mode === 'handshake') {
      if (values.remember) {
        const snapshot = await call(
          window.nexaleap.rememberVncCredentials({
            profileId: currentProfile.id,
            username: values.username,
            password: values.password
          })
        );
        callbacksRef.current.onSnapshot(snapshot);
      }
      const rfb = rfbRef.current;
      if (!rfb) throw new Error('The connection is no longer active. Reconnect and try again.');
      const credentials: RfbCredentials = { password: values.password };
      if (values.username) credentials.username = values.username;
      setAccessRequest(null);
      rfb.sendCredentials(credentials);
    } else {
      setAccessRequest(null);
      void connect(values);
    }
  };

  const cancelCredentials = (): void => {
    if (accessRequest?.mode === 'handshake') {
      goBack();
    } else {
      setAccessRequest(null);
    }
  };

  const promptForCredentials = (): void => {
    setAccessRequest({ mode: 'retry', types: ['username', 'password'] });
  };

  const approveServer = (): void => {
    setVerificationRequest(null);
    const rfb = rfbRef.current;
    if (!rfb) return;
    try {
      rfb.approveServer();
    } catch (error) {
      releaseCurrent(true);
      setStatus('failed');
      setErrorMessage(messageFrom(error, 'Could not approve the server.'));
    }
  };

  const rejectServer = (): void => {
    setVerificationRequest(null);
    releaseCurrent(true);
    setStatus('failed');
    setErrorMessage('The VNC server could not be verified, so the connection was closed.');
  };

  const statusLabel = STATUS_LABELS[status];
  const connected = status === 'connected';

  return (
    <div className="session-root">
      <header className="session-toolbar">
        <button type="button" className="icon-button session-back" aria-label="Back to computers" title="Disconnect and return to computers" onClick={goBack}>
          <ArrowLeft size={19} />
        </button>
        <div className="session-title">
          <span className="session-logo-mark">
            <Logo size={26} decorative />
          </span>
          <div className="session-title-copy">
            <strong>{profile.name}</strong>
            <span>
              {shortAddress(profile)} · VNC{desktopName ? ` · ${desktopName}` : ''}
            </span>
          </div>
        </div>
        <span className={`session-status status-${status}`}>
          <span className="session-status-dot" aria-hidden="true" />
          {statusLabel}
        </span>
        {observing ? <span className="status-badge session-view-only">View only</span> : null}
        <div className="session-toolbar-spacer" />
        <div className="session-tool-group">
          <button
            type="button"
            className={`icon-button session-tool-button ${observing ? '' : 'is-active'}`}
            aria-label="Control the remote computer"
            aria-pressed={!observing}
            title={observing ? 'Only watching. Click to control the remote computer' : 'In control. Click to only watch'}
            onClick={toggleObserve}
          >
            <SquareMousePointer size={18} />
          </button>
        </div>
        {profile.os === 'macos' ? (
          <div className="session-tool-group">
            <button type="button" className="icon-button session-tool-button" aria-label="Apps" title="Apps" disabled={!connected || observing} onClick={() => openOnMac('apps')}>
              <Grip size={18} />
            </button>
            <button type="button" className="icon-button session-tool-button" aria-label="Mission Control" title="Mission Control" disabled={!connected || observing} onClick={() => openOnMac('missionControl')}>
              <MissionControlIcon />
            </button>
            <button type="button" className="icon-button session-tool-button" aria-label="Show desktop" title="Show desktop" disabled={!connected || observing} onClick={() => openOnMac('desktop')}>
              <DesktopIcon />
            </button>
          </div>
        ) : null}
        <div className="session-toolbar-spacer" />
        <button
          type="button"
          className="btn btn-secondary btn-sm session-toolbar-action"
          onClick={() => void sendClipboard()}
          disabled={!connected || observing || sendingClipboard}
          aria-label="Send clipboard"
          title="Send the Windows clipboard to the remote computer"
        >
          {sendingClipboard ? <LoaderCircle size={15} className="spin" /> : <ClipboardPaste size={15} />}
          <span>Send clipboard</span>
        </button>
        <button
          type="button"
          className={`icon-button session-tool-button ${showStats ? 'is-active' : ''}`}
          aria-label={showStats ? 'Hide connection stats' : 'Show connection stats'}
          aria-pressed={showStats}
          title="Connection stats"
          onClick={() => setShowStats((shown) => !shown)}
        >
          <Activity size={18} />
        </button>
        <div className="session-tool-group">
          <button type="button" className="icon-button session-tool-button" aria-label="Zoom out" title="Zoom out" disabled={!connected || (zoom !== 'fit' && nextZoom(zoom, 'out') === null)} onClick={() => stepZoom('out')}>
            <ZoomOut size={18} />
          </button>
          <button type="button" className={`icon-button session-tool-button ${zoom === 1 ? 'is-active' : ''}`} aria-label="Actual size" aria-pressed={zoom === 1} title="Actual size" disabled={!connected} onClick={() => changeZoom(1)}>
            <ActualSizeIcon />
          </button>
          <button type="button" className="icon-button session-tool-button" aria-label="Zoom in" title="Zoom in" disabled={!connected || (zoom !== 'fit' && nextZoom(zoom, 'in') === null)} onClick={() => stepZoom('in')}>
            <ZoomIn size={18} />
          </button>
          <button type="button" className={`icon-button session-tool-button ${zoom === 'fit' ? 'is-active' : ''}`} aria-label="Fit to window" aria-pressed={zoom === 'fit'} title="Fit to window" disabled={!connected} onClick={() => changeZoom('fit')}>
            <Scan size={18} />
          </button>
        </div>
        <button
          type="button"
          className={`icon-button session-tool-button ${isFullscreen ? 'is-active' : ''}`}
          aria-label={isFullscreen ? 'Exit full screen' : 'Enter full screen'}
          title={isFullscreen ? 'Exit full screen' : 'Full screen'}
          onClick={() => void toggleFullscreen()}
        >
          {isFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
        <button
          type="button"
          className="icon-button session-tool-button"
          aria-label="Reconnect"
          title="Reconnect"
          onClick={() => void connect()}
          disabled={status === 'connecting'}
        >
          <RotateCw size={18} />
        </button>
        <button type="button" className="btn btn-secondary btn-sm session-disconnect" onClick={goBack}>
          Disconnect
        </button>
      </header>

      <div className="session-stage">
        <div className="session-screen" ref={screenRef} aria-label={`Remote screen of ${profile.name}`} />

        {status === 'connected' && showStats ? (
          <SessionStatsPanel statsRef={statsRef} pointerRef={pointerRef} host={profile.host} port={profile.port} fewerColours={usesFewerColours(profile)} resolutionReduced={resolutionReduced} />
        ) : null}

        {status !== 'connected' ? (
          <div className="session-overlay">
            <div className="session-overlay-card">
              {status === 'connecting' ? (
                <>
                  <div className="session-connect-visual">
                    <span className="session-orbit session-orbit-one" aria-hidden="true" />
                    <span className="session-orbit session-orbit-two" aria-hidden="true" />
                    <Logo size={88} decorative />
                    <span className="session-connect-spinner" aria-hidden="true">
                      <LoaderCircle size={24} className="spin" />
                    </span>
                  </div>
                  <h2>Connecting to {profile.name}</h2>
                  <p className="session-overlay-address">{shortAddress(profile)} · VNC / Screen Sharing</p>
                  <p>
                    Waiting for the remote screen. If macOS Screen Sharing asks for credentials, a sign-in dialog will
                    appear here.
                  </p>
                </>
              ) : (
                <>
                  <div className={`session-overlay-icon ${status === 'failed' ? 'is-error' : ''}`}>
                    {status === 'failed' ? <TriangleAlert size={28} /> : <ShieldCheck size={28} />}
                  </div>
                  <h2>{status === 'failed' ? 'Could not connect' : 'Session ended'}</h2>
                  <p className="session-overlay-error">{errorMessage || 'The remote session is no longer active.'}</p>
                  <div className="session-overlay-actions">
                    <button type="button" className="btn btn-primary" onClick={() => void connect()}>
                      <RotateCw size={16} />
                      Try again
                    </button>
                    <button type="button" className="btn btn-secondary" onClick={promptForCredentials}>
                      <KeyRound size={16} />
                      Use different credentials
                    </button>
                    <button type="button" className="btn btn-ghost" onClick={goBack}>
                      Back to computers
                    </button>
                  </div>
                  <p className="session-overlay-footnote">
                    Use Tailscale, a VPN or an SSH tunnel when the Mac is not on your local network. VNC traffic is not
                    encrypted by itself.
                  </p>
                </>
              )}
            </div>
          </div>
        ) : null}
      </div>

      {accessRequest ? (
        <VncCredentialsDialog
          profileName={profile.name}
          initialUsername={profile.username}
          mode={accessRequest.mode}
          requiredTypes={accessRequest.types}
          reason={accessRequest.reason}
          rememberAvailable={secureStorageAvailable}
          onCancel={cancelCredentials}
          onSubmit={submitCredentials}
        />
      ) : null}

      {verificationRequest ? (
        <Modal
          title="Verify this VNC server"
          subtitle="The connection is paused until you decide."
          size="sm"
          onClose={rejectServer}
          footer={
            <>
              <button type="button" className="btn btn-ghost" onClick={rejectServer}>
                Reject
              </button>
              <button type="button" className="btn btn-primary" onClick={approveServer}>
                Trust and continue
              </button>
            </>
          }
        >
          <div className="verify-body">
            <div className="verify-icon">
              <ShieldCheck size={24} />
            </div>
            <p>
              This VNC server offered a key that could not be verified automatically. Confirm the fingerprint with the
              person who manages the remote computer before you trust it.
            </p>
            <div className="verify-details">
              <span>Type</span>
              <strong>{verificationRequest.type}</strong>
              {verificationRequest.fingerprint ? (
                <>
                  <span>SHA-256 fingerprint</span>
                  <code>{verificationRequest.fingerprint}</code>
                </>
              ) : null}
            </div>
            <p className="hint">If you did not expect this computer to ask for verification, choose Reject.</p>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
