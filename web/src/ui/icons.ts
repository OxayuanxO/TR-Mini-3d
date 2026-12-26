// The signs of the interface, all drawn with the same pen on a 24 by 24 field.
import { svg } from '../map/here.ts';

const PATHS = {
  map: '<path d="M4 6.2 9 4l6 2.2L20 4v13.8L15 20l-6-2.2L4 20z"/><path d="M9 4v13.8M15 6.2V20"/>',
  trip: '<circle cx="6.5" cy="6" r="2.5"/><circle cx="17.5" cy="18" r="2.5"/><path d="M9 6h6.5a3 3 0 0 1 0 6h-7a3 3 0 0 0 0 6H15"/>',
  station: '<path d="M3 9.5 12 4l9 5.5M4 20h16M5.5 10v10M18.5 10v10"/><path d="M9.5 20v-6h5v6"/>',
  train:
    '<rect x="5.5" y="3.5" width="13" height="13" rx="2.5"/><path d="M5.5 10.5h13M9 13.6h.01M15 13.6h.01M8.5 16.5 6.5 20.5M15.5 16.5l2 4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  compass: '<path d="M12 3.5 15.5 12h-7z" fill="currentColor"/><path d="M12 20.5 8.5 12h7z"/>',
  clock: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7v5.2l3.4 2.1"/>',
  sieve: '<path d="M4 7h16M7 12h10M10 17h4"/>',
  glass: '<path d="M12 3.6 3.6 8.4 12 13.2l8.4-4.8z" stroke-dasharray="2.6 3.4"/><path d="M3.6 14.6 12 19.4l8.4-4.8"/>',
  look: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  pin: '<path d="M7 4h10v16l-5-4-5 4z"/>',
  swap: '<path d="M4 9h15l-4-4M20 15H5l4 4"/>',
  star: '<path d="m12 3.8 2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/>',
  camera: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13.2" r="3.4"/>',
  book: '<path d="M12 6.5C10 5 7 4.6 4 5v13.5c3-.4 6 0 8 1.5 2-1.5 5-1.9 8-1.5V5c-3-.4-6 0-8 1.5zM12 6.5V20"/>',
  diagram: '<path d="M4 4v16h16"/><path d="M6.5 17 11 7l3 7 5.5-9"/>',
  meet: '<path d="M3 8h6l6 8h6M3 16h6l1.6-2.1M13.4 10.1 15 8h6"/>',
  compare: '<path d="M5 5h6v14H5zM13 5h6v14h-6z"/><path d="M7 9h2M7 12h2M15 11h2M15 14h2"/>',
  pulse: '<path d="M3 12h4l2.5-6 4 12 2.5-6h5"/>',
  info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5M12 7.8h.01"/>',
  walk: '<path d="M6 20c0-4 3-4 6-6s6-2 6-6"/><circle cx="6" cy="20" r="1.6"/><circle cx="18" cy="6" r="2.4"/>',
  target: '<path d="M12 1.8v4M12 18.2v4M1.8 12h4M18.2 12h4"/><circle cx="12" cy="12" r="6.4"/>',
  play: '<path d="M8 5.5v13l11-6.5z" stroke="none"/>',
  pause: '<path d="M7 5.5h3.4v13H7zM13.6 5.5H17v13h-3.4z" stroke="none"/>',
} as const;
export type Icon = keyof typeof PATHS;
export const icon = (name: Icon) => svg('icon', '0 0 24 24', PATHS[name]);
