import { useEffect, useCallback, useRef, useState } from 'react';
import { INITIAL_CENTER } from '../constants';
import { MapBounds } from '../types';

export type GpsStatus = 'searching' | 'ready' | 'unavailable';

interface UseLocationTrackingProps {
    currentUser: any;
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

        const geoOptions: PositionOptions = {
            enableHighAccuracy: true,
            maximumAge: 15000,
            timeout: 10000
        };

        const handleSuccess = (position: GeolocationPosition) => {
            if (isCancelled) return;
            const cb = callbacksRef.current;
            const newLoc = {
                lat: position.coords.latitude,
                lng: position.coords.longitude
            };
            setGpsStatus('ready');
            cb.setUserAccuracy(position.coords.accuracy);
            cb.setUserLocation(newLoc);

            if (!hasInitialLoadRef.current) {
                hasInitialLoadRef.current = true;
                cb.setMapTarget(newLoc);
                cb.setCurrentMapCenter(newLoc);
                cb.setSearchOrigin(newLoc);
                cb.fetchData(newLoc.lat, newLoc.lng);
                cb.setHasInitialLoad(true);
            }
        };

        const handleError = (error: GeolocationPositionError) => {
            if (isCancelled) return;
            const cb = callbacksRef.current;
            console.warn("Geo error:", error.message || error);
            setGpsStatus('unavailable');
            if (!hasInitialLoadRef.current) {
                hasInitialLoadRef.current = true;
                cb.setMapTarget(INITIAL_CENTER);
                cb.setCurrentMapCenter(INITIAL_CENTER);
                cb.fetchData(INITIAL_CENTER.lat, INITIAL_CENTER.lng);
                cb.setHasInitialLoad(true);
            }
        };

        if (navigator.geolocation) {
            // Single initial fix instead of continuous high-accuracy polling (saves battery)
            navigator.geolocation.getCurrentPosition(handleSuccess, handleError, geoOptions);
        } else {
            handleError({ code: 0, message: "Geolocation not supported" } as any);
        }

        return () => {
            isCancelled = true;
        };
    }, [userId]);

    const handleForceLocationRefresh = useCallback(async (onFinished?: () => void) => {
        triggerHaptic();
        setIsLoading(true);
        setGpsStatus('searching');

        const finish = () => {
            setIsLoading(false);
            onFinished?.();
        };

        const updateWithCoordinates = async (coords: { latitude: number, longitude: number, accuracy: number }) => {
            try {
                const newLoc = {
                    lat: coords.latitude,
                    lng: coords.longitude
                };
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
                    setGpsStatus('unavailable');
                    finish();
                },
                { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
            );
        } else {
            setGpsStatus('unavailable');
            finish();
        }
    }, [triggerHaptic, setIsLoading, setUserLocation, setUserAccuracy, setMapTarget, setCurrentMapCenter, setSearchOrigin, fetchData]);

    return { handleForceLocationRefresh, gpsStatus };
};
