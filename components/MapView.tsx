
import React, { useEffect, useMemo } from 'react';
import { isLiteMode } from '../services/perfMode';
import { MapContainer, TileLayer, Marker, useMap, useMapEvents, Circle } from 'react-leaflet';
import L from 'leaflet';
import { Location, MapBounds } from '../types';
import { INITIAL_CENTER, LOCATION_ICONS, getHeatmapIntensity } from '../constants';
import { triggerHaptic } from '../services/mockService';

const liteMode = isLiteMode();

// Real memoized icon cache keyed by visual state to prevent recreating DOM strings on every render
const ICON_CACHE = new Map<string, L.DivIcon>();

const createCustomIcon = (location: Location, hasStories: boolean = false) => {
  const { avgCrowd, avgVibe, lastUpdated } = location.stats;
  const intensity = getHeatmapIntensity(avgCrowd, avgVibe, lastUpdated);

  const isFeatured = Boolean(location.featuredUntil && new Date(location.featuredUntil).getTime() > Date.now());
  const iconClass = LOCATION_ICONS[location.type] || 'fa-map-pin';
  const cacheKey = `${iconClass}|${location.verified ? 'v' : 'u'}|${isFeatured ? 'f' : 'r'}|${hasStories ? 's' : 'n'}|${intensity.pulse ? 'p' : 'f'}|${intensity.border}|${intensity.glow}`;
  const cached = ICON_CACHE.get(cacheKey);
  if (cached) return cached;

  const borderClass = isFeatured
    ? 'border-2 border-yellow-400'
    : location.verified
      ? 'border-2 border-white'
      : 'border-2 border-dashed border-slate-400 opacity-90';
  const bgClass = isFeatured ? 'bg-[#1f1308]' : location.verified ? 'bg-slate-900' : 'bg-slate-800';

  const storyRing = hasStories
    ? `<div class="absolute -inset-3 rounded-full border-2 border-purple-500 opacity-90 animate-pulse z-0"></div>`
    : '';

  const pulseHtml = isFeatured
    ? `<div class="absolute -inset-2.5 rounded-full opacity-70 blur-md animate-pulse z-0" style="background: rgba(250, 204, 21, 0.7);"></div>`
    : intensity.pulse
    ? `<div class="absolute -inset-2 rounded-full opacity-60 blur-md animate-pulse z-0" style="background: ${intensity.glow};"></div>`
    : `<div class="absolute -inset-1.5 rounded-full opacity-35 blur-sm z-0" style="background: ${intensity.glow};"></div>`;

  const sizeClass = (intensity.pulse || isFeatured) ? 'w-10 h-10' : 'w-8 h-8';
  const iconSizeClass = (intensity.pulse || isFeatured) ? 'text-base' : 'text-sm';

  const icon = L.divIcon({
    className: 'custom-pin',
    html: `
        <div class="relative ${sizeClass}">
            ${storyRing}
            ${pulseHtml}
            <div class="${sizeClass} rounded-full ${bgClass} ${borderClass} flex items-center justify-center shadow-lg transform z-10 relative" style="border-color: ${isFeatured ? '#facc15' : intensity.border};">
                <i class="fas ${iconClass} ${isFeatured ? 'text-yellow-300' : 'text-white'} ${iconSizeClass}"></i>
                ${isFeatured ? '<div class="absolute -top-1.5 -right-1.5 w-4 h-4 bg-yellow-400 rounded-full border border-black flex items-center justify-center"><span class="text-[9px] font-black text-black">★</span></div>' : !location.verified ? '<div class="absolute -top-1 -right-1 w-3 h-3 bg-slate-500 rounded-full border border-slate-900 flex items-center justify-center"><span class="text-[8px] font-bold text-white">?</span></div>' : ''}
            </div>
        </div>
    `,
    iconSize: (intensity.pulse || isFeatured) ? [40, 40] : [32, 32],
    iconAnchor: (intensity.pulse || isFeatured) ? [20, 40] : [16, 32],
    popupAnchor: [0, (intensity.pulse || isFeatured) ? -40 : -32]
  });

  if (ICON_CACHE.size > 200) ICON_CACHE.clear();
  ICON_CACHE.set(cacheKey, icon);
  return icon;
};

interface MapViewProps {
  locations: Location[];
  userLocation: { lat: number; lng: number } | null;
  userAccuracy?: number;
  gpsStatus?: 'searching' | 'ready' | 'unavailable';
  mapCenter?: { lat: number; lng: number } | null;
  onOpenDetails: (loc: Location) => void;
  onSelectPin?: (loc: Location) => void;
  onRegionChange?: (center: { lat: number; lng: number }, bounds: MapBounds) => void;
  onSearchArea?: () => void;
  showSearchAreaButton?: boolean;
  searchRadius?: number; // in km
  searchOrigin?: { lat: number; lng: number } | null;
  theme?: 'dark' | 'light';
  storyCounts?: Record<string, number>; // locationId -> story count
}

// Component to recenter map only when target changes
const RecenterMap = ({ center }: { center: { lat: number; lng: number } }) => {
  const map = useMap();
  useEffect(() => {
    map.setView([center.lat, center.lng], 14, { animate: true, duration: 1.0 });
  }, [center, map]);
  return null;
};

// Revalidates Leaflet dimensions on mount and container resize (tab switch / sidebar toggle)
const MapRevalidator = () => {
  const map = useMap();
  useEffect(() => {
    const timer = setTimeout(() => map.invalidateSize(), 300);
    const container = map.getContainer();
    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && container) {
      observer = new ResizeObserver(() => {
        if (container.clientWidth > 0 && container.clientHeight > 0) {
          map.invalidateSize();
        }
      });
      observer.observe(container);
    }
    return () => {
      clearTimeout(timer);
      observer?.disconnect();
    };
  }, [map]);
  return null;
};

// Handler for Map Events
const MapEventHandler = ({ onRegionChange }: { onRegionChange?: (c: { lat: number, lng: number }, b: MapBounds) => void }) => {
  useMapEvents({
    moveend: (e) => {
      if (onRegionChange) {
        const center = e.target.getCenter();
        const bounds = e.target.getBounds();
        onRegionChange(
          { lat: center.lat, lng: center.lng },
          {
            north: bounds.getNorth(),
            south: bounds.getSouth(),
            east: bounds.getEast(),
            west: bounds.getWest()
          }
        );
      }
    }
  });
  return null;
}

const EMPTY_OBJ: Record<string, number> = {};
const USER_PIN_ICON = L.divIcon({
  className: 'user-pin',
  html: `<div class="w-4 h-4 rounded-full bg-blue-500 border-2 border-white shadow-lg pulse-ring"></div>`,
  iconSize: [16, 16],
});

export const MapView = React.memo<MapViewProps>(({
  locations,
  userLocation,
  userAccuracy: _userAccuracy,
  gpsStatus = 'ready',
  mapCenter,
  onOpenDetails,
  onSelectPin,
  onRegionChange,
  onSearchArea,
  showSearchAreaButton = false,
  searchRadius = 1,
  searchOrigin,
  theme: _theme = 'dark',
  storyCounts = EMPTY_OBJ
}) => {

  // Memoize markers to prevent re-render of thousands of DOM nodes
  const markers = useMemo(() => locations.map(loc => {
    const hasStories = (storyCounts[loc.id] || 0) > 0;
    return (
      <Marker
        key={loc.id}
        position={[loc.latitude, loc.longitude]}
        title={loc.name}
        // @ts-ignore
        icon={createCustomIcon(loc, hasStories)}
        eventHandlers={{
          click: () => {
            triggerHaptic(10);
            if (onSelectPin) {
              onSelectPin(loc);
            } else {
              onOpenDetails(loc);
            }
          }
        }}
      />
    );
  }), [locations, onOpenDetails, onSelectPin, storyCounts]);

  // Visual Circle for Radius
  const radiusInMeters = searchRadius * 1000;
  const circleCenter = searchOrigin || (mapCenter || userLocation || INITIAL_CENTER);

  // Determines where the map camera should be
  const effectiveCenter = mapCenter || userLocation || INITIAL_CENTER;

  return (
    <div className="w-full h-full relative z-0 isolate">
      <MapContainer
        // @ts-ignore
        center={[effectiveCenter.lat, effectiveCenter.lng]}
        zoom={14}
        scrollWheelZoom={true}
        style={{ height: '100%', width: '100%' }}
        zoomControl={false}
        preferCanvas={true} // Performance Boost
      >
        <MapRevalidator />
        <MapEventHandler onRegionChange={onRegionChange} />

        <TileLayer
          // @ts-ignore
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          maxZoom={19}
          updateWhenZooming={!liteMode}
          keepBuffer={liteMode ? 1 : 2}
        />

        {/* Search Radius Circle - Shows where we searched */}
        {searchOrigin && (
          <Circle
            // @ts-ignore
            center={[circleCenter.lat, circleCenter.lng]}
            // @ts-ignore
            radius={radiusInMeters}
            pathOptions={{
              color: '#8b5cf6',
              fillColor: '#8b5cf6',
              fillOpacity: 0.05,
              weight: 1,
              dashArray: '4, 8',
              interactive: false
            }}
          />
        )}

        {/* Recenter Map Helper - Now listens to mapCenter separately */}
        {mapCenter && <RecenterMap center={mapCenter} />}

        {/* User Location Marker - Independent of Map Center */}
        {userLocation && (
          <Marker
            position={[userLocation.lat, userLocation.lng]}
            // @ts-ignore
            icon={USER_PIN_ICON}
          />
        )}

        {markers}
      </MapContainer>

      {showSearchAreaButton && onSearchArea && (
        <button
          type="button"
          onClick={() => { triggerHaptic(10); onSearchArea(); }}
          className="absolute top-3 left-1/2 -translate-x-1/2 z-[410] bg-[#0f0518]/90 hover:bg-dirole-primary text-white text-xs font-black uppercase tracking-wider px-4 py-2.5 rounded-full backdrop-blur-md border border-dirole-primary/50 shadow-[0_8px_25px_rgba(0,0,0,0.6)] flex items-center gap-2 transition-all active:scale-95"
        >
          <i className="fas fa-search-location text-dirole-primary"></i>
          Buscar nesta área
        </button>
      )}

      {gpsStatus === 'searching' && !userLocation && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 bg-[#0f0518]/85 text-white text-xs font-semibold px-4 py-2 rounded-full z-[400] backdrop-blur-md border border-white/15 shadow-xl flex items-center gap-2 pointer-events-none">
          <span className="w-2 h-2 rounded-full bg-dirole-primary animate-ping"></span>
          Buscando GPS...
        </div>
      )}
    </div>
  );
});
