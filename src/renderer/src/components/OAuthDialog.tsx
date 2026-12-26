import { useEffect, useRef, useState } from 'react';
import { Check, CircleAlert, Copy, ExternalLink, LoaderCircle, ShieldCheck } from 'lucide-react';
import type { OAuthEvent, OAuthProvider, StateSnapshot } from '@shared/types';
import { DesktopError, messageFrom } from '../lib/api';
import { ProviderMark } from './BrandMarks';
import { Modal } from './Modal';

export interface OAuthDialogProps {
  provider: OAuthProvider;
  onClose: () => void;
  onSignedIn: (snapshot: StateSnapshot) => void;
}

export function OAuthDialog({ provider, onClose, onSignedIn }: OAuthDialogProps): React.JSX.Element {
  const providerName = provider === 'microsoft' ? 'Microsoft' : 'Google';
  const [attempt, setAttempt] = useState(0);
  const [event, setEvent] = useState<OAuthEvent | null>(null);
  const [error, setError] = useState('');
  const [errorCode, setErrorCode] = useState('');
  const [canceledByUser, setCanceledByUser] = useState(false);
  const [canceling, setCanceling] = useState(false);
  const [copied, setCopied] = useState(false);
  const finishedRef = useRef(false);
  const canceledByUserRef = useRef(false);
  const activeAttemptRef = useRef(0);
  const onCloseRef = useRef(onClose);
  const onSignedInRef = useRef(onSignedIn);
  const copyTimer = useRef<number | null>(null);

  useEffect(() => {
    onCloseRef.current = onClose;
    onSignedInRef.current = onSignedIn;
  }, [onClose, onSignedIn]);

  useEffect(() => {
    const unsubscribe = window.nexaleap.onOAuthEvent((incoming) => {
      if (incoming.provider !== provider) return;
      setEvent(incoming);
      setCopied(false);
    });
    return unsubscribe;
  }, [provider]);

  useEffect(() => {
    let alive = true;
    const attemptId = ++activeAttemptRef.current;
    finishedRef.current = false;
    setEvent(null);
    setError('');
    setErrorCode('');
    setCopied(false);
    setCanceling(false);
    setCanceledByUser(false);
    canceledByUserRef.current = false;

    void window.nexaleap
      .signIn(provider)
      .then((result) => {
        if (!alive || activeAttemptRef.current !== attemptId) return;
        finishedRef.current = true;
        if (!result.ok) {
          const code = result.error.code;
          if (canceledByUserRef.current) {
            onCloseRef.current();
            return;
          }
          setErrorCode(code);
          setError(result.error.message || 'Sign-in failed.');
          setCanceledByUser(false);
          return;
        }
        onSignedInRef.current(result.data);
        onCloseRef.current();
      })
      .catch((caught) => {
        if (!alive || activeAttemptRef.current !== attemptId) return;
        finishedRef.current = true;
        if (canceledByUserRef.current) {
          onCloseRef.current();
          return;
        }
        setErrorCode(caught instanceof DesktopError ? caught.code : '');
        setError(messageFrom(caught, 'Sign-in failed.'));
      });

    return () => {
      alive = false;
      if (!finishedRef.current) void window.nexaleap.cancelSignIn(provider).catch(() => undefined);
    };
  }, [attempt, provider]);

  useEffect(() => {
    return () => {
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
    };
  }, []);

  const requestClose = (): void => {
    if (error) {
      onCloseRef.current();
      return;
    }
    if (canceledByUserRef.current) return;
    canceledByUserRef.current = true;
    setCanceledByUser(true);
    setCanceling(true);
    void window.nexaleap.cancelSignIn(provider).catch(() => undefined);
  };

  const retry = (): void => {
    setError('');
    setErrorCode('');
    setAttempt((value) => value + 1);
  };

  const openSignInPage = (): void => {
    if (!event?.verificationUri) return;
    void window.nexaleap.openExternal(event.verificationUri).catch(() => undefined);
  };

  const copyCode = async (): Promise<void> => {
    if (!event?.userCode) return;
    try {
      const result = await window.nexaleap.copyText(event.userCode);
      if (!result.ok) return;
      setCopied(true);
      if (copyTimer.current !== null) window.clearTimeout(copyTimer.current);
      copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const footer = error ? (
    <>
      <button type="button" className="btn btn-ghost" onClick={() => onCloseRef.current()}>
        Close
      </button>
      <button type="button" className="btn btn-primary" onClick={retry}>
        Try again
      </button>
    </>
  ) : (
    <button type="button" className="btn btn-secondary" onClick={requestClose} disabled={canceling}>
      {canceling ? <LoaderCircle size={16} className="spin" /> : null}
      {canceling ? 'Canceling…' : 'Cancel'}
    </button>
  );

  return (
    <Modal
      title={`Sign in with ${providerName}`}
      subtitle="Optional cloud backup for your saved computers."
      size="sm"
      onClose={requestClose}
      footer={footer}
    >
      <div className="oauth-dialog-body">
        <div className="oauth-provider-mark">
          <ProviderMark provider={provider} size={30} />
        </div>

        {error ? (
          <>
            <div className="oauth-error-icon">
              <CircleAlert size={26} />
            </div>
            <h3>Sign-in did not complete</h3>
            <p className="oauth-error-text" role="alert">
              {error}
            </p>
            {errorCode ? <span className="oauth-error-code">{errorCode}</span> : null}
            <p className="oauth-help-text">
              You can close this dialog and check your OAuth app settings in Account &amp; sync. Nothing about your
              saved computers has changed.
            </p>
          </>
        ) : (
          <>
            <h3>Continue with {providerName}</h3>
            <p>
              Your browser handles the sign-in. NexaLeap Box only receives an access token to store a configuration
              backup in your own cloud app folder.
            </p>

            {event?.kind === 'device-code' && event.userCode ? (
              <>
                <div className="oauth-device-code-box">
                  <span>Enter this one-time code</span>
                  <strong aria-label={`One-time code ${event.userCode}`}>{event.userCode}</strong>
                  <button type="button" className="btn btn-ghost btn-sm" onClick={() => void copyCode()}>
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                    {copied ? 'Copied' : 'Copy code'}
                  </button>
                </div>
                <p className="oauth-help-text">
                  We opened {providerName} in your browser. If it did not open, use the button below and enter the code
                  there. Keep this window open — it will update by itself.
                </p>
                <button type="button" className="btn btn-secondary" onClick={openSignInPage}>
                  <ExternalLink size={15} />
                  Open sign-in page
                </button>
              </>
            ) : null}

            {event?.kind === 'browser-waiting' ? (
              <>
                <p className="oauth-help-text">
                  {event.message || 'Complete the sign-in in the browser that just opened. This window will continue automatically.'}
                </p>
                <button type="button" className="btn btn-secondary" onClick={openSignInPage}>
                  <ExternalLink size={15} />
                  Reopen sign-in page
                </button>
              </>
            ) : null}

            {!event ? (
              <div className="oauth-waiting">
                <LoaderCircle size={18} className="spin" />
                Preparing secure sign-in…
              </div>
            ) : (
              <div className="oauth-waiting">
                <LoaderCircle size={18} className="spin" />
                {canceledByUser ? 'Canceling…' : 'Waiting for you to finish in the browser…'}
              </div>
            )}
          </>
        )}

        <div className="oauth-security">
          <ShieldCheck size={15} />
          NexaLeap Box never sees your {providerName} password.
        </div>
      </div>
    </Modal>
  );
}
