import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  AlertTriangle,
  ArrowRight,
  Car,
  CheckCircle2,
  Loader2,
  MapPin,
  Navigation,
  RefreshCw,
  Search,
} from 'lucide-react';

const MAPS_API_KEY = (
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) ?? ''
).trim();

// LineCheck Advisory regional coverage anchors (Dickson home base & Greater Nashville corridor)
const DICKSON_BASE = { lat: 36.077, lng: -87.3878 };
const NASHVILLE_CENTER = { lat: 36.1627, lng: -86.7816 };
const DEFAULT_MAP_CENTER = { lat: 36.118, lng: -87.08 };
const ON_SITE_RADIUS_MILES = 55;

export interface SelectedCampusLocation {
  name: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  placeId: string;
  withinOnSiteCorridor: boolean;
  straightLineMiles: number;
}

interface ServiceAreaMapProps {
  onSelectCampusForCall: (campus: SelectedCampusLocation) => void;
}

function haversineMiles(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 3958.8;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function formatDurationMs(durationMillis?: number | null): string | null {
  if (!durationMillis || durationMillis <= 0) return null;
  const totalMinutes = Math.round(durationMillis / 60000);
  if (totalMinutes < 60) return `${totalMinutes} min drive`;
  const hrs = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hrs} hr ${mins} min drive` : `${hrs} hr drive`;
}

function formatDistanceMeters(distanceMeters?: number | null): string | null {
  if (!distanceMeters || distanceMeters <= 0) return null;
  const miles = distanceMeters / 1609.344;
  return `${miles.toFixed(1)} mi`;
}

/**
 * Debounced Places API (New) Autocomplete hook with session token reuse,
 * request-key deduplication, and explicit retry (no auto-retry loops).
 */
function useCampusAutocomplete(inputString: string) {
  const placesLib = useMapsLibrary('places');
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  const [suggestions, setSuggestions] = useState<
    google.maps.places.AutocompleteSuggestion[]
  >([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const trimmed = inputString.trim();

  useEffect(() => {
    if (!placesLib) return;

    if (trimmed.length < 3) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        sessionToken: sessionTokenRef.current,
        includedRegionCodes: ['us'],
        locationBias: {
          center: DEFAULT_MAP_CENTER,
          radius: 50000,
        },
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          setSuggestions(res.suggestions ?? []);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          setError(
            err instanceof Error
              ? err.message
              : 'Unable to load location suggestions. Please check your network or API quota.'
          );
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, retryCount]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const resetSession = useCallback(() => {
    sessionTokenRef.current = null;
    lastFetchedKeyRef.current = null;
    setSuggestions([]);
    setError(null);
    setIsLoading(false);
  }, []);

  return { suggestions, isLoading, error, retry, resetSession };
}

interface RouteOverlayProps {
  routePath: google.maps.LatLngLiteral[] | null;
  viewport: google.maps.LatLngBounds | null;
}

function RoutePolylineOverlay({ routePath, viewport }: RouteOverlayProps) {
  const map = useMap();
  const polylineRef = useRef<google.maps.Polyline | null>(null);

  useEffect(() => {
    if (polylineRef.current) {
      polylineRef.current.setMap(null);
      polylineRef.current = null;
    }

    if (!map || !routePath || routePath.length === 0) return;

    const line = new google.maps.Polyline({
      path: routePath,
      strokeColor: '#B46E15',
      strokeOpacity: 0.9,
      strokeWeight: 4,
      map,
    });
    polylineRef.current = line;

    if (viewport) {
      map.fitBounds(viewport, 56);
    }

    return () => {
      if (polylineRef.current) {
        polylineRef.current.setMap(null);
        polylineRef.current = null;
      }
    };
  }, [map, routePath, viewport]);

  return null;
}

function MapCameraFocus({
  target,
  zoom,
}: {
  target: { lat: number; lng: number } | null;
  zoom: number;
}) {
  const map = useMap();
  const lat = target?.lat ?? null;
  const lng = target?.lng ?? null;

  useEffect(() => {
    if (!map || lat === null || lng === null) return;
    map.panTo({ lat, lng });
    map.setZoom(zoom);
  }, [map, lat, lng, zoom]);

  return null;
}

function InteractiveServiceMapInner({ onSelectCampusForCall }: ServiceAreaMapProps) {
  const status = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');

  const [query, setQuery] = useState('');
  const [selectedCampus, setSelectedCampus] = useState<SelectedCampusLocation | null>(null);
  const [activeInfoId, setActiveInfoId] = useState<'base' | 'campus' | null>('base');
  const [placeFetchError, setPlaceFetchError] = useState<string | null>(null);

  // Routes API state (modern Route.computeRoutes via JS SDK — zero legacy DirectionsService)
  const [routeSummary, setRouteSummary] = useState<{
    distanceText: string | null;
    durationText: string | null;
  } | null>(null);
  const [routePath, setRoutePath] = useState<google.maps.LatLngLiteral[] | null>(null);
  const [routeViewport, setRouteViewport] = useState<google.maps.LatLngBounds | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState<string | null>(null);
  const lastRouteKeyRef = useRef<string | null>(null);

  const [baseMarkerRef, baseMarker] = useAdvancedMarkerRef();
  const [campusMarkerRef, campusMarker] = useAdvancedMarkerRef();

  const { suggestions, isLoading, error, retry, resetSession } = useCampusAutocomplete(query);

  const handleSelectPrediction = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      setPlaceFetchError(null);
      setRouteSummary(null);
      setRoutePath(null);
      setRouteViewport(null);
      setRouteError(null);
      lastRouteKeyRef.current = null;

      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['id', 'displayName', 'formattedAddress', 'location'],
        });

        const loc = place.location;
        if (!loc) {
          setPlaceFetchError('Selected place did not include map coordinates.');
          return;
        }

        const lat = loc.lat();
        const lng = loc.lng();
        const milesFromDickson = haversineMiles(DICKSON_BASE, { lat, lng });
        const milesFromNashville = haversineMiles(NASHVILLE_CENTER, { lat, lng });
        const nearestMiles = Math.min(milesFromDickson, milesFromNashville);

        const campus: SelectedCampusLocation = {
          name: place.displayName || suggestion.placePrediction.text.text,
          formattedAddress: place.formattedAddress || '',
          lat,
          lng,
          placeId: place.id || '',
          withinOnSiteCorridor: nearestMiles <= ON_SITE_RADIUS_MILES,
          straightLineMiles: Math.round(milesFromDickson),
        };

        setSelectedCampus(campus);
        setActiveInfoId('campus');
        setQuery(campus.name);
        resetSession();
      } catch (err: unknown) {
        setPlaceFetchError(
          err instanceof Error
            ? err.message
            : 'Unable to load place details. Please check your network or API quota.'
        );
      }
    },
    [placesLib, resetSession]
  );

  const handleEstimateDrive = useCallback(async () => {
    if (!routesLib || !selectedCampus) return;
    const key = `${DICKSON_BASE.lat},${DICKSON_BASE.lng}->${selectedCampus.lat},${selectedCampus.lng}`;
    if (lastRouteKeyRef.current === key && routeSummary) return;

    lastRouteKeyRef.current = key;
    setRouteLoading(true);
    setRouteError(null);

    try {
      const response = await routesLib.Route.computeRoutes({
        origin: { lat: DICKSON_BASE.lat, lng: DICKSON_BASE.lng },
        destination: { lat: selectedCampus.lat, lng: selectedCampus.lng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });

      const firstRoute = response.routes?.[0];
      if (!firstRoute) {
        setRouteError('No driving route found between Dickson, TN and this campus.');
        return;
      }

      setRouteSummary({
        distanceText: formatDistanceMeters(firstRoute.distanceMeters),
        durationText: formatDurationMs(firstRoute.durationMillis),
      });
      const pathPoints: google.maps.LatLngLiteral[] | null =
        firstRoute.path && firstRoute.path.length > 0
          ? firstRoute.path.map((pt) => ({
              lat: typeof pt.lat === 'function' ? (pt.lat as () => number)() : pt.lat,
              lng: typeof pt.lng === 'function' ? (pt.lng as () => number)() : pt.lng,
            }))
          : null;
      setRoutePath(pathPoints);
      setRouteViewport(firstRoute.viewport ?? null);
    } catch (err: unknown) {
      setRouteError(
        err instanceof Error
          ? err.message
          : 'Unable to load route data. Please check your network or API quota.'
      );
    } finally {
      setRouteLoading(false);
    }
  }, [routesLib, selectedCampus, routeSummary]);

  if (status === APILoadingStatus.FAILED || status === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div
        role="alert"
        className="p-6 rounded-xl border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-sm text-amber-900 dark:text-amber-200 flex items-start gap-3"
      >
        <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-semibold">Unable to load interactive Google Map</p>
          <p className="text-xs leading-relaxed">
            Please check your network connection, API key restrictions, or enabled Google Maps
            Platform APIs (Maps JavaScript API, Places API (New), and Routes API).
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
      {/* Left Panel: Campus Search & Coverage Result */}
      <div className="lg:col-span-5 flex flex-col justify-between space-y-5">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="campus-map-search"
              className="block text-xs font-semibold text-stone-700 dark:text-[#D4D0C8]"
            >
              Look up your church campus or city
            </label>
            <div className="relative">
              <Search
                className="w-4 h-4 text-stone-400 dark:text-[#A6A29A] absolute left-3.5 top-1/2 -translate-y-1/2"
                aria-hidden="true"
              />
              <input
                id="campus-map-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Type your church name or address..."
                className="w-full pl-10 pr-9 py-2.5 text-sm rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-[#F6F5F1] dark:bg-[#0F0F11] text-[#141416] dark:text-[#F5F3EE] placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#B46E15] dark:focus:ring-[#D99B38]"
              />
              {isLoading && (
                <Loader2
                  className="w-4 h-4 animate-spin text-[#93560D] dark:text-[#E5AE52] absolute right-3 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
              )}
            </div>

            {error && (
              <div
                role="alert"
                className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-2"
              >
                <span>{error}</span>
                <button
                  type="button"
                  onClick={retry}
                  className="inline-flex items-center gap-1 font-semibold underline shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" aria-hidden="true" />
                  Retry
                </button>
              </div>
            )}

            {placeFetchError && (
              <div
                role="alert"
                className="p-2.5 rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200"
              >
                {placeFetchError}
              </div>
            )}

            {suggestions.length > 0 && (
              <ul
                role="listbox"
                aria-label="Church campus search results"
                className="rounded-lg border border-[#E2DFD7] dark:border-[#2B2B33] bg-white dark:bg-[#17171B] divide-y divide-[#E2DFD7] dark:divide-[#2B2B33] shadow-md max-h-56 overflow-y-auto"
              >
                {suggestions.map((suggestion, index) => {
                  const pred = suggestion.placePrediction;
                  if (!pred) return null;
                  return (
                    <li key={pred.placeId || `${pred.text.text}-${index}`}>
                      <button
                        type="button"
                        onClick={() => void handleSelectPrediction(suggestion)}
                        className="w-full px-3.5 py-2.5 text-left text-xs hover:bg-[#F6F5F1] dark:hover:bg-[#222228] flex items-start gap-2.5 cursor-pointer"
                      >
                        <MapPin
                          className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52] shrink-0 mt-0.5"
                          aria-hidden="true"
                        />
                        <span className="text-[#141416] dark:text-[#F5F3EE] leading-snug">
                          {pred.text.text}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {selectedCampus ? (
            <div className="p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#131317] space-y-3">
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-[#93560D] dark:text-[#E5AE52]">
                  {selectedCampus.withinOnSiteCorridor
                    ? 'On-Site Coverage Corridor (Dickson / Greater Nashville)'
                    : 'Remote Advisory Eligible (Google Meet / Phone)'}
                </p>
                <h3 className="font-display text-base font-bold text-[#141416] dark:text-[#F5F3EE]">
                  {selectedCampus.name}
                </h3>
                {selectedCampus.formattedAddress && (
                  <p className="text-xs text-stone-600 dark:text-[#A6A29A]">
                    {selectedCampus.formattedAddress}
                  </p>
                )}
              </div>

              <div className="pt-2 border-t border-[#E2DFD7] dark:border-[#2B2B33] flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-stone-600 dark:text-[#D4D0C8]">
                  {routeSummary?.durationText && routeSummary?.distanceText ? (
                    <span className="inline-flex items-center gap-1.5 font-mono-tabular font-semibold text-[#141416] dark:text-[#F5F3EE]">
                      <Car className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52]" />
                      {routeSummary.durationText} ({routeSummary.distanceText} from Dickson)
                    </span>
                  ) : (
                    <span>
                      ~{selectedCampus.straightLineMiles} mi from Dickson, TN home base
                    </span>
                  )}
                </span>

                <button
                  type="button"
                  disabled={routeLoading || !routesLib}
                  onClick={() => void handleEstimateDrive()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-[#D1CCC1] dark:border-[#35353F] bg-white dark:bg-[#17171B] hover:bg-[#EFECE6] dark:hover:bg-[#222228] text-xs font-semibold text-[#141416] dark:text-[#F5F3EE] disabled:opacity-50 cursor-pointer"
                >
                  {routeLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Navigation className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52]" aria-hidden="true" />
                  )}
                  Estimate Drive Time
                </button>
              </div>

              {routeError && (
                <p className="text-xs text-amber-800 dark:text-amber-300">{routeError}</p>
              )}

              <button
                type="button"
                onClick={() => onSelectCampusForCall(selectedCampus)}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg text-xs font-semibold bg-[#17171B] hover:bg-[#282830] dark:bg-[#D99B38] dark:hover:bg-[#E5AE52] text-[#F5F3EE] dark:text-[#111113] cursor-pointer"
              >
                Use Campus in 30-Min Call Form
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="p-4 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#131317] space-y-2.5 text-xs text-stone-600 dark:text-[#A6A29A] leading-relaxed">
              <p className="font-semibold text-[#141416] dark:text-[#F5F3EE]">
                On-Site Middle Tennessee Coverage + Remote Nationwide
              </p>
              <ul className="space-y-1.5">
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#141416] dark:text-[#F5F3EE]">On-Site Visits:</strong>{' '}
                    Dickson County, Charlotte, Burns, White Bluff, Bellevue, Franklin, Brentwood,
                    Clarksville &amp; Greater Nashville.
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#93560D] dark:text-[#E5AE52] shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-[#141416] dark:text-[#F5F3EE]">Remote Advisory:</strong>{' '}
                    30-min discovery calls, SaaS audits, and 14-day soundchecks available anywhere
                    via Google Meet.
                  </span>
                </li>
              </ul>
            </div>
          )}
        </div>

        <p className="text-[11px] text-stone-500 dark:text-[#A6A29A]">
          Search results and route estimates are powered directly by Google Maps Platform.
        </p>
      </div>

      {/* Right Panel: Interactive Google Map (Explicit Height per CF2) */}
      <div className="lg:col-span-7 h-[380px] sm:h-[420px] w-full rounded-xl overflow-hidden border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#EFECE6] dark:bg-[#111114]">
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={DEFAULT_MAP_CENTER}
          defaultZoom={9}
          gestureHandling="cooperative"
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          className="w-full h-full"
        >
          <MapCameraFocus
            target={
              selectedCampus && !routeViewport
                ? { lat: selectedCampus.lat, lng: selectedCampus.lng }
                : null
            }
            zoom={12}
          />

          <RoutePolylineOverlay routePath={routePath} viewport={routeViewport} />

          {/* LineCheck Dickson Home Base Marker */}
          <AdvancedMarker
            ref={baseMarkerRef}
            position={DICKSON_BASE}
            title="LineCheck Tech Advisory — Dickson, TN Home Base"
            onClick={() => setActiveInfoId('base')}
          >
            <Pin background="#17171B" borderColor="#D99B38" glyphColor="#D99B38" />
          </AdvancedMarker>

          {activeInfoId === 'base' && baseMarker && (
            <InfoWindow anchor={baseMarker} onCloseClick={() => setActiveInfoId(null)}>
              <div className="p-1 text-xs text-[#141416] space-y-0.5 max-w-[200px]">
                <p className="font-bold">LineCheck Tech Advisory</p>
                <p className="text-stone-600">Dickson &amp; Greater Nashville, TN</p>
                <p className="text-[11px] text-stone-500">On-site church coverage hub</p>
              </div>
            </InfoWindow>
          )}

          {/* Selected Church Campus Marker */}
          {selectedCampus && (
            <>
              <AdvancedMarker
                ref={campusMarkerRef}
                position={{ lat: selectedCampus.lat, lng: selectedCampus.lng }}
                title={selectedCampus.name}
                onClick={() => setActiveInfoId('campus')}
              >
                <Pin background="#B46E15" borderColor="#17171B" glyphColor="#FFFFFF" />
              </AdvancedMarker>

              {activeInfoId === 'campus' && campusMarker && (
                <InfoWindow anchor={campusMarker} onCloseClick={() => setActiveInfoId(null)}>
                  <div className="p-1 text-xs text-[#141416] space-y-0.5 max-w-[220px]">
                    <p className="font-bold">{selectedCampus.name}</p>
                    {selectedCampus.formattedAddress && (
                      <p className="text-stone-600">{selectedCampus.formattedAddress}</p>
                    )}
                    <p className="text-[11px] font-medium text-[#93560D]">
                      {selectedCampus.withinOnSiteCorridor
                        ? 'Eligible for In-Person Visit'
                        : 'Eligible for Remote Advisory'}
                    </p>
                  </div>
                </InfoWindow>
              )}
            </>
          )}
        </GoogleMap>
      </div>
    </div>
  );
}

export function ServiceAreaMap({ onSelectCampusForCall }: ServiceAreaMapProps) {
  return (
    <section
      id="service-area"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 scroll-mt-24"
    >
      <div className="max-w-2xl space-y-2">
        <p className="text-sm font-medium text-[#93560D] dark:text-[#E5AE52]">
          Local On-Site &amp; Remote Coverage
        </p>
        <h2
          className="font-display text-3xl font-bold tracking-tight text-[#141416] dark:text-[#F5F3EE]"
          style={{ textWrap: 'balance' }}
        >
          Check on-site availability for your church campus
        </h2>
        <p className="text-sm sm:text-base text-stone-600 dark:text-[#A6A29A]">
          Search your campus to confirm on-site travel from Dickson across Greater Nashville or
          prefill your 30-minute discovery call below.
        </p>
      </div>

      <div className="bg-white dark:bg-[#17171B] border border-[#E2DFD7] dark:border-[#2B2B33] rounded-xl p-6 sm:p-8">
        {MAPS_API_KEY ? (
          <APIProvider
            apiKey={MAPS_API_KEY}
            language="en"
            region="US"
            libraries={['places', 'marker', 'routes']}
          >
            <InteractiveServiceMapInner onSelectCampusForCall={onSelectCampusForCall} />
          </APIProvider>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7 space-y-3">
              <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#93560D] dark:text-[#E5AE52]">
                <MapPin className="w-4 h-4" aria-hidden="true" />
                Dickson County &amp; Greater Nashville, TN Corridor
              </div>
              <h3 className="font-display text-xl font-bold text-[#141416] dark:text-[#F5F3EE]">
                Interactive Campus Map Ready to Activate
              </h3>
              <p className="text-sm text-stone-600 dark:text-[#D4D0C8] leading-relaxed">
                LineCheck serves churches in person across Dickson, Charlotte, Burns, White Bluff,
                Bellevue, Franklin, Brentwood, Clarksville, and Greater Nashville—and remotely
                anywhere via Google Meet.
              </p>
              <p className="text-xs text-stone-500 dark:text-[#A6A29A] leading-relaxed">
                To enable the live Google Maps campus lookup and drive-time estimator, connect a
                Google Maps API key (<code className="font-mono">VITE_GOOGLE_MAPS_API_KEY</code>)
                in the Google Maps settings panel.
              </p>
            </div>
            <div className="lg:col-span-5 p-5 rounded-xl border border-[#E2DFD7] dark:border-[#2B2B33] bg-[#F6F5F1] dark:bg-[#131317] space-y-3">
              <p className="text-xs font-semibold text-[#141416] dark:text-[#F5F3EE]">
                Included On-Site Coverage Areas
              </p>
              <div className="grid grid-cols-2 gap-2 text-xs text-stone-600 dark:text-[#D4D0C8]">
                <span>· Dickson &amp; Burns</span>
                <span>· Nashville &amp; Bellevue</span>
                <span>· Franklin &amp; Brentwood</span>
                <span>· Clarksville &amp; Ashland City</span>
                <span>· Waverly &amp; Centerville</span>
                <span>· Columbia &amp; Spring Hill</span>
              </div>
              <a
                href="#triage-intake"
                className="inline-flex items-center gap-1.5 pt-1 text-xs font-semibold text-[#93560D] dark:text-[#E5AE52] hover:underline"
              >
                Book your free 30-minute call below
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
