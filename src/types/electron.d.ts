export {};

import type { Iv300DesktopBridge } from '../../electron/ipc.ts';

declare global {
  interface Window {
    iv300Desktop?: Iv300DesktopBridge;
  }
}
