/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "0e422e1d6c1f5b90f2b10ea6fdf9d2b4"
  }, {
    "url": "pwa-512x512.png",
    "revision": "66165d1cc9aba9dc8abc827670fbf11b"
  }, {
    "url": "pwa-192x192.png",
    "revision": "e71811a49cb9f7b29e08ea3c0da01b41"
  }, {
    "url": "index.html",
    "revision": "3847261d5770e65018eb8bec9ad1821a"
  }, {
    "url": "icon.svg",
    "revision": "ffc22478c880ed77a2a061d6bbfa852e"
  }, {
    "url": "favicon.ico",
    "revision": "335656765381c28facbfb87ca51123c9"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "8579097f9bc0c8bf8d739379eae3f130"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/web-DJ10WRW0.js",
    "revision": null
  }, {
    "url": "assets/web-BXzr9tWd.js",
    "revision": null
  }, {
    "url": "assets/purify.es-Dzkdzyfv.js",
    "revision": null
  }, {
    "url": "assets/index.es-f0G75Ef7.js",
    "revision": null
  }, {
    "url": "assets/index-Xtp0mm5j.js",
    "revision": null
  }, {
    "url": "assets/index--K8Lf3Rz.css",
    "revision": null
  }, {
    "url": "assets/html2canvas-CqFoB_Iz.js",
    "revision": null
  }, {
    "url": "assets/aistudio/image_84a55bfa.png",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "8579097f9bc0c8bf8d739379eae3f130"
  }, {
    "url": "icon.svg",
    "revision": "ffc22478c880ed77a2a061d6bbfa852e"
  }, {
    "url": "pwa-192x192.png",
    "revision": "e71811a49cb9f7b29e08ea3c0da01b41"
  }, {
    "url": "pwa-512x512.png",
    "revision": "66165d1cc9aba9dc8abc827670fbf11b"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "0e422e1d6c1f5b90f2b10ea6fdf9d2b4"
  }, {
    "url": "manifest.webmanifest",
    "revision": "0a1035ae03727271491f2aa94b2d05a3"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));

}));
