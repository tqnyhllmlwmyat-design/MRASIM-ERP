(() => {
  'use strict';
  const button = document.getElementById('nativeManagementLaunch');
  const bridge = window.chrome?.webview;
  if (!button || !bridge || location.origin !== 'http://127.0.0.1:43789') return;
  button.hidden = false;
  button.addEventListener('click', () => bridge.postMessage({command: 'open-management'}));
})();
