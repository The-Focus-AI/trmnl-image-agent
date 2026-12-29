// Background tabs can suspend timers, and setTimeout has a signed 32-bit
// delay limit. Use one absolute Cornwall deadline on the site and simulator.
export function bannerTimer(expires: number, surface: 'site' | 'display') {
  const display = surface === 'display';
  return `<script>
  (() => {
    const ribbon = document.querySelector('${display ? '.market-notice' : '.ribbon'}');
    let timer;
    function check() {
      clearTimeout(timer);
      if (!ribbon.isConnected) return;
      const remaining = ${expires} - Date.now();
      if (remaining <= 0) {
        ${display ? 'ribbon.remove(); fitCopy();' : "ribbon.replaceWith(document.getElementById('normal-ribbon').content);"}
      } else timer = setTimeout(check, Math.min(remaining, 2147483647));
    }
    window.addEventListener('pageshow', check);
    document.addEventListener('visibilitychange', check);
    check();
  })();
  </script>`;
}
