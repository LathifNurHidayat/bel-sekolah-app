import { describe, expect, it } from 'vitest';
import { APP_ID, APP_NAME } from '@shared/constants/app';

describe('Application foundation constants', () => {
  it('defines expected application metadata', () => {
    expect(APP_NAME).toBe('School Bell Scheduler');
    expect(APP_ID).toBe('school-bell-scheduler');
  });
});
