// Gemeinsames Aussehen aller Karten. Die Farben stehen als CSS-Klassen in
// App.css, damit sie beim Wechsel zwischen hell und dunkel mitgehen.

import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export function neueKarte(el: HTMLElement): L.Map {
  const map = L.map(el, { zoomControl: false });
  L.control.zoom({ position: 'topright', zoomInTitle: 'Vergrößern', zoomOutTitle: 'Verkleinern' }).addTo(map);
  map.attributionControl.setPrefix(false);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxZoom: 19,
  }).addTo(map);
  return map;
}

/** Strecke mit schmalem Rand, damit sie sich von den Straßen abhebt. */
export function strecke(punkte: [number, number][], art: 'dienst' | 'privat'): { rand: L.Polyline; linie: L.Polyline } {
  const breite = art === 'dienst' ? 4 : 3;
  return {
    rand: L.polyline(punkte, { className: 'karte-rand', weight: breite + 4, interactive: false }),
    linie: L.polyline(punkte, { className: `karte-${art}`, weight: breite }),
  };
}

export function ort(punkt: [number, number], art: 'start' | 'ziel', radius = 5): L.CircleMarker {
  return L.circleMarker(punkt, { className: `karte-${art}`, radius, weight: 2, fillOpacity: 1 });
}

/** Text aus Belegen und Fahrten darf im Fenster nicht als HTML wirken. */
export function alsText(text: string): string {
  const el = document.createElement('span');
  el.textContent = text;
  return el.innerHTML;
}
