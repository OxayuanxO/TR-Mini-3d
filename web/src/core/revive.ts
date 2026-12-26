// Phones take the graphics card away from a page in the background. The map would come back without its railway, so the page starts afresh: the address holds the view.
import type { App } from './app.ts';

export function revive(app: App) {
  let lost = false;
  const again = () => {
    const last = Number(sessionStorage.getItem('tra-again') ?? 0);
    if (Date.now() - last < 30_000) {
      app.toast('這台裝置的顯示資源不足，請關閉其他分頁後重新整理', 60_000);
      return;
    }
    sessionStorage.setItem('tra-again', String(Date.now()));
    location.reload();
  };
  app.map.on('webglcontextlost', () => {
    if (lost) return;
    lost = true;
    const back = () => {
      if (!document.hidden) setTimeout(again, 400);
    };
    if (document.hidden) document.addEventListener('visibilitychange', back, { once: true });
    else back();
  });
  return () => lost;
}
