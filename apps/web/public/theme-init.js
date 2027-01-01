/*
 * Theme bootstrap. This file is loaded synchronously from <head> before the
 * React bundle and CSS so a dark-theme visitor never sees a light flash.
 * It is kept dependency-free and CSP-safe (external file, no inline script).
 */
(function () {
  var key = 'qonnect-theme';
  var stored = null;
  try {
    stored = window.localStorage.getItem(key);
  } catch (error) {
    stored = null;
  }
  var mode = stored === 'light' || stored === 'dark' ? stored : 'system';
  var resolved = mode;
  if (mode === 'system') {
    resolved =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
        ? 'dark'
        : 'light';
  }
  var root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  root.style.colorScheme = resolved;
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', resolved === 'dark' ? '#14181d' : '#f4f1ea');
})();
