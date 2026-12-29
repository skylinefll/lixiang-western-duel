const preparedMediaURLs = new Map();
export const assetURL = path => preparedMediaURLs.get(path) || globalThis.WESTERN_EMBEDDED_ASSETS?.[path] || path;
export const cacheMediaURL = (path, url) => preparedMediaURLs.set(path, url);
