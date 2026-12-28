import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import type { Fahrt } from '@/lib/db';
import { geocodeAddress, getRoute } from '@/lib/geocoding';
import { alsText, neueKarte, ort, strecke } from '@/lib/karte';

interface Props {
  fahrten: Fahrt[];
  className?: string;
}

interface ResolvedFahrt {
  fahrt: Fahrt;
  latLngs: [number, number][];
}

export function AlleFahrtenMap({ fahrten, className }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef       = useRef<L.Map | null>(null);
  const [progress, setProgress] = useState(0);
  const [total, setTotal]       = useState(0);
  const [resolving, setResolving] = useState(true);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = neueKarte(containerRef.current);
    // Default view: Germany
    map.setView([51.1657, 10.4515], 6);
    mapRef.current = map;

    return () => { map.remove(); mapRef.current = null; };
  }, []);

  useEffect(() => {
    if (!mapRef.current || fahrten.length === 0) { setResolving(false); return; }
    const map = mapRef.current;

    setTotal(fahrten.length);
    setProgress(0);
    setResolving(true);

    let cancelled = false;
    // Eigene Ebene, damit beim Wechsel des Zeitraums die alten Strecken verschwinden
    const ebene = L.layerGroup().addTo(map);
    const allBounds: [number, number][] = [];

    (async () => {
      const resolved: ResolvedFahrt[] = [];

      for (const fahrt of fahrten) {
        if (cancelled) break;

        let fromLat = fahrt.abfahrt_lat ?? undefined;
        let fromLon = fahrt.abfahrt_lon ?? undefined;
        let toLat   = fahrt.ziel_lat   ?? undefined;
        let toLon   = fahrt.ziel_lon   ?? undefined;

        // Geocode if no stored coords
        if (!fromLat || !fromLon) {
          const p = await geocodeAddress(fahrt.abfahrt);
          if (p) { fromLat = p.lat; fromLon = p.lon; }
        }
        if (!toLat || !toLon) {
          const p = await geocodeAddress(fahrt.ziel);
          if (p) { toLat = p.lat; toLon = p.lon; }
        }

        if (fromLat && fromLon && toLat && toLon) {
          const route = await getRoute(
            { lat: fromLat, lon: fromLon },
            { lat: toLat,   lon: toLon   },
          );
          const latLngs: [number, number][] = route?.coordinates.map(([lon, lat]) => [lat, lon]) ?? [
            [fromLat, fromLon],
            [toLat,   toLon],
          ];
          resolved.push({ fahrt, latLngs });
          allBounds.push(...latLngs);
        }

        setProgress((p) => p + 1);
      }

      if (cancelled) return;
      setResolving(false);

      // Erst alle Ränder, dann die Linien: private unten, dienstliche darüber.
      const sortiert = [...resolved].sort((a, b) => Number(a.fahrt.art === 'dienst') - Number(b.fahrt.art === 'dienst'));
      const gezeichnet = sortiert.map(({ fahrt, latLngs }) => ({ fahrt, latLngs, ...strecke(latLngs, fahrt.art === 'dienst' ? 'dienst' : 'privat') }));
      gezeichnet.forEach(({ rand }) => rand.addTo(ebene));
      gezeichnet.forEach(({ fahrt, linie }) => {
        linie.bindPopup(`
          <b>${alsText(fahrt.abfahrt)} – ${alsText(fahrt.ziel)}</b>
          <span>${new Date(fahrt.datum).toLocaleDateString('de-DE')}, ${fahrt.km.toLocaleString('de-DE', { maximumFractionDigits: 1 })} km, ${fahrt.art === 'dienst' ? 'dienstlich' : 'privat'}</span>
          ${fahrt.zweck ? `<span>${alsText(fahrt.zweck)}</span>` : ''}`).addTo(ebene);
      });
      gezeichnet.forEach(({ latLngs }) => {
        ort(latLngs[0], 'start').addTo(ebene);
        ort(latLngs[latLngs.length - 1], 'ziel').addTo(ebene);
      });

      if (allBounds.length > 0) {
        map.fitBounds(L.latLngBounds(allBounds), { padding: [24, 24] });
      }
    })();

    return () => { cancelled = true; ebene.remove(); };
  }, [fahrten]);

  return (
    <div className="relative h-full w-full">
      {resolving && (
        <div className="absolute top-3 left-3 z-[1000] flex items-center gap-2 rounded-md border border-border bg-popover px-3 py-1.5 text-sm text-muted-foreground">
          <span className="animate-spin inline-block w-3 h-3 border-2 border-primary border-t-transparent rounded-full" />
          Strecken laden, {progress} von {total}
        </div>
      )}
      <div ref={containerRef} className={className} style={{ height: '100%', minHeight: 400 }} />
    </div>
  );
}


