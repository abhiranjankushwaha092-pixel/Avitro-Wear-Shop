import { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin, Truck } from 'lucide-react';
import { checkAndNotifyGmpQuotaError } from '../lib/mapsQuota';

interface LatLngPoint {
  lat: number;
  lng: number;
}

interface DeliveryRouteMapProps {
  destinationLat: number;
  destinationLng: number;
  destinationLabel?: string;
  title?: string;
}

function DeliveryRouteLayer({
  origin,
  destination,
  onSummary,
}: {
  origin: LatLngPoint | null;
  destination: LatLngPoint;
  onSummary: (summary: { distanceKm: number; durationMin: number } | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{
    key: string;
    promise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
  } | null>(null);
  const onSummaryRef = useRef(onSummary);

  useEffect(() => {
    onSummaryRef.current = onSummary;
  });

  const originKey = origin ? `${origin.lat.toFixed(5)},${origin.lng.toFixed(5)}` : '';
  const destKey = `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}`;

  useEffect(() => {
    if (!originKey || !map || !routesLib || !origin) return;

    const requestKey = `${originKey}->${destKey}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ReturnType<typeof google.maps.routes.Route.computeRoutes>;
    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: origin.lat, lng: origin.lng },
        destination: { lat: destination.lat, lng: destination.lng },
        travelMode: 'DRIVING' as unknown as google.maps.TravelMode,
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        const primaryRoute = routes?.[0];
        if (!primaryRoute) {
          onSummaryRef.current(null);
          return;
        }
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((poly) => {
          poly.setOptions({ strokeColor: '#18181b', strokeWeight: 5 });
          poly.setMap(map);
        });
        polylinesRef.current = newPolylines;
        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }
        onSummaryRef.current({
          distanceKm: Number(((primaryRoute.distanceMeters ?? 0) / 1000).toFixed(1)),
          durationMin: Math.max(1, Math.round((primaryRoute.durationMillis ?? 0) / 60000)),
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        checkAndNotifyGmpQuotaError(err);
        onSummaryRef.current(null);
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, originKey, destKey, origin, destination]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export function DeliveryRouteMap({
  destinationLat,
  destinationLng,
  destinationLabel,
  title = 'Delivery Route Map',
}: DeliveryRouteMapProps) {
  const placesLib = useMapsLibrary('places');
  const [hubPos, setHubPos] = useState<LatLngPoint | null>(null);
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: number; durationMin: number } | null>(null);
  const [infoOpen, setInfoOpen] = useState(false);
  const [markerRef, marker] = useAdvancedMarkerRef();
  const hubRequestedRef = useRef(false);

  useEffect(() => {
    if (!placesLib || hubRequestedRef.current) return;
    hubRequestedRef.current = true;
    let cancelled = false;
    placesLib.Place.searchByText({
      textQuery: 'Hetauda Main Road, Makwanpur, Nepal',
      fields: ['location', 'displayName'],
      maxResultCount: 1,
    })
      .then(({ places }) => {
        if (cancelled) return;
        const first = places?.[0];
        if (first?.location) {
          setHubPos({ lat: first.location.lat(), lng: first.location.lng() });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) checkAndNotifyGmpQuotaError(err);
      });
    return () => {
      cancelled = true;
    };
  }, [placesLib]);

  const destPoint: LatLngPoint = { lat: destinationLat, lng: destinationLng };

  return (
    <div className="border border-zinc-200 bg-white p-3 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 font-semibold text-zinc-950">
          <MapPin className="w-3.5 h-3.5" />
          {title}
          {destinationLabel ? `: ${destinationLabel}` : ''}
        </span>
        {routeSummary && (
          <span className="inline-flex items-center gap-1 font-mono-num text-emerald-800 font-semibold">
            <Truck className="w-3.5 h-3.5" />
            {routeSummary.distanceKm} km · ~{routeSummary.durationMin} mins from Hetauda hub
          </span>
        )}
      </div>

      <div className="w-full h-[240px] border border-zinc-200 overflow-hidden relative">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={destPoint}
          defaultZoom={13}
          gestureHandling="cooperative"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        >
          {hubPos && (
            <AdvancedMarker position={hubPos} title="AVITRO Hetauda Dispatch Hub">
              <Pin background="#18181b" borderColor="#a3e635" glyphColor="#a3e635" />
            </AdvancedMarker>
          )}
          <AdvancedMarker
            ref={markerRef}
            position={destPoint}
            title={destinationLabel || 'Customer Delivery Pin'}
            onClick={() => setInfoOpen((v) => !v)}
          >
            <Pin background="#a3e635" borderColor="#18181b" glyphColor="#18181b" />
          </AdvancedMarker>
          {infoOpen && marker && (
            <InfoWindow anchor={marker} onCloseClick={() => setInfoOpen(false)}>
              <div className="text-xs text-zinc-900">
                <div className="font-semibold">Delivery Drop Point</div>
                {destinationLabel && <div>{destinationLabel}</div>}
              </div>
            </InfoWindow>
          )}
          <DeliveryRouteLayer origin={hubPos} destination={destPoint} onSummary={setRouteSummary} />
        </GoogleMap>
      </div>
    </div>
  );
}
