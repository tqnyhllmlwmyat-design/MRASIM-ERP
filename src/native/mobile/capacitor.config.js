const value = process.env.MRASIM_PREVIEW_URL;
if (!value) throw new Error('Set MRASIM_PREVIEW_URL to a trusted HTTPS installation of MRASIM.');
const endpoint = new URL(value);
if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.search || endpoint.hash) {
    throw new Error('Use a trusted HTTPS base URL without credentials, queries, or fragments.');
}

export default {
    appId: 'org.mrasim.preview',
    appName: 'مراسيم',
    webDir: 'www',
    loggingBehavior: 'none',
    server: {url: endpoint.href, cleartext: false},
    android: {allowMixedContent: false, webContentsDebuggingEnabled: false},
    ios: {limitsNavigationsToAppBoundDomains: true},
};
