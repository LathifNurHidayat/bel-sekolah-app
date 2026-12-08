import type { SchoolBellAPI } from '@shared/contracts/api';

declare global {
  interface Window {
    schoolBellAPI?: SchoolBellAPI;
  }
}

export {};
