// Public web deployment (landing page, bank dashboard links, sync API)
export const WEB_APP_URL = (process.env.EXPO_PUBLIC_WEB_URL || 'https://sakhi-nidhi.vercel.app').replace(/\/+$/, '');
