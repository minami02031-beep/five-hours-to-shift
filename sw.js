/* 교대까지 다섯 시간 — Service Worker
 * - HTML(탐색 요청): network-first (업데이트가 바로 보이도록)
 * - 이미지·아이콘: cache-first (오프라인에서도 장면이 깨지지 않도록)
 * - 그 밖의 정적 파일(매니페스트 등): network-first → 캐시 폴백
 * - 서버로 보내는 요청은 없음. localStorage 세이브는 건드리지 않는다.
 */
'use strict';

var VERSION = 'v1-2026-12-31';
var CACHE_PREFIX = 'five-hours-';
var CACHE = CACHE_PREFIX + VERSION;
var SCOPE = new URL('./', self.location.href).href;

var PRECACHE = [
  './',
  'index.html',
  'privacy.html',
  'manifest.json',
  'favicon.png',
  'apple-touch-icon.png',
  'og-image.jpg',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-512-maskable.png',
  'icons/tile-300.png',
  'img/aisle_dark.webp',
  'img/backroom_door.webp',
  'img/backroom_light.webp',
  'img/bottle_in_fridge.webp',
  'img/cash_drawer.webp',
  'img/cctv_monitor.webp',
  'img/counter_docs.webp',
  'img/counter_phone.webp',
  'img/door_figure.webp',
  'img/door_footprints.webp',
  'img/entrance_bell.webp',
  'img/fridge_handprint.webp',
  'img/fridge_open.webp',
  'img/grandma.webp',
  'img/lunchboxes.webp',
  'img/pos_monitor.webp',
  'img/salt_bag.webp',
  'img/store_wide.webp',
  'img/street_dawn.webp',
  'img/wet_parcel.webp'
];

function absolute(path) {
  return new URL(path, SCOPE).href;
}

self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE).then(function (cache) {
      // 개별 실패가 설치는 막지 않게 한다 (한 파일이 잠깐 실패해도 나머지는 캐시).
      return Promise.all(
        PRECACHE.map(function (path) {
          return cache
            .add(new Request(absolute(path), { cache: 'reload' }))
            .catch(function () { /* ignore single-file failure */ });
        })
      );
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(
        keys
          .filter(function (key) { return key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE; })
          .map(function (key) { return caches.delete(key); })
      );
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isHTMLRequest(request, url) {
  if (request.mode === 'navigate' || request.destination === 'document') return true;
  if (url.pathname.slice(-1) === '/') return true;
  return /\.html?$/i.test(url.pathname);
}

function isImageRequest(request, url) {
  if (request.destination === 'image') return true;
  return /\.(png|jpe?g|webp|gif|svg|ico)$/i.test(url.pathname);
}

function offlineNotice() {
  var html = '<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<meta name="theme-color" content="#0d0f0e"><title>오프라인 — 교대까지 다섯 시간</title>' +
    '<style>html,body{margin:0;height:100%;background:#0d0f0e;color:#dde3d2;' +
    'font-family:system-ui,-apple-system,"Apple SD Gothic Neo","Noto Sans KR",sans-serif}' +
    'main{min-height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;' +
    'text-align:center;padding:24px;box-sizing:border-box}' +
    'h1{font-size:20px;color:#c8d6a0;margin:0 0 10px}' +
    'p{font-size:14px;line-height:1.7;color:#96a28f;margin:0 0 18px;max-width:30em}' +
    'button{font:inherit;font-size:14px;color:#dde3d2;background:#131715;border:1px solid #34413a;' +
    'border-radius:999px;padding:10px 18px;cursor:pointer}</style></head><body><main>' +
    '<h1>지금은 오프라인입니다</h1>' +
    '<p>인터넷 연결을 확인한 뒤 다시 시도해 주세요. 한 번이라도 열어 본 적이 있다면 연결 없이도 플레이할 수 있습니다.</p>' +
    '<button type="button" onclick="location.reload()">다시 시도</button>' +
    '</main></body></html>';
  return new Response(html, {
    status: 503,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
  });
}

function fetchWithTimeout(request, ms) {
  return new Promise(function (resolve, reject) {
    var timer = setTimeout(function () { reject(new Error('timeout')); }, ms);
    fetch(request).then(function (response) {
      clearTimeout(timer);
      resolve(response);
    }, function (error) {
      clearTimeout(timer);
      reject(error);
    });
  });
}

function networkFirst(request) {
  return caches.open(CACHE).then(function (cache) {
    var network = fetchWithTimeout(request, 5000).then(function (response) {
      if (response && response.ok && response.type === 'basic') {
        cache.put(request, response.clone()).catch(function () {});
      }
      return response;
    });
    return network.catch(function () {
      return cache.match(request, { ignoreSearch: true }).then(function (cached) {
        if (cached) return cached;
        var url = new URL(request.url);
        // 루트 탐색이면 캐시된 첫 화면으로, 그 밖의 HTML이면 오프라인 안내 화면으로.
        if (request.mode === 'navigate' && (url.pathname === new URL(SCOPE).pathname || url.pathname === new URL(SCOPE).pathname + 'index.html')) {
          return cache.match(absolute('index.html')).then(function (index) {
            return index || offlineNotice();
          });
        }
        if (request.mode === 'navigate') return offlineNotice();
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    });
  });
}

function cacheFirst(request) {
  return caches.open(CACHE).then(function (cache) {
    return cache.match(request, { ignoreSearch: true }).then(function (cached) {
      if (cached) return cached;
      return fetch(request).then(function (response) {
        if (response && response.ok && response.type === 'basic') {
          cache.put(request, response.clone()).catch(function () {});
        }
        return response;
      }).catch(function () {
        return new Response('', { status: 504, statusText: 'Offline' });
      });
    });
  });
}

self.addEventListener('fetch', function (event) {
  var request = event.request;
  if (request.method !== 'GET') return;
  var url;
  try { url = new URL(request.url); } catch (e) { return; }
  if (url.origin !== self.location.origin) return;
  if (url.href.indexOf(SCOPE) !== 0) return;

  if (isHTMLRequest(request, url)) {
    event.respondWith(networkFirst(request));
  } else if (isImageRequest(request, url)) {
    event.respondWith(cacheFirst(request));
  } else {
    event.respondWith(networkFirst(request));
  }
});
