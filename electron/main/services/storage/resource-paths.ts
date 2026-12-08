import { join } from 'node:path';

export interface ResourcePathOptions {
  isPackaged: boolean;
  appPath: string;
  resourcesPath: string;
}

/** Resolves a file inside the application's resources directory for dev and packaged builds. */
export function resolveResourcePath(fileName: string, options: ResourcePathOptions): string {
  if (options.isPackaged) {
    return join(options.resourcesPath, 'resources', fileName);
  }
  return join(options.appPath, 'resources', fileName);
}
