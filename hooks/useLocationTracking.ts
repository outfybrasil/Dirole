import { useEffect, useCallback, useRef, useState } from 'react';
import { INITIAL_CENTER } from '../constants';
import { MapBounds, User } from '../types';
import { calculateDistance } from '../services/mockService';

export type GpsStatus = 'searching' | 'ready' | 'unavailable';

const LAST_COORDS_KEY = 'dirole_last_coords_v1';

const getSavedCoords = (): { lat: number; lng: number } | null => {
    try {
        const raw = localStorage.getItem(LAST_COORDS_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { lat?: number; lng?: number };
        if (typeof parsed.lat === 'number' && typeof parsed.lng === 'number' && Number.isFinite(parsed.lat) && Number.isFinite(parsed.lng)) {
            return { lat: parsed.lat, lng: parsed.lng };
        }
    } catch {
        // Ignore parse errors
    }
    return null;
};

const saveCoords = (loc: { lat: number; lng: number }) => {
    try {
        localStorage.setItem(LAST_COORDS_KEY, JSON.stringify(loc));
    } catch {
        // Ignore quota errors
    }
};

interface UseLocationTrackingProps {
    currentUser: User | null;
    hasInitialLoad: boolean;
    setHasInitialLoad: (val: boolean) => void;
    setUserLocation: (loc: { lat: number; lng: number } | null) => void;
    setUserAccuracy: (acc: number) => void;
    setMapTarget: (loc: { lat: number; lng: number } | null) => void;
    setCurrentMapCenter: (loc: { lat: number; lng: number } | null) => void;
    setSearchOrigin: (loc: { lat: number; lng: number } | null) => void;
    fetchData: (lat: number, lng: number, bounds?: MapBounds) => Promise<void>;
    setIsLoading: (val: boolean) => void;
    triggerHaptic: () => void;
}

export const useLocationTracking = ({
    currentUser,
    hasInitialLoad,
    setHasInitialLoad,
    setUserLocation,
    setUserAccuracy,
    setMapTarget,
    setCurrentMapCenter,
    setSearchOrigin,
    fetchData,
    setIsLoading,
    triggerHaptic,
}: UseLocationTrackingProps) => {
    const [gpsStatus, setGpsStatus] = useState<GpsStatus>('searching');
    const hasInitialLoadRef = useRef(hasInitialLoad);
    hasInitialLoadRef.current = hasInitialLoad;
    const isMountedRef = useRef(true);

    useEffect(() => {
        isMountedRef.current = true;
        return () => {
            isMountedRef.current = false;
        };
    }, []);

    const callbacksRef = useRef({
        setHasInitialLoad,
        setUserLocation,
        setUserAccuracy,
        setMapTarget,
        setCurrentMapCenter,
        setSearchOrigin,
        fetchData,
    });
    callbacksRef.current = {
        setHasInitialLoad,
        setUserLocation,
        setUserAccuracy,
        setMapTarget,
        setCurrentMapCenter,
        setSearchOrigin,
        fetchData,
    };

    const userId = currentUser?.id;

    useEffect(() => {
        if (!userId) return;

        let isCancelled = false;
        setGpsStatus('searching');

        // Instant startup: immediately fetch around last known coordinates (or INITIAL_CENTER)
        // instead of blocking for up to 10s waiting on GPS cold start.
        const initialCoords = getSavedCoords() || INITIAL_CENTER;
        if (!hasInitialLoadRef.current) {
            hasInitialLoadRef.current = true;
            const cb = callbacksRef.current;
            cb.setMapTarget(initialCoords);
            cb.setCurrentMapCenter(initialCoords);
            cb.setSearchOrigin(initialCoords);
            cb.setHasInitialLoad(true);
            void cb.fetchData(initialCoords.lat, initialCoords.lng);
        }

        const geoOptions: PositionOptions = {
            enableHighAccuracy: false,
            maximumAge: 60000,
            timeout: 7000
        };

        const handleSuccess = (position: GeolocationPosition) => {
            if (isCancelled) return;
            const cb = callbacksRef.current;
            const newLoc = {
                lat: position.coords.latitude,
                lng: position.coords.longitude
            };
            saveCoords(newLoc);
            setGpsStatus('ready');
            cb.setUserAccuracy(position.coords.accuracy);
            cb.setUserLocation(newLoc);

            // Only re-fetch if real GPS differs significantly (>400m) from initial coords
            const driftMeters = calculateDistance(initialCoords.lat, initialCoords.lng, newLoc.lat, newLoc.lng);
            if (driftMeters > 400) {
                cb.setMapTarget(newLoc);
                cb.setCurrentMapCenter(newLoc);
                cb.setSearchOrigin(newLoc);
                void cb.fetchData(newLoc.lat, newLoc.lng);
            }
        };

        const handleError = (error: { message?: string }) => {
            if (isCancelled) return;
            console.warn("Geo error:", error.message || error);
            setGpsStatus('unavailable');
        };

        if (navigator.geolocation) {
            navigator.geolocation.getCurrentPosition(handleSuccess, handleError, geoOptions);
        } else {
            handleError({ message: "Geolocation not supported" });
        }

        return () => {
            isCancelled = true;
        };
    }, [userId]);

    const handleForceLocationRefresh = useCallback((onFinished?: () => void): Promise<void> => {
        triggerHaptic();
        setIsLoading(true);
        setGpsStatus('searching');

        return new Promise<void>((resolve) => {
            const finish = () => {
                if (isMountedRef.current) setIsLoading(false);
                onFinished?.();
                resolve();
            };

            const updateWithCoordinates = async (coords: { latitude: number; longitude: number; accuracy: number }) => {
                if (!isMountedRef.current) {
                    resolve();
                    return;
                }
                try {
                    const newLoc = {
                        lat: coords.latitude,
                        lng: coords.longitude
                    };
                    saveCoords(newLoc);
                    setGpsStatus('ready');
                    setUserLocation(newLoc);
                    setUserAccuracy(coords.accuracy);
                    setMapTarget(newLoc);
                    setCurrentMapCenter(newLoc);
                    setSearchOrigin(newLoc);
                    await fetchData(newLoc.lat, newLoc.lng);
                } finally {
                    finish();
                }
            };

            if (navigator.geolocation) {
                navigator.geolocation.getCurrentPosition(
                    (pos) => { void updateWithCoordinates(pos.coords); },
                    (err) => {
                        console.warn('GPS refresh failed:', err.message || err);
                        if (isMountedRef.current) setGpsStatus('unavailable');
                        finish();
                    },
                    { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
                );
            } else {
                if (isMountedRef.current) setGpsStatus('unavailable');
                finish();
            }
        });
    }, [triggerHaptic, setIsLoading, setUserLocation, setUserAccuracy, setMapTarget, setCurrentMapCenter, setSearchOrigin, fetchData]);

    return { handleForceLocationRefresh, gpsStatus };
};
