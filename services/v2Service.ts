import { supabase } from './supabaseClient';
import { LocationCoupon, Review } from '../types';

const OFFLINE_COUPONS_KEY = 'dirole_offline_coupons_v1';

// --- FLASH COUPONS (Cupons Relâmpago com QR Code) ---

export const getCouponsForLocation = async (locationId: string): Promise<LocationCoupon[]> => {
    if (!locationId || locationId.startsWith('temp_')) return [];
    try {
        const { data, error } = await supabase
            .from('location_coupons')
            .select('*')
            .eq('location_id', locationId)
            .eq('active', true)
            .gt('expires_at', new Date().toISOString())
            .order('created_at', { ascending: false })
            .limit(10);
        if (error || !data) return [];
        const mapped: LocationCoupon[] = data.map((row) => ({
            id: row.id,
            locationId: row.location_id,
            ownerId: row.owner_id,
            title: row.title,
            description: row.description || '',
            code: row.code,
            expiresAt: new Date(row.expires_at),
            active: Boolean(row.active),
        }));
        // Cache for offline access inside basements/clubs
        try {
            const raw = localStorage.getItem(OFFLINE_COUPONS_KEY);
            const cache = raw ? (JSON.parse(raw) as Record<string, LocationCoupon[]>) : {};
            cache[locationId] = mapped;
            localStorage.setItem(OFFLINE_COUPONS_KEY, JSON.stringify(cache));
        } catch {
            // ignore quota errors
        }
        return mapped;
    } catch {
        // Offline fallback
        try {
            const raw = localStorage.getItem(OFFLINE_COUPONS_KEY);
            const cache = raw ? (JSON.parse(raw) as Record<string, LocationCoupon[]>) : {};
            return (cache[locationId] || []).map((c) => ({ ...c, expiresAt: new Date(c.expiresAt) }));
        } catch {
            return [];
        }
    }
};

export const getActiveCouponLocationIds = async (): Promise<Set<string>> => {
    try {
        const { data, error } = await supabase
            .from('location_coupons')
            .select('location_id')
            .eq('active', true)
            .gt('expires_at', new Date().toISOString())
            .limit(100);
        if (error || !data) return new Set();
        return new Set(data.map((r) => String(r.location_id)));
    } catch {
        return new Set();
    }
};

export const createLocationCoupon = async (
    locationId: string,
    ownerId: string,
    payload: { title: string; description?: string; hoursValid: number }
): Promise<LocationCoupon | null> => {
    try {
        const code = `DIROLE-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
        const expiresAt = new Date(Date.now() + Math.max(1, payload.hoursValid) * 60 * 60 * 1000).toISOString();
        const { data, error } = await supabase
            .from('location_coupons')
            .insert({
                location_id: locationId,
                owner_id: ownerId,
                title: payload.title.trim(),
                description: (payload.description || '').trim(),
                code,
                expires_at: expiresAt,
                active: true,
            })
            .select('*')
            .single();
        if (error || !data) throw error;
        return {
            id: data.id,
            locationId: data.location_id,
            ownerId: data.owner_id,
            title: data.title,
            description: data.description || '',
            code: data.code,
            expiresAt: new Date(data.expires_at),
            active: true,
        };
    } catch (e) {
        console.error('[v2Service] createLocationCoupon failed:', e);
        return null;
    }
};

export const deleteLocationCoupon = async (couponId: string): Promise<boolean> => {
    try {
        const { error } = await supabase.from('location_coupons').delete().eq('id', couponId);
        return !error;
    } catch {
        return false;
    }
};

// --- RSVPS ("Eu vou hoje!") ---

export const getLocationRsvpState = async (
    locationId: string,
    userId?: string
): Promise<{ count: number; isGoing: boolean }> => {
    if (!locationId || locationId.startsWith('temp_')) return { count: 0, isGoing: false };
    try {
        const today = new Date().toISOString().slice(0, 10);
        const { data, error } = await supabase
            .from('location_rsvps')
            .select('user_id')
            .eq('location_id', locationId)
            .gte('rsvp_date', today);
        if (error || !data) return { count: 0, isGoing: false };
        return {
            count: data.length,
            isGoing: Boolean(userId && data.some((r) => r.user_id === userId)),
        };
    } catch {
        return { count: 0, isGoing: false };
    }
};

export const toggleLocationRsvp = async (
    locationId: string,
    userId: string,
    currentlyGoing: boolean
): Promise<boolean> => {
    if (!locationId || locationId.startsWith('temp_') || !userId || userId.startsWith('guest_')) return false;
    try {
        if (currentlyGoing) {
            const today = new Date().toISOString().slice(0, 10);
            const { error } = await supabase
                .from('location_rsvps')
                .delete()
                .eq('location_id', locationId)
                .eq('user_id', userId)
                .gte('rsvp_date', today);
            return !error;
        } else {
            const { error } = await supabase
                .from('location_rsvps')
                .insert({ location_id: locationId, user_id: userId });
            return !error;
        }
    } catch {
        return false;
    }
};

// --- V2 REVIEWS (Queue, Entry, Music, Photo, Verified GPS, Edit, Owner Reply) ---

export const submitReviewV2 = async (review: Review): Promise<boolean> => {
    try {
        const { data, error } = await supabase.rpc('submit_review_v2', {
            p_location_id: review.locationId,
            p_price: review.price,
            p_crowd: review.crowd,
            p_gender: review.gender || 0,
            p_vibe: review.vibe,
            p_comment: review.comment || '',
            p_queue_level: review.queueLevel || 0,
            p_entry_price: review.entryPrice || 0,
            p_music_style: review.musicStyle || null,
            p_photo_url: review.photoUrl || null,
            p_gps_verified: Boolean(review.gpsVerified),
        });
        if (error) throw error;
        return Boolean(data);
    } catch (e) {
        console.warn('[v2Service] submit_review_v2 unavailable, falling back to submit_review:', e);
        const { data, error } = await supabase.rpc('submit_review', {
            p_location_id: review.locationId,
            p_price: review.price,
            p_crowd: review.crowd,
            p_gender: review.gender || 0,
            p_vibe: review.vibe,
            p_comment: review.comment || '',
        });
        if (error) throw error;
        return Boolean(data);
    }
};

export const updateOwnReview = async (
    reviewId: string,
    payload: { price: number; crowd: number; vibe: number; comment: string }
): Promise<boolean> => {
    try {
        const { data, error } = await supabase.rpc('update_own_review', {
            p_review_id: reviewId,
            p_price: payload.price,
            p_crowd: payload.crowd,
            p_vibe: payload.vibe,
            p_comment: payload.comment,
        });
        if (error) throw error;
        return Boolean(data);
    } catch (e) {
        console.error('[v2Service] updateOwnReview failed:', e);
        return false;
    }
};

export const replyToReview = async (reviewId: string, reply: string): Promise<boolean> => {
    try {
        const { data, error } = await supabase.rpc('reply_to_review', {
            p_review_id: reviewId,
            p_reply: reply,
        });
        if (error) throw error;
        return Boolean(data);
    } catch (e) {
        console.error('[v2Service] replyToReview failed:', e);
        return false;
    }
};

// --- PREFERENCES (Smart Onboarding) ---

export const saveUserPreferences = async (userId: string, prefs: string[]): Promise<void> => {
    try {
        localStorage.setItem('dirole_user_preferences', JSON.stringify(prefs));
        if (userId && !userId.startsWith('guest_')) {
            await supabase.from('profiles').update({ preferences: prefs }).eq('id', userId);
        }
    } catch {
        // non-critical
    }
};

export const getUserPreferences = (): string[] => {
    try {
        const raw = localStorage.getItem('dirole_user_preferences');
        const parsed = raw ? JSON.parse(raw) : [];
        return Array.isArray(parsed) ? parsed : [];
    } catch {
        return [];
    }
};

// --- ADMIN BACKOFFICE RPCs ---

export interface AdminOverviewData {
    totalUsers: number;
    totalLocations: number;
    reviewsToday: number;
    pendingClaims: Array<{
        id: string;
        locationId: string;
        userId: string;
        cnpj?: string;
        description?: string;
        instagram?: string;
        whatsapp?: string;
        createdAt: string;
    }>;
    openReports: Array<{
        id: string;
        targetId: string;
        targetType: string;
        reason: string;
        details?: string;
        createdAt: string;
    }>;
}

export const getAdminOverview = async (): Promise<AdminOverviewData | null> => {
    try {
        const { data, error } = await supabase.rpc('admin_get_overview');
        if (error || !data) return null;
        return data as AdminOverviewData;
    } catch {
        return null;
    }
};

export const adminReviewClaim = async (claimId: string, approve: boolean): Promise<boolean> => {
    try {
        const { data, error } = await supabase.rpc('admin_review_claim', {
            p_claim_id: claimId,
            p_approve: approve,
        });
        return !error && Boolean(data);
    } catch {
        return false;
    }
};

export const adminSetLocationBoost = async (
    locationId: string,
    isPro: boolean,
    featuredHours: number
): Promise<boolean> => {
    try {
        const { data, error } = await supabase.rpc('admin_set_location_boost', {
            p_location_id: locationId,
            p_is_pro: isPro,
            p_featured_hours: featuredHours,
        });
        return !error && Boolean(data);
    } catch {
        return false;
    }
};

export const adminCloseReport = async (reportId: string): Promise<boolean> => {
    try {
        const { data, error } = await supabase.rpc('admin_close_report', {
            p_report_id: reportId,
        });
        return !error && Boolean(data);
    } catch {
        return false;
    }
};

// --- PRICE & QUEUE FORMATTING HELPERS ---

export const PRICE_RANGE_LABELS: Record<number, string> = {
    1: 'R$ 30–60',
    2: 'R$ 60–120',
    3: 'R$ 120+',
};

export const QUEUE_LABELS: Record<number, string> = {
    1: 'Sem fila',
    2: 'Fila média',
    3: 'Fila grande',
};

export const ENTRY_LABELS: Record<number, string> = {
    1: 'Entrada Grátis',
    2: 'Até R$ 30',
    3: 'R$ 30–60',
    4: 'R$ 60+',
};

export const MUSIC_STYLES = [
    'Pagode',
    'Sertanejo',
    'Eletrônica',
    'Rock',
    'Funk',
    'MPB',
    'Samba',
    'Pop / Hits',
] as const;

export const OCCASIONS = [
    { id: 'date', label: '💘 Date' },
    { id: 'happy_hour', label: '🍻 Happy Hour' },
    { id: 'aniversario', label: '🎂 Galera / Niver' },
    { id: 'paquera', label: '🔥 Paquera' },
] as const;
