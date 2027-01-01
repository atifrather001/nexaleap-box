import type RFB from '@novnc/novnc';

/**
 * Key codes that macOS Screen Sharing keeps for its own viewer's toolbar. The
 * Mac opens the view directly, whatever its keyboard shortcuts are set to.
 */
export const MAC_ACTIONS = {
  apps: 0x1008fd00,
  desktop: 0x1008fd01,
  missionControl: 0x1008fd02
} as const;

export type MacAction = keyof typeof MAC_ACTIONS;

/** Sends the press alone: the Mac also acts on a release, which would close the view again. */
export function sendMacAction(rfb: Pick<RFB, 'sendKey'>, action: MacAction): void {
  rfb.sendKey(MAC_ACTIONS[action], undefined, true);
}
