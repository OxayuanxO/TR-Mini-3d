// The stations closest to the person holding the phone. The place is asked for once, used here, and forgotten.
import type { App } from './app.ts';

export interface Near {
  c: string;
  n: string;
  km: number;
}
/** Empty where the browser gives no place, or none near a railway; what went wrong has then been said. */
export const nearest = (app: App, many = 1): Promise<Near[]> =>
  new Promise((done) => {
    const fail = (text: string) => {
      app.toast(text);
      done([]);
    };
    if (!navigator.geolocation) return fail('這個瀏覽器不提供位置');
    navigator.geolocation.getCurrentPosition(
      ({ coords: p }) => {
        const all = app.data.net.data.stations
          .filter((s) => !s.signal)
          .map((s) => ({
            c: s.c,
            n: s.n,
            km:
              Math.hypot((s.p[0] - p.longitude) * Math.cos((p.latitude * Math.PI) / 180), s.p[1] - p.latitude) * 111.3,
          }))
          .sort((a, b) => a.km - b.km);
        if (all[0].km > 60) fail('你的位置附近沒有臺鐵車站');
        else done(all.slice(0, many));
      },
      () => fail('沒有取得位置。可以直接輸入站名，或點地圖上的車站。'),
      { timeout: 8000, maximumAge: 120_000 },
    );
  });
/** "350 公尺", "2.4 公里" */
export const farText = (km: number) => (km < 1 ? `${Math.round(km * 100) * 10} 公尺` : `${km.toFixed(1)} 公里`);
