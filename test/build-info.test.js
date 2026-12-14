import { describe, it, expect } from 'vitest';
import worker, { APP_VERSION, buildInfo } from '../src';

const page = async (env) =>
  (await worker.fetch(new Request('http://worker/'), env)).text();

describe('build info badge', () => {
  it('shows version, updated date and short commit when deployed', async () => {
    const html = await page({ GIT_SHA: '1119d2fa4c22', GIT_DATE: '2026-12-14' });
    expect(html).toContain(`v${APP_VERSION} · updated 2026-12-14 · 1119d2f`);
    expect(html).not.toContain('__BUILD_INFO__');
  });

  it('shows only the version without build args', async () => {
    expect(buildInfo({})).toBe(`v${APP_VERSION}`);
    expect(buildInfo({ GIT_SHA: '', GIT_DATE: '' })).toBe(`v${APP_VERSION}`);
  });

  it('ignores malformed values rather than injecting them into the page', () => {
    expect(buildInfo({ GIT_SHA: '<script>', GIT_DATE: '14 Dec<b>' })).toBe(`v${APP_VERSION}`);
  });
});
