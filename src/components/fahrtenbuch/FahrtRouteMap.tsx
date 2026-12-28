import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type { GeoPlace, RouteResult } from '@/lib/geocoding';
import { alsText, neueKarte, ort, strecke } from '@/lib/karte';

interface Props {
  from: GeoPlace;
  to: GeoPlace;
  route?: RouteResult | null;
  art?: 'dienst' | 'privat';
  className?: string;
}

export function FahrtRouteMap({ from, to, route, art = 'dienst', className }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef       = useRef<L.Map | null>(null);
  const layersRef    = useRef<L.Layer[]>([]);

  // Initialise map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = neueKarte(containerRef.current);
    mapRef.current = map;
    return () => { map.remove(); mapRef.current = null; };
  }, []);

  // Update markers & route when data changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Remove old layers
    layersRef.current.forEach((l) => l.remove());
    layersRef.current = [];

    const addLayer = (l: L.Layer) => { l.addTo(map); layersRef.current.push(l); };

    if (route && route.coordinates.length > 0) {
      // Draw route polyline
      const latLngs = route.coordinates.map(([lon, lat]) => [lat, lon] as [number, number]);
      const { rand, linie } = strecke(latLngs, art);
      addLayer(rand);
      addLayer(linie);
      map.fitBounds(L.latLngBounds(latLngs), { padding: [24, 24] });
    } else {
      // No route yet: just fit to the two points
      const bounds = L.latLngBounds([[from.lat, from.lon], [to.lat, to.lon]]);
      map.fitBounds(bounds, { padding: [40, 40] });
    }

    addLayer(ort([from.lat, from.lon], 'start', 7).bindPopup(`<b>Abfahrt</b><span>${alsText(from.shortName)}</span>`));
    addLayer(ort([to.lat, to.lon], 'ziel', 7).bindPopup(`<b>Ziel</b><span>${alsText(to.shortName)}</span>`));
  }, [from, to, route, art]);

  return (
    <div
      ref={containerRef}
      className={className}
      style={{ minHeight: 260 }}
    />
  );
}

