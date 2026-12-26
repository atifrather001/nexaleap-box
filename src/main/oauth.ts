import { createHash, randomBytes } from 'node:crypto';
import http from 'node:http';
import type { OAuthEvent, OAuthProvider } from '@shared/types';
import { AppError, errorText } from './errors';
import type { OAuthSession, SecretVault } from './vault';

export interface OAuthClientConfig {
  googleClientId: string;
  microsoftClientId: string;
  microsoftTenant: string;
}

export interface OAuthDependencies {
  vault: SecretVault;
  sendEvent: (event: OAuthEvent) => void;
  openExternal: (url: string) => Promise<void>;
  getConfig: () => OAuthClientConfig;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  id_token?: string;
  error?: string;
  error_description?: string;
  [key: string]: unknown;
}

interface DeviceCodeResponse {
  device_code?: string;
  user_code?: string;
  verification_uri?: string;
  verification_uri_complete?: string;
  expires_in?: number;
  interval?: number;
  message?: string;
  error?: string;
  error_description?: string;
}

interface Identity {
  name: string;
  email: string;
}

const MICROSOFT_SCOPE = 'offline_access openid profile email User.Read Files.ReadWrite.AppFolder';
const GOOGLE_SCOPE = 'openid email profile https://www.googleapis.com/auth/drive.appdata';
const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const DEVICE_FLOW_TIMEOUT_MS = 15 * 60 * 1000;
const GOOGLE_FLOW_TIMEOUT_MS = 5 * 60 * 1000;

function microsoftAuthority(config: OAuthClientConfig): string {
  return `https://login.microsoftonline.com/${encodeURIComponent(config.microsoftTenant || 'common')}/oauth2/v2.0`;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError') ||
    (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'ABORT_ERR')
  );
}

function abortError(): AppError {
  return new AppError('OAUTH_CANCELED', 'Sign-in was canceled.');
}

function cleanProviderMessage(value: unknown, fallback: string): string {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, 400) : fallback;
}

async function readJson(response: Response): Promise<Record<string, unknown>> {
  const text = await response.text();
  try {
    const parsed = JSON.parse(text) as unknown;
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

function mapOAuthError(
  provider: OAuthProvider,
  payload: { error?: unknown; error_description?: unknown; message?: unknown },
  status: number
): AppError {
  const code = typeof payload.error === 'string' ? payload.error : '';
  const description = cleanProviderMessage(
    payload.error_description ?? payload.message ?? payload.error,
    'The sign-in provider did not complete the request.'
  );

  if (code === 'authorization_declined' || code === 'access_denied' || code === 'access_denied_consent') {
    return new AppError('OAUTH_DECLINED', 'Sign-in was declined or canceled at the provider.');
  }
  if (code === 'expired_token') {
    return new AppError('OAUTH_TIMEOUT', 'The sign-in code expired. Start sign-in again.');
  }
  if (code === 'invalid_client' || code === 'unauthorized_client') {
    return new AppError(
      'OAUTH_FAILED',
      `${provider === 'google' ? 'Google' : 'Microsoft'} rejected the OAuth client ID. Check Settings → Account & sync and your provider app registration.`
    );
  }
  if (code === 'invalid_grant') {
    return new AppError('NOT_SIGNED_IN', 'Your sign-in expired. Sign in again to restore cloud sync.');
  }
  return new AppError('OAUTH_FAILED', `${description} (HTTP ${status})`);
}

async function postForm(
  provider: OAuthProvider,
  url: string,
  body: Record<string, string>,
  signal?: AbortSignal
): Promise<{ response: Response; payload: TokenResponse }> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      signal,
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        accept: 'application/json'
      },
      body: new URLSearchParams(body).toString()
    });
  } catch (error) {
    if (isAbortError(error)) throw abortError();
    throw new AppError('OAUTH_FAILED', `Could not contact ${provider === 'google' ? 'Google' : 'Microsoft'} sign-in: ${errorText(error)}`);
  }
  const payload = (await readJson(response)) as TokenResponse;
  if (!response.ok || payload.error) throw mapOAuthError(provider, payload, response.status);
  return { response, payload };
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function decodeJwtIdentity(idToken: string | undefined): Identity | null {
  if (!idToken) return null;
  try {
    const payloadPart = idToken.split('.')[1];
    if (!payloadPart) return null;
    const payload = JSON.parse(Buffer.from(payloadPart, 'base64url').toString('utf8')) as Record<string, unknown>;
    const email =
      (typeof payload.email === 'string' && payload.email) ||
      (typeof payload.preferred_username === 'string' && payload.preferred_username) ||
      '';
    const name = (typeof payload.name === 'string' && payload.name) || email;
    return name || email ? { name, email } : null;
  } catch {
    return null;
  }
}

function sessionFromTokens(
  tokens: TokenResponse,
  identity: Identity,
  previousRefreshToken?: string
): OAuthSession {
  if (!tokens.access_token) {
    throw new AppError('OAUTH_FAILED', 'The sign-in provider did not return an access token.');
  }
  const expiresIn = typeof tokens.expires_in === 'number' && Number.isFinite(tokens.expires_in) ? tokens.expires_in : 3600;
  return {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token || previousRefreshToken || '',
    expiresAt: Date.now() + Math.max(60, expiresIn) * 1000,
    name: identity.name || identity.email || 'Signed-in account',
    email: identity.email
  };
}

/**
 * Handles optional Google and Microsoft sign-in. Both flows are public-client
 * OAuth: Microsoft uses the device-code flow, Google uses Authorization Code
 * with PKCE and a loopback redirect. No client secret is stored in the app.
 */
export class OAuthService {
  private readonly controllers = new Map<OAuthProvider, AbortController>();

  constructor(private readonly deps: OAuthDependencies) {}

  getSignedInSession(provider: OAuthProvider): OAuthSession | undefined {
    return this.deps.vault.getOAuth(provider);
  }

  cancelSignIn(provider: OAuthProvider): boolean {
    const controller = this.controllers.get(provider);
    if (!controller) return false;
    controller.abort();
    return true;
  }

  cancelAll(): void {
    for (const controller of this.controllers.values()) controller.abort();
  }

  signOut(provider?: OAuthProvider): void {
    this.cancelAll();
    if (provider) this.deps.vault.deleteOAuth(provider);
    else this.deps.vault.clearOAuth();
  }

  async signIn(provider: OAuthProvider): Promise<void> {
    const config = this.deps.getConfig();
    if (provider === 'google' && !config.googleClientId) {
      throw new AppError('OAUTH_NOT_CONFIGURED', 'Add a Google OAuth client ID in Settings → Account & sync first.');
    }
    if (provider === 'microsoft' && !config.microsoftClientId) {
      throw new AppError('OAUTH_NOT_CONFIGURED', 'Add a Microsoft OAuth client ID in Settings → Account & sync first.');
    }

    const previous = this.controllers.get(provider);
    if (previous) previous.abort();
    const controller = new AbortController();
    this.controllers.set(provider, controller);

    const timeout = setTimeout(() => controller.abort(), provider === 'google' ? GOOGLE_FLOW_TIMEOUT_MS : DEVICE_FLOW_TIMEOUT_MS);

    try {
      const session =
        provider === 'google'
          ? await this.signInWithGoogle(config, controller.signal)
          : await this.signInWithMicrosoft(config, controller.signal);
      this.deps.vault.setOAuth(provider, session);
      const other: OAuthProvider = provider === 'google' ? 'microsoft' : 'google';
      this.deps.vault.deleteOAuth(other);
    } catch (error) {
      if (isAbortError(error)) {
        const current = this.controllers.get(provider) === controller;
        throw new AppError('OAUTH_CANCELED', current ? 'Sign-in timed out or was canceled.' : 'Sign-in was canceled.');
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      if (this.controllers.get(provider) === controller) this.controllers.delete(provider);
    }
  }

  private async signInWithMicrosoft(config: OAuthClientConfig, signal: AbortSignal): Promise<OAuthSession> {
    const authority = microsoftAuthority(config);
    let tokenPayload: TokenResponse;
    try {
      const response = await fetch(`${authority}/devicecode`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
        body: new URLSearchParams({
          client_id: config.microsoftClientId,
          scope: MICROSOFT_SCOPE
        }).toString()
      });
      const payload = (await readJson(response)) as DeviceCodeResponse;
      if (!response.ok || payload.error) throw mapOAuthError('microsoft', payload, response.status);
      if (!payload.device_code || !payload.user_code || !payload.verification_uri) {
        throw new AppError('OAUTH_FAILED', 'Microsoft returned an incomplete device sign-in response.');
      }
      const verificationUri = payload.verification_uri;
      this.deps.sendEvent({
        provider: 'microsoft',
        kind: 'device-code',
        userCode: payload.user_code,
        verificationUri,
        message: payload.message || `Enter code ${payload.user_code} at ${verificationUri}`,
        expiresInSeconds: typeof payload.expires_in === 'number' ? payload.expires_in : undefined
      });
      try {
        await this.deps.openExternal(payload.verification_uri_complete || verificationUri);
      } catch {
        // The code and URL stay visible in the UI if the system browser cannot be opened.
      }

      let intervalMs = Math.max(5, payload.interval || 5) * 1000;
      const deadline = Date.now() + (payload.expires_in ? payload.expires_in * 1000 : DEVICE_FLOW_TIMEOUT_MS);
      let lastPendingMessage = '';
      let tokens: TokenResponse | null = null;

      while (!tokens) {
        if (signal.aborted) throw abortError();
        if (Date.now() > deadline) throw new AppError('OAUTH_TIMEOUT', 'The Microsoft sign-in code expired. Start sign-in again.');
        await delay(intervalMs, signal);
        if (signal.aborted) throw abortError();

        let response: Response;
        try {
          response = await fetch(`${authority}/token`, {
            method: 'POST',
            signal,
            headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
            body: new URLSearchParams({
              client_id: config.microsoftClientId,
              grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
              device_code: payload.device_code
            }).toString()
          });
        } catch (error) {
          if (isAbortError(error)) throw abortError();
          throw new AppError('OAUTH_FAILED', `Waiting for Microsoft sign-in failed: ${errorText(error)}`);
        }
        const body = (await readJson(response)) as TokenResponse;
        if (response.ok && body.access_token) {
          tokens = body;
          break;
        }
        if (body.error === 'authorization_pending') {
          if (body.error_description && body.error_description !== lastPendingMessage) {
            lastPendingMessage = body.error_description;
          }
          continue;
        }
        if (body.error === 'slow_down') {
          intervalMs += 5000;
          continue;
        }
        throw mapOAuthError('microsoft', body, response.status);
      }

      tokenPayload = tokens;
    } catch (error) {
      if (isAbortError(error)) throw abortError();
      throw error;
    }

    const identity = await this.microsoftIdentity(tokenPayload, signal);
    return sessionFromTokens(tokenPayload, identity);
  }

  private async microsoftIdentity(tokens: TokenResponse, signal: AbortSignal): Promise<Identity> {
    if (tokens.access_token) {
      try {
        const response = await fetch(
          'https://graph.microsoft.com/v1.0/me?$select=displayName,userPrincipalName,mail',
          { signal, headers: { authorization: `Bearer ${tokens.access_token}`, accept: 'application/json' } }
        );
        if (response.ok) {
          const payload = (await readJson(response)) as Record<string, unknown>;
          const email =
            (typeof payload.mail === 'string' && payload.mail) ||
            (typeof payload.userPrincipalName === 'string' && payload.userPrincipalName) ||
            '';
          const name = (typeof payload.displayName === 'string' && payload.displayName) || email;
          if (email || name) return { name, email };
        }
      } catch (error) {
        if (isAbortError(error)) throw abortError();
        // Fall back to the ID token claims.
      }
    }
    return decodeJwtIdentity(tokens.id_token) ?? { name: 'Microsoft account', email: '' };
  }

  private async signInWithGoogle(config: OAuthClientConfig, signal: AbortSignal): Promise<OAuthSession> {
    const codeVerifier = randomBytes(64).toString('base64url');
    const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
    const state = randomBytes(24).toString('base64url');

    let callbackResolve: (code: string) => void = () => undefined;
    let callbackReject: (error: Error) => void = () => undefined;
    const callbackPromise = new Promise<string>((resolve, reject) => {
      callbackResolve = resolve;
      callbackReject = reject;
    });
    // Avoid an unhandled rejection if the server closes before the await below.
    callbackPromise.catch(() => undefined);

    const server = http.createServer((request, response) => {
      try {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        if (url.pathname !== '/callback') {
          response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
          response.end('Not found');
          return;
        }
        const error = url.searchParams.get('error');
        if (error) {
          callbackReject(
            new AppError(
              error === 'access_denied' ? 'OAUTH_DECLINED' : 'OAUTH_FAILED',
              error === 'access_denied'
                ? 'Google sign-in was canceled.'
                : cleanProviderMessage(url.searchParams.get('error_description') ?? error, 'Google sign-in failed.')
            )
          );
          this.writeBrowserResult(response, false, 'Sign-in was not completed. You can close this tab and return to NexaLeap Box.');
          return;
        }
        if (url.searchParams.get('state') !== state) {
          callbackReject(new AppError('OAUTH_FAILED', 'Google sign-in returned an invalid state value. Please try again.'));
          this.writeBrowserResult(response, false, 'That sign-in response could not be verified. You can close this tab.');
          return;
        }
        const code = url.searchParams.get('code');
        if (!code) {
          callbackReject(new AppError('OAUTH_FAILED', 'Google sign-in did not return an authorization code.'));
          this.writeBrowserResult(response, false, 'Sign-in did not complete. You can close this tab.');
          return;
        }
        callbackResolve(code);
        this.writeBrowserResult(response, true, 'You are signed in. Return to NexaLeap Box to continue.');
      } catch (error) {
        callbackReject(new AppError('OAUTH_FAILED', `Google sign-in callback failed: ${errorText(error)}`));
        try {
          response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' });
          response.end('Sign-in failed.');
        } catch {
          // The browser connection may already be closed.
        }
      }
    });

    const onAbort = (): void => {
      callbackReject(abortError());
      server.close();
    };
    signal.addEventListener('abort', onAbort, { once: true });

    try {
      await new Promise<void>((resolve, reject) => {
        server.once('error', (error) => reject(new AppError('OAUTH_FAILED', `Could not start the local sign-in listener: ${error.message}`)));
        server.listen(0, '127.0.0.1', () => resolve());
      });
      const address = server.address();
      if (!address || typeof address === 'string') {
        throw new AppError('OAUTH_FAILED', 'Could not determine the local sign-in listener port.');
      }
      const redirectUri = `http://127.0.0.1:${address.port}/callback`;
      const authorizationUrl = new URL(GOOGLE_AUTH_ENDPOINT);
      authorizationUrl.searchParams.set('client_id', config.googleClientId);
      authorizationUrl.searchParams.set('redirect_uri', redirectUri);
      authorizationUrl.searchParams.set('response_type', 'code');
      authorizationUrl.searchParams.set('scope', GOOGLE_SCOPE);
      authorizationUrl.searchParams.set('state', state);
      authorizationUrl.searchParams.set('code_challenge', codeChallenge);
      authorizationUrl.searchParams.set('code_challenge_method', 'S256');
      authorizationUrl.searchParams.set('access_type', 'offline');
      authorizationUrl.searchParams.set('prompt', 'consent');
      authorizationUrl.searchParams.set('include_granted_scopes', 'true');

      this.deps.sendEvent({
        provider: 'google',
        kind: 'browser-waiting',
        message: 'Complete Google sign-in in the browser window that just opened. This window will update when you return.',
        verificationUri: authorizationUrl.toString()
      });

      try {
        await this.deps.openExternal(authorizationUrl.toString());
      } catch (error) {
        throw new AppError('OAUTH_FAILED', `Could not open your browser for Google sign-in: ${errorText(error)}`);
      }

      const code = await Promise.race([
        callbackPromise,
        delay(GOOGLE_FLOW_TIMEOUT_MS, signal).then(() => {
          throw new AppError('OAUTH_TIMEOUT', 'Google sign-in timed out. Start sign-in again.');
        })
      ]);

      let tokenPayload: TokenResponse;
      try {
        const result = await postForm(
          'google',
          GOOGLE_TOKEN_ENDPOINT,
          {
            code,
            client_id: config.googleClientId,
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
            code_verifier: codeVerifier
          },
          signal
        );
        tokenPayload = result.payload;
      } catch (error) {
        if (isAbortError(error)) throw abortError();
        throw error;
      }
      if (!tokenPayload.access_token) {
        throw new AppError('OAUTH_FAILED', 'Google did not return an access token.');
      }

      let identity = decodeJwtIdentity(tokenPayload.id_token);
      if (!identity?.email) {
        try {
          const response = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
            signal,
            headers: { authorization: `Bearer ${tokenPayload.access_token}`, accept: 'application/json' }
          });
          if (response.ok) {
            const payload = (await readJson(response)) as Record<string, unknown>;
            const email = (typeof payload.email === 'string' && payload.email) || '';
            const name = (typeof payload.name === 'string' && payload.name) || email;
            if (name || email) identity = { name, email };
          }
        } catch (error) {
          if (isAbortError(error)) throw abortError();
          // The ID token claims remain a usable identity fallback.
        }
      }

      return sessionFromTokens(tokenPayload, identity ?? { name: 'Google account', email: '' });
    } finally {
      signal.removeEventListener('abort', onAbort);
      server.close();
    }
  }

  private writeBrowserResult(response: http.ServerResponse, success: boolean, message: string): void {
    const title = success ? 'NexaLeap Box is signed in' : 'NexaLeap Box sign-in';
    const accent = success ? '#147552' : '#a23951';
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#101827;color:#ecf3fa;font-family:'Segoe UI',system-ui,sans-serif}.card{max-width:440px;margin:24px;padding:32px;border:1px solid #34465c;border-radius:20px;background:#192537;box-shadow:0 24px 80px rgba(0,0,0,.35)}.mark{width:48px;height:48px;border-radius:14px;display:grid;place-items:center;background:${accent};font-weight:800;font-size:22px}h1{font-size:24px;margin:20px 0 10px}p{line-height:1.6;color:#9fb0c8;margin:0}</style></head><body><main class="card"><div class="mark">N</div><h1>${title}</h1><p>${message}</p></main></body></html>`;
    response.writeHead(success ? 200 : 400, {
      'content-type': 'text/html; charset=utf-8',
      'cache-control': 'no-store',
      'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'",
      'referrer-policy': 'no-referrer'
    });
    response.end(html);
  }

  /**
   * Refresh when necessary and return a valid access token. The refresh token is
   * rotated in the vault so cloud calls can keep working across app restarts.
   */
  async getValidAccessToken(provider: OAuthProvider): Promise<{ token: string; session: OAuthSession; config: OAuthClientConfig }> {
    const config = this.deps.getConfig();
    const session = this.deps.vault.getOAuth(provider);
    if (!session) throw new AppError('NOT_SIGNED_IN', 'Sign in with Google or Microsoft to use cloud sync.');
    if (session.expiresAt > Date.now() + 60_000) return { token: session.accessToken, session, config };

    if (!session.refreshToken) {
      this.deps.vault.deleteOAuth(provider);
      throw new AppError('NOT_SIGNED_IN', 'Your sign-in expired and cannot be refreshed. Sign in again.');
    }

    let response: Response;
    if (provider === 'google') {
      if (!config.googleClientId) {
        throw new AppError('OAUTH_NOT_CONFIGURED', 'Add a Google OAuth client ID in Settings → Account & sync first.');
      }
      try {
        response = await fetch(GOOGLE_TOKEN_ENDPOINT, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
          body: new URLSearchParams({
            client_id: config.googleClientId,
            refresh_token: session.refreshToken,
            grant_type: 'refresh_token'
          }).toString(),
          signal: AbortSignal.timeout(30_000)
        });
      } catch (error) {
        throw new AppError('OAUTH_FAILED', `Could not refresh Google sign-in: ${errorText(error)}`);
      }
    } else {
      if (!config.microsoftClientId) {
        throw new AppError('OAUTH_NOT_CONFIGURED', 'Add a Microsoft OAuth client ID in Settings → Account & sync first.');
      }
      try {
        response = await fetch(`${microsoftAuthority(config)}/token`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
          body: new URLSearchParams({
            client_id: config.microsoftClientId,
            refresh_token: session.refreshToken,
            grant_type: 'refresh_token',
            scope: MICROSOFT_SCOPE
          }).toString(),
          signal: AbortSignal.timeout(30_000)
        });
      } catch (error) {
        throw new AppError('OAUTH_FAILED', `Could not refresh Microsoft sign-in: ${errorText(error)}`);
      }
    }

    const payload = (await readJson(response)) as TokenResponse;
    if (!response.ok || payload.error) {
      const mapped = mapOAuthError(provider, payload, response.status);
      if (mapped.code === 'NOT_SIGNED_IN') this.deps.vault.deleteOAuth(provider);
      throw mapped;
    }
    const refreshed = sessionFromTokens(payload, { name: session.name, email: session.email }, session.refreshToken);
    this.deps.vault.setOAuth(provider, refreshed);
    return { token: refreshed.accessToken, session: refreshed, config };
  }
}

export { isAbortError };
