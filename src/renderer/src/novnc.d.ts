declare module '@novnc/novnc' {
  export interface RfbCredentials {
    username?: string;
    password?: string;
    target?: string;
  }

  export interface RfbOptions {
    shared?: boolean;
    credentials?: RfbCredentials;
    wsProtocols?: string[];
    repeaterID?: string;
  }

  export interface RfbDisconnectDetail {
    clean: boolean;
  }

  export interface RfbSecurityFailureDetail {
    status: number;
    reason?: string;
  }

  export interface RfbCredentialsRequiredDetail {
    types: string[];
  }

  export interface RfbClipboardDetail {
    text: string;
  }

  export interface RfbDesktopNameDetail {
    name: string;
  }

  export interface RfbServerVerificationDetail {
    type: string;
    publickey?: Uint8Array;
  }

  export interface RfbCursorImage {
    rgbaPixels: Uint8Array;
    w: number;
    h: number;
    hotx: number;
    hoty: number;
  }

  export default class RFB extends EventTarget {
    static cursors?: { none: RfbCursorImage; dot: RfbCursorImage };
    constructor(target: HTMLElement, urlOrChannel: string | WebSocket, options?: RfbOptions);
    background: string;
    clipViewport: boolean;
    compressionLevel: number;
    dragViewport: boolean;
    focusOnClick: boolean;
    qualityLevel: number;
    resizeSession: boolean;
    scaleViewport: boolean;
    showDotCursor: boolean;
    viewOnly: boolean;
    readonly clippingViewport: boolean;
    readonly capabilities: { power?: boolean; [key: string]: boolean | undefined };
    disconnect(): void;
    approveServer(): void;
    sendCredentials(credentials: RfbCredentials): void;
    clipboardPasteFrom(text: string): void;
    focus(): void;
    blur(): void;
    sendCtrlAltDel(): void;
    sendKey(keysym: number, code?: string, down?: boolean): void;
    getImageData(): ImageData;
    toDataURL(type?: string, encoderOptions?: number): string;
  }
}
