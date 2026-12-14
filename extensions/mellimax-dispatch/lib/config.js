(function (root) {
  "use strict";
  root.MelliMaxDispatch = Object.assign(root.MelliMaxDispatch || {}, {
    CHANNEL: "mellimax-dispatch",
    STORAGE_KEY: "mellimax.dispatch.order",
    STORAGE_TTL_MS: 12 * 60 * 60 * 1000,
    HOSTS: Object.freeze({
      store: Object.freeze(["https://mellimax.shop/*", "https://*.mellimax-shop.pages.dev/*"]),
      supplier: Object.freeze(["https://*.aliexpress.com/*"]),
    }),
  });
})(typeof globalThis !== "undefined" ? globalThis : this);
