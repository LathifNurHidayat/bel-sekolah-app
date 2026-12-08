import type { AppStatus, IpcResponse, SystemPingResult } from '@shared/contracts/ipc';
import type { SystemPingInput } from '@shared/schemas/ipc';

export interface AppRuntimeInfo {
  name: string;
  platform: NodeJS.Platform;
  versions: {
    electron: string;
    chrome: string;
    node: string;
  };
}

export interface SchoolBellAPI {
  app: {
    getRuntimeInfo(): AppRuntimeInfo;
    getStatus(): Promise<IpcResponse<AppStatus>>;
  };
  system: {
    ping(input: SystemPingInput): Promise<IpcResponse<SystemPingResult>>;
  };
}
