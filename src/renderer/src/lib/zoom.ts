import type RFB from '@novnc/novnc';

/** 'fit' follows the window size. A number is the size of a remote pixel: 1 is the actual size. */
export type Zoom = 'fit' | number;

const ZOOM_STEPS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2, 2.5, 3, 4];

/** The next step up or down, or null at the end of the range. */
export function nextZoom(scale: number, direction: 'in' | 'out'): number | null {
  // Fitting gives uneven sizes such as 0.998, which should count as the step beside them.
  if (direction === 'in') return ZOOM_STEPS.find((step) => step > scale * 1.01) ?? null;
  return ZOOM_STEPS.findLast((step) => step < scale * 0.99) ?? null;
}

interface Display {
  scale: number;
  _viewportLoc: { x: number; y: number; w: number; h: number };
  viewportChangePos(deltaX: number, deltaY: number): void;
}

interface RfbInternals {
  _display?: Display;
  _screenSize?: () => { w: number; h: number };
  _updateScale?: () => void;
}

/** noVNC can only fit the window or show the actual size. This adds the sizes between and beyond. */
export class RemoteZoom {
  private zoom: Zoom = 'fit';

  private constructor(
    private readonly rfb: RFB,
    private readonly display: Display,
    private readonly move: (deltaX: number, deltaY: number) => void
  ) {}

  /** Returns null, and changes nothing, if noVNC's internals are not the expected ones. */
  static install(rfb: RFB): RemoteZoom | null {
    const internals = rfb as unknown as RfbInternals;
    const { _display: display, _screenSize: screenSize, _updateScale: updateScale } = internals;
    if (!display?.viewportChangePos || !display._viewportLoc || !screenSize || !updateScale) return null;

    const move = display.viewportChangePos.bind(display);
    const remote = new RemoteZoom(rfb, display, move);
    // The part of the remote screen that fits in the window shrinks as the picture grows.
    internals._screenSize = () => {
      const size = screenSize.call(rfb);
      return remote.zoom === 'fit' ? size : { w: size.w / remote.zoom, h: size.h / remote.zoom };
    };
    internals._updateScale = () => {
      if (remote.zoom === 'fit') updateScale.call(rfb);
      else display.scale = remote.zoom;
    };
    // Dragging is measured in window pixels, but the picture moves in whole remote ones.
    let restX = 0;
    let restY = 0;
    display.viewportChangePos = (deltaX, deltaY) => {
      const scale = remote.zoom === 'fit' ? 1 : remote.zoom;
      const x = deltaX / scale + restX;
      const y = deltaY / scale + restY;
      restX = x - Math.trunc(x);
      restY = y - Math.trunc(y);
      move(Math.trunc(x), Math.trunc(y));
    };
    // Dragging moves the picture only while part of it is out of view. Otherwise it belongs to the remote computer.
    rfb.addEventListener('clippingviewport', (event) => {
      rfb.dragViewport = (event as CustomEvent<boolean>).detail;
    });
    return remote;
  }

  /** The size shown now, also while fitting the window. */
  get scale(): number {
    return this.display.scale;
  }

  set(zoom: Zoom): void {
    const view = this.display._viewportLoc;
    const centreX = view.x + view.w / 2;
    const centreY = view.y + view.h / 2;
    this.zoom = zoom;
    this.rfb.scaleViewport = zoom === 'fit';
    this.rfb.clipViewport = zoom !== 'fit';
    if (zoom !== 'fit') this.move(centreX - view.w / 2 - view.x, centreY - view.h / 2 - view.y);
  }
}
