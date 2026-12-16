import { supabase, SUPABASE_AVATARS_BUCKET } from './supabaseClient';
import { showAlert } from './dialogService';
import { submitReviewV2 } from './v2Service';
import { Location, LocationType, Review, User, FriendUser, FriendshipStatus, Badge, Invite, LocationEvent, GalleryItem, Report, Route, MapBounds, ActivityFeedItem } from '../types';
import { DEFAULT_LOCATION_IMAGES } from '../constants';

export { supabase };

// --- HELPERS ---

const safeJsonParse = <T>(val: unknown, fallback: T): T => {
    if (val === null || val === undefined) return fallback;
    if (typeof val === 'object') return val as T;
    if (typeof val === 'string') {
        try {
            return JSON.parse(val) as T;
        } catch {
            return fallback;
        }
    }
    return fallback;
};

const PUBLIC_PROFILE_COLUMNS = 'id, name, nickname, avatar, points, xp, level, gender, badges';
const PRIVATE_PROFILE_COLUMNS = `${PUBLIC_PROFILE_COLUMNS}, user_id, favorites, age, created_at, updated_at, is_admin, weekend_streak, preferences`;

const escapeLikeFilter = (value: string) =>
    value.trim().replace(/[,().*\\]/g, '').replace(/[%_]/g, '').trim();

const mapProfileRowToUser = (row: any): User => ({
    id: row.id,
    name: row.name || 'Usuário',
    nickname: row.nickname || '',
    email: row.email || undefined,
    avatar: row.avatar || '😎',
    points: Number(row.points) || 0,
    xp: Number(row.xp) || 0,
    level: Number(row.level) || 1,
    gender: row.gender || 'Outro',
    badges: safeJsonParse<Badge[]>(row.badges, []),
    favorites: safeJsonParse<string[]>(row.favorites, []),
    isAdmin: Boolean(row.is_admin),
    weekendStreak: Number(row.weekend_streak) || 0,
    preferences: Array.isArray(row.preferences) ? row.preferences : undefined,
});

const determineOpenStatus = (type: LocationType): { isOpen: boolean; hours: string } => {
    const hour = new Date().getHours();
    let isOpen = false;
    let hours = '';

    switch (type) {
        case LocationType.BALADA:
            isOpen = hour >= 22 || hour < 6;
            hours = '22:00 - 06:00';
            break;
        case LocationType.PUB:
        case LocationType.BAR:
            isOpen = hour >= 17 || hour < 2;
            hours = '17:00 - 02:00';
            break;
        case LocationType.RESTAURANTE:
            isOpen = (hour >= 11 && hour < 15) || (hour >= 18 && hour < 23);
            hours = '11:00-15:00 • 18:00-23:00';
            break;
        default:
            isOpen = hour >= 9 && hour < 20;
            hours = '09:00 - 20:00';
    }
    return { isOpen, hours };
};

const mapLocationRow = (doc: any, userLat?: number, userLng?: number): Location => {
    const type = (doc.type as LocationType) || LocationType.BAR;
    const { isOpen: defaultOpen, hours } = determineOpenStatus(type);
    const parsedStats = safeJsonParse<any>(doc.stats, {});
    const lat = doc.latitude ?? doc.lat ?? 0;
    const lng = doc.longitude ?? doc.lng ?? 0;

    return {
        id: doc.id,
        name: doc.name,
        address: doc.address || 'Endereço não informado',
        type,
        latitude: lat,
        longitude: lng,
        imageUrl: doc.image_url || DEFAULT_LOCATION_IMAGES[type] || DEFAULT_LOCATION_IMAGES[LocationType.OUTRO],
        verified: Boolean(doc.verified),
        votesForVerification: doc.votes_for_verification ?? 0,
        isOfficial: Boolean(doc.is_official),
        isPro: Boolean(doc.is_pro),
        featuredUntil: doc.featured_until ? new Date(doc.featured_until) : undefined,
        ownerId: doc.owner_id || undefined,
        officialDescription: doc.official_description || undefined,
        instagram: doc.instagram || undefined,
        whatsapp: doc.whatsapp || undefined,
        ticketUrl: doc.ticket_url || undefined,
        avgDrinkPrice: doc.avg_drink_price || undefined,
        occasions: Array.isArray(doc.occasions) ? doc.occasions : undefined,
        musicStyles: Array.isArray(doc.music_styles) ? doc.music_styles : undefined,
        neighborhood: doc.neighborhood || undefined,
        isOpen: typeof doc.is_open === 'boolean' ? doc.is_open : defaultOpen,
        openingHours: hours,
        openingHoursJson: doc.opening_hours_json || undefined,
        king: parsedStats.king || undefined,
        distance:
            userLat !== undefined && userLng !== undefined
                ? calculateDistance(userLat, userLng, lat, lng)
                : undefined,
        stats: {
            avgPrice: parsedStats.avgPrice || 0,
            avgCrowd: parsedStats.avgCrowd || 0,
            avgGender: parsedStats.avgGender || 0,
            avgVibe: parsedStats.avgVibe || 0,
            avgQueue: parsedStats.avgQueue || 0,
            avgEntry: parsedStats.avgEntry || 0,
            topMusic: parsedStats.topMusic || undefined,
            reviewCount: parsedStats.reviewCount || 0,
            lastUpdated: parsedStats.lastUpdated ? new Date(parsedStats.lastUpdated) : new Date(),
        },
        reviews: [],
    };
};

// --- STORAGE ---

export const uploadFile = async (file: File): Promise<string> => {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error('Faça login para enviar imagens.');
    if (file.size > 10 * 1024 * 1024) throw new Error('A imagem deve ter no máximo 10 MB.');
    if (!['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type)) {
        throw new Error('Formato de imagem não suportado.');
    }
    const ext = file.name?.split('.').pop()?.toLowerCase() || 'jpg';
    const safeExt = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext) ? ext : 'jpg';
    const filePath = `${user.id}/uploads/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${safeExt}`;

    const { error } = await supabase.storage
        .from(SUPABASE_AVATARS_BUCKET)
        .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
            contentType: file.type || 'image/jpeg',
        });

    if (error) {
        console.error('[Supabase Storage] Upload failed:', error.message);
        throw error;
    }

    const { data } = supabase.storage.from(SUPABASE_AVATARS_BUCKET).getPublicUrl(filePath);
    return data.publicUrl;
};

export const uploadAvatar = async (userId: string, webPath: string): Promise<string | null> => {
    try {
        const response = await fetch(webPath);
        if (!response.ok) throw new Error(`Falha ao ler imagem local: ${response.status}`);

        const blob = await response.blob();
        const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
        const filePath = `${userId}/avatar_${Date.now()}.${ext}`;

        const { error } = await supabase.storage
            .from(SUPABASE_AVATARS_BUCKET)
            .upload(filePath, blob, {
                cacheControl: '3600',
                upsert: true,
                contentType: blob.type || 'image/jpeg',
            });

        if (error) {
            console.error('[Supabase Storage] uploadAvatar failed:', error.message);
            return null;
        }

        const { data } = supabase.storage.from(SUPABASE_AVATARS_BUCKET).getPublicUrl(filePath);
        return data.publicUrl;
    } catch (e: any) {
        console.error('[Supabase Storage] Exception in uploadAvatar:', e?.message || e);
        return null;
    }
};

// --- ROUTES & GEOCODING ---

export const getNearbyRoutes = async (): Promise<Route[]> => [];

export const geocodeAddress = async (
    address: string,
    bias?: { lat: number; lng: number }
): Promise<{ lat: number; lng: number } | null> => {
    try {
        let url = `https://photon.komoot.io/api/?q=${encodeURIComponent(address)}&limit=1`;
        if (bias) {
            url += `&lat=${bias.lat}&lon=${bias.lng}`;
        }
        const res = await fetch(url);
        if (res.ok) {
            const data = await res.json();
            if (data.features && data.features.length > 0) {
                const coords = data.features[0].geometry.coordinates;
                return { lat: coords[1], lng: coords[0] };
            }
        }
    } catch (e) {
        console.warn('Photon geocode failed:', e);
    }

    try {
        const res = await fetch(
            `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}&limit=1`
        );
        if (res.ok) {
            const data = await res.json();
            if (data && data.length > 0) {
                return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
            }
        }
    } catch (e) {
        console.warn('Nominatim geocode failed:', e);
    }

    return null;
};

// --- HAPTICS & LOCAL NOTIFICATIONS ---

export const triggerHaptic = (pattern: number | number[] = 10) => {
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try {
            navigator.vibrate(pattern);
        } catch {
            // ignore
        }
    }
};

export const requestNotificationPermission = async () => {
    if (!('Notification' in window)) return false;
    if (Notification.permission === 'granted') return true;
    if (Notification.permission !== 'denied') {
        const permission = await Notification.requestPermission();
        return permission === 'granted';
    }
    return false;
};

export const sendLocalNotification = async (title: string, body: string, url: string = '/') => {
    if (!('Notification' in window)) return;
    if (Notification.permission === 'granted') {
        try {
            if ('serviceWorker' in navigator) {
                const registration = await navigator.serviceWorker.getRegistration();
                if (registration && registration.active) {
                    return await registration.showNotification(title, {
                        body,
                        icon: '/icon-192.png',
                        badge: '/icon-192.png',
                        vibrate: [200, 100, 200],
                        tag: 'dirole-notification',
                        renotify: true,
                        data: { url },
                    } as any);
                }
            }
            const notification = new Notification(title, {
                body,
                icon: '/icon-192.png',
                tag: 'dirole-notification',
                data: { url },
            } as any);
            notification.onclick = () => {
                window.focus();
                notification.close();
            };
        } catch (e) {
            console.warn('Erro ao enviar notificação:', e);
        }
    }
};

// --- BLOCKED USERS ---

export const blockUser = async (blockerId: string, blockedId: string): Promise<boolean> => {
    if (blockerId.startsWith('guest_')) return false;
    try {
        const { error } = await supabase.from('blocked_users').upsert(
            { blocker_id: blockerId, blocked_id: blockedId },
            { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true }
        );
        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] blockUser failed:', e?.message || e);
        return false;
    }
};

export const getBlockedUsers = async (userId: string): Promise<string[]> => {
    if (!userId || userId.startsWith('guest_')) return [];
    try {
        const { data, error } = await supabase
            .from('blocked_users')
            .select('blocked_id')
            .eq('blocker_id', userId);
        if (error) throw error;
        return (data || []).map((row) => row.blocked_id);
    } catch (e: any) {
        console.warn('[Supabase] getBlockedUsers failed:', e?.message || e);
        return [];
    }
};

// --- USER PROFILE ---

export const isNicknameAvailable = async (nickname: string, excludeUserId?: string): Promise<boolean> => {
    const clean = nickname.trim();
    if (!clean) return false;
    const escaped = clean.replace(/[\\%_]/g, '\\$&');
    try {
        let query = supabase
            .from('profiles')
            .select('id')
            .ilike('nickname', escaped)
            .limit(1);

        if (excludeUserId) {
            query = query.neq('id', excludeUserId);
        }

        const { data, error } = await query;
        if (error) throw error;
        return !data || data.length === 0;
    } catch (e: any) {
        console.warn('[Supabase] isNicknameAvailable check failed:', e?.message || e);
        return false;
    }
};

export const syncUserProfile = async (authId: string, meta: any): Promise<User | null> => {
    try {
        const { data: existing, error: fetchError } = await supabase
            .from('profiles')
            .select(PRIVATE_PROFILE_COLUMNS)
            .eq('id', authId)
            .maybeSingle();

        if (fetchError) throw fetchError;

        if (existing) {
            const updates: Record<string, any> = {};
            if (meta?.nickname && meta.nickname !== existing.nickname) updates.nickname = meta.nickname;
            if (meta?.avatar && (!existing.avatar || existing.avatar === '😎')) updates.avatar = meta.avatar;
            if (meta?.gender && meta.gender !== existing.gender) updates.gender = meta.gender;
            if (meta?.age && !existing.age) updates.age = String(meta.age);

            let finalRow = existing;
            if (Object.keys(updates).length > 0) {
                updates.updated_at = new Date().toISOString();
                const { data: updated, error: updateError } = await supabase
                    .from('profiles')
                    .update(updates)
                    .eq('id', authId)
                    .select(PRIVATE_PROFILE_COLUMNS)
                    .single();
                if (updateError) {
                    console.warn('[Supabase] syncUserProfile update failed:', updateError.message);
                } else if (updated) {
                    finalRow = updated;
                }
            }

            const user = { ...mapProfileRowToUser(finalRow), email: meta?.email || undefined };
            localStorage.setItem('dirole_user_profile', JSON.stringify(user));
            return user;
        }

        // Create profile if it doesn't exist yet
        const newProfile = {
            id: authId,
            name: meta?.name || meta?.email?.split('@')[0] || 'Usuário',
            nickname: meta?.nickname || null,
            avatar: meta?.avatar || '😎',
            gender: meta?.gender || 'Outro',
            ...(meta?.age ? { age: String(meta.age) } : {}),
        };

        const { data: created, error: createError } = await supabase
            .from('profiles')
            .insert(newProfile)
            .select(PRIVATE_PROFILE_COLUMNS)
            .single();

        if (createError) throw createError;

        const user = { ...mapProfileRowToUser(created), email: meta?.email || undefined };
        localStorage.setItem('dirole_user_profile', JSON.stringify(user));
        return user;
    } catch (e: any) {
        console.error('[Supabase] syncUserProfile failed:', e?.message || e);
        const cached = getUserProfile();
        return cached && cached.id === authId ? cached : null;
    }
};

export const updateUserProfile = async (
    userId: string,
    data: Partial<User>
): Promise<{ success: boolean; error?: string }> => {
    try {
        if (data.nickname) {
            const available = await isNicknameAvailable(data.nickname, userId);
            if (!available) {
                return { success: false, error: 'Este apelido já está em uso.' };
            }
        }

        const payload: Record<string, any> = { updated_at: new Date().toISOString() };
        if (data.name !== undefined) payload.name = data.name;
        if (data.nickname !== undefined) payload.nickname = data.nickname;
        if (data.avatar !== undefined) payload.avatar = data.avatar;
        if (data.gender !== undefined) payload.gender = data.gender;
        if (data.favorites !== undefined) payload.favorites = data.favorites;

        const { data: updated, error } = await supabase
            .from('profiles')
            .update(payload)
            .eq('id', userId)
            .select(PRIVATE_PROFILE_COLUMNS)
            .single();

        if (error) throw error;

        if (updated) {
            const user = { ...mapProfileRowToUser(updated), email: getUserProfile()?.email };
            localStorage.setItem('dirole_user_profile', JSON.stringify(user));
        }
        return { success: true };
    } catch (e: any) {
        console.error('[Supabase] updateUserProfile failed:', e?.message || e);
        return { success: false, error: e?.message || 'Erro ao atualizar perfil.' };
    }
};

export const getUserProfile = (): User | null => {
    try {
        const stored = localStorage.getItem('dirole_user_profile');
        if (!stored) return null;
        return JSON.parse(stored) as User;
    } catch {
        localStorage.removeItem('dirole_user_profile');
        return null;
    }
};

export const getUserById = async (userId: string): Promise<User | null> => {
    if (!userId || userId.startsWith('guest_')) return null;
    try {
        const { data, error } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .eq('id', userId)
            .maybeSingle();

        if (error || !data) return null;
        return mapProfileRowToUser(data);
    } catch (e: any) {
        console.error('[Supabase] getUserById failed:', e?.message || e);
        return null;
    }
};

export const saveUserProfileLocal = (name: string, avatar: string): User => {
    const guestUser: User = {
        id: `guest_${Date.now()}`,
        name,
        nickname: name,
        avatar,
        points: 0,
        xp: 0,
        level: 1,
        badges: [],
        favorites: [],
    };
    localStorage.setItem('dirole_user_profile', JSON.stringify(guestUser));
    return guestUser;
};

export const toggleFavorite = async (locationId: string): Promise<User | null> => {
    const current = getUserProfile();
    if (!current) return null;

    const exists = current.favorites.includes(locationId);
    const updatedFavorites = exists
        ? current.favorites.filter((id) => id !== locationId)
        : [...current.favorites, locationId];

    const updatedUser: User = { ...current, favorites: updatedFavorites };
    localStorage.setItem('dirole_user_profile', JSON.stringify(updatedUser));

    if (!current.id.startsWith('guest_')) {
        try {
            const { error } = await supabase
                .from('profiles')
                .update({ favorites: updatedFavorites, updated_at: new Date().toISOString() })
            .eq('id', current.id);
            if (error) {
                console.warn('[Supabase] toggleFavorite sync failed:', error.message);
                localStorage.setItem('dirole_user_profile', JSON.stringify(current));
                return current;
            }
        } catch (e) {
            console.warn('[Supabase] toggleFavorite sync failed:', e);
            localStorage.setItem('dirole_user_profile', JSON.stringify(current));
            return current;
        }
    }

    return updatedUser;
};

// --- SOCIAL / FRIENDS ---

export const getSuggestedUsers = (): FriendUser[] => [];

export const searchUsers = async (query: string, currentUserId: string): Promise<FriendUser[]> => {
    const clean = escapeLikeFilter(query);
    if (!clean) return [];

    try {
        const { data: profiles, error } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .or(`name.ilike.%${clean}%,nickname.ilike.%${clean}%`)
            .neq('id', currentUserId)
            .limit(30);

        if (error || !profiles) return [];

        const { data: friendships } = await supabase
            .from('friendships')
            .select('*')
            .or(`requester_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`);

        const relList = friendships || [];

        return profiles.map((p) => {
            const pUserId = p.id;
            const rel = relList.find(
                (f) =>
                    (f.requester_id === currentUserId && f.receiver_id === pUserId) ||
                    (f.receiver_id === currentUserId && f.requester_id === pUserId)
            );

            let friendshipStatus: FriendshipStatus = FriendshipStatus.NONE;
            if (rel) {
                if (rel.status === 'accepted') {
                    friendshipStatus = FriendshipStatus.ACCEPTED;
                } else if (rel.status === 'pending') {
                    friendshipStatus =
                        rel.requester_id === currentUserId
                            ? FriendshipStatus.PENDING_SENT
                            : FriendshipStatus.PENDING_RECEIVED;
                }
            }

            return {
                ...mapProfileRowToUser(p),
                friendshipStatus,
                friendshipId: rel?.id,
            };
        });
    } catch (e: any) {
        console.error('[Supabase] searchUsers failed:', e?.message || e);
        return [];
    }
};

export const getFriends = async (currentUserId: string): Promise<FriendUser[]> => {
    if (!currentUserId || currentUserId.startsWith('guest_')) return [];

    try {
        const { data: friendships, error } = await supabase
            .from('friendships')
            .select('*')
            .eq('status', 'accepted')
            .or(`requester_id.eq.${currentUserId},receiver_id.eq.${currentUserId}`);

        if (error || !friendships || friendships.length === 0) return [];

        const friendIdToRel = new Map<string, string>();
        friendships.forEach((f) => {
            const otherId = f.requester_id === currentUserId ? f.receiver_id : f.requester_id;
            friendIdToRel.set(otherId, f.id);
        });

        const friendIds = Array.from(friendIdToRel.keys());
        const { data: profiles, error: profErr } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .in('id', friendIds);

        if (profErr || !profiles) return [];

        return profiles.map((p) => ({
            ...mapProfileRowToUser(p),
            friendshipStatus: FriendshipStatus.ACCEPTED,
            friendshipId: friendIdToRel.get(p.id),
        }));
    } catch (e: any) {
        console.error('[Supabase] getFriends failed:', e?.message || e);
        return [];
    }
};

export const sendFriendRequest = async (
    currentUserId: string,
    targetUserId: string
): Promise<{ success: boolean; error?: string }> => {
    if (currentUserId.startsWith('guest_')) {
        return { success: false, error: 'Visitantes não podem adicionar amigos.' };
    }
    if (currentUserId === targetUserId) {
        return { success: false, error: 'Você não pode adicionar a si mesmo.' };
    }

    try {
        const { data: existing } = await supabase
            .from('friendships')
            .select('*')
            .or(
                `and(requester_id.eq.${currentUserId},receiver_id.eq.${targetUserId}),and(requester_id.eq.${targetUserId},receiver_id.eq.${currentUserId})`
            )
            .limit(1);

        if (existing && existing.length > 0) {
            const rel = existing[0];
            if (rel.status === 'accepted') return { success: false, error: 'Vocês já são amigos!' };
            if (rel.status === 'pending') {
                return rel.requester_id === currentUserId
                    ? { success: false, error: 'Você já enviou um convite.' }
                    : { success: false, error: 'Você já tem um convite pendente desta pessoa.' };
            }
        }

        const { error } = await supabase.from('friendships').insert({
            requester_id: currentUserId,
            receiver_id: targetUserId,
        });

        if (error) throw error;
        return { success: true };
    } catch (e: any) {
        console.error('[Supabase] sendFriendRequest failed:', e?.message || e);
        return { success: false, error: e?.message || 'Erro ao enviar pedido de amizade.' };
    }
};

export const respondToFriendRequest = async (friendshipId: string, accept: boolean): Promise<boolean> => {
    try {
        if (accept) {
            const { error } = await supabase
                .from('friendships')
                .update({ status: 'accepted', updated_at: new Date().toISOString() })
                .eq('id', friendshipId);
            if (error) throw error;
        } else {
            const { error } = await supabase.from('friendships').delete().eq('id', friendshipId);
            if (error) throw error;
        }
        return true;
    } catch (e: any) {
        console.error('[Supabase] respondToFriendRequest failed:', e?.message || e);
        return false;
    }
};

// --- INVITES ---

export const sendInvites = async (
    fromUser: User,
    friendIds: string[],
    locationId: string,
    locationName: string,
    message?: string
): Promise<boolean> => {
    if (fromUser.id.startsWith('guest_') || friendIds.length === 0) return false;

    try {
        const rows = friendIds.map((friendId) => ({
            from_user_id: fromUser.id,
            to_user_id: friendId,
            location_id: locationId,
            location_name: locationName,
            message: message || 'Bora pro rolê!',
        }));

        const { error } = await supabase.from('invites').insert(rows);
        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] sendInvites failed:', e?.message || e);
        return false;
    }
};

export const getPendingInvites = async (userId: string): Promise<Invite[]> => {
    if (!userId || userId.startsWith('guest_')) return [];
    try {
        const { data, error } = await supabase
            .from('invites')
            .select('*')
            .eq('to_user_id', userId)
            .eq('status', 'pending')
            .order('created_at', { ascending: false })
            .limit(50);

        if (error || !data || data.length === 0) return [];

        const senderIds = Array.from(new Set(data.map((i) => i.from_user_id).filter(Boolean)));
        const { data: senders } = senderIds.length > 0
            ? await supabase
                .from('profiles')
                .select('id, name, avatar')
                .in('id', senderIds)
            : { data: [] };

        const senderMap = new Map((senders || []).map((s) => [s.id, s]));

        return data.map((row) => {
            const sender = senderMap.get(row.from_user_id);
            return {
                id: row.id,
                fromUserId: row.from_user_id,
                fromUserName: sender?.name || 'Amigo',
                fromUserAvatar: sender?.avatar || '😎',
                toUserId: row.to_user_id,
                locationId: row.location_id,
                locationName: row.location_name,
                message: row.message,
                status: row.status,
                createdAt: new Date(row.created_at),
            };
        });
    } catch (e: any) {
        console.error('[Supabase] getPendingInvites failed:', e?.message || e);
        return [];
    }
};

export const updateInviteStatus = async (inviteId: string, status: 'accepted' | 'declined'): Promise<boolean> => {
    try {
        const { error } = await supabase.from('invites').update({ status }).eq('id', inviteId);
        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] updateInviteStatus failed:', e?.message || e);
        return false;
    }
};

export const getPendingFriendRequests = async (userId: string): Promise<FriendUser[]> => {
    if (!userId || userId.startsWith('guest_')) return [];
    try {
        const { data: requests, error } = await supabase
            .from('friendships')
            .select('*')
            .eq('receiver_id', userId)
            .eq('status', 'pending')
            .limit(50);

        if (error || !requests || requests.length === 0) return [];

        const requesterIds = requests.map((r) => r.requester_id);
        const { data: profiles } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .in('id', requesterIds);

        const reqMap = new Map(requests.map((r) => [r.requester_id, r.id]));

        return (profiles || []).map((p) => ({
            ...mapProfileRowToUser(p),
            friendshipStatus: FriendshipStatus.PENDING_RECEIVED,
            friendshipId: reqMap.get(p.id),
        }));
    } catch (e: any) {
        console.error('[Supabase] getPendingFriendRequests failed:', e?.message || e);
        return [];
    }
};

// --- DISTANCE & EXTERNAL DISCOVERY (OSM / PHOTON) ---

export const calculateDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
    const R = 6371e3;
    const φ1 = (lat1 * Math.PI) / 180;
    const φ2 = (lat2 * Math.PI) / 180;
    const Δφ = ((lat2 - lat1) * Math.PI) / 180;
    const Δλ = ((lon2 - lon1) * Math.PI) / 180;

    const a =
        Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
        Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
};

const mapExternalToLocation = (item: any, source: 'osm' | 'photon'): Location => {
    let lat = 0;
    let lon = 0;
    let name = '';
    let address = '';
    let type = LocationType.BAR;

    if (source === 'osm') {
        lat = item.lat || item.center?.lat;
        lon = item.lon || item.center?.lon;
        name = item.tags?.name || 'Local Sem Nome';

        const street = item.tags?.['addr:street'] || item.tags?.street || '';
        const number = item.tags?.['addr:housenumber'] || '';
        const city = item.tags?.['addr:city'] || item.tags?.city || '';
        const district = item.tags?.['addr:suburb'] || '';

        if (street) {
            address = `${street}${number ? ', ' + number : ''}`;
            if (district) address += ` - ${district}`;
        } else if (district) {
            address = `${district}${city ? ', ' + city : ''}`;
        } else if (city) {
            address = `${city}`;
        } else {
            address = 'Endereço no mapa';
        }

        const rawType = item.tags?.amenity || item.tags?.leisure || item.tags?.shop || item.tags?.cuisine;
        const nameLower = name.toLowerCase();

        if (['nightclub', 'dance', 'stripclub', 'casino'].includes(rawType)) {
            type = LocationType.BALADA;
        } else if (['pub', 'biergarten'].includes(rawType)) {
            type = LocationType.PUB;
        } else if (rawType === 'restaurant' || rawType === 'food_court') {
            type = LocationType.RESTAURANTE;
        } else if (['bar', 'lounge', 'taproom', 'beverages', 'alcohol', 'tobacco'].includes(rawType)) {
            type = LocationType.BAR;
        } else if (nameLower.includes('club') || nameLower.includes('boate')) {
            type = LocationType.BALADA;
        } else if (nameLower.includes('pub')) {
            type = LocationType.PUB;
        } else if (
            nameLower.includes('bistrô') ||
            nameLower.includes('restaurante') ||
            nameLower.includes('grill') ||
            nameLower.includes('pizzaria')
        ) {
            type = LocationType.RESTAURANTE;
        }
    } else {
        lat = item.geometry?.coordinates?.[1];
        lon = item.geometry?.coordinates?.[0];
        name = item.properties?.name || 'Local';
        const p = item.properties || {};
        const street = p.street || p.road || '';
        const number = p.housenumber || '';
        const district = p.district || p.suburb || '';
        const city = p.city || p.town || '';
        if (street) {
            address = `${street}${number ? ', ' + number : ''}`;
            if (district) address += ` - ${district}`;
            else if (city) address += ` - ${city}`;
        } else if (district) {
            address = `${district}${city ? ', ' + city : ''}`;
        } else {
            address = `${city || 'Brasil'}`;
        }
        const osmValue = p.osm_value;
        if (osmValue === 'nightclub' || osmValue === 'dance') type = LocationType.BALADA;
        else if (osmValue === 'pub') type = LocationType.PUB;
        else if (osmValue === 'restaurant') type = LocationType.RESTAURANTE;
    }

    const { isOpen, hours } = determineOpenStatus(type);

    return {
        id: `temp_${source}_${Date.now()}_${Math.floor(Math.random() * 10000)}`,
        name,
        address,
        type,
        latitude: lat,
        longitude: lon,
        verified: true,
        votesForVerification: 10,
        imageUrl: DEFAULT_LOCATION_IMAGES[type] || DEFAULT_LOCATION_IMAGES[LocationType.OUTRO],
        stats: { avgPrice: 0, avgCrowd: 0, avgGender: 0, avgVibe: 0, reviewCount: 0, lastUpdated: new Date() },
        isOpen,
        openingHours: hours,
        reviews: [],
    };
};

const NEARBY_CACHE_KEY = 'dirole_nearby_cache_v1';
const EXT_CACHE_KEY = 'dirole_ext_cache_v1';
const NEARBY_CACHE_TTL_MS = 15 * 60 * 1000; // 15 min
const EXT_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const memoryExtCache = new Map<string, { ts: number; items: Location[] }>();

const getGridCellKey = (lat: number, lng: number) => `${Math.round(lat * 25)}_${Math.round(lng * 25)}`;

const hydrateCachedLocation = (loc: Location, userLat: number, userLng: number): Location => ({
    ...loc,
    distance: calculateDistance(userLat, userLng, loc.latitude, loc.longitude),
    stats: {
        ...loc.stats,
        lastUpdated: loc.stats?.lastUpdated ? new Date(loc.stats.lastUpdated) : new Date(),
    },
});

export const getCachedNearbyRoles = (lat: number, lng: number): Location[] | null => {
    try {
        const raw = localStorage.getItem(NEARBY_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { key: string; ts: number; items: Location[] };
        if (!parsed || parsed.key !== getGridCellKey(lat, lng)) return null;
        if (Date.now() - parsed.ts > NEARBY_CACHE_TTL_MS) return null;
        if (!Array.isArray(parsed.items) || parsed.items.length === 0) return null;
        return parsed.items
            .map((loc) => hydrateCachedLocation(loc, lat, lng))
            .sort((a, b) => (a.distance || 0) - (b.distance || 0));
    } catch {
        return null;
    }
};

const saveCachedNearbyRoles = (lat: number, lng: number, items: Location[]) => {
    try {
        if (items.length === 0) return;
        const compact = items.slice(0, 120).map((loc) => ({ ...loc, reviews: [] }));
        localStorage.setItem(
            NEARBY_CACHE_KEY,
            JSON.stringify({ key: getGridCellKey(lat, lng), ts: Date.now(), items: compact })
        );
    } catch {
        // Ignore quota errors
    }
};

const getCachedExternalRoles = (lat: number, lng: number): Location[] | null => {
    const key = getGridCellKey(lat, lng);
    const mem = memoryExtCache.get(key);
    if (mem && Date.now() - mem.ts < EXT_CACHE_TTL_MS) {
        return mem.items;
    }
    try {
        const raw = localStorage.getItem(EXT_CACHE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as { key: string; ts: number; items: Location[] };
        if (parsed && parsed.key === key && Date.now() - parsed.ts < EXT_CACHE_TTL_MS && Array.isArray(parsed.items)) {
            memoryExtCache.set(key, { ts: parsed.ts, items: parsed.items });
            return parsed.items;
        }
    } catch {
        // Ignore parse errors
    }
    return null;
};

const saveCachedExternalRoles = (lat: number, lng: number, items: Location[]) => {
    const key = getGridCellKey(lat, lng);
    const entry = { ts: Date.now(), items };
    memoryExtCache.set(key, entry);
    try {
        localStorage.setItem(EXT_CACHE_KEY, JSON.stringify({ key, ...entry }));
    } catch {
        // Ignore quota errors
    }
};

const fetchFromOSM = async (lat: number, lng: number, radius: number = 8000): Promise<Location[]> => {
    const query = `
    [out:json][timeout:5];
    (
      node["amenity"~"bar|pub|nightclub|biergarten|lounge|taproom|restaurant"](around:${radius},${lat},${lng});
      way["amenity"~"bar|pub|nightclub|biergarten|lounge|taproom|restaurant"](around:${radius},${lat},${lng});
    );
    out center 35;
  `;

    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), 5000);
    try {
        const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
        const response = await fetch(url, { signal: controller.signal });

        if (!response.ok) return [];
        const text = await response.text();
        if (text.trim().startsWith('<')) return [];
        const data = JSON.parse(text);
        if (!data.elements) return [];

        return data.elements
            .map((el: any) => mapExternalToLocation(el, 'osm'))
            .filter((l: Location) => l.name && l.name !== 'Local Sem Nome' && Number.isFinite(l.latitude) && Number.isFinite(l.longitude));
    } catch {
        return [];
    } finally {
        clearTimeout(id);
    }
};

const fetchFromPhoton = async (lat: number, lng: number): Promise<Location[]> => {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), 5000);
    try {
        const [res1, res2] = await Promise.all([
            fetch(`https://photon.komoot.io/api/?q=bar&lat=${lat}&lon=${lng}&limit=10&lang=pt`, { signal: controller.signal }),
            fetch(`https://photon.komoot.io/api/?q=restaurante&lat=${lat}&lon=${lng}&limit=10&lang=pt`, { signal: controller.signal }),
        ]);
        const data1 = res1.ok ? await res1.json() : { features: [] };
        const data2 = res2.ok ? await res2.json() : { features: [] };
        return [...(data1.features || []), ...(data2.features || [])]
            .map((f: any) => mapExternalToLocation(f, 'photon'))
            .filter((l: Location) => Number.isFinite(l.latitude) && Number.isFinite(l.longitude));
    } catch {
        return [];
    } finally {
        clearTimeout(id);
    }
};

// --- LOCATIONS ---

export const searchLocations = async (query: string, userLat: number, userLng: number): Promise<Location[]> => {
    const clean = escapeLikeFilter(query);
    if (!clean) return [];

    try {
        const { data, error } = await supabase
            .from('locations')
            .select('*')
            .or(`name.ilike.%${clean}%,address.ilike.%${clean}%`)
            .limit(40);

        if (error || !data) return [];

        return data
            .map((doc) => mapLocationRow(doc, userLat, userLng))
            .sort((a, b) => (a.distance || 0) - (b.distance || 0));
    } catch (e: any) {
        console.error('[Supabase] searchLocations failed:', e?.message || e);
        return [];
    }
};

export const getLocationsByUser = async (userId: string): Promise<Location[]> => {
    if (!userId || userId.startsWith('guest_')) return [];
    try {
        const { data, error } = await supabase
            .from('locations')
            .select('*')
            .eq('owner_id', userId)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error || !data) return [];
        return data.map((doc) => mapLocationRow(doc));
    } catch (e: any) {
        console.error('[Supabase] getLocationsByUser failed:', e?.message || e);
        return [];
    }
};

export const getNearbyRoles = async (
    lat: number,
    lng: number,
    bounds?: MapBounds,
    radiusKm: number = 10,
    options?: { onPartial?: (locations: Location[]) => void }
): Promise<Location[]> => {
    try {
        const latDelta = Math.max(0.12, (radiusKm + 1) / 111);
        const lngDelta = Math.max(0.12, (radiusKm + 1) / (111 * Math.max(0.2, Math.cos((lat * Math.PI) / 180))));
        const minLat = bounds ? Math.min(bounds.south, lat - latDelta) : lat - latDelta;
        const maxLat = bounds ? Math.max(bounds.north, lat + latDelta) : lat + latDelta;
        const minLng = bounds ? Math.min(bounds.west, lng - lngDelta) : lng - lngDelta;
        const maxLng = bounds ? Math.max(bounds.east, lng + lngDelta) : lng + lngDelta;

        const { data, error } = await supabase
            .from('locations')
            .select('*')
            .gte('latitude', minLat)
            .lte('latitude', maxLat)
            .gte('longitude', minLng)
            .lte('longitude', maxLng)
            .order('created_at', { ascending: false })
            .limit(200);

        const dbLocations = (!error && data ? data.map((doc) => mapLocationRow(doc, lat, lng)) : [])
            .sort((a, b) => (a.distance || 0) - (b.distance || 0));

        if (dbLocations.length >= 10) {
            saveCachedNearbyRoles(lat, lng, dbLocations);
            return dbLocations;
        }

        // Emit DB results immediately so the UI renders fast without waiting on OSM/Photon
        if (dbLocations.length > 0) {
            options?.onPartial?.(dbLocations);
        }

        // Check cached external venues first; otherwise fetch OSM + Photon in parallel (5s cap instead of 22s sequential)
        let external = getCachedExternalRoles(lat, lng);
        if (!external) {
            const [osmRes, photonRes] = await Promise.allSettled([
                fetchFromOSM(lat, lng),
                fetchFromPhoton(lat, lng),
            ]);
            const osmItems = osmRes.status === 'fulfilled' ? osmRes.value : [];
            const photonItems = photonRes.status === 'fulfilled' ? photonRes.value : [];
            external = osmItems.length > 0 ? osmItems : photonItems;
            if (external.length > 0) {
                saveCachedExternalRoles(lat, lng, external);
            }
        }

        const merged = [...dbLocations];
        external.forEach((ext) => {
            const isDup = merged.some(
                (m) =>
                    m.name.toLowerCase() === ext.name.toLowerCase() ||
                    calculateDistance(m.latitude, m.longitude, ext.latitude, ext.longitude) < 35
            );
            if (!isDup) {
                merged.push({
                    ...ext,
                    distance: calculateDistance(lat, lng, ext.latitude, ext.longitude),
                });
            }
        });

        const sorted = merged.sort((a, b) => (a.distance || 0) - (b.distance || 0));
        saveCachedNearbyRoles(lat, lng, sorted);
        return sorted;
    } catch (e: any) {
        console.error('[Supabase] getNearbyRoles failed:', e?.message || e);
        throw e;
    }
};

export const createLocation = async (
    data: Omit<
        Location,
        'id' | 'stats' | 'distance' | 'reviews' | 'verified' | 'votesForVerification' | 'isOpen' | 'openingHours'
    > & { cnpj?: string }
): Promise<Location> => {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) throw new Error('Faça login para cadastrar um local.');

    const payload: Record<string, any> = {
        name: data.name,
        address: data.address,
        type: data.type,
        latitude: data.latitude,
        longitude: data.longitude,
        image_url: data.imageUrl || DEFAULT_LOCATION_IMAGES[data.type] || DEFAULT_LOCATION_IMAGES[LocationType.OUTRO],
        submitted_by: user.id,
    };

    const { data: created, error } = await supabase
        .from('locations')
        .insert(payload)
        .select('*')
        .single();

    if (error || !created) {
        throw error || new Error('Erro ao criar local no Supabase.');
    }

    return mapLocationRow(created);
};

export const verifyLocation = async (id: string, userId?: string): Promise<Location | null> => {
    if (!userId || userId.startsWith('guest_') || id.startsWith('temp_')) return null;
    try {
        const { data, error } = await supabase.rpc('verify_location', { p_location_id: id });
        if (error) throw error;
        if (!data) return null;
        const { data: updated, error: fetchError } = await supabase.from('locations').select('*').eq('id', id).single();
        if (fetchError || !updated) return null;
        return mapLocationRow(updated);
    } catch (e: any) {
        console.error('[Supabase] verifyLocation failed:', e?.message || e);
        return null;
    }
};

export const checkVerification = async (locationId: string, userId: string): Promise<boolean> => {
    if (!userId || userId.startsWith('guest_') || locationId.startsWith('temp_')) return false;
    try {
        const { data } = await supabase
            .from('verifications')
            .select('id')
            .eq('location_id', locationId)
            .eq('user_id', userId)
            .maybeSingle();
        return Boolean(data);
    } catch {
        return false;
    }
};

export const requestBusinessClaim = async (locationId: string, userId: string, details: any): Promise<boolean> => {
    try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user || user.id !== userId) return false;
        const { error } = await supabase.from('business_claims').insert({
            location_id: locationId,
            user_id: user.id,
            cnpj: details.cnpj || '',
            phone: details.whatsapp || details.phone || '',
            email: user.email || '',
            description: details.description || details.officialDescription || '',
            instagram: details.instagram || '',
            whatsapp: details.whatsapp || details.phone || '',
        });
        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] requestBusinessClaim failed:', e?.message || e);
        return false;
    }
};

export const updateLocationDetails = async (locationId: string, updates: Partial<Location>): Promise<boolean> => {
    try {
        const payload: Record<string, any> = { updated_at: new Date().toISOString() };
        if (updates.officialDescription !== undefined) payload.official_description = updates.officialDescription;
        if (updates.instagram !== undefined) payload.instagram = updates.instagram;
        if (updates.whatsapp !== undefined) payload.whatsapp = updates.whatsapp;
        if (updates.isOpen !== undefined) payload.is_open = updates.isOpen;
        if (updates.imageUrl !== undefined) payload.image_url = updates.imageUrl;
        if (updates.ticketUrl !== undefined) payload.ticket_url = updates.ticketUrl;
        if (updates.avgDrinkPrice !== undefined) payload.avg_drink_price = updates.avgDrinkPrice;
        if (updates.openingHoursJson !== undefined) payload.opening_hours_json = updates.openingHoursJson;
        if (updates.occasions !== undefined) payload.occasions = updates.occasions;
        if (updates.neighborhood !== undefined) payload.neighborhood = updates.neighborhood;

        const { error } = await supabase.from('locations').update(payload).eq('id', locationId);
        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] updateLocationDetails failed:', e?.message || e);
        return false;
    }
};

// --- REVIEWS ---

export const getReviewsForLocation = async (locationId: string): Promise<Review[]> => {
    if (locationId.startsWith('temp_')) return [];
    try {
        const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const currentUser = getUserProfile();
        const blockedIds = currentUser ? await getBlockedUsers(currentUser.id) : [];

        const { data, error } = await supabase
            .from('reviews')
            .select('*')
            .eq('location_id', locationId)
            .gte('created_at', oneDayAgo)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error || !data) return [];

        return data
            .filter((r) => !blockedIds.includes(r.user_id))
            .map((r) => ({
                id: r.id,
                locationId: r.location_id,
                userId: r.user_id,
                userName: r.user_name || 'Anônimo',
                userAvatar: r.user_avatar || '😎',
                price: r.price,
                crowd: r.crowd,
                gender: r.gender,
                vibe: r.vibe,
                comment: r.comment || '',
                queueLevel: Number(r.queue_level) || 0,
                entryPrice: Number(r.entry_price) || 0,
                musicStyle: r.music_style || undefined,
                photoUrl: r.photo_url || undefined,
                gpsVerified: Boolean(r.gps_verified),
                ownerReply: r.owner_reply || undefined,
                ownerReplyAt: r.owner_reply_at ? new Date(r.owner_reply_at) : undefined,
                createdAt: new Date(r.created_at),
            }));
    } catch (e: any) {
        console.error('[Supabase] getReviewsForLocation failed:', e?.message || e);
        return [];
    }
};

export const submitReview = async (
    review: Review & { isOpen?: boolean },
    locationContext?: Location
): Promise<boolean> => {
    try {
        if (!review.userId || review.userId.startsWith('guest_')) {
            void showAlert('Faça login para enviar avaliações!', { title: 'Login necessário' });
            return false;
        }

        let finalLocationId = review.locationId;

        // If location is temporary (from OSM/Photon), deduplicate against existing DB venues before persisting
        if (finalLocationId.startsWith('temp_') && locationContext) {
            const delta = 0.0005; // ~55m
            const { data: nearbyExisting } = await supabase
                .from('locations')
                .select('id, name, latitude, longitude')
                .gte('latitude', locationContext.latitude - delta)
                .lte('latitude', locationContext.latitude + delta)
                .gte('longitude', locationContext.longitude - delta)
                .lte('longitude', locationContext.longitude + delta)
                .limit(10);

            const match = (nearbyExisting || []).find(
                (row) =>
                    row.name.toLowerCase().trim() === locationContext.name.toLowerCase().trim() ||
                    calculateDistance(row.latitude, row.longitude, locationContext.latitude, locationContext.longitude) < 35
            );

            if (match) {
                finalLocationId = match.id;
            } else {
                const created = await createLocation({
                    name: locationContext.name,
                    address: locationContext.address,
                    type: locationContext.type,
                    latitude: locationContext.latitude,
                    longitude: locationContext.longitude,
                    imageUrl: locationContext.imageUrl,
                });
                finalLocationId = created.id;
            }
        }

        const submitted = await submitReviewV2({ ...review, locationId: finalLocationId });
        if (!submitted) {
            void showAlert('Você já avaliou este local recentemente.', { title: 'Avaliação recente' });
            return false;
        }

        // Sync updated XP/points/level/badges back to localStorage
        const cached = getUserProfile();
        if (cached && cached.id === review.userId) {
            void syncUserProfile(review.userId, { email: cached.email, name: cached.name });
        }

        triggerHaptic([50, 50]);
        return true;
    } catch (e: any) {
        console.error('[Supabase] submitReview failed:', e?.message || e);
        return false;
    }
};

// --- LEADERBOARD ---

export const getLeaderboard = async (
    scope: 'global' | 'friends' = 'global',
    currentUserId?: string
): Promise<User[]> => {
    try {
        if (scope === 'friends' && currentUserId && !currentUserId.startsWith('guest_')) {
            const friends = await getFriends(currentUserId);
            const me = await getUserById(currentUserId);
            const all = me ? [...friends, me] : friends;
            return all.sort((a, b) => b.points - a.points);
        }

        const { data, error } = await supabase
            .from('profiles')
            .select(PUBLIC_PROFILE_COLUMNS)
            .order('points', { ascending: false })
            .limit(50);

        if (error || !data) return [];
        return data.map(mapProfileRowToUser);
    } catch (e: any) {
        console.error('[Supabase] getLeaderboard failed:', e?.message || e);
        return [];
    }
};

export const generateMockActivity = (): ActivityFeedItem | null => null;

export const getRecentActivity = async (limit: number = 20): Promise<(ActivityFeedItem & { createdAt: Date; locationName?: string })[]> => {
    try {
        const { data, error } = await supabase
            .from('reviews')
            .select('id, user_name, user_avatar, comment, vibe, crowd, created_at, location_id, locations(name)')
            .order('created_at', { ascending: false })
            .limit(limit);

        if (error || !data) return [];

        return data.map((row: any) => {
            const locName = row.locations?.name || 'um rolê';
            const userName = row.user_name || 'Alguém';
            const text = row.comment
                ? `${userName} em ${locName}: "${row.comment}"`
                : `${userName} fez check-in em ${locName}`;

            return {
                id: row.id,
                text,
                avatar: row.user_avatar || '😎',
                type: row.comment ? 'review' : 'checkin',
                createdAt: new Date(row.created_at),
                locationName: locName,
            };
        });
    } catch (e: any) {
        console.error('[Supabase] getRecentActivity failed:', e?.message || e);
        return [];
    }
};

export const getEventsForLocation = async (location: Location): Promise<LocationEvent[]> => {
    if (!location?.id || location.id.startsWith('temp_')) return [];
    try {
        const { data, error } = await supabase
            .from('location_events')
            .select('*')
            .eq('location_id', location.id)
            .gte('date', new Date().toISOString())
            .order('date', { ascending: true })
            .limit(20);
        if (error || !data) return [];
        return data.map((row) => ({
            id: row.id,
            title: row.title,
            date: row.date ? new Date(row.date) : new Date(),
            category: row.category || 'Show',
            description: row.description || '',
            imageUrl: row.image_url || undefined,
        }));
    } catch {
        return [];
    }
};

export const getGalleryForLocation = async (locationId: string): Promise<GalleryItem[]> => {
    if (!locationId || locationId.startsWith('temp_')) return [];
    try {
        const { data, error } = await supabase
            .from('gallery_photos')
            .select('*')
            .eq('location_id', locationId)
            .order('created_at', { ascending: false })
            .limit(30);
        if (error || !data) return [];
        return data.map((row) => ({
            id: row.id,
            imageUrl: row.image_url,
            userName: row.user_name || 'Usuário',
            userAvatar: row.user_avatar || '😎',
            date: new Date(row.created_at),
        }));
    } catch {
        return [];
    }
};

export const uploadGalleryPhoto = async (
    locationId: string,
    user: User,
    file: File
): Promise<GalleryItem | null> => {
    if (!locationId || locationId.startsWith('temp_') || user.id.startsWith('guest_')) return null;
    if (file.size > 5 * 1024 * 1024) {
        throw new Error('A imagem deve ter no máximo 5MB.');
    }
    if (file.type && !file.type.startsWith('image/')) {
        throw new Error('Selecione um arquivo de imagem válido.');
    }
    let uploadedPath: string | null = null;
    try {
        const ext = file.name?.split('.').pop()?.toLowerCase() || 'jpg';
        const safeExt = ['jpg', 'jpeg', 'png', 'gif', 'webp'].includes(ext) ? ext : 'jpg';
        const filePath = `${user.id}/${locationId}_${Date.now()}.${safeExt}`;

        const { error: uploadErr } = await supabase.storage
            .from('gallery')
            .upload(filePath, file, {
                cacheControl: '3600',
                upsert: false,
                contentType: file.type || 'image/jpeg',
            });

        if (uploadErr) throw uploadErr;
        uploadedPath = filePath;

        const { data: urlData } = supabase.storage.from('gallery').getPublicUrl(filePath);
        const imageUrl = urlData.publicUrl;

        const { data: row, error: insertErr } = await supabase
            .from('gallery_photos')
            .insert({
                location_id: locationId,
                user_id: user.id,
                user_name: user.nickname || user.name,
                user_avatar: user.avatar || '😎',
                image_url: imageUrl,
            })
            .select('*')
            .single();

        if (insertErr || !row) {
            if (uploadedPath) {
                await supabase.storage.from('gallery').remove([uploadedPath]).catch(() => {});
            }
            throw insertErr;
        }

        return {
            id: row.id,
            imageUrl: row.image_url,
            userName: row.user_name || 'Usuário',
            userAvatar: row.user_avatar || '😎',
            date: new Date(row.created_at),
        };
    } catch (e: any) {
        console.error('[Supabase] uploadGalleryPhoto failed:', e?.message || e);
        return null;
    }
};

// --- REPORTS ---

export const submitReport = async (report: Report): Promise<boolean> => {
    try {
        const { data: { user }, error: authError } = await supabase.auth.getUser();
        if (authError || !user) return false;
        const { error } = await supabase.from('reports').insert({
            target_id: report.targetId,
            target_type: report.targetType,
            reporter_id: user.id,
            reason: report.reason.slice(0, 500),
            details: (report.details || '').slice(0, 1000),
        });

        if (error) throw error;
        return true;
    } catch (e: any) {
        console.error('[Supabase] submitReport failed:', e?.message || e);
        return false;
    }
};

export const getUserDataExport = async (userId: string) => {
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user || user.id !== userId) throw new Error('Faça login novamente para exportar seus dados.');

    const [profile, locations, reviews, friendships, invites, stories, reports, blockedUsers, verifications, businessClaims, galleryPhotos] = await Promise.all([
        supabase.from('profiles').select(PRIVATE_PROFILE_COLUMNS).eq('id', userId).maybeSingle(),
        supabase.from('locations').select('*').eq('submitted_by', userId),
        supabase.from('reviews').select('*').eq('user_id', userId),
        supabase.from('friendships').select('*').or(`requester_id.eq.${userId},receiver_id.eq.${userId}`),
        supabase.from('invites').select('*').or(`from_user_id.eq.${userId},to_user_id.eq.${userId}`),
        supabase.from('stories').select('*').eq('user_id', userId),
        supabase.from('reports').select('*').eq('reporter_id', userId),
        supabase.from('blocked_users').select('*').eq('blocker_id', userId),
        supabase.from('verifications').select('*').eq('user_id', userId),
        supabase.from('business_claims').select('*').eq('user_id', userId),
        supabase.from('gallery_photos').select('*').eq('user_id', userId),
    ]);

    const results = [profile, locations, reviews, friendships, invites, stories, reports, blockedUsers, verifications, businessClaims, galleryPhotos];
    const failed = results.find((result) => result.error);
    if (failed?.error) throw failed.error;

    return {
        exportedAt: new Date().toISOString(),
        controller: 'Outfy Brasil — Dirole',
        law: 'LGPD (Lei nº 13.709/2018)',
        profile: { ...profile.data, email: user.email || null },
        locations: locations.data || [],
        reviews: reviews.data || [],
        friendships: friendships.data || [],
        invites: invites.data || [],
        stories: stories.data || [],
        reports: reports.data || [],
        blockedUsers: blockedUsers.data || [],
        verifications: verifications.data || [],
        businessClaims: businessClaims.data || [],
        galleryPhotos: galleryPhotos.data || [],
    };
};

// --- DIROLE STORIES ---

export const createStory = async (
    userId: string,
    userName: string,
    userNickname: string,
    userAvatar: string,
    locationId: string,
    locationName: string,
    photoOrFile: string | File
): Promise<any | null> => {
    if (!userId || userId.startsWith('guest_') || locationId.startsWith('temp_')) return null;
    try {
        const photoUrl = typeof photoOrFile === 'string' ? photoOrFile : await uploadFile(photoOrFile);

        // Rely on PostgreSQL defaults for created_at and expires_at to avoid client clock-skew RLS rejections
        const { data, error } = await supabase
            .from('stories')
            .insert({
                user_id: userId,
                user_name: userName,
                user_nickname: userNickname || '',
                user_avatar: userAvatar || '😎',
                location_id: locationId,
                location_name: locationName,
                photo_url: photoUrl,
            })
            .select('*')
            .single();

        if (error || !data) throw error;

        return {
            id: data.id,
            userId: data.user_id,
            userName: data.user_name,
            userNickname: data.user_nickname,
            userAvatar: data.user_avatar,
            locationId: data.location_id,
            locationName: data.location_name,
            photoUrl: data.photo_url,
            createdAt: new Date(data.created_at),
            expiresAt: new Date(data.expires_at),
            viewedBy: safeJsonParse<string[]>(data.viewed_by, []),
        };
    } catch (e: any) {
        console.error('[Supabase] createStory failed:', e?.message || e);
        return null;
    }
};

export const getStoriesByLocation = async (locationId: string): Promise<any[]> => {
    try {
        const now = new Date().toISOString();
        const { data, error } = await supabase
            .from('stories')
            .select('*')
            .eq('location_id', locationId)
            .gt('expires_at', now)
            .order('created_at', { ascending: false })
            .limit(50);

        if (error || !data) return [];

        return data.map((doc) => ({
            id: doc.id,
            userId: doc.user_id,
            userName: doc.user_name,
            userNickname: doc.user_nickname,
            userAvatar: doc.user_avatar,
            locationId: doc.location_id,
            locationName: doc.location_name,
            photoUrl: doc.photo_url,
            createdAt: new Date(doc.created_at),
            expiresAt: new Date(doc.expires_at),
            viewedBy: safeJsonParse<string[]>(doc.viewed_by, []),
        }));
    } catch (e: any) {
        console.error('[Supabase] getStoriesByLocation failed:', e?.message || e);
        return [];
    }
};

export const getStoryCountsByLocations = async (locationIds: string[]): Promise<Record<string, number>> => {
    if (!locationIds || locationIds.length === 0) return {};
    try {
        const now = new Date().toISOString();
        const { data, error } = await supabase
            .from('stories')
            .select('location_id')
            .in('location_id', locationIds)
            .gt('expires_at', now);

        if (error || !data) return {};

        const counts: Record<string, number> = {};
        data.forEach((row) => {
            counts[row.location_id] = (counts[row.location_id] || 0) + 1;
        });
        return counts;
    } catch (e: any) {
        console.error('[Supabase] getStoryCountsByLocations failed:', e?.message || e);
        return {};
    }
};

export const markStoryAsViewed = async (storyId: string, userId: string): Promise<boolean> => {
    if (!userId || userId.startsWith('guest_')) return false;
    try {
        const { data, error } = await supabase.rpc('mark_story_viewed', { p_story_id: storyId });
        if (error) throw error;
        return Boolean(data);
    } catch (e: any) {
        console.error('[Supabase] markStoryAsViewed failed:', e?.message || e);
        return false;
    }
};

export const cleanupExpiredStories = async (): Promise<number> => {
    try {
        const { data, error } = await supabase.rpc('cleanup_expired_stories');
        if (error) return 0;
        return typeof data === 'number' ? data : 0;
    } catch {
        return 0;
    }
};


// --- SPRINT 5: PRODUCT CRUD & SOCIAL MANAGEMENT ---

export const getLocationById = async (
    locationId: string,
    userLat?: number,
    userLng?: number
): Promise<Location | null> => {
    if (!locationId || locationId.startsWith('temp_')) return null;
    try {
        const { data, error } = await supabase
            .from('locations')
            .select('*')
            .eq('id', locationId)
            .maybeSingle();
        if (error || !data) return null;
        return mapLocationRow(data, userLat, userLng);
    } catch (e: unknown) {
        console.error('[Supabase] getLocationById failed:', e);
        return null;
    }
};

export const deleteReview = async (reviewId: string): Promise<boolean> => {
    if (!reviewId) return false;
    try {
        const { data, error } = await supabase.rpc('delete_own_review', {
            p_review_id: reviewId,
        });
        if (error) throw error;
        return Boolean(data);
    } catch (e: unknown) {
        console.error('[Supabase] deleteReview failed:', e);
        return false;
    }
};

export const deleteStory = async (storyId: string): Promise<boolean> => {
    if (!storyId) return false;
    try {
        const { error } = await supabase.from('stories').delete().eq('id', storyId);
        if (error) throw error;
        return true;
    } catch (e: unknown) {
        console.error('[Supabase] deleteStory failed:', e);
        return false;
    }
};

export const deleteGalleryPhoto = async (photoId: string): Promise<boolean> => {
    if (!photoId) return false;
    try {
        const { error } = await supabase.from('gallery_photos').delete().eq('id', photoId);
        if (error) throw error;
        return true;
    } catch (e: unknown) {
        console.error('[Supabase] deleteGalleryPhoto failed:', e);
        return false;
    }
};

export const unblockUser = async (blockerId: string, blockedId: string): Promise<boolean> => {
    if (!blockerId || !blockedId || blockerId.startsWith('guest_')) return false;
    try {
        const { error } = await supabase
            .from('blocked_users')
            .delete()
            .eq('blocker_id', blockerId)
            .eq('blocked_id', blockedId);
        if (error) throw error;
        return true;
    } catch (e: unknown) {
        console.error('[Supabase] unblockUser failed:', e);
        return false;
    }
};

export const getBlockedUserProfiles = async (
    blockerId: string
): Promise<Array<{ id: string; name: string; nickname?: string; avatar: string }>> => {
    if (!blockerId || blockerId.startsWith('guest_')) return [];
    try {
        const blockedIds = await getBlockedUsers(blockerId);
        if (blockedIds.length === 0) return [];
        const { data, error } = await supabase
            .from('profiles')
            .select('id, name, nickname, avatar')
            .in('id', blockedIds);
        if (error || !data) return [];
        return data.map((row) => ({
            id: row.id,
            name: row.name || 'Usuário',
            nickname: row.nickname || undefined,
            avatar: row.avatar || '😎',
        }));
    } catch (e: unknown) {
        console.error('[Supabase] getBlockedUserProfiles failed:', e);
        return [];
    }
};

export const removeFriend = async (friendshipId: string): Promise<boolean> => {
    if (!friendshipId) return false;
    try {
        const { error } = await supabase
            .from('friendships')
            .delete()
            .eq('id', friendshipId);
        if (error) throw error;
        return true;
    } catch (e: unknown) {
        console.error('[Supabase] removeFriend failed:', e);
        return false;
    }
};

export const createLocationEvent = async (
    locationId: string,
    event: { title: string; date: string; category: string; description?: string }
): Promise<LocationEvent | null> => {
    if (!locationId || locationId.startsWith('temp_')) return null;
    try {
        const { data, error } = await supabase
            .from('location_events')
            .insert({
                location_id: locationId,
                title: event.title.trim(),
                date: new Date(event.date).toISOString(),
                category: event.category || 'Show',
                description: (event.description || '').trim(),
            })
            .select('*')
            .single();
        if (error || !data) throw error;
        return {
            id: data.id,
            title: data.title,
            date: new Date(data.date),
            category: data.category || 'Show',
            description: data.description || '',
            imageUrl: data.image_url || undefined,
        };
    } catch (e: unknown) {
        console.error('[Supabase] createLocationEvent failed:', e);
        return null;
    }
};

export const deleteLocationEvent = async (eventId: string): Promise<boolean> => {
    if (!eventId) return false;
    try {
        const { error } = await supabase
            .from('location_events')
            .delete()
            .eq('id', eventId);
        if (error) throw error;
        return true;
    } catch (e: unknown) {
        console.error('[Supabase] deleteLocationEvent failed:', e);
        return false;
    }
};

export const getPendingBusinessClaims = async (
    userId: string
): Promise<Array<{ id: string; locationId: string; status: string; createdAt: Date; description?: string }>> => {
    if (!userId || userId.startsWith('guest_')) return [];
    try {
        const { data, error } = await supabase
            .from('business_claims')
            .select('id, location_id, status, created_at, description')
            .eq('user_id', userId)
            .order('created_at', { ascending: false })
            .limit(20);
        if (error || !data) return [];
        return data.map((row) => ({
            id: row.id,
            locationId: row.location_id,
            status: row.status || 'pending',
            createdAt: new Date(row.created_at),
            description: row.description || undefined,
        }));
    } catch (e: unknown) {
        console.error('[Supabase] getPendingBusinessClaims failed:', e);
        return [];
    }
};
