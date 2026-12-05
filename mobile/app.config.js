module.exports = ({ config }) => {
  const version = (process.env.SAKHINIDHI_VERSION || config.version || '').trim();
  const versionCodeValue = process.env.SAKHINIDHI_VERSION_CODE
    || process.env.GITHUB_RUN_NUMBER
    || process.env.EAS_BUILD_NUMBER
    || config.android?.versionCode;
  const versionCodeText = String(versionCodeValue || '');

  if (!/^[0-9A-Za-z][0-9A-Za-z.+_-]{0,63}$/.test(version)) {
    throw new Error(`Invalid Android version name: "${version}".`);
  }
  if (!/^[1-9]\d*$/.test(versionCodeText)) {
    throw new Error(`Invalid Android version code: "${versionCodeText}".`);
  }

  const versionCode = Number(versionCodeText);
  if (!Number.isSafeInteger(versionCode) || versionCode > 2100000000) {
    throw new Error(`Android version code must be between 1 and 2100000000; received "${versionCodeText}".`);
  }

  return {
    ...config,
    version,
    android: {
      ...config.android,
      versionCode
    }
  };
};
