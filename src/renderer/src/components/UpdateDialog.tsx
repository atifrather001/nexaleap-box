import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, CircleAlert, Download, LoaderCircle } from 'lucide-react';
import type { UpdateCheckResult } from '@shared/types';
import { call, messageFrom } from '../lib/api';
import { Modal } from './Modal';

type UpdateState =
  | { step: 'checking' }
  | { step: 'result'; result: UpdateCheckResult }
  | { step: 'downloading'; percent: number }
  | { step: 'opening' }
  | { step: 'failed'; message: string };

export interface UpdateDialogProps {
  version: string;
  releasesUrl: string;
  onClose: () => void;
}

export function UpdateDialog({ version, releasesUrl, onClose }: UpdateDialogProps): React.JSX.Element {
  const [state, setState] = useState<UpdateState>({ step: 'checking' });

  const check = useCallback(async (): Promise<void> => {
    setState({ step: 'checking' });
    try {
      setState({ step: 'result', result: await call(window.nexaleap.checkForUpdates()) });
    } catch (error) {
      setState({ step: 'failed', message: messageFrom(error, 'Could not check for updates.') });
    }
  }, []);

  useEffect(() => {
    void check();
    const stopListening = window.nexaleap.onUpdateProgress((percent) => {
      setState((current) => (current.step === 'downloading' ? { step: 'downloading', percent } : current));
    });
    return () => {
      stopListening();
      void window.nexaleap.cancelUpdate().catch(() => undefined);
    };
  }, [check]);

  const install = async (): Promise<void> => {
    setState({ step: 'downloading', percent: 0 });
    try {
      const { started } = await call(window.nexaleap.installUpdate());
      if (started) setState({ step: 'opening' });
    } catch (error) {
      setState({ step: 'failed', message: messageFrom(error, 'The update could not be installed.') });
    }
  };

  const available = state.step === 'result' && state.result.status === 'available';
  const busy = state.step === 'checking' || state.step === 'downloading' || state.step === 'opening';

  return (
    <Modal
      title="Check for updates"
      size="sm"
      onClose={onClose}
      className="update-modal"
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {state.step === 'downloading' ? 'Cancel' : available ? 'Later' : 'Close'}
          </button>
          {available ? (
            <button type="button" className="btn btn-primary" onClick={() => void install()}>
              <Download size={16} />
              Download and install
            </button>
          ) : null}
          {state.step === 'failed' ? (
            <button type="button" className="btn btn-primary" onClick={() => void check()}>
              Try again
            </button>
          ) : null}
        </>
      }
    >
      <div className="update-body" role="status">
        {busy ? <LoaderCircle size={26} className="spin" /> : null}
        {state.step === 'checking' ? <p>Checking GitHub for a newer version…</p> : null}
        {state.step === 'result' && state.result.status === 'current' ? (
          <>
            <CheckCircle2 size={26} />
            <p>
              <strong>You have the latest version.</strong>
            </p>
            <p>NexaLeap Box {version}</p>
          </>
        ) : null}
        {state.step === 'result' && state.result.status !== 'current' ? (
          <>
            <Download size={26} />
            <p>
              <strong>NexaLeap Box {state.result.latestVersion} is available.</strong>
            </p>
            <p>You have {version}.</p>
            {available ? (
              <p>NexaLeap Box closes when the installer opens. Your saved computers and settings are kept.</p>
            ) : (
              <p>Its installer is not ready yet. Try again in a few minutes.</p>
            )}
          </>
        ) : null}
        {state.step === 'downloading' ? (
          <>
            <p>Downloading the update… {state.percent}%</p>
            <progress max={100} value={state.percent} aria-label="Download progress" />
          </>
        ) : null}
        {state.step === 'opening' ? <p>Opening the installer. Follow its steps to finish the update.</p> : null}
        {state.step === 'failed' ? (
          <>
            <CircleAlert size={26} />
            <p>{state.message}</p>
            <button
              type="button"
              className="inline-link"
              onClick={() => void window.nexaleap.openExternal(releasesUrl).catch(() => undefined)}
            >
              Open the downloads page
            </button>
          </>
        ) : null}
      </div>
    </Modal>
  );
}
