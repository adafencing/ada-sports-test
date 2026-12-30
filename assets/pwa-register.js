/**
 * ADA Sports — PWA registration
 * Registers the service worker, shows an "update available" prompt when a
 * new version has been deployed, and shows a custom install banner
 * (native beforeinstallprompt on Android/Chrome, manual instructions on iOS
 * Safari, which never fires beforeinstallprompt at all).
 */
(function () {
  var INSTALL_DISMISS_KEY = 'ada_pwa_install_dismissed_until';
  var VISIT_COUNT_KEY = 'ada_pwa_visit_count';

  function isStandalone() {
    return window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true; // iOS Safari
  }

  function isIos() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent) &&
      !window.MSStream;
  }

  function ensureStyles() {
    if (document.getElementById('ada-pwa-style')) return;
    var style = document.createElement('style');
    style.id = 'ada-pwa-style';
    style.textContent =
      '#ada-pwa-banner{position:fixed;left:12px;right:12px;bottom:12px;' +
      'bottom:calc(12px + env(safe-area-inset-bottom));max-width:420px;' +
      'margin:0 auto;background:#1C1C1A;color:#FAFAF8;border-radius:14px;' +
      'box-shadow:0 8px 28px rgba(0,0,0,0.28);padding:14px 14px 14px 16px;' +
      'display:flex;align-items:center;gap:12px;z-index:9998;' +
      'font-family:"Epilogue",-apple-system,sans-serif;' +
      'transform:translateY(120%);transition:transform .28s ease}' +
      '#ada-pwa-banner.ada-pwa-show{transform:translateY(0)}' +
      '#ada-pwa-banner .ada-pwa-icon{width:36px;height:36px;flex:0 0 auto;' +
      'border-radius:9px;background:#FAFAF8;display:flex;align-items:center;' +
      'justify-content:center}' +
      '#ada-pwa-banner .ada-pwa-icon img{width:22px;height:22px}' +
      '#ada-pwa-banner .ada-pwa-body{flex:1 1 auto;min-width:0}' +
      '#ada-pwa-banner .ada-pwa-title{font-size:0.86rem;font-weight:700;' +
      'margin:0 0 2px}' +
      '#ada-pwa-banner .ada-pwa-sub{font-size:0.74rem;line-height:1.35;' +
      'color:#B8B8AE;margin:0;font-family:"JetBrains Mono",monospace}' +
      '#ada-pwa-banner button{font-family:"Epilogue",sans-serif;' +
      'font-weight:700;font-size:0.78rem;border:none;border-radius:9px;' +
      'padding:8px 12px;cursor:pointer;flex:0 0 auto}' +
      '#ada-pwa-banner .ada-pwa-install{background:#4F46E5;color:#fff}' +
      '#ada-pwa-banner .ada-pwa-close{background:transparent;color:#8A8A80;' +
      'padding:8px;font-size:1rem;line-height:1}' +
      '#ada-pwa-update{position:fixed;top:12px;left:12px;right:12px;' +
      'top:calc(12px + env(safe-area-inset-top));max-width:420px;margin:0 auto;' +
      'background:#4F46E5;color:#fff;border-radius:12px;padding:10px 10px 10px 14px;' +
      'display:flex;align-items:center;gap:10px;z-index:9999;' +
      'font-family:"Epilogue",sans-serif;font-size:0.8rem;' +
      'box-shadow:0 8px 24px rgba(0,0,0,0.22);transform:translateY(-140%);' +
      'transition:transform .28s ease}' +
      '#ada-pwa-update.ada-pwa-show{transform:translateY(0)}' +
      '#ada-pwa-update button{margin-left:auto;background:#fff;color:#4F46E5;' +
      'border:none;border-radius:8px;padding:7px 11px;font-weight:700;' +
      'font-size:0.76rem;cursor:pointer;font-family:"Epilogue",sans-serif}';
    document.head.appendChild(style);
  }

  function dismissedRecently() {
    var until = parseInt(localStorage.getItem(INSTALL_DISMISS_KEY) || '0', 10);
    return Date.now() < until;
  }

  function dismissInstallBanner(days) {
    var until = Date.now() + (days || 14) * 24 * 60 * 60 * 1000;
    try { localStorage.setItem(INSTALL_DISMISS_KEY, String(until)); } catch (e) {}
    var el = document.getElementById('ada-pwa-banner');
    if (el) { el.classList.remove('ada-pwa-show'); setTimeout(function () { el.remove(); }, 300); }
  }

  // Pages that link the Team Saudi manifest (the fencing apps, /teamsaudi/) offer "Install Team Saudi Fencing" with its icon; every other page stays ADA Sports.
  function brand() {
    var m = document.querySelector('link[rel="manifest"]');
    return m && /\/teamsaudi\//.test(m.getAttribute('href') || '')
      ? { name: 'Team Saudi Fencing', icon: '/teamsaudi/icon-192.png' }
      : { name: 'ADA Sports', icon: '/android-chrome-192x192.png' };
  }

  function showInstallBanner(onInstallClick, iosMode) {
    if (document.getElementById('ada-pwa-banner')) return;
    var br = brand();
    ensureStyles();
    var el = document.createElement('div');
    el.id = 'ada-pwa-banner';
    el.innerHTML =
      '<div class="ada-pwa-icon"><img src="' + br.icon + '" alt=""></div>' +
      '<div class="ada-pwa-body">' +
      '<p class="ada-pwa-title">Install ' + br.name + '</p>' +
      '<p class="ada-pwa-sub">' +
      (iosMode
        ? 'Tap Share, then "Add to Home Screen"'
        : 'Add it to your home screen for quick, full-screen access') +
      '</p></div>' +
      (iosMode ? '' : '<button class="ada-pwa-install">Install</button>') +
      '<button class="ada-pwa-close" aria-label="Dismiss">&times;</button>';
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('ada-pwa-show'); });

    el.querySelector('.ada-pwa-close').addEventListener('click', function () {
      dismissInstallBanner(14);
    });
    if (!iosMode) {
      el.querySelector('.ada-pwa-install').addEventListener('click', function () {
        dismissInstallBanner(365); // don't re-prompt once they've engaged
        onInstallClick();
      });
    }
  }

  function maybeShowInstallBanner() {
    if (isStandalone() || dismissedRecently()) return;

    // Light engagement gate — don't show on the very first page load.
    var visits = parseInt(localStorage.getItem(VISIT_COUNT_KEY) || '0', 10) + 1;
    try { localStorage.setItem(VISIT_COUNT_KEY, String(visits)); } catch (e) {}
    if (visits < 2) return;

    if (isIos()) {
      // beforeinstallprompt never fires on iOS Safari — show instructions instead.
      showInstallBanner(null, true);
      return;
    }

    window.addEventListener('beforeinstallprompt', function (event) {
      event.preventDefault();
      showInstallBanner(function () {
        event.prompt();
      }, false);
    });
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').then(function (registration) {
        registration.addEventListener('updatefound', function () {
          var installing = registration.installing;
          if (!installing) return;
          installing.addEventListener('statechange', function () {
            if (installing.state === 'installed' && navigator.serviceWorker.controller) {
              showUpdateBanner(registration);
            }
          });
        });
      }).catch(function (err) {
        console.warn('[pwa] service worker registration failed', err);
      });

      var refreshing = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (refreshing) return;
        refreshing = true;
        window.location.reload();
      });
    });
  }

  function showUpdateBanner(registration) {
    if (document.getElementById('ada-pwa-update')) return;
    ensureStyles();
    var el = document.createElement('div');
    el.id = 'ada-pwa-update';
    el.innerHTML = '<span>A new version is available</span>' +
      '<button>Refresh</button>';
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('ada-pwa-show'); });
    el.querySelector('button').addEventListener('click', function () {
      if (registration.waiting) {
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    });
  }

  registerServiceWorker();
  maybeShowInstallBanner();
})();
