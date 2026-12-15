import React, { useEffect, useState, useCallback, useMemo, useRef, Suspense } from 'react';

// Lazy Load Heavy Components
const MapView = React.lazy(() => import('../components/MapView').then(module => ({ default: module.MapView })));
const ListView = React.lazy(() => import('../components/ListView').then(module => ({ default: module.ListView })));
const FilterBar = React.lazy(() => import('../components/FilterBar').then(module => ({ default: module.FilterBar })));
const Leaderboard = React.lazy(() => import('../components/Leaderboard').then(module => ({ default: module.Leaderboard })));

// Lazy Load Modals
const ReviewModal = React.lazy(() => import('../components/ReviewModal').then(module => ({ default: module.ReviewModal })));
const AddLocationModal = React.lazy(() => import('../components/AddLocationModal').then(module => ({ default: module.AddLocationModal })));
const ProfileModal = React.lazy(() => import('../components/ProfileModal').then(module => ({ default: module.ProfileModal })));
const LocationDetailsModal = React.lazy(() => import('../components/LocationDetailsModal').then(module => ({ default: module.LocationDetailsModal })));
const ClaimBusinessModal = React.lazy(() => import('../components/ClaimBusinessModal').then(module => ({ default: module.ClaimBusinessModal })));
const ReportModal = React.lazy(() => import('../components/ReportModal').then(module => ({ default: module.ReportModal })));
const InviteFriendsModal = React.lazy(() => import('../components/InviteFriendsModal').then(module => ({ default: module.InviteFriendsModal })));
const FriendsModal = React.lazy(() => import('../components/FriendsModal').then(module => ({ default: module.FriendsModal })));
const NotificationsModal = React.lazy(() => import('../components/NotificationsModal').then(module => ({ default: module.NotificationsModal })));
const QRScannerModal = React.lazy(() => import('../components/QRScannerModal').then(module => ({ default: module.QRScannerModal })));
const DataPrivacyModal = React.lazy(() => import('../components/DataPrivacyModal').then(module => ({ default: module.DataPrivacyModal })));
const StoryCamera = React.lazy(() => import('../components/StoryCamera').then(module => ({ default: module.StoryCamera })));
const OnboardingModal = React.lazy(() => import('../components/OnboardingModal').then(module => ({ default: module.OnboardingModal })));
const OwnerListModal = React.lazy(() => import('../components/OwnerListModal'));
const AdminPanelModal = React.lazy(() => import('../components/AdminPanelModal').then(m => ({ default: m.AdminPanelModal })));

// Keep lightweight/critical components eager
import { Confetti } from '../components/Confetti';
import { CookieConsent } from '../components/CookieConsent';
import { InAppToast, ToastData } from '../components/InAppToast';
import { AuthFlow } from '../components/AuthFlow';
import UserAvatar from '../components/UserAvatar';
import { SearchBar } from '../components/SearchBar';
import { RateAppModal } from '../components/RateAppModal';
import { PrivacyPolicyModal } from '../components/PrivacyPolicyModal';
import { MapPeekCard } from '../components/MapPeekCard';

import { Location, Filters, User, MapBounds } from '../types';
import { getNearbyRoles, getCachedNearbyRoles, getLocationById, getUserProfile, toggleFavorite, triggerHaptic, requestNotificationPermission, sendLocalNotification, searchLocations, getUserById, getPendingFriendRequests, getPendingInvites, getStoryCountsByLocations, calculateDistance } from '../services/mockService';
import { getActiveCouponLocationIds } from '../services/v2Service';
import { registerDevicePushToken } from '../services/pushService';
import { INITIAL_CENTER, LEVEL_THRESHOLDS } from '../constants';
import { signOut } from '../services/authService';
import { Capacitor } from '@capacitor/core';

import { useDeepLinks } from '../hooks/useDeepLinks';
import { useLocationTracking } from '../hooks/useLocationTracking';
import { useSupabaseRealtime } from '../hooks/useSupabaseRealtime';
import { App } from '@capacitor/app';

interface MobileLayoutProps {
    preloadedUser?: User | null;
    initialEmailUnverified?: boolean;
    initialVerificationEmail?: string;
    isPasswordRecovery?: boolean;
    onPasswordRecoveryComplete?: () => void;
}

export function MobileLayout({
    preloadedUser,
    initialEmailUnverified = false,
    initialVerificationEmail = '',
    isPasswordRecovery = false,
    onPasswordRecoveryComplete,
}: MobileLayoutProps) {
    // --- AUTH & SPLASH STATE ---
    const [showSplash, setShowSplash] = useState(!preloadedUser && !isPasswordRecovery && !initialEmailUnverified);
    const [currentUser, setCurrentUser] = useState<User | null>(preloadedUser || null);
    const [isEmailUnverified, setIsEmailUnverified] = useState(initialEmailUnverified);
    const [verificationEmail, setVerificationEmail] = useState(initialVerificationEmail);

    // --- APP STATE ---
    const [activeTab, setActiveTab] = useState<'map' | 'list' | 'rank'>('map');
    const [locations, setLocations] = useState<Location[]>([]);
    const [storyCounts, setStoryCounts] = useState<Record<string, number>>({});
    const [userLocation, setUserLocation] = useState<{ lat: number, lng: number } | null>(null);
    const [userAccuracy, setUserAccuracy] = useState<number>(0);
    const [mapTarget, setMapTarget] = useState<{ lat: number, lng: number } | null>(null);
    const [currentMapCenter, setCurrentMapCenter] = useState<{ lat: number, lng: number } | null>(null);
    const [searchOrigin, setSearchOrigin] = useState<{ lat: number, lng: number } | null>(null);
    const [isLoading, setIsLoading] = useState(false);
    const [hasInitialLoad, setHasInitialLoad] = useState(false);
    const [isRefreshing, setIsRefreshing] = useState(false);

    // --- MODALS STATE ---
    const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
    const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
    const [isAddModalOpen, setIsAddModalOpen] = useState(false);
    const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
    const [isClaimModalOpen, setIsClaimModalOpen] = useState(false);
    const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
    const [isReportModalOpen, setIsReportModalOpen] = useState(false);
    const [isStoryCameraOpen, setIsStoryCameraOpen] = useState(false);
    const [isNotificationsModalOpen, setIsNotificationsModalOpen] = useState(false);
    const [isQRScannerOpen, setIsQRScannerOpen] = useState(false);
    const [isDataModalOpen, setIsDataModalOpen] = useState(false);
    const [isPrivacyModalOpen, setIsPrivacyModalOpen] = useState(false);
    const [showOnboarding, setShowOnboarding] = useState(false);
    const [isRateModalOpen, setIsRateModalOpen] = useState(false);
    const [isOwnerListOpen, setIsOwnerListOpen] = useState(false);
    const [isAdminModalOpen, setIsAdminModalOpen] = useState(false);
    const [peekLocation, setPeekLocation] = useState<Location | null>(null);
    const [couponLocationIds, setCouponLocationIds] = useState<Set<string>>(new Set());

    // --- FRIENDS MODAL STATE ---
    const [isFriendsModalOpen, setIsFriendsModalOpen] = useState(false);
    const [friendsModalTab, setFriendsModalTab] = useState<'my_friends' | 'requests' | 'search'>('my_friends');
    const [friendsModalView, setFriendsModalView] = useState<'default' | 'qr'>('default');

    // --- UI STATE ---
    const [showFilters, setShowFilters] = useState(false);

    // --- HARDWARE BACK BUTTON HANDLING ---
    const handleBack = useCallback(() => {
        // Priority order for closing modals (top-most child modals first, then parent modals)
        if (isQRScannerOpen) { setIsQRScannerOpen(false); return; }
        if (isReviewModalOpen) { setIsReviewModalOpen(false); return; }
        if (isStoryCameraOpen) { setIsStoryCameraOpen(false); return; }
        if (isClaimModalOpen) { setIsClaimModalOpen(false); return; }
        if (isReportModalOpen) { setIsReportModalOpen(false); return; }
        if (isInviteModalOpen) { setIsInviteModalOpen(false); return; }
        if (isDataModalOpen) { setIsDataModalOpen(false); return; }
        if (isPrivacyModalOpen) { setIsPrivacyModalOpen(false); return; }
        if (isRateModalOpen) { setIsRateModalOpen(false); return; }
        if (showOnboarding) { setShowOnboarding(false); return; }
        if (isNotificationsModalOpen) { setIsNotificationsModalOpen(false); return; }
        if (isFriendsModalOpen) { setIsFriendsModalOpen(false); return; }
        if (isOwnerListOpen) { setIsOwnerListOpen(false); return; }
        if (isAddModalOpen) { setIsAddModalOpen(false); return; }
        if (isProfileModalOpen) { setIsProfileModalOpen(false); return; }
        if (showFilters) { setShowFilters(false); return; }
        if (isDetailsModalOpen) { setIsDetailsModalOpen(false); return; }

        // If no modal is open and on a different tab, go back to map
        if (activeTab !== 'map') {
            setActiveTab('map');
            return;
        }

        // Default: exit on native Capacitor, otherwise browser history back
        if (Capacitor.isNativePlatform()) {
            void App.exitApp();
        } else {
            window.history.back();
        }
    }, [
        isDetailsModalOpen, isProfileModalOpen, isFriendsModalOpen, isNotificationsModalOpen,
        isQRScannerOpen, showFilters, isAddModalOpen, isReviewModalOpen, isStoryCameraOpen,
        isClaimModalOpen, isReportModalOpen, isInviteModalOpen, isDataModalOpen, isPrivacyModalOpen,
        showOnboarding, isRateModalOpen, isOwnerListOpen, activeTab
    ]);

    const handleBackRef = useRef(handleBack);
    handleBackRef.current = handleBack;

    useEffect(() => {
        const backListener = App.addListener('backButton', () => {
            handleBackRef.current();
        });
        return () => {
            backListener.then(l => l.remove()).catch(() => {});
        };
    }, []);

    // --- REVIEW REQUEST LOGIC ---
    const checkReviewRequest = useCallback(() => {
        try {
            const hasRated = localStorage.getItem('dirole_has_rated');
            if (hasRated === 'true') return;

            const lastAsked = localStorage.getItem('dirole_last_review_request');
            if (lastAsked) {
                const daysSince = (Date.now() - parseInt(lastAsked)) / (1000 * 60 * 60 * 24);
                if (daysSince < 3) return; // Don't ask if asked in last 3 days
            }

            const actionCount = parseInt(localStorage.getItem('dirole_action_count') || '0');
            const newCount = actionCount + 1;
            localStorage.setItem('dirole_action_count', newCount.toString());

            if (newCount >= 3) {
                setTimeout(() => setIsRateModalOpen(true), 2000); // Small delay for better UX
            }
        } catch (e) {
            console.warn("Review check failed", e);
        }
    }, []);

    const handleRateApp = () => {
        localStorage.setItem('dirole_has_rated', 'true');
        window.open('https://play.google.com/store/apps/details?id=com.dirole.app', '_system');
        setIsRateModalOpen(false);
    };

    const handleRateFeedback = () => {
        // Mark as "rated" to not ask again, but open report/feedback
        localStorage.setItem('dirole_last_review_request', Date.now().toString()); // Ask again later maybe?
        setIsRateModalOpen(false);
        setReportTarget({ id: 'app_feedback', type: 'location', name: 'Feedback do App' }); // Dummy target
        setIsReportModalOpen(true);
    };

    const handleRateDismiss = () => {
        localStorage.setItem('dirole_last_review_request', Date.now().toString());
        setIsRateModalOpen(false);
    };
    const [selectedLocation, setSelectedLocation] = useState<Location | null>(null);
    const [storyLocation, setStoryLocation] = useState<Location | null>(null);
    const [reportTarget, setReportTarget] = useState<{ id: string, type: 'location' | 'review' | 'photo' | 'user', name?: string } | null>(null);
    const [scannedUser, setScannedUser] = useState<User | null>(null);
    const [detailsRefreshTrigger, setDetailsRefreshTrigger] = useState(0);
    const [searchResetKey, setSearchResetKey] = useState(0);

    const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
    const [showConfetti, setShowConfetti] = useState(false);
    const [toasts, setToasts] = useState<ToastData[]>([]);
    const [notificationCount, setNotificationCount] = useState(0);
    const [mapTheme] = useState<'dark' | 'light'>('light');
    const [filters, setFilters] = useState<Filters>({
        minVibe: false,
        lowCost: false,
        types: [],
        maxDistance: 10,
        onlyOpen: false
    });

    // --- PULL TO REFRESH STATE ---
    const [pullY, setPullY] = useState(0);
    const startY = useRef(0);
    const scrollContainerRef = useRef<HTMLDivElement>(null);
    const currentMapBounds = useRef<MapBounds | null>(null);
    const REFRESH_THRESHOLD = 80;

    // --- SHARED HANDLERS ---
    const addToast = useCallback((toast: Omit<ToastData, 'id'>) => {
        const id = Math.random().toString(36).slice(2, 11);
        setToasts(prev => [...prev, { ...toast, id }]);
    }, []);

    const removeToast = useCallback((id: string) => {
        setToasts(prev => prev.filter(t => t.id !== id));
    }, []);

    const isRefreshingRef = useRef(isRefreshing);
    useEffect(() => { isRefreshingRef.current = isRefreshing; }, [isRefreshing]);

    const maxDistanceRef = useRef(filters.maxDistance);
    const fetchedRadiusRef = useRef(0);
    const isSearchActiveRef = useRef(false);
    const searchOriginRef = useRef(searchOrigin);
    const currentMapCenterRef = useRef(currentMapCenter);
    const userLocationRef = useRef(userLocation);
    useEffect(() => { maxDistanceRef.current = filters.maxDistance; }, [filters.maxDistance]);
    useEffect(() => { searchOriginRef.current = searchOrigin; }, [searchOrigin]);
    useEffect(() => { currentMapCenterRef.current = currentMapCenter; }, [currentMapCenter]);
    useEffect(() => { userLocationRef.current = userLocation; }, [userLocation]);

    const fetchSeqRef = useRef(0);

    const fetchData = useCallback(async (lat: number, lng: number, bounds?: MapBounds) => {
        const seq = ++fetchSeqRef.current;
        const radiusKm = maxDistanceRef.current || 10;
        fetchedRadiusRef.current = radiusKm;
        isSearchActiveRef.current = false;

        // Instant SWR cache hydration so returning users see pins immediately
        const cached = getCachedNearbyRoles(lat, lng);
        if (cached && cached.length > 0) {
            setLocations((prev) => (prev.length === 0 ? cached : prev));
        } else if (!isRefreshingRef.current) {
            setIsLoading(true);
        }

        setSearchOrigin((prev) => (prev && prev.lat === lat && prev.lng === lng ? prev : { lat, lng }));

        try {
            const queryBounds = bounds || currentMapBounds.current || undefined;
            const data = await getNearbyRoles(lat, lng, queryBounds, radiusKm, {
                onPartial: (partialLocations) => {
                    if (seq !== fetchSeqRef.current) return;
                    setLocations(partialLocations);
                    setIsLoading(false);
                },
            });
            if (seq !== fetchSeqRef.current) return;
            setLocations(data);
            setSelectedLocation((prev) => {
                if (!prev) return prev;
                return data.find((l) => l.id === prev.id) || prev;
            });
            const persistedIds = data.filter((l) => !l.id.startsWith('temp_')).map((l) => l.id);
            if (persistedIds.length > 0) {
                getStoryCountsByLocations(persistedIds)
                    .then((counts) => {
                        if (seq === fetchSeqRef.current) setStoryCounts(counts);
                    })
                    .catch(() => {});
            } else {
                setStoryCounts({});
            }
        } catch (err) {
            console.error(err);
            if (seq === fetchSeqRef.current) {
                addToast({
                    title: 'Erro ao buscar rolês',
                    message: 'Verifique sua conexão e tente novamente.',
                    type: 'error',
                    actionLabel: 'Tentar',
                    action: () => { void fetchData(lat, lng, bounds); },
                });
            }
        } finally {
            if (seq === fetchSeqRef.current) {
                setIsLoading(false);
                setIsRefreshing(false);
                setPullY(0);
            }
        }
    }, [addToast]);

    // Only re-fetch when the user increases the distance slider beyond what was already fetched
    useEffect(() => {
        if (!hasInitialLoad || isSearchActiveRef.current) return;
        if (filters.maxDistance > fetchedRadiusRef.current) {
            const origin = searchOriginRef.current || currentMapCenterRef.current || userLocationRef.current || INITIAL_CENTER;
            void fetchData(origin.lat, origin.lng);
        }
    }, [filters.maxDistance, hasInitialLoad, fetchData]);

    const fetchNotificationCount = useCallback(async (userId: string) => {
        try {
            const [pendingRequests, pendingInvites] = await Promise.all([
                getPendingFriendRequests(userId),
                getPendingInvites(userId),
            ]);
            setNotificationCount(pendingRequests.length + pendingInvites.length);
        } catch (e) {
            console.error('[Notifications] Failed to fetch:', e);
        }
    }, []);

    const audioContextRef = useRef<AudioContext | null>(null);

    const playNotificationSound = useCallback(() => {
        try {
            const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
            if (!audioContextRef.current) {
                audioContextRef.current = new AudioCtx();
            }
            const audioContext = audioContextRef.current;
            if (audioContext.state === 'suspended') {
                audioContext.resume().catch(() => {});
            }
            const oscillator = audioContext.createOscillator();
            const gainNode = audioContext.createGain();
            oscillator.connect(gainNode);
            gainNode.connect(audioContext.destination);
            oscillator.frequency.setValueAtTime(523.25, audioContext.currentTime);
            gainNode.gain.setValueAtTime(0.3, audioContext.currentTime);
            gainNode.gain.exponentialRampToValueAtTime(0.01, audioContext.currentTime + 0.5);
            oscillator.start(audioContext.currentTime);
            oscillator.stop(audioContext.currentTime + 0.5);
        } catch (e) {
            console.warn('Sound failed', e);
        }
    }, []);

    // --- CUSTOM HOOKS ---
    useDeepLinks({ addToast });

    const { handleForceLocationRefresh, gpsStatus } = useLocationTracking({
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
    });

    useSupabaseRealtime({
        currentUser,
        setCurrentUser,
        playNotificationSound,
        triggerHaptic,
        addToast,
        sendLocalNotification,
        setIsNotificationsModalOpen,
        fetchNotificationCount,
    });

    // Sync auth state from App.tsx (single source of truth)
    useEffect(() => {
        setCurrentUser(preloadedUser || null);
        if (preloadedUser) {
            setShowSplash(false);
            if (!preloadedUser.id.startsWith('guest_')) {
                void registerDevicePushToken(preloadedUser.id);
            }
        }
    }, [preloadedUser]);

    // Handle shared venue deep links (?loc=<uuid> or /local/<uuid>)
    useEffect(() => {
        if (!currentUser) return;
        const params = new URLSearchParams(window.location.search);
        const pathMatch = window.location.pathname.match(/^\/local\/([0-9a-f-]{36})$/i);
        const sharedLocId = params.get('loc') || pathMatch?.[1];
        if (!sharedLocId || !/^[0-9a-f-]{36}$/i.test(sharedLocId)) return;

        let active = true;
        void getLocationById(sharedLocId, userLocationRef.current?.lat, userLocationRef.current?.lng).then((loc) => {
            if (!active || !loc) return;
            setSelectedLocation(loc);
            setMapTarget({ lat: loc.latitude, lng: loc.longitude });
            setIsDetailsModalOpen(true);
            window.history.replaceState({}, '', '/');
        });
        return () => { active = false; };
    }, [currentUser]);

    useEffect(() => {
        setIsEmailUnverified(initialEmailUnverified);
        if (initialVerificationEmail) setVerificationEmail(initialVerificationEmail);
    }, [initialEmailUnverified, initialVerificationEmail]);

    // --- INITIALIZATION (Splash, Onboarding, Custom Events) ---
    useEffect(() => {
        const splashTimer = setTimeout(() => {
            setShowSplash(false);
            if (!localStorage.getItem('dirole_onboarding_seen')) setShowOnboarding(true);
        }, preloadedUser ? 0 : 1200);

        void getActiveCouponLocationIds().then(setCouponLocationIds);

        const handleOpenAdd = () => { triggerHaptic(); setIsAddModalOpen(true); };
        window.addEventListener('open-add-location', handleOpenAdd);

        return () => {
            clearTimeout(splashTimer);
            window.removeEventListener('open-add-location', handleOpenAdd);
            if (audioContextRef.current) {
                audioContextRef.current.close().catch(() => {});
                audioContextRef.current = null;
            }
        };
    }, [preloadedUser]);



    const handleRegionChange = useCallback((center: { lat: number; lng: number }, bounds: MapBounds) => {
        setCurrentMapCenter(center);
        currentMapBounds.current = bounds;
    }, []);

    // --- FILTERED LOCATIONS ---
    const filteredLocations = useMemo(() => {
        let res = locations;
        if (filters.minVibe) res = res.filter(l => l.stats.avgVibe > 2.3);
        if (filters.lowCost) res = res.filter(l => l.stats.avgPrice > 0 && l.stats.avgPrice < 1.7);
        if (filters.onlyOpen) res = res.filter(l => l.isOpen);
        if (filters.onlyFavorites && currentUser?.favorites) {
            const favSet = new Set(currentUser.favorites);
            res = res.filter(l => favSet.has(l.id));
        }
        if (filters.occasion) {
            res = res.filter(l => l.occasions?.includes(filters.occasion!));
        }
        if (filters.minCrowd) res = res.filter(l => l.stats.avgCrowd >= (filters.minCrowd || 0));
        if (filters.maxCrowd) res = res.filter(l => l.stats.avgCrowd <= (filters.maxCrowd || 5));
        if (filters.types.length > 0) res = res.filter(l => filters.types.includes(l.type));
        if (filters.maxDistance) res = res.filter(l => (l.distance || 0) <= filters.maxDistance * 1000);
        return res;
    }, [filters, locations, currentUser?.favorites]);

    const showSearchAreaButton = useMemo(() => {
        if (!currentMapCenter || !searchOrigin || isLoading) return false;
        return calculateDistance(currentMapCenter.lat, currentMapCenter.lng, searchOrigin.lat, searchOrigin.lng) > 1200;
    }, [currentMapCenter, searchOrigin, isLoading]);

    // --- UI HANDLERS ---
    const handleTextSearch = async (query: string) => {
        if (!query.trim()) {
            isSearchActiveRef.current = false;
            setSearchResetKey((k) => k + 1);
            const origin = searchOriginRef.current || currentMapCenterRef.current || userLocationRef.current || INITIAL_CENTER;
            void fetchData(origin.lat, origin.lng);
            return;
        }
        setIsLoading(true);
        triggerHaptic();
        try {
            const lat = currentMapCenterRef.current?.lat || userLocationRef.current?.lat || INITIAL_CENTER.lat;
            const lng = currentMapCenterRef.current?.lng || userLocationRef.current?.lng || INITIAL_CENTER.lng;
            const results = await searchLocations(query, lat, lng);
            if (results.length > 0) {
                isSearchActiveRef.current = true;
                fetchedRadiusRef.current = 30;
                setLocations(results);
                setMapTarget({ lat: results[0].latitude, lng: results[0].longitude });
                setFilters(prev => ({ ...prev, maxDistance: 30, types: [], minVibe: false, lowCost: false, onlyOpen: false, minCrowd: undefined, maxCrowd: undefined }));
            } else {
                addToast({ title: "Não encontrado", message: "Nenhum local encontrado.", type: 'error' });
            }
        } catch (e) {
            console.error(e);
            addToast({ title: "Erro na busca", message: "Não foi possível pesquisar agora.", type: 'error' });
        } finally {
            setIsLoading(false);
        }
    };

    const handleLogout = useCallback(async () => {
        triggerHaptic();
        localStorage.removeItem('dirole_user_profile');
        setCurrentUser(null);
        setLocations([]);
        setStoryCounts({});
        setSelectedLocation(null);
        setStoryLocation(null);
        setReportTarget(null);
        setScannedUser(null);
        setNotificationCount(0);
        setToasts([]);
        setIsEmailUnverified(false);
        setVerificationEmail('');
        setHasInitialLoad(false);
        setShowFilters(false);
        setIsProfileModalOpen(false);
        setIsFriendsModalOpen(false);
        setIsReviewModalOpen(false);
        setIsDetailsModalOpen(false);
        setIsAddModalOpen(false);
        setIsClaimModalOpen(false);
        setIsInviteModalOpen(false);
        setIsReportModalOpen(false);
        setIsStoryCameraOpen(false);
        setIsNotificationsModalOpen(false);
        setIsQRScannerOpen(false);
        setIsDataModalOpen(false);
        setIsPrivacyModalOpen(false);
        setIsOwnerListOpen(false);
        setIsRateModalOpen(false);
        try { await signOut(); } catch (e) { console.warn('Logout failed', e); }
    }, []);

    const handleQRScan = async (decodedText: string) => {
        setIsQRScannerOpen(false);
        triggerHaptic();
        if (decodedText.startsWith('dirole:')) {
            const friendId = decodedText.slice('dirole:'.length).trim();
            if (!friendId || !/^[0-9a-f-]{36}$/i.test(friendId)) {
                addToast({ title: "QR Code Inválido", message: "ID de usuário inválido.", type: 'error' });
                return;
            }
            if (friendId === currentUser?.id) {
                addToast({ title: "Código Próprio", message: "Você escaneou seu próprio código!", type: 'info' });
                return;
            }
            try {
                const friend = await getUserById(friendId);
                if (friend) {
                    setScannedUser(friend);
                    setTimeout(() => setIsFriendsModalOpen(true), 200);
                } else {
                    addToast({ title: "Ops!", message: "Usuário não encontrado.", type: 'error' });
                }
            } catch (error) {
                addToast({ title: "Erro", message: "Falha ao buscar usuário.", type: 'error' });
            }
        } else if (decodedText.startsWith('http://') || decodedText.startsWith('https://')) {
            try {
                const parsedUrl = new URL(decodedText);
                if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
                    addToast({
                        title: "Link Detectado",
                        message: `Abrir ${parsedUrl.hostname}?`,
                        type: 'info',
                        actionLabel: "ABRIR",
                        action: () => window.open(parsedUrl.toString(), '_blank', 'noopener,noreferrer')
                    });
                } else {
                    addToast({ title: "Link Bloqueado", message: "Protocolo não suportado.", type: 'error' });
                }
            } catch {
                addToast({ title: "QR Code Inválido", message: "URL malformada.", type: 'error' });
            }
        } else {
            addToast({ title: "QR Code Lido", message: decodedText, type: 'info' });
        }
    };

    const handleTouchStart = (e: React.TouchEvent) => {
        if (activeTab !== 'list') return;
        if (scrollContainerRef.current && scrollContainerRef.current.scrollTop > 0) return;
        startY.current = e.touches[0].clientY;
    };

    const handleTouchMove = (e: React.TouchEvent) => {
        if (activeTab !== 'list') return;
        if (scrollContainerRef.current && scrollContainerRef.current.scrollTop > 0) return;
        if (startY.current === 0) return;
        const currentY = e.touches[0].clientY;
        const diff = currentY - startY.current;
        if (diff > 0 && !isRefreshing) setPullY(Math.min(diff * 0.4, 150));
    };

    const handleTouchEnd = () => {
        if (pullY > REFRESH_THRESHOLD) {
            setIsRefreshing(true);
            setPullY(REFRESH_THRESHOLD);
            triggerHaptic(20);
            handleForceLocationRefresh(() => {
                setIsRefreshing(false);
                setPullY(0);
            });
        } else {
            setPullY(0);
        }
        startY.current = 0;
    };

    // --- MEMOIZED HANDLERS (Performance) ---
    const handleOpenDetails = useCallback((loc: Location) => {
        triggerHaptic();
        setSelectedLocation(loc);
        setIsDetailsModalOpen(true);
    }, []);

    const handleCheckIn = useCallback((loc: Location) => {
        triggerHaptic();
        setSelectedLocation(loc);
        setIsReviewModalOpen(true);
    }, []);

    const handleToggleFavorite = useCallback(async (id: string) => {
        const user = await toggleFavorite(id);
        if (user) {
            setCurrentUser(user);
            checkReviewRequest();
        }
    }, [checkReviewRequest]);

    // --- XP & LEVEL CALC ---
    const currentLevelThreshold = currentUser ? LEVEL_THRESHOLDS.find((t) => t.level === currentUser.level) || LEVEL_THRESHOLDS[0] : LEVEL_THRESHOLDS[0];
    const nextLevelThreshold = currentUser ? LEVEL_THRESHOLDS.find((t) => t.level === currentUser.level + 1) : null;

    const xpProgress = useMemo(() => {
        if (!currentUser) return 0;
        if (!nextLevelThreshold) return 100; // Max level
        const xpInLevel = currentUser.xp - currentLevelThreshold.xp;
        const xpNeeded = nextLevelThreshold.xp - currentLevelThreshold.xp;
        return Math.min(100, Math.max(0, (xpInLevel / xpNeeded) * 100));
    }, [currentUser, currentLevelThreshold, nextLevelThreshold]);

    // --- RENDER ---
    if (showSplash || isPasswordRecovery || isEmailUnverified || !currentUser) {
        return (
            <AuthFlow
                showSplash={showSplash}
                isAuthChecking={false}
                currentUser={currentUser}
                isEmailUnverified={isEmailUnverified}
                verificationEmail={verificationEmail}
                isPasswordRecovery={isPasswordRecovery}
                onPasswordRecoveryComplete={() => {
                    onPasswordRecoveryComplete?.();
                    addToast({ title: 'Senha atualizada!', message: 'Sua nova senha já está ativa.', type: 'success' });
                }}
                onNeedsEmailVerification={(email) => {
                    setVerificationEmail(email);
                    setIsEmailUnverified(true);
                }}
                setCurrentUser={setCurrentUser}
                toasts={toasts}
                removeToast={removeToast}
            />
        );
    }

    return (
        <div className="fixed inset-0 h-[100dvh] w-full flex flex-col bg-[#0f0518] text-white font-sans overflow-hidden">
            <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-[#1a0b2e] to-slate-900 z-[-1]"></div>
            {showConfetti && <Confetti />}
            <CookieConsent />
            <div className="fixed top-[max(1rem,env(safe-area-inset-top))] left-4 right-4 z-[9999] pointer-events-none flex flex-col items-center">
                {toasts.map(toast => <InAppToast key={toast.id} toast={toast} onClose={removeToast} />)}
            </div>

            <header className="bg-[#0f0518]/95 backdrop-blur-xl z-[60] pb-3 pt-[max(0.75rem,env(safe-area-inset-top))] border-b border-white/10 flex justify-center sticky top-0 shrink-0 relative overflow-hidden">
                <div className="w-full max-w-7xl flex justify-between items-center px-4 sm:px-6 antialiased">
                    <div className="flex items-center gap-3 active:scale-95 transition-transform cursor-pointer" onClick={() => setActiveTab('map')}>
                        <div className="flex items-center justify-center shrink-0">
                            <img src="/logo-cropped.png" className="w-9 h-9 object-contain drop-shadow-[0_0_15px_rgba(139,92,246,0.3)]" alt="Logo" />
                        </div>
                        <h1 className="text-2xl sm:text-3xl font-[1000] italic tracking-tighter text-white leading-none drop-shadow-[0_4px_12px_rgba(0,0,0,0.5)]">DIROLE</h1>
                    </div>

                    <div className="flex items-center gap-3">
                        {/* PROFILE BUTTON */}
                        <button
                            type="button"
                            aria-label="Abrir perfil"
                            className="w-11 h-11 flex items-center justify-center bg-white/5 backdrop-blur-md rounded-full border border-white/10 hover:bg-white/10 transition-all shadow-lg active:scale-90"
                            onClick={() => { triggerHaptic(); setIsProfileModalOpen(true); }}
                        >
                            <div className="relative w-9 h-9 shrink-0">
                                <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-dirole-primary via-purple-500 to-dirole-secondary p-[2px] shadow-[0_0_15px_rgba(139,92,246,0.2)]">
                                    <UserAvatar avatar={currentUser.avatar} size="xs" className="border-none bg-slate-900 w-full h-full" />
                                </div>
                                <div className="absolute -bottom-1 -right-1 bg-[#0f0518] rounded-full p-[2px] shadow-lg">
                                    <div className="w-4 h-4 rounded-full bg-slate-800 flex items-center justify-center border border-white/20 shadow-inner">
                                        <span className="text-[9px] font-black text-white leading-none tracking-tighter">{currentUser.level}</span>
                                    </div>
                                </div>
                            </div>
                        </button>

                        {/* NOTIFICATIONS BUTTON */}
                        <button
                            type="button"
                            aria-label="Abrir notificações"
                            onClick={() => {
                                triggerHaptic();
                                requestNotificationPermission();
                                setIsNotificationsModalOpen(true);
                            }}
                            className="relative w-11 h-11 bg-white/5 rounded-full flex items-center justify-center border border-white/10 hover:bg-white/10 active:scale-90 transition-all shadow-lg backdrop-blur-md group"
                        >
                            <i className="fas fa-bell text-white/80 group-hover:text-white text-lg transition-all group-hover:scale-110"></i>
                            {notificationCount > 0 && (
                                <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 bg-red-600 text-white text-[9px] font-black rounded-full flex items-center justify-center border-2 border-[#0f0518] shadow-lg z-10">
                                    {notificationCount}
                                </span>
                            )}
                        </button>

                        {/* QR CODE BUTTON */}
                        <button
                            type="button"
                            aria-label="Abrir QR Code de amigos"
                            onClick={() => { triggerHaptic(); setFriendsModalView('qr'); setFriendsModalTab('my_friends'); setIsFriendsModalOpen(true); }}
                            className="w-11 h-11 bg-white/5 rounded-full flex items-center justify-center border border-white/10 hover:bg-white/10 active:scale-90 transition-all shadow-lg backdrop-blur-md group"
                        >
                            <i className="fas fa-qrcode text-white/80 group-hover:text-white text-lg transition-all group-hover:scale-110"></i>
                        </button>
                    </div>
                </div>

                {/* XP PROGRESS BAR */}
                <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/5">
                    <div
                        className="h-full bg-gradient-to-r from-dirole-primary via-purple-500 to-dirole-secondary transition-all duration-1000 ease-out shadow-[0_0_10px_rgba(139,92,246,0.5)]"
                        style={{ width: `${xpProgress}%` }}
                    ></div>
                </div>
            </header>

            {/* REMOVED pb-32 HERE: Only applied if activeTab === 'list' handled inside list view or conditionally here */}
            <div ref={scrollContainerRef} className={`flex-1 relative w-full h-full min-h-0 overflow-y-auto overflow-x-hidden scroll-smooth ${activeTab === 'list' || activeTab === 'rank' ? 'pb-32' : 'pb-0'}`} onTouchStart={handleTouchStart} onTouchMove={handleTouchMove} onTouchEnd={handleTouchEnd}>
                <div className="absolute left-0 right-0 flex justify-center pointer-events-none z-[60]" style={{ top: -60, transform: `translateY(${pullY}px)`, transition: isRefreshing ? 'transform 0.2s ease-out' : 'transform 0s' }}>
                    <div className="bg-slate-800 rounded-full p-2 shadow-lg border border-white/10 flex items-center justify-center w-10 h-10"><i className={`fas fa-sync-alt text-dirole-primary ${isRefreshing || pullY > REFRESH_THRESHOLD ? 'animate-spin' : ''}`} style={{ transform: `rotate(${pullY * 2}deg)` }}></i></div>
                </div>

                {isLoading && !isRefreshing && (
                    locations.length === 0 ? (
                        <div className="absolute inset-0 z-[80] pointer-events-none flex flex-col items-center justify-center bg-black/50 backdrop-blur-sm">
                            <i className="fas fa-satellite-dish text-4xl text-dirole-primary animate-pulse mb-4"></i>
                            <p className="text-white font-bold animate-pulse">Buscando rolês...</p>
                        </div>
                    ) : (
                        <div className="absolute top-3 left-1/2 -translate-x-1/2 z-[80] pointer-events-none flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#0f0518]/90 border border-white/15 shadow-lg backdrop-blur-md">
                            <i className="fas fa-circle-notch animate-spin text-xs text-dirole-primary"></i>
                            <span className="text-[11px] font-bold text-white tracking-wide">Atualizando...</span>
                        </div>
                    )
                )}

                <div className={`flex-1 flex flex-col md:flex-row h-full overflow-hidden relative ${activeTab === 'map' ? '' : 'hidden'}`}>


                        {/* DESKTOP SIDEBAR */}
                        <div className={`hidden md:flex flex-col border-r border-white/5 bg-[#0f0518]/95 backdrop-blur-xl transition-all duration-300 ease-in-out relative z-[30] shrink-0 ${isSidebarCollapsed ? 'w-0 opacity-0 pointer-events-none border-r-0 overflow-hidden' : 'md:w-[340px] lg:w-[380px] xl:w-[400px] opacity-100 overflow-visible'}`}>
                            {!isSidebarCollapsed && (
                                <button
                                    type="button"
                                    aria-label="Recolher barra lateral"
                                    onClick={() => setIsSidebarCollapsed(true)}
                                    className="absolute top-1/2 left-full -translate-y-1/2 z-[40] w-7 h-14 bg-[#1a0b2e]/95 hover:bg-dirole-primary text-white rounded-r-xl border border-l-0 border-white/15 flex items-center justify-center shadow-[4px_0_20px_rgba(0,0,0,0.5)] transition-colors active:scale-95"
                                >
                                    <i className="fas fa-chevron-left text-xs"></i>
                                </button>
                            )}

                            <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
                                <div className="p-4 pb-3 shrink-0">
                                    <SearchBar onSearch={handleTextSearch} resetKey={searchResetKey} />
                                </div>

                                <div className="flex-1 overflow-y-auto sidebar-scroll pb-24">
                                    <Suspense fallback={<div className="p-4 text-center"><i className="fas fa-spinner animate-spin"></i></div>}>
                                        <FilterBar
                                            filters={filters}
                                            onChange={setFilters}
                                            onSearch={handleTextSearch}
                                        />
                                        <div className="h-px bg-white/5 mx-5 my-3"></div>
                                        <ListView
                                            locations={filteredLocations}
                                            onCheckIn={handleCheckIn}
                                            favorites={currentUser?.favorites || []}
                                            onToggleFavorite={handleToggleFavorite}
                                            onOpenDetails={handleOpenDetails}
                                            isLoading={locations.length === 0 && isLoading}
                                            isSidebar={true}
                                            couponLocationIds={couponLocationIds}
                                        />
                                    </Suspense>
                                </div>
                            </div>
                        </div>

                        {/* EXPANDED MAP TOGGLE (Visible when sidebar collapsed) */}
                        {isSidebarCollapsed && (
                            <button
                                type="button"
                                aria-label="Expandir barra lateral"
                                onClick={() => setIsSidebarCollapsed(false)}
                                className="hidden md:flex absolute top-4 left-4 z-[40] w-11 h-11 bg-[#0f0518]/90 backdrop-blur-lg border border-white/15 rounded-2xl items-center justify-center text-white hover:bg-dirole-primary transition-all shadow-2xl group animate-fade-in"
                            >
                                <i className="fas fa-chevron-right text-sm"></i>
                            </button>
                        )}

                        {/* MAIN CONTENT AREA (MAP) */}
                        <div className="flex-1 relative h-full min-h-0 isolate z-0">
                            <Suspense fallback={<div className="flex items-center justify-center h-full"><i className="fas fa-circle-notch animate-spin text-dirole-primary text-2xl"></i></div>}>
                                <MapView
                                    locations={filteredLocations}
                                    userLocation={userLocation}
                                    userAccuracy={userAccuracy}
                                    gpsStatus={gpsStatus}
                                    mapCenter={mapTarget}
                                    onOpenDetails={handleOpenDetails}
                                    onSelectPin={(loc) => setPeekLocation(loc)}
                                    onRegionChange={handleRegionChange}
                                    showSearchAreaButton={showSearchAreaButton}
                                    onSearchArea={() => {
                                        if (currentMapCenter) {
                                            void fetchData(currentMapCenter.lat, currentMapCenter.lng, currentMapBounds.current || undefined);
                                        }
                                    }}
                                    searchRadius={filters.maxDistance}
                                    searchOrigin={searchOrigin}
                                    theme={mapTheme}
                                    storyCounts={storyCounts}
                                />
                            </Suspense>
                        </div>
                    </div>

                {/* LIST TAB (Mobile & Desktop Full Grid) */}
                {activeTab === 'list' && (
                    <div className="flex-1 flex flex-col">
                        <div className="px-4 py-4 max-w-2xl mx-auto w-full flex items-center gap-2">
                            <div className="flex-1 min-w-0">
                                <SearchBar onSearch={handleTextSearch} resetKey={searchResetKey} className="!px-0" />
                            </div>
                            <button
                                type="button"
                                aria-label="Abrir filtros na lista"
                                onClick={() => { triggerHaptic(); setShowFilters(true); }}
                                className="relative w-12 h-12 shrink-0 rounded-full bg-white/5 border border-white/10 text-white hover:bg-white/10 flex items-center justify-center active:scale-90 transition-all"
                            >
                                <i className="fas fa-sliders-h text-sm"></i>
                                {(filters.types.length > 0 || filters.minVibe || filters.lowCost || filters.onlyOpen || filters.minCrowd || filters.maxCrowd) && (
                                    <span className="absolute top-1 right-1 w-2.5 h-2.5 rounded-full bg-dirole-secondary border border-[#0f0518]"></span>
                                )}
                            </button>
                        </div>
                        <div className="flex-1">
                            <Suspense fallback={<div className="p-4 text-center"><i className="fas fa-spinner animate-spin"></i></div>}>
                                <ListView
                                    locations={filteredLocations}
                                    onCheckIn={handleCheckIn}
                                    favorites={currentUser.favorites || []}
                                    onToggleFavorite={handleToggleFavorite}
                                    onOpenDetails={handleOpenDetails}
                                    isLoading={locations.length === 0 && isLoading}
                                    couponLocationIds={couponLocationIds}
                                />
                            </Suspense>
                        </div>
                    </div>
                )}

                {activeTab === 'rank' && (
                    <div className="w-full min-h-full max-w-3xl mx-auto">
                        <Suspense fallback={<div className="p-10 text-center text-white"><i className="fas fa-trophy animate-bounce text-yellow-500 text-3xl mb-4"></i><p>Carregando ranking...</p></div>}>
                            <Leaderboard />
                        </Suspense>
                    </div>
                )}
            </div>

            {/* FILTER DRAWER (Works on both Map and List tabs) */}
            {showFilters && (
                <>
                    <div
                        className="fixed inset-0 bg-black/70 z-[800] animate-fade-in"
                        onClick={() => setShowFilters(false)}
                    ></div>
                    <div className={`
                        z-[900] transition-transform duration-300 ease-out
                        translate-y-0 flex flex-col
                        fixed bottom-0 left-0 right-0 max-h-[80dvh] md:max-w-lg md:mx-auto
                        bg-[#1a0b2e] rounded-t-[2.5rem]
                        shadow-[0_-20px_60px_rgba(0,0,0,1)] border-t border-white/20
                    `}>
                        <div className="w-12 h-1.5 bg-white/30 rounded-full mx-auto mt-4 mb-2 shrink-0"></div>
                        <div className="flex-1 overflow-y-auto sidebar-scroll min-h-0 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
                            <Suspense fallback={<div className="p-4 text-center text-slate-500">Carregando filtros...</div>}>
                                <FilterBar filters={filters} onChange={setFilters} onSearch={handleTextSearch} onClose={() => setShowFilters(false)} />
                            </Suspense>
                        </div>
                    </div>
                </>
            )}

            {/* OVERLAYS AT ROOT LEVEL (Proper stacking and positioning) */}
            {activeTab === 'map' && (
                <>
                    {/* MAP PEEK CARD (Quick preview when tapping a pin) */}
                    {peekLocation && !showFilters && !isDetailsModalOpen && (
                        <MapPeekCard
                            location={peekLocation}
                            hasCoupon={couponLocationIds.has(peekLocation.id)}
                            onClose={() => setPeekLocation(null)}
                            onOpenDetails={(loc) => { setPeekLocation(null); handleOpenDetails(loc); }}
                            onCheckIn={(loc) => { setPeekLocation(null); handleCheckIn(loc); }}
                        />
                    )}

                    {/* MAP CONTROLS CLUSTER (Thumb-friendly bottom-right, above bottom nav) */}
                    {!showFilters && (
                        <div className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom,0px))] right-4 z-[90] pointer-events-none flex flex-col gap-2.5 items-end">
                            <button
                                type="button"
                                aria-label="Centralizar no meu GPS"
                                onClick={() => { void handleForceLocationRefresh(); }}
                                className="w-11 h-11 rounded-2xl bg-[#0f0518]/90 backdrop-blur-md text-white shadow-xl flex items-center justify-center border border-white/15 active:scale-90 transition-all pointer-events-auto"
                            >
                                <i className="fas fa-crosshairs text-base text-dirole-primary"></i>
                            </button>
                            <button
                                type="button"
                                aria-label="Atualizar locais no mapa"
                                onClick={() => { triggerHaptic(); const lat = currentMapCenter?.lat || userLocation?.lat || INITIAL_CENTER.lat; const lng = currentMapCenter?.lng || userLocation?.lng || INITIAL_CENTER.lng; fetchData(lat, lng, currentMapBounds.current || undefined); }}
                                className="w-11 h-11 rounded-2xl bg-[#0f0518]/90 backdrop-blur-md text-white shadow-xl flex items-center justify-center border border-white/15 active:scale-90 transition-all pointer-events-auto"
                            >
                                <i className={`fas fa-sync-alt text-sm ${isLoading ? 'animate-spin text-dirole-primary' : ''}`}></i>
                            </button>
                            <button
                                type="button"
                                aria-label="Abrir filtros"
                                onClick={() => { triggerHaptic(); setShowFilters(true); }}
                                className="relative w-11 h-11 rounded-2xl bg-[#0f0518]/90 backdrop-blur-md text-white shadow-xl flex items-center justify-center border border-white/15 active:scale-90 transition-all pointer-events-auto md:hidden"
                            >
                                <i className="fas fa-sliders-h text-base"></i>
                                {(filters.types.length > 0 || filters.minVibe || filters.lowCost || filters.onlyOpen || filters.minCrowd || filters.maxCrowd) && (
                                    <span className="absolute -top-1 -right-1 w-3 h-3 rounded-full bg-dirole-secondary border-2 border-[#0f0518]"></span>
                                )}
                            </button>
                            <button
                                type="button"
                                aria-label="Adicionar novo local"
                                onClick={() => { triggerHaptic(); setIsAddModalOpen(true); }}
                                className="w-12 h-12 rounded-2xl bg-gradient-to-r from-dirole-primary to-dirole-secondary text-white shadow-[0_8px_24px_rgba(139,92,246,0.45)] active:scale-90 transition-all border border-white/25 flex items-center justify-center pointer-events-auto"
                            >
                                <i className="fas fa-plus text-lg"></i>
                            </button>
                        </div>
                    )}
                </>
            )}

            <nav aria-label="Navegação principal" className="bottom-nav fixed bottom-0 left-0 right-0 bg-[#0f0518]/95 backdrop-blur-xl border-t border-white/10 z-[80] px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 shadow-[0_-10px_40px_rgba(0,0,0,0.6)]">
                <div className="max-w-md mx-auto grid grid-cols-3 gap-1">
                    {(['map', 'list', 'rank'] as const).map((tab) => (
                        <button
                            key={tab}
                            type="button"
                            aria-current={activeTab === tab ? 'page' : undefined}
                            onClick={() => { triggerHaptic(); setActiveTab(tab); }}
                            className={`flex flex-col items-center justify-center space-y-1 transition-all py-1 rounded-xl ${activeTab === tab ? 'text-dirole-primary' : 'text-slate-400 hover:text-white'}`}
                        >
                            <div className={`px-3 py-1 rounded-xl transition-all ${activeTab === tab ? 'bg-dirole-primary/15 scale-105' : ''}`}>
                                <i className={`nav-icon fas ${tab === 'map' ? 'fa-map-marked-alt' : tab === 'list' ? 'fa-th-list' : 'fa-trophy'} text-lg`}></i>
                            </div>
                            <span className="nav-label text-[10px] font-black uppercase tracking-wider">{tab === 'map' ? 'MAPA' : tab === 'list' ? 'LISTA' : 'RANK'}</span>
                        </button>
                    ))}
                </div>
            </nav>

            {/* MODALS */}
            {/* MODALS WRAPPED IN SUSPENSE */}
            <Suspense fallback={<div className="fixed inset-0 z-[999] pointer-events-none"></div>}>
                {
                    selectedLocation && (
                        <>
                            {isReviewModalOpen && <ReviewModal location={selectedLocation} currentUser={currentUser} isOpen={isReviewModalOpen} onClose={() => setIsReviewModalOpen(false)} onSuccess={() => { setShowConfetti(true); setTimeout(() => setShowConfetti(false), 4000); const up = getUserProfile(); if (up) setCurrentUser(up); if (searchOrigin) fetchData(searchOrigin.lat, searchOrigin.lng); checkReviewRequest(); }} onLogout={handleLogout} userLocation={userLocation} />}
                            {isDetailsModalOpen && <LocationDetailsModal location={selectedLocation} isOpen={isDetailsModalOpen} onClose={() => setIsDetailsModalOpen(false)} onCheckIn={handleCheckIn} onClaim={(loc) => { setSelectedLocation(loc); setIsClaimModalOpen(true); }} onReport={(id, type, name) => { setReportTarget({ id, type, name }); setIsReportModalOpen(true); }} onInvite={(loc) => { setSelectedLocation(loc); setIsInviteModalOpen(true); setIsDetailsModalOpen(false); }} onPostStory={(loc) => { triggerHaptic(); setStoryLocation(loc); setIsStoryCameraOpen(true); }} onShowToast={(title, message, type) => addToast({ title, message, type: type as any })} userLocation={userLocation} refreshTrigger={detailsRefreshTrigger} />}
                            {isClaimModalOpen && <ClaimBusinessModal location={selectedLocation} currentUser={currentUser} isOpen={isClaimModalOpen} onClose={() => setIsClaimModalOpen(false)} onSuccess={() => { setShowConfetti(true); setTimeout(() => setShowConfetti(false), 3000); const center = currentMapCenter || userLocation || INITIAL_CENTER; fetchData(center.lat, center.lng); }} />}
                            {isInviteModalOpen && <InviteFriendsModal isOpen={isInviteModalOpen} onClose={() => setIsInviteModalOpen(false)} currentUser={currentUser} location={selectedLocation} onSuccess={() => { setShowConfetti(true); setTimeout(() => setShowConfetti(false), 3000); }} />}
                        </>
                    )
                }

                {isOwnerListOpen && <OwnerListModal isOpen={isOwnerListOpen} onClose={() => setIsOwnerListOpen(false)} currentUser={currentUser} onOpenLocation={(loc) => { setIsOwnerListOpen(false); handleOpenDetails(loc); }} />}
                {isReportModalOpen && reportTarget && <ReportModal isOpen={isReportModalOpen} onClose={() => setIsReportModalOpen(false)} targetId={reportTarget.id} targetType={reportTarget.type} targetName={reportTarget.name} currentUser={currentUser} />}
                {isPrivacyModalOpen && <PrivacyPolicyModal isOpen={isPrivacyModalOpen} onClose={() => setIsPrivacyModalOpen(false)} />}
                {isDataModalOpen && <DataPrivacyModal isOpen={isDataModalOpen} onClose={() => setIsDataModalOpen(false)} currentUser={currentUser} />}
                {isNotificationsModalOpen && (
                    <NotificationsModal
                        isOpen={isNotificationsModalOpen}
                        onClose={() => setIsNotificationsModalOpen(false)}
                        currentUser={currentUser}
                        onCountChange={setNotificationCount}
                    />
                )}
                {isQRScannerOpen && <QRScannerModal isOpen={isQRScannerOpen} onClose={() => setIsQRScannerOpen(false)} onScan={handleQRScan} />}
                {showOnboarding && <OnboardingModal isOpen={showOnboarding} onClose={() => setShowOnboarding(false)} />}

                {isAddModalOpen && <AddLocationModal isOpen={isAddModalOpen} onClose={() => setIsAddModalOpen(false)} onSuccess={() => { if (searchOrigin) fetchData(searchOrigin.lat, searchOrigin.lng); }} userLat={userLocation?.lat || INITIAL_CENTER.lat} userLng={userLocation?.lng || INITIAL_CENTER.lng} currentUser={currentUser} />}

                {isProfileModalOpen && <ProfileModal isOpen={isProfileModalOpen} currentUser={currentUser} onSave={(u) => { setCurrentUser(u); setIsProfileModalOpen(false); checkReviewRequest(); }} onClose={() => setIsProfileModalOpen(false)} onOpenPrivacy={() => { setIsProfileModalOpen(false); setIsPrivacyModalOpen(true); }} onOpenData={() => { setIsProfileModalOpen(false); setIsDataModalOpen(true); }} onOpenFriends={(tab) => { triggerHaptic(); setFriendsModalTab(tab); setFriendsModalView('default'); setIsProfileModalOpen(false); setIsFriendsModalOpen(true); }} onOpenOwnerList={() => { triggerHaptic(); setIsProfileModalOpen(false); setIsOwnerListOpen(true); }} onOpenAdmin={() => { triggerHaptic(); setIsProfileModalOpen(false); setIsAdminModalOpen(true); }} onLogout={handleLogout} onShowToast={(message, type) => addToast({ title: type === 'error' ? 'Erro' : 'Sucesso', message, type: type as any })} />}
                {isAdminModalOpen && <AdminPanelModal isOpen={isAdminModalOpen} onClose={() => setIsAdminModalOpen(false)} onShowToast={(title, message, type) => addToast({ title, message, type })} />}

                {isFriendsModalOpen && <FriendsModal isOpen={isFriendsModalOpen} onClose={() => { setIsFriendsModalOpen(false); setScannedUser(null); setFriendsModalView('default'); }} currentUser={currentUser} initialTab={friendsModalTab} initialView={friendsModalView} scannedUser={scannedUser} onLogout={handleLogout} onOpenScanner={() => { setIsFriendsModalOpen(false); setTimeout(() => setIsQRScannerOpen(true), 300); }} onShowToast={(title, message, type) => addToast({ title, message, type: type as any })} />}

                {isStoryCameraOpen && storyLocation && <StoryCamera isOpen={isStoryCameraOpen} locationId={storyLocation.id} locationName={storyLocation.name} onClose={() => setIsStoryCameraOpen(false)} onStoryPosted={() => { const locId = storyLocation.id; setIsStoryCameraOpen(false); setStoryLocation(null); setDetailsRefreshTrigger(Date.now()); setStoryCounts((prev) => ({ ...prev, [locId]: (prev[locId] || 0) + 1 })); addToast({ title: "Story Postado! 📸", message: "Seu story ficará visível por 6 horas.", type: 'success' }); checkReviewRequest(); }} />}

                <RateAppModal
                    isOpen={isRateModalOpen}
                    onClose={handleRateDismiss}
                    onRate={handleRateApp}
                    onFeedback={handleRateFeedback}
                />
            </Suspense>
        </div >
    );
}
