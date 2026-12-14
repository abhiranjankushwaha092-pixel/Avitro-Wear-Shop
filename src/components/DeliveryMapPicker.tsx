import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin, Navigation, RotateCcw, Search, Truck } from 'lucide-react';
import { NEPAL_PROVINCES } from '../types/avitro';
import { checkAndNotifyGmpQuotaError } from '../lib/mapsQuota';

export interface ParsedNepalAddress {
  province?: string;
  district?: string;
  municipality?: string;
  street?: string;
  formattedAddress: string;
}

interface DeliveryMapPickerProps {
  deliveryLat?: number;
  deliveryLng?: number;
  deliveryLabel: string;
  onSelectLocation: (coords: { lat: number; lng: number; label: string }) => void;
  onAddressDetected?: (addr: ParsedNepalAddress) => void;
  onClearLocation: () => void;
}

interface LatLngPoint {
  lat: number;
  lng: number;
}

function parseNepalAddressComponents(
  components: google.maps.places.AddressComponent[] | undefined,
  formattedAddress: string,
): ParsedNepalAddress {
  if (!components || components.length === 0) {
    return { formattedAddress };
  }

  let streetParts: string[] = [];
  let municipality = '';
  let district = '';
  let province = '';

  for (const c of components) {
    const types = c.types || [];
    const longText = c.longText || '';
    if (types.includes('street_number') || types.includes('route') || types.includes('sublocality_level_1') || types.includes('neighborhood')) {
      if (longText && !streetParts.includes(longText)) streetParts.push(longText);
    }
    if (!municipality && (types.includes('locality') || types.includes('administrative_area_level_3'))) {
      municipality = longText;
    }
    if (!district && types.includes('administrative_area_level_2')) {
      district = longText.replace(/\s+District$/i, '').trim();
    }
    if (!province && types.includes('administrative_area_level_1')) {
      province = longText;
    }
  }

  // Match against known NEPAL_PROVINCES & districts cleanly
  let matchedProvince: string | undefined;
  let matchedDistrict: string | undefined;

  for (const prov of NEPAL_PROVINCES) {
    const provMatch =
      province &&
      (prov.name.toLowerCase().includes(province.toLowerCase().replace('province', '').trim()) ||
        province.toLowerCase().includes(prov.name.toLowerCase().replace('province', '').trim()));
    if (provMatch) {
      matchedProvince = prov.name;
    }
    for (const d of prov.districts) {
      if (district && d.toLowerCase() === district.toLowerCase()) {
        matchedDistrict = d;
        matchedProvince = prov.name;
        break;
      }
    }
    if (matchedDistrict) break;
  }

  return {
    province: matchedProvince,
    district: matchedDistrict,
    municipality: municipality || undefined,
    street: streetParts.length > 0 ? streetParts.join(', ') : undefined,
    formattedAddress,
  };
}

function RoutePreviewLayer({
  origin,
  destination,
  onSummary,
}: {
  origin: LatLngPoint | null;
  destination: LatLngPoint | null;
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
  const destKey = destination ? `${destination.lat.toFixed(5)},${destination.lng.toFixed(5)}` : '';

  useEffect(() => {
    if (!originKey || !destKey) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;
      onSummaryRef.current(null);
      return;
    }
    if (!map || !routesLib || !origin || !destination) return;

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

        if (!routes || routes.length === 0) {
          onSummaryRef.current(null);
          return;
        }
        const primaryRoute = routes[0];
        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((poly) => {
          poly.setOptions({ strokeColor: '#18181b', strokeWeight: 5 });
          poly.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport);
        }

        const distanceKm = Number(((primaryRoute.distanceMeters ?? 0) / 1000).toFixed(1));
        const durationMin = Math.max(1, Math.round((primaryRoute.durationMillis ?? 0) / 60000));
        onSummaryRef.current({ distanceKm, durationMin });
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

export function DeliveryMapPicker({
  deliveryLat,
  deliveryLng,
  deliveryLabel,
  onSelectLocation,
  onAddressDetected,
  onClearLocation,
}: DeliveryMapPickerProps) {
  const placesLib = useMapsLibrary('places');

  const [hubPos, setHubPos] = useState<LatLngPoint | null>(null);
  const [hubLabel, setHubLabel] = useState('AVITRO Hetauda Studio');
  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchErr, setSearchErr] = useState('');
  const [retryNonce, setRetryNonce] = useState(0);

  const [locatingGps, setLocatingGps] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: number; durationMin: number } | null>(null);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedQueryRef = useRef<string | null>(null);
  const hubSearchedRef = useRef(false);
  const onSelectLocationRef = useRef(onSelectLocation);
  const onAddressDetectedRef = useRef(onAddressDetected);

  useEffect(() => {
    onSelectLocationRef.current = onSelectLocation;
    onAddressDetectedRef.current = onAddressDetected;
  });

  // Dynamically resolve Hetauda Store Hub via Places API (New) Text Search (no hardcoded coordinates)
  useEffect(() => {
    if (!placesLib || hubSearchedRef.current) return;
    hubSearchedRef.current = true;
    let cancelled = false;

    placesLib.Place.searchByText({
      textQuery: 'Hetauda Main Road, Makwanpur, Nepal',
      fields: ['location', 'displayName', 'formattedAddress'],
      maxResultCount: 1,
    })
      .then(({ places }) => {
        if (cancelled) return;
        const first = places?.[0];
        if (first?.location) {
          setHubPos({ lat: first.location.lat(), lng: first.location.lng() });
          if (first.displayName) setHubLabel(`AVITRO Dispatch (${first.displayName})`);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        checkAndNotifyGmpQuotaError(err);
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib]);

  // Debounced Places API (New) AutocompleteSuggestion search
  const trimmedSearch = searchInput.trim();
  useEffect(() => {
    if (!placesLib) return;
    if (trimmedSearch.length < 2) {
      lastFetchedQueryRef.current = null;
      setSuggestions([]);
      setSearching(false);
      setSearchErr('');
      return;
    }

    const requestKey = `${trimmedSearch}::${retryNonce}`;
    if (lastFetchedQueryRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timer = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedQueryRef.current = requestKey;
      setSearching(true);
      setSearchErr('');

      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
      }

      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmedSearch,
        sessionToken: sessionTokenRef.current,
        includedRegionCodes: ['np'],
        language: 'en',
        region: 'NP',
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions || []);
          setSearching(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          checkAndNotifyGmpQuotaError(err);
          setSuggestions([]);
          setSearching(false);
          setSearchErr('Could not load place suggestions right now.');
        });
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (!completed && lastFetchedQueryRef.current === requestKey) {
        lastFetchedQueryRef.current = null;
        setSearching(false);
      }
    };
  }, [placesLib, trimmedSearch, retryNonce]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'addressComponents'],
        });
        sessionTokenRef.current = null;
        lastFetchedQueryRef.current = null;
        setSuggestions([]);
        setSearchInput('');

        if (place.location) {
          const lat = Number(place.location.lat().toFixed(6));
          const lng = Number(place.location.lng().toFixed(6));
          const label = place.formattedAddress || place.displayName || suggestion.placePrediction.text.text;
          onSelectLocationRef.current({ lat, lng, label });
          const parsed = parseNepalAddressComponents(place.addressComponents, label);
          onAddressDetectedRef.current?.(parsed);
        }
      } catch (err: unknown) {
        checkAndNotifyGmpQuotaError(err);
        setSearchErr('Could not load details for this place.');
      }
    },
    [placesLib],
  );

  const handleUseMyGps = () => {
    setGpsError('');
    if (!navigator.geolocation) {
      setGpsError('Location sharing is not available in this browser.');
      return;
    }
    setLocatingGps(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Number(pos.coords.latitude.toFixed(6));
        const lng = Number(pos.coords.longitude.toFixed(6));
        const label = deliveryLabel.trim() || `My Current Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
        onSelectLocation({ lat, lng, label });
        setLocatingGps(false);
      },
      () => {
        setGpsError('Could not read your GPS location. Please search your area or tap directly on the map.');
        setLocatingGps(false);
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const selectedPin: LatLngPoint | null =
    typeof deliveryLat === 'number' && typeof deliveryLng === 'number'
      ? { lat: deliveryLat, lng: deliveryLng }
      : null;

  const mapCenter = selectedPin || hubPos;

  return (
    <div className="border border-zinc-200 bg-zinc-50 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-950">
          <MapPin className="w-4 h-4 text-zinc-800" />
          <span>Pin Your Delivery Spot on Map</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedPin && (
            <button
              type="button"
              onClick={onClearLocation}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-zinc-300 bg-white text-xs font-medium text-zinc-700 hover:border-zinc-950"
            >
              <RotateCcw className="w-3 h-3" />
              Clear Pin
            </button>
          )}
          <button
            type="button"
            onClick={handleUseMyGps}
            disabled={locatingGps}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-950 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50"
          >
            <Navigation className="w-3.5 h-3.5 text-lime-400" />
            {locatingGps ? 'Finding Location...' : 'Use My Current Location'}
          </button>
        </div>
      </div>

      {/* Place Search Box */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
        <input
          type="text"
          value={searchInput}
          onChange={(e) => setSearchInput(e.target.value)}
          placeholder="Search your chowk, tole, landmark, or city in Nepal..."
          className="w-full pl-9 pr-3 py-2 text-xs border border-zinc-300 bg-white focus:outline-none focus:border-zinc-950"
        />
        {searching && (
          <div className="text-[11px] text-zinc-500 mt-1">Searching Nepal places...</div>
        )}
        {searchErr && (
          <div className="text-[11px] text-amber-800 mt-1 flex items-center gap-2">
            <span>{searchErr}</span>
            <button
              type="button"
              onClick={() => {
                lastFetchedQueryRef.current = null;
                setRetryNonce((n) => n + 1);
              }}
              className="underline font-semibold"
            >
              Try Again
            </button>
          </div>
        )}
        {suggestions.length > 0 && (
          <ul className="absolute z-20 left-0 right-0 mt-1 bg-white border border-zinc-300 divide-y divide-zinc-100 max-h-52 overflow-y-auto shadow-lg">
            {suggestions.map((s) => {
              const pred = s.placePrediction;
              if (!pred) return null;
              return (
                <li key={pred.placeId || pred.text.text}>
                  <button
                    type="button"
                    onClick={() => void handleSelectSuggestion(s)}
                    className="w-full text-left px-3 py-2 text-xs hover:bg-zinc-100 flex items-start gap-2"
                  >
                    <MapPin className="w-3.5 h-3.5 text-zinc-500 mt-0.5 shrink-0" />
                    <span className="text-zinc-900">{pred.text.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Interactive Google Map */}
      {mapCenter ? (
        <div className="w-full h-[320px] border border-zinc-300 bg-zinc-100 overflow-hidden relative">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={mapCenter}
            defaultZoom={14}
            gestureHandling="greedy"
            disableDefaultUI={false}
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onClick={(e) => {
              const clicked = e.detail?.latLng;
              if (!clicked) return;
              const lat = Number(clicked.lat.toFixed(6));
              const lng = Number(clicked.lng.toFixed(6));
              const nextLabel = deliveryLabel.trim() || `Map Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
              onSelectLocation({ lat, lng, label: nextLabel });
            }}
          >
            {hubPos && (
              <AdvancedMarker position={hubPos} title={hubLabel}>
                <Pin background="#18181b" borderColor="#a3e635" glyphColor="#a3e635" />
              </AdvancedMarker>
            )}
            {selectedPin && (
              <AdvancedMarker
                position={selectedPin}
                draggable
                title="Your Delivery Spot (Drag to adjust)"
                onDragEnd={(ev) => {
                  if (!ev.latLng) return;
                  const lat = Number(ev.latLng.lat().toFixed(6));
                  const lng = Number(ev.latLng.lng().toFixed(6));
                  onSelectLocation({
                    lat,
                    lng,
                    label: deliveryLabel.trim() || `Adjusted Pin (${lat.toFixed(4)}, ${lng.toFixed(4)})`,
                  });
                }}
              >
                <Pin background="#a3e635" borderColor="#18181b" glyphColor="#18181b" scale={1.15} />
              </AdvancedMarker>
            )}
            <RoutePreviewLayer
              origin={hubPos}
              destination={selectedPin}
              onSummary={setRouteSummary}
            />
          </GoogleMap>
        </div>
      ) : (
        <div className="w-full h-[220px] border border-zinc-300 bg-white flex flex-col items-center justify-center p-6 text-center text-xs text-zinc-600 space-y-2">
          <MapPin className="w-6 h-6 text-zinc-400" />
          <p>Loading map around Hetauda, Nepal — or search your address / click &ldquo;Use My Current Location&rdquo; above.</p>
        </div>
      )}

      {/* Selected Pin & Delivery Distance Readout */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
        <input
          type="text"
          value={deliveryLabel}
          onChange={(e) => {
            const val = e.target.value;
            if (selectedPin) {
              onSelectLocation({ lat: selectedPin.lat, lng: selectedPin.lng, label: val });
            } else {
              onAddressDetected?.({ formattedAddress: val });
            }
          }}
          placeholder="Nearby landmark (e.g. Near Huprachaur Gate)"
          className="px-3 py-2 border border-zinc-300 bg-white"
        />
        <div className="px-3 py-2 border border-zinc-200 bg-white text-zinc-700 flex items-center justify-between gap-2 font-mono-num">
          <span className="truncate">
            {selectedPin
              ? `Pinned (${selectedPin.lat.toFixed(4)}, ${selectedPin.lng.toFixed(4)})`
              : 'Tap map or drag pin to mark your home'}
          </span>
          {routeSummary && (
            <span className="inline-flex items-center gap-1 text-emerald-800 font-sans font-semibold shrink-0">
              <Truck className="w-3.5 h-3.5" />
              {routeSummary.distanceKm} km · ~{routeSummary.durationMin} min
            </span>
          )}
        </div>
      </div>

      {gpsError && <p className="text-xs text-amber-800">{gpsError}</p>}
      <p className="text-[11px] text-zinc-500">
        Your GPS or map pin is optional and only used to deliver this order accurately. Map &amp; place features use Google Maps.
      </p>
    </div>
  );
}
