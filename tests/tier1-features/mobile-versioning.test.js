import { createRequire } from 'node:module';
import { afterEach, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);
const configureMobileApp = require('../../mobile/app.config.js');
const baseConfig = {
  version: '1.0.0',
  android: {
    package: 'org.sakhinidhi.app',
    versionCode: 1
  }
};

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('Mobile Android release versioning', () => {
  it('uses the workflow run number when no Android version code override is supplied', () => {
    vi.stubEnv('SAKHINIDHI_VERSION', '');
    vi.stubEnv('SAKHINIDHI_VERSION_CODE', '');
    vi.stubEnv('GITHUB_RUN_NUMBER', '54');
    vi.stubEnv('EAS_BUILD_NUMBER', '');

    const config = configureMobileApp({ config: baseConfig });

    expect(config.version).toBe('1.0.0');
    expect(config.android.versionCode).toBe(54);
  });

  it('applies explicit version name and code overrides', () => {
    vi.stubEnv('SAKHINIDHI_VERSION', '1.2.0-rc.1');
    vi.stubEnv('SAKHINIDHI_VERSION_CODE', '75');

    const config = configureMobileApp({ config: baseConfig });

    expect(config.version).toBe('1.2.0-rc.1');
    expect(config.android.versionCode).toBe(75);
  });

  it('rejects invalid Android version codes', () => {
    vi.stubEnv('SAKHINIDHI_VERSION_CODE', '0');

    expect(() => configureMobileApp({ config: baseConfig }))
      .toThrow('Invalid Android version code');
  });
});
