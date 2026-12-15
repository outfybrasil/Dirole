import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Location, Review, LocationEvent, GalleryItem, Story, LocationCoupon } from '../types';
import { Thermometer } from './Thermometer';
import { verifyLocation, triggerHaptic, getReviewsForLocation, getEventsForLocation, getGalleryForLocation, uploadGalleryPhoto, blockUser, submitReview, getUserProfile, checkVerification, calculateDistance, getStoriesByLocation, markStoryAsViewed, updateLocationDetails, deleteReview, deleteStory, createLocationEvent, deleteLocationEvent } from '../services/mockService';
import { getCouponsForLocation, createLocationCoupon, deleteLocationCoupon, getLocationRsvpState, toggleLocationRsvp, replyToReview } from '../services/v2Service';
import { shareLocationStoryCard, downloadTableQrPoster } from '../services/shareCardService';
import { CouponVoucherModal } from './CouponVoucherModal';
import { showAlert, showConfirm } from '../services/dialogService';
import { StoryViewer } from './StoryViewer';
import UserAvatar from './UserAvatar';

interface LocationDetailsModalProps {
    location: Location | null;
    isOpen: boolean;
    onClose: () => void;
    onCheckIn: (loc: Location) => void;
    onClaim?: (loc: Location) => void;
    onReport?: (id: string, type: 'location' | 'review' | 'photo', name?: string) => void;
    onInvite?: (loc: Location) => void;
    onPostStory?: (loc: Location) => void;
    onShowToast?: (title: string, message: string, type: 'success' | 'error' | 'info') => void;

    userLocation: { lat: number; lng: number } | null;
    refreshTrigger?: number;
}

type TabType = 'overview' | 'agenda' | 'gallery' | 'stories' | 'owner';

export const LocationDetailsModal: React.FC<LocationDetailsModalProps> = ({
    location,
    isOpen,
    onClose,
    onCheckIn,
    onClaim,
    onReport,
    onInvite,
    onPostStory,
    onShowToast,
    userLocation,
    refreshTrigger = 0
}) => {
    const [activeTab, setActiveTab] = useState<TabType>('overview');
    const [hasVoted, setHasVoted] = useState(false);
    const [hasVerified, setHasVerified] = useState(false);
    const [reviews, setReviews] = useState<Review[]>([]);
    const [events, setEvents] = useState<LocationEvent[]>([]);
    const [gallery, setGallery] = useState<GalleryItem[]>([]);
    const [stories, setStories] = useState<Story[]>([]);
    const [isStoryViewerOpen, setIsStoryViewerOpen] = useState(false);
    const [storyInitialIndex, setStoryInitialIndex] = useState(0);
    const [isUploadingGallery, setIsUploadingGallery] = useState(false);
    const galleryInputRef = useRef<HTMLInputElement | null>(null);
    const [loadingData, setLoadingData] = useState(false);

    // Owner edits
    const [editDesc, setEditDesc] = useState(location?.officialDescription || '');
    const [editInsta, setEditInsta] = useState(location?.instagram || '');
    const [editWpp, setEditWpp] = useState(location?.whatsapp || '');
    const [editIsOpen, setEditIsOpen] = useState(location ? location.isOpen : true);
    const [isSavingOwner, setIsSavingOwner] = useState(false);
    const [lightboxImage, setLightboxImage] = useState<string | null>(null);
    const [newEventTitle, setNewEventTitle] = useState('');
    const [newEventDate, setNewEventDate] = useState('');
    const [newEventCategory, setNewEventCategory] = useState('Show');
    const [newEventDesc, setNewEventDesc] = useState('');
    const [isCreatingEvent, setIsCreatingEvent] = useState(false);

    // Fase 1 v2.0 states: Coupons, RSVPs, Owner Reply
    const [coupons, setCoupons] = useState<LocationCoupon[]>([]);
    const [activeVoucher, setActiveVoucher] = useState<LocationCoupon | null>(null);
    const [rsvpCount, setRsvpCount] = useState(0);
    const [isGoingToday, setIsGoingToday] = useState(false);
    const [newCouponTitle, setNewCouponTitle] = useState('');
    const [newCouponDesc, setNewCouponDesc] = useState('');
    const [newCouponHours, setNewCouponHours] = useState(6);
    const [isCreatingCoupon, setIsCreatingCoupon] = useState(false);
    const [replyingReviewId, setReplyingReviewId] = useState<string | null>(null);
    const [replyDraft, setReplyDraft] = useState('');

    const currentUser = getUserProfile();
    const isOwner = currentUser?.id === location?.ownerId;

    // Quick Vote State
    const [isVoting, setIsVoting] = useState(false);

    const distance = useMemo(() => {
        if (!userLocation || !location) return null;
        return calculateDistance(
            userLocation.lat,
            userLocation.lng,
            location.latitude,
            location.longitude
        );
    }, [userLocation, location]);

    const isTooFar = distance !== null && distance > 300;
    const canPostStory = Boolean(userLocation) && !isTooFar;

    useEffect(() => {
        if (isOpen && location) {
            let cancelled = false;
            setLoadingData(true);
            setActiveTab('overview');
            setHasVoted(false); // Reset vote state on open

            setEditDesc(location.officialDescription || '');
            setEditInsta(location.instagram || '');
            setEditWpp(location.whatsapp || '');
            setEditIsOpen(location.isOpen);

            // Safety timeout: stop loading after 8s no matter what
            const safetyTimer = setTimeout(() => {
                if (!cancelled) {
                    setLoadingData((current) => {
                        if (current) console.warn("Forcing stop loading data in modal due to timeout");
                        return false;
                    });
                }
            }, 8000);

            Promise.all([
                getReviewsForLocation(location.id),
                getEventsForLocation(location),
                getGalleryForLocation(location.id),
                getStoriesByLocation(location.id),
                getCouponsForLocation(location.id),
                getLocationRsvpState(location.id, currentUser?.id),
            ]).then(([revs, evts, pics, strs, cpns, rsvp]) => {
                if (cancelled) return;
                setReviews(revs);
                setEvents(evts);
                setGallery(pics);
                setStories(strs);
                setCoupons(cpns);
                setRsvpCount(rsvp.count);
                setIsGoingToday(rsvp.isGoing);

                // Check if user already voted
                const user = getUserProfile();
                if (user) {
                    if (revs.some(r => r.userId === user.id)) {
                        setHasVoted(true);
                    } else {
                        checkVerification(location.id, user.id).then(voted => {
                            if (!cancelled && voted) setHasVoted(true);
                        });
                    }
                }
            }).catch(err => {
                if (!cancelled) console.error("Error loading location details:", err);
            }).finally(() => {
                clearTimeout(safetyTimer);
                if (!cancelled) setLoadingData(false);
            });

            return () => {
                cancelled = true;
                clearTimeout(safetyTimer);
            };
        }
    }, [isOpen, location, refreshTrigger]);

    if (!isOpen || !location) return null;

    const formatTime = (date: Date) => {
        const diff = Math.floor((new Date().getTime() - new Date(date).getTime()) / 60000);
        if (diff < 1) return 'agora mesmo';
        if (diff < 60) return `há ${diff} min`;
        const hours = Math.floor(diff / 60);
        if (hours < 24) return `há ${hours}h`;
        return 'há mais de 1 dia';
    };

    const handleVerify = async () => {
        const user = getUserProfile();
        if (!user || user.id.startsWith('guest_')) {
            void showAlert("Faça login para validar locais!");
            return;
        }

        // GEOFENCING CHECK
        if (isTooFar) {
            void showAlert(`Você precisa estar no local para validar! 📍\nDistância atual: ${Math.round(distance || 0)}m`, { title: 'Fora de alcance' });
            return;
        }

        if (!userLocation) {
            void showAlert("Ative seu GPS para validar este local!", { title: 'GPS necessário' });
            return;
        }

        triggerHaptic();
        setHasVerified(true);
        try {
            const updated = await verifyLocation(location.id, user.id);
            if (!updated) {
                setHasVerified(false);
            }
        } catch {
            setHasVerified(false);
            onShowToast?.('Erro', 'Não foi possível validar o local agora.', 'error');
        }
    }

    const handleQuickVote = async (crowdLevel: number, vibeLevel: number) => {
        const user = getUserProfile();
        if (!user || user.id.startsWith('guest_')) {
            if (await showConfirm("Crie uma conta para votar!", { title: 'Login necessário', confirmLabel: 'Fazer login' })) {
                onClose();
                // Logic to redirect to login handled by parent usually, but here we just close
            }
            return;
        }

        // GEOFENCING CHECK
        if (isTooFar) {
            void showAlert(`Você precisa estar no local para o check-in rápido! 📍\nDistância atual: ${Math.round(distance || 0)}m`, { title: 'Fora de alcance' });
            return;
        }

        if (!userLocation) {
            void showAlert("Ative seu GPS para fazer o check-in rápido!", { title: 'GPS necessário' });
            return;
        }

        setIsVoting(true);
        triggerHaptic([50, 50]);

        try {
            // Create a minimal review
            const review: Review = {
                userId: user.id,
                userName: user.name,
                userAvatar: user.avatar,
                locationId: location.id,
                price: 0,
                crowd: crowdLevel,
                gender: 0,
                vibe: vibeLevel,
                comment: '', // No comment for quick vote
                createdAt: new Date()
            };

            const success = await submitReview(review, location);
            if (success) {
                setHasVoted(true);
                const newRevs = await getReviewsForLocation(location.id);
                setReviews(newRevs);
            }
        } catch {
            onShowToast?.('Erro', 'Não foi possível registrar seu voto agora.', 'error');
        } finally {
            setIsVoting(false);
        }
    };

    const handleBlock = async (userId: string) => {
        if (await showConfirm("Deseja bloquear este usuário? Você não verá mais conteúdo dele.", { title: 'Bloquear usuário', confirmLabel: 'Bloquear', variant: 'danger' })) {
            const stored = localStorage.getItem('dirole_user_profile');
            if (stored) {
                try {
                    const me = JSON.parse(stored);
                    if (me?.id) {
                        await blockUser(me.id, userId);
                        const newRevs = await getReviewsForLocation(location.id);
                        setReviews(newRevs);
                    }
                } catch (e) {
                    console.warn("Failed to parse local profile:", e);
                }
            }
        }
    };

    const handleShare = async () => {
        triggerHaptic();
        const shareUrl = `${window.location.origin}/?loc=${location.id}`;
        const shareText = `Olha esse rolê no Dirole: ${location.name} - ${location.address}`;

        if (navigator.share) {
            try {
                await navigator.share({
                    title: `Vem pro ${location.name}!`,
                    text: shareText,
                    url: shareUrl
                });
            } catch (error) {
                console.log('Error sharing:', error);
            }
        } else {
            // Fallback for desktop or non-supported browsers
            try {
                await navigator.clipboard.writeText(shareUrl);
                if (onShowToast) {
                    onShowToast("Link Copiado! 🔗", "Compartilhe com seus amigos.", 'success');
                } else {
                    void showAlert("Link copiado para a área de transferência!", { title: 'Link copiado', variant: 'success' });
                }
            } catch (err) {
                console.error('Failed to copy', err);
            }
        }
    };

    const uberLink = `https://m.uber.com/ul/?action=setPickup&client_id=&pickup=my_location&dropoff[latitude]=${location.latitude}&dropoff[longitude]=${location.longitude}&dropoff[nickname]=${encodeURIComponent(location.name)}`;

    // Tab Content Renderers
    const renderOverview = () => (
        <div className="space-y-4 animate-fade-in">

            {/* QUICK VOTE SECTION - THE SIMPLE WAY */}
            {!hasVoted && (
                <div className="bg-gradient-to-r from-dirole-primary/10 to-dirole-secondary/10 border border-dirole-primary/20 rounded-xl p-4 mb-4">
                    <h3 className="text-center text-sm font-bold text-white mb-3">Como está aí agora?</h3>
                    <div className="flex gap-2">
                        <button
                            onClick={() => handleQuickVote(3, 3)}
                            disabled={isVoting || isTooFar}
                            className={`flex-1 ${isTooFar ? 'bg-slate-800 border-white/5 text-slate-500 opacity-50 grayscale' : 'bg-red-500/20 border-red-500/50 hover:bg-red-500/40 text-white'} border py-3 rounded-lg flex flex-col items-center gap-1 transition-all active:scale-95`}
                        >
                            <span className="text-xl">🔥</span>
                            <span className="text-[10px] font-bold uppercase">{isTooFar ? 'Bloqueado' : 'Bombando'}</span>
                        </button>

                        <button
                            onClick={() => handleQuickVote(2, 2)}
                            disabled={isVoting || isTooFar}
                            className={`flex-1 ${isTooFar ? 'bg-slate-800 border-white/5 text-slate-500 opacity-50 grayscale' : 'bg-yellow-500/20 border-yellow-500/50 hover:bg-yellow-500/40 text-white'} border py-3 rounded-lg flex flex-col items-center gap-1 transition-all active:scale-95`}
                        >
                            <span className="text-xl">🙂</span>
                            <span className="text-[10px] font-bold uppercase">{isTooFar ? 'Bloqueado' : 'Legal'}</span>
                        </button>

                        <button
                            onClick={() => handleQuickVote(1, 1)}
                            disabled={isVoting || isTooFar}
                            className={`flex-1 ${isTooFar ? 'bg-slate-800 border-white/5 text-slate-500 opacity-50 grayscale' : 'bg-blue-500/20 border-blue-500/50 hover:bg-blue-500/40 text-white'} border py-3 rounded-lg flex flex-col items-center gap-1 transition-all active:scale-95`}
                        >
                            <span className="text-xl">🧊</span>
                            <span className="text-[10px] font-bold uppercase">{isTooFar ? 'Bloqueado' : 'Vazio'}</span>
                        </button>
                    </div>
                </div>
            )}

            {hasVoted && (
                <div className="bg-green-500/10 border border-green-500/20 rounded-xl p-3 text-center animate-fade-in mb-4">
                    <p className="text-green-500 font-bold text-sm flex items-center justify-center gap-2">
                        <i className="fas fa-check-circle"></i> Voto Registrado!
                    </p>
                    <p className="text-xs text-slate-400 mt-1">Obrigado por ajudar a comunidade.</p>
                </div>
            )}

            {/* V2.0 SOCIAL + SAFETY + VIRAL ACTION BAR ("Eu vou hoje!", Volta Segura, Card Stories) */}
            <div className="grid grid-cols-3 gap-2">
                <button
                    type="button"
                    onClick={async () => {
                        if (!currentUser || currentUser.id.startsWith('guest_')) {
                            onShowToast?.('Login necessário', 'Entre com sua conta para confirmar presença hoje.', 'info');
                            return;
                        }
                        triggerHaptic();
                        const nextGoing = !isGoingToday;
                        setIsGoingToday(nextGoing);
                        setRsvpCount((c) => Math.max(0, c + (nextGoing ? 1 : -1)));
                        const ok = await toggleLocationRsvp(location.id, currentUser.id, !nextGoing);
                        if (!ok) {
                            setIsGoingToday(!nextGoing);
                            setRsvpCount((c) => Math.max(0, c + (nextGoing ? -1 : 1)));
                        }
                    }}
                    className={`py-2.5 px-2 rounded-xl border text-[11px] font-black flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95 ${isGoingToday ? 'bg-dirole-primary text-white border-dirole-primary shadow-lg' : 'bg-white/5 border-white/10 text-slate-200 hover:bg-white/10'}`}
                >
                    <span>{isGoingToday ? '✅ Eu vou!' : '🙌 Eu vou hoje'}</span>
                    <span className="text-[10px] font-bold opacity-80">{rsvpCount} {rsvpCount === 1 ? 'pessoa' : 'pessoas'}</span>
                </button>

                <button
                    type="button"
                    onClick={() => {
                        triggerHaptic();
                        const msg = `🛡️ Volta Segura Dirole: Estou indo/estou em ${location.name} (${location.address}). Mapa: https://www.google.com/maps/search/?api=1&query=${location.latitude},${location.longitude}`;
                        window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
                    }}
                    className="py-2.5 px-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-[11px] font-black flex flex-col items-center justify-center gap-0.5 hover:bg-emerald-500/20 active:scale-95 transition-all"
                >
                    <span>🛡️ Volta Segura</span>
                    <span className="text-[10px] font-bold opacity-80">Avisar amigo</span>
                </button>

                <button
                    type="button"
                    onClick={async () => {
                        triggerHaptic();
                        const ok = await shareLocationStoryCard(location);
                        if (ok) onShowToast?.('Card pronto! 📸', 'Compartilhe nos seus Stories!', 'success');
                    }}
                    className="py-2.5 px-2 rounded-xl bg-pink-500/10 border border-pink-500/25 text-pink-300 text-[11px] font-black flex flex-col items-center justify-center gap-0.5 hover:bg-pink-500/20 active:scale-95 transition-all"
                >
                    <span>📸 Stories</span>
                    <span className="text-[10px] font-bold opacity-80">Gerar Card</span>
                </button>
            </div>

            {/* ACTIVE FLASH COUPONS */}
            {coupons.length > 0 && (
                <div className="space-y-2">
                    {coupons.map((cpn) => (
                        <button
                            key={cpn.id}
                            type="button"
                            onClick={() => { triggerHaptic(); setActiveVoucher(cpn); }}
                            className="w-full text-left p-3.5 rounded-2xl bg-gradient-to-r from-emerald-500/20 to-teal-500/10 border border-emerald-400/40 flex items-center justify-between gap-3 hover:brightness-110 active:scale-[0.98] transition-all"
                        >
                            <div className="min-w-0">
                                <span className="text-[10px] font-black text-emerald-300 uppercase tracking-wider block">🎟️ Cupom Relâmpago Ativo</span>
                                <p className="text-sm font-black text-white truncate">{cpn.title}</p>
                                {cpn.description && <p className="text-xs text-slate-300 truncate">{cpn.description}</p>}
                            </div>
                            <span className="shrink-0 px-3 py-1.5 rounded-xl bg-emerald-400 text-black text-[11px] font-black uppercase">
                                Ver QR
                            </span>
                        </button>
                    ))}
                </div>
            )}

            {/* OFFICIAL INFO SECTION */}
            {location.isOfficial && location.officialDescription && (
                <div className="mt-2 p-4 rounded-xl bg-gradient-to-br from-slate-800 to-black border border-yellow-500/20 shadow-lg relative overflow-hidden group">
                    <div className="absolute top-0 right-0 w-16 h-16 bg-yellow-500/10 rounded-bl-full -mr-8 -mt-8"></div>
                    <h3 className="text-xs font-bold text-yellow-500 uppercase tracking-wider mb-2 flex items-center gap-1">
                        <i className="fas fa-store-alt"></i> Informações do Local
                    </h3>
                    <p className="text-sm text-slate-300 leading-relaxed font-light">
                        {location.officialDescription}
                    </p>
                    <div className="mt-3 flex gap-3">
                        {location.instagram && (() => {
                            const cleanHandle = location.instagram.replace(/^@+/, '').trim();
                            return (
                                <a
                                    href={`https://instagram.com/${encodeURIComponent(cleanHandle)}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="text-xs font-bold text-white bg-white/10 px-3 py-1.5 rounded-lg flex items-center gap-2 hover:bg-white/20 transition-colors"
                                >
                                    <i className="fab fa-instagram text-pink-500"></i> @{cleanHandle}
                                </a>
                            );
                        })()}
                        {location.whatsapp && (
                            <button onClick={() => {
                                const waNumber = location.whatsapp!.replace(/\D/g, '');
                                const finalNumber = waNumber.startsWith('55') ? waNumber : `55${waNumber}`;
                                window.open(`https://wa.me/${finalNumber}`, '_blank', 'noopener,noreferrer');
                            }} className="text-xs font-bold text-white bg-white/10 px-3 py-1.5 rounded-lg flex items-center gap-2 hover:bg-white/20 transition-colors">
                                <i className="fab fa-whatsapp text-green-500"></i> Contato
                            </button>
                        )}
                    </div>
                </div>
            )}

            {/* King of the Spot */}
            {location.king && (
                <div className="p-0.5 rounded-xl bg-gradient-to-r from-yellow-500 via-orange-500 to-red-500">
                    <div className="bg-slate-900 rounded-[10px] p-3 flex items-center gap-3">
                        <div className="relative">
                            <div className="w-10 h-10 rounded-full border-2 border-yellow-500 overflow-hidden bg-slate-800 flex items-center justify-center">
                                {location.king.userAvatar.startsWith('http') ? <img src={location.king.userAvatar} className="w-full h-full object-cover" /> : location.king.userAvatar}
                            </div>
                            <div className="absolute -top-2 -right-1 text-base">👑</div>
                        </div>
                        <div>
                            <p className="text-[10px] text-yellow-500 font-bold uppercase tracking-wider">Prefeito do Rolê 👑</p>
                            <p className="text-sm font-bold text-white">{location.king.userName} <span className="text-slate-500 font-normal text-xs">({location.king.checkInCount} check-ins)</span></p>
                        </div>
                    </div>
                </div>
            )}

            {!location.verified && (
                <div className="p-3 rounded-xl bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-between">
                    <div className="mr-2">
                        <p className="text-xs font-bold text-yellow-500 mb-0.5">Local em Moderação</p>
                        <p className="text-[10px] text-slate-400">Este local foi criado recentemente pela comunidade.</p>
                    </div>
                    {!hasVerified ? (
                        <button
                            onClick={handleVerify}
                            disabled={isTooFar}
                            className={`px-3 py-1.5 ${isTooFar ? 'bg-slate-800 text-slate-500 border border-white/10 cursor-not-allowed' : 'bg-yellow-600 text-white hover:bg-yellow-500 transition-colors'} text-xs font-bold rounded-lg whitespace-nowrap`}
                        >
                            Validar Local
                        </button>
                    ) : (
                        <span className="text-xs text-green-500 font-bold"><i className="fas fa-check"></i> Votado</span>
                    )}
                </div>
            )}

            {/* Thermometer */}
            <div className="mb-4">
                <Thermometer stats={location.stats} />
            </div>

            {/* Reviews */}
            <div>
                <div className="flex items-center gap-2 mb-4">
                    <div className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></div>
                    <h3 className="text-lg font-bold text-white">Comentários ao Vivo</h3>
                </div>
                <div className="space-y-4">
                    {loadingData ? (
                        <div className="text-center py-4 text-slate-500">
                            <i className="fas fa-circle-notch fa-spin"></i>
                        </div>
                    ) : reviews.length > 0 ? (
                        reviews.map((review) => {
                            const isOwnReview = Boolean(currentUser && review.userId === currentUser.id);
                            return (
                            <div key={review.id} className="bg-white/5 rounded-xl p-4 border border-white/5 relative group">
                                <div className="absolute top-2 right-2 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity flex gap-2">
                                    {isOwnReview && review.id ? (
                                        <button
                                            type="button"
                                            aria-label="Excluir minha avaliação"
                                            onClick={async () => {
                                                if (await showConfirm('Deseja excluir sua avaliação?', { title: 'Excluir avaliação', confirmLabel: 'Excluir', variant: 'danger' })) {
                                                    const ok = await deleteReview(review.id!);
                                                    if (ok) {
                                                        setReviews((prev) => prev.filter((r) => r.id !== review.id));
                                                        onShowToast?.('Avaliação excluída', 'Seu comentário foi removido.', 'success');
                                                    } else {
                                                        onShowToast?.('Erro', 'Não foi possível excluir a avaliação.', 'error');
                                                    }
                                                }
                                            }}
                                            className="text-slate-500 hover:text-red-400 p-1"
                                            title="Excluir minha avaliação"
                                        >
                                            <i className="fas fa-trash-alt text-xs"></i>
                                        </button>
                                    ) : (
                                        <>
                                            <button
                                                type="button"
                                                aria-label="Bloquear usuário"
                                                onClick={() => handleBlock(review.userId)}
                                                className="text-slate-600 hover:text-slate-400 p-1"
                                                title="Bloquear Usuário"
                                            >
                                                <i className="fas fa-ban text-xs"></i>
                                            </button>
                                            <button
                                                type="button"
                                                aria-label="Denunciar comentário"
                                                onClick={() => onReport && onReport(review.id || '', 'review', `Review de ${review.userName}`)}
                                                className="text-slate-600 hover:text-red-500 p-1"
                                                title="Denunciar Comentário"
                                            >
                                                <i className="fas fa-flag text-xs"></i>
                                            </button>
                                        </>
                                    )}
                                </div>

                                <div className="flex justify-between items-start mb-2">
                                    <div className="flex items-center gap-2">
                                        <div className="w-8 h-8 rounded-full bg-slate-700 flex items-center justify-center text-lg border border-white/10 overflow-hidden">
                                            {review.userAvatar?.startsWith('http') ? (
                                                <img src={review.userAvatar} alt="user" className="w-full h-full object-cover" />
                                            ) : (
                                                review.userAvatar || '👤'
                                            )}
                                        </div>
                                        <div>
                                            <span className="text-sm font-bold text-white flex items-center gap-1.5 leading-none">
                                                {review.userName || 'Anônimo'}
                                                {review.gpsVerified && (
                                                    <span className="text-[9px] font-black text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 px-1.5 py-0.5 rounded-full" title="Avaliação feita dentro do local via GPS">
                                                        📍 No local
                                                    </span>
                                                )}
                                            </span>
                                            <span className="text-[10px] text-slate-500">
                                                {formatTime(review.createdAt)}
                                            </span>
                                        </div>
                                    </div>
                                    <div className="flex gap-1 pr-10">
                                        {review.vibe > 2.3 && <span title="Vibe Boa">🔥</span>}
                                        {review.crowd < 1.7 && <span title="Vazio">🧊</span>}
                                        {review.crowd > 2.3 && <span title="Cheio">🥵</span>}
                                    </div>
                                </div>
                                {review.comment && review.comment.trim() !== "" && (
                                    <p className="text-sm text-slate-300 leading-relaxed italic break-words">"{review.comment}"</p>
                                )}
                                {review.photoUrl && (
                                    <button type="button" onClick={() => setLightboxImage(review.photoUrl!)} className="mt-2 block w-28 h-20 rounded-xl overflow-hidden border border-white/10">
                                        <img src={review.photoUrl} alt="Foto do check-in" className="w-full h-full object-cover" />
                                    </button>
                                )}
                                {review.ownerReply && (
                                    <div className="mt-2.5 p-2.5 rounded-xl bg-yellow-500/10 border border-yellow-500/25">
                                        <span className="text-[10px] font-black text-yellow-400 uppercase block mb-0.5">👑 Resposta do Estabelecimento</span>
                                        <p className="text-xs text-slate-200 break-words">{review.ownerReply}</p>
                                    </div>
                                )}
                                {isOwner && review.id && !review.ownerReply && (
                                    replyingReviewId === review.id ? (
                                        <div className="mt-2 flex gap-2">
                                            <input
                                                type="text"
                                                value={replyDraft}
                                                onChange={(e) => setReplyDraft(e.target.value)}
                                                placeholder="Responder ao cliente..."
                                                className="flex-1 bg-black/40 border border-white/15 rounded-lg px-3 py-1.5 text-xs text-white"
                                            />
                                            <button
                                                type="button"
                                                onClick={async () => {
                                                    if (!replyDraft.trim()) return;
                                                    const ok = await replyToReview(review.id!, replyDraft);
                                                    if (ok) {
                                                        setReviews((prev) => prev.map((r) => r.id === review.id ? { ...r, ownerReply: replyDraft.trim() } : r));
                                                        setReplyingReviewId(null);
                                                        setReplyDraft('');
                                                        onShowToast?.('Resposta enviada!', 'Sua resposta oficial já está visível.', 'success');
                                                    }
                                                }}
                                                className="px-3 py-1.5 rounded-lg bg-yellow-500 text-black text-xs font-black"
                                            >
                                                Enviar
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => { setReplyingReviewId(review.id!); setReplyDraft(''); }}
                                            className="mt-2 text-[11px] font-bold text-yellow-400 hover:underline"
                                        >
                                            Responder como proprietário
                                        </button>
                                    )
                                )}
                            </div>
                        );})
                    ) : (
                        <div className="text-center py-8 text-slate-500 border-2 border-dashed border-white/5 rounded-xl">
                            <p>Nenhum comentário ainda.</p>
                        </div>
                    )}
                </div>
            </div>

            <div className="mt-8 pt-4 border-t border-white/5 text-center flex justify-center gap-4">
                {!location.isOfficial && onClaim && (
                    <button
                        onClick={() => { triggerHaptic(); onClose(); onClaim(location); }}
                        className="text-xs text-slate-500 hover:text-white transition-colors underline decoration-slate-700"
                    >
                        É proprietário? Reivindicar
                    </button>
                )}

                {onReport && (
                    <button
                        onClick={() => onReport(location.id, 'location', location.name)}
                        className="text-xs text-red-900/50 hover:text-red-500 transition-colors flex items-center gap-1"
                    >
                        <i className="fas fa-flag"></i> Denunciar Local
                    </button>
                )}
            </div>
        </div>
    );

    const renderAgenda = () => (
        <div className="space-y-4 animate-fade-in pt-2">
            {events.length > 0 ? (
                events.map(event => {
                    const eventDate = new Date(event.date);
                    return (
                    <div key={event.id} className="bg-white/5 rounded-xl border border-white/5 overflow-hidden flex relative">
                        <div className="w-24 bg-slate-800 relative shrink-0">
                            {event.imageUrl && <img src={event.imageUrl} alt={event.title} className="w-full h-full object-cover opacity-60" />}
                            <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/40 backdrop-blur-[2px]">
                                <span className="text-lg font-bold text-white">{eventDate.getDate()}</span>
                                <span className="text-[10px] uppercase font-bold text-slate-300">
                                    {eventDate.toLocaleString('pt-BR', { month: 'short' }).replace('.', '')}
                                </span>
                            </div>
                        </div>
                        <div className="p-4 flex-1 min-w-0">
                            <div className="flex items-start justify-between gap-2">
                                <span className="text-[10px] font-bold text-dirole-primary bg-dirole-primary/10 px-2 py-0.5 rounded uppercase tracking-wider mb-1 inline-block">
                                    {event.category}
                                </span>
                                {isOwner && (
                                    <button
                                        type="button"
                                        aria-label="Remover evento"
                                        onClick={async () => {
                                            const ok = await deleteLocationEvent(event.id);
                                            if (ok) {
                                                setEvents((prev) => prev.filter((e) => e.id !== event.id));
                                                onShowToast?.('Evento removido', 'A agenda foi atualizada.', 'success');
                                            }
                                        }}
                                        className="text-slate-500 hover:text-red-400 p-1"
                                    >
                                        <i className="fas fa-trash-alt text-xs"></i>
                                    </button>
                                )}
                            </div>
                            <h4 className="font-bold text-white text-lg leading-tight break-words">{event.title}</h4>
                            <p className="text-xs text-slate-400 mt-1 break-words">{event.description}</p>
                        </div>
                    </div>
                );})
            ) : (
                <div className="flex flex-col items-center justify-center py-16 px-6 text-center bg-white/[0.02] border border-white/5 rounded-3xl animate-fade-in">
                    <div className="w-16 h-16 bg-slate-800/30 rounded-full flex items-center justify-center mb-6 text-3xl">
                        📅
                    </div>
                    <h4 className="text-white font-black uppercase tracking-widest text-sm mb-2">Programação em Breve</h4>
                    <p className="text-[10px] text-slate-500 max-w-[200px] font-medium leading-relaxed uppercase tracking-wider">
                        Estamos alinhando os melhores eventos para este local. Fique de olho!
                    </p>
                </div>
            )}
        </div>
    );

    const renderGallery = () => (
        <div className="animate-fade-in pt-2">
            <div className="grid grid-cols-3 gap-1">
                {gallery.map(item => (
                    <div key={item.id} className="relative aspect-square group overflow-hidden bg-slate-800 rounded-lg">
                        <button
                            type="button"
                            onClick={() => setLightboxImage(item.imageUrl)}
                            aria-label={`Ampliar foto de ${item.userName}`}
                            className="w-full h-full block"
                        >
                            <img src={item.imageUrl} alt={`Foto de ${item.userName}`} loading="lazy" decoding="async" className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-110" />
                        </button>

                        <button
                            type="button"
                            aria-label="Denunciar foto"
                            onClick={() => onReport && onReport(item.id, 'photo', 'Foto da Galeria')}
                            className="absolute top-1 right-1 bg-black/60 text-white w-6 h-6 rounded-full flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                            title="Denunciar Foto"
                        >
                            <i className="fas fa-flag text-[10px]"></i>
                        </button>

                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-2 pointer-events-none">
                            <div className="flex items-center gap-1.5 min-w-0">
                                <UserAvatar avatar={item.userAvatar} size="xs" className="w-5 h-5 shrink-0" />
                                <span className="text-[10px] text-white truncate">{item.userName}</span>
                            </div>
                        </div>
                    </div>
                ))}
            </div>
            {gallery.length === 0 && (
                <div className="flex flex-col items-center justify-center py-16 px-6 text-center bg-white/[0.02] border border-white/5 rounded-3xl animate-fade-in">
                    <div className="w-16 h-16 bg-slate-800/30 rounded-full flex items-center justify-center mb-6 text-3xl opacity-50">
                        📸
                    </div>
                    <h4 className="text-white font-black uppercase tracking-widest text-sm mb-2">Sem Flash ainda</h4>
                    <p className="text-[10px] text-slate-500 max-w-[180px] font-medium leading-relaxed uppercase tracking-wider">
                        Seja o primeiro a registrar a vibe deste rolê!
                    </p>
                </div>
            )}
            <div className="mt-4 text-center">
                <input
                    ref={galleryInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={async (e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (!file || !location) return;
                        if (!currentUser || currentUser.id.startsWith('guest_')) {
                            onShowToast?.('Login Necessário', 'Faça login para adicionar fotos à galeria.', 'info');
                            return;
                        }
                        if (location.id.startsWith('temp_')) {
                            onShowToast?.('Local ainda não salvo', 'Faça um check-in primeiro para habilitar a galeria deste local.', 'info');
                            return;
                        }
                        setIsUploadingGallery(true);
                        try {
                            const uploaded = await uploadGalleryPhoto(location.id, currentUser, file);
                            if (uploaded) {
                                setGallery((prev) => [uploaded, ...prev]);
                                onShowToast?.('Foto Enviada! 📸', 'Sua foto já aparece na galeria do local.', 'success');
                            } else {
                                onShowToast?.('Erro no Envio', 'Não foi possível enviar a foto. Tente novamente.', 'error');
                            }
                        } catch (uploadErr) {
                            const msg = uploadErr instanceof Error ? uploadErr.message : 'Não foi possível enviar a foto. Tente novamente.';
                            onShowToast?.('Erro no Envio', msg, 'error');
                        } finally {
                            setIsUploadingGallery(false);
                        }
                    }}
                />
                <button
                    type="button"
                    disabled={isUploadingGallery}
                    onClick={() => { triggerHaptic(); galleryInputRef.current?.click(); }}
                    className="text-xs text-dirole-primary border border-dirole-primary/30 rounded-full px-4 py-2 hover:bg-dirole-primary/10 transition-colors disabled:opacity-50"
                >
                    <i className={`fas ${isUploadingGallery ? 'fa-circle-notch fa-spin' : 'fa-camera'} mr-2`}></i>
                    {isUploadingGallery ? 'Enviando...' : 'Adicionar Foto'}
                </button>
            </div>
        </div>
    );

    const renderStories = () => (
        <div className="space-y-4 animate-fade-in">
            {stories.length === 0 ? (
                <div className="text-center py-12">
                    <i className="fas fa-camera text-slate-600 text-4xl mb-3"></i>
                    <p className="text-slate-400 text-sm">Nenhum story ativo neste local</p>
                    <p className="text-slate-500 text-xs mt-1">Stories expiram em 6 horas</p>
                </div>
            ) : (
                <div className="grid grid-cols-3 gap-3">
                    {stories.map((story, idx) => (
                        <button
                            key={story.id}
                            onClick={() => {
                                triggerHaptic();
                                setStoryInitialIndex(idx);
                                setIsStoryViewerOpen(true);
                            }}
                            className="relative aspect-[9/16] rounded-2xl overflow-hidden border-2 border-purple-500 hover:scale-105 transition-transform"
                        >
                            <img
                                src={story.photoUrl}
                                alt="Story"
                                className="w-full h-full object-cover"
                            />
                            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 to-transparent p-2">
                                <p className="text-white text-xs font-bold truncate">{story.userNickname || story.userName}</p>
                            </div>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );

    const handleSaveOwnerChanges = async () => {
        setIsSavingOwner(true);
        try {
            const success = await updateLocationDetails(location.id, {
                officialDescription: editDesc,
                instagram: editInsta,
                whatsapp: editWpp,
                isOpen: editIsOpen
            });
            if (success) {
                onShowToast?.("Sucesso", "Informações atualizadas!", "success");
            } else {
                onShowToast?.("Erro", "Não foi possível salvar as alterações.", "error");
            }
        } catch {
            onShowToast?.("Erro", "Não foi possível salvar as alterações.", "error");
        } finally {
            setIsSavingOwner(false);
        }
    };

    const renderOwnerDashboard = () => (
        <div className="space-y-6 animate-fade-in pt-2 pb-6">
            <div className="bg-gradient-to-br from-yellow-500/10 to-yellow-600/5 border border-yellow-500/30 rounded-2xl p-5 shadow-lg">
                <div className="flex items-center gap-3 mb-4 border-b border-yellow-500/20 pb-4">
                    <div className="w-12 h-12 bg-yellow-500/20 text-yellow-500 rounded-full flex items-center justify-center text-xl shadow-inner">
                        <i className="fas fa-crown"></i>
                    </div>
                    <div>
                        <h3 className="text-white font-black text-lg uppercase tracking-wider">Painel do Proprietário</h3>
                        <p className="text-[10px] font-bold text-yellow-500/80 uppercase tracking-widest">Acesso Exclusivo</p>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-6">
                    <div className="bg-black/30 rounded-xl p-3 border border-white/5">
                        <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Avaliações Recentes</span>
                        <div className="text-xl font-black text-white flex items-center gap-2">
                            {location.stats.reviewCount}
                            <span className="text-[10px] text-green-500">últimas 6h</span>
                        </div>
                    </div>
                    <div className="bg-black/30 rounded-xl p-3 border border-white/5">
                        <span className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-1">Avaliação Média</span>
                        <div className="text-xl font-black text-white flex items-center gap-2">
                            {location.stats.reviewCount > 0 ? ((location.stats.avgVibe + location.stats.avgCrowd) / 2).toFixed(1) : '-'} / 3.0
                            <span className="text-yellow-500 text-sm"><i className="fas fa-star"></i></span>
                        </div>
                    </div>
                </div>

                <div className="space-y-4">
                    <h4 className="text-xs font-black text-slate-300 uppercase tracking-[0.2em]">Editar Informações Públicas</h4>

                    <div>
                        <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2 ml-1">Descrição Oficial (Mostrada na Visão Geral)</label>
                        <textarea
                            value={editDesc}
                            onChange={(e) => setEditDesc(e.target.value)}
                            rows={3}
                            placeholder="Descreva seu estabelecimento..."
                            className="w-full bg-black/30 border border-white/10 rounded-xl p-4 text-sm text-white placeholder-slate-700 focus:outline-none focus:border-yellow-500 transition-colors resize-none"
                        ></textarea>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                        <div>
                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2 ml-1">Instagram (@)</label>
                            <input
                                type="text"
                                value={editInsta}
                                onChange={(e) => setEditInsta(e.target.value)}
                                placeholder="SEUBAR"
                                className="w-full bg-black/30 border border-white/10 rounded-xl p-3 text-sm text-white placeholder-slate-700 focus:outline-none focus:border-yellow-500 transition-colors"
                            />
                        </div>
                        <div>
                            <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-2 ml-1">WhatsApp</label>
                            <input
                                type="text"
                                value={editWpp}
                                onChange={(e) => setEditWpp(e.target.value)}
                                placeholder="(41) 99999-9999"
                                className="w-full bg-black/30 border border-white/10 rounded-xl p-3 text-sm text-white placeholder-slate-700 focus:outline-none focus:border-yellow-500 transition-colors"
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-between bg-black/30 border border-white/10 rounded-xl p-4">
                        <div>
                            <span className="block text-sm font-bold text-white uppercase tracking-wider">Status do Local</span>
                            <span className="text-[10px] font-medium text-slate-500">Forçar aberto/fechado agora</span>
                        </div>
                        <button
                            onClick={() => { triggerHaptic(); setEditIsOpen(!editIsOpen); }}
                            className={`w-14 h-8 rounded-full transition-all relative ${editIsOpen ? 'bg-green-500' : 'bg-red-500'}`}
                        >
                            <div className={`w-6 h-6 bg-white rounded-full shadow-lg absolute top-1 transition-all ${editIsOpen ? 'left-7' : 'left-1'}`}></div>
                        </button>
                    </div>

                    <button
                        type="button"
                        onClick={() => { triggerHaptic(); handleSaveOwnerChanges(); }}
                        disabled={isSavingOwner}
                        className="w-full bg-yellow-500 hover:bg-yellow-400 text-black font-black uppercase tracking-[0.2em] py-4 rounded-xl transition-all shadow-lg active:scale-95 text-xs flex items-center justify-center gap-2 mt-4"
                    >
                        {isSavingOwner ? (
                            <><div className="w-3 h-3 border-2 border-black/30 border-t-black rounded-full animate-spin"></div> SALVANDO...</>
                        ) : (
                            <><i className="fas fa-save"></i> SALVAR ALTERAÇÕES</>
                        )}
                    </button>
                </div>
            </div>

            {/* Owner Event Creation (Agenda CRUD) */}
            <div className="bg-white/[0.03] border border-white/10 rounded-2xl p-5 space-y-3">
                <h4 className="text-xs font-black text-white uppercase tracking-widest flex items-center gap-2">
                    <i className="fas fa-calendar-plus text-dirole-primary"></i>
                    Novo Evento na Agenda
                </h4>
                <input
                    type="text"
                    value={newEventTitle}
                    onChange={(e) => setNewEventTitle(e.target.value)}
                    placeholder="Nome do evento (ex: Samba ao Vivo)"
                    className="w-full bg-black/30 border border-white/10 rounded-xl p-3 text-sm text-white placeholder-slate-600 focus:outline-none focus:border-dirole-primary"
                />
                <div className="grid grid-cols-2 gap-2">
                    <input
                        type="datetime-local"
                        value={newEventDate}
                        onChange={(e) => setNewEventDate(e.target.value)}
                        className="w-full bg-black/30 border border-white/10 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-dirole-primary"
                    />
                    <select
                        value={newEventCategory}
                        onChange={(e) => setNewEventCategory(e.target.value)}
                        className="w-full bg-black/30 border border-white/10 rounded-xl p-3 text-xs text-white focus:outline-none focus:border-dirole-primary"
                    >
                        <option value="Show">Show</option>
                        <option value="DJ / Festa">DJ / Festa</option>
                        <option value="Happy Hour">Happy Hour</option>
                        <option value="Promoção">Promoção</option>
                    </select>
                </div>
                <textarea
                    value={newEventDesc}
                    onChange={(e) => setNewEventDesc(e.target.value)}
                    placeholder="Detalhes (atrações, promoção, entrada)..."
                    rows={2}
                    className="w-full bg-black/30 border border-white/10 rounded-xl p-3 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-dirole-primary resize-none"
                />
                <button
                    type="button"
                    disabled={isCreatingEvent || !newEventTitle.trim() || !newEventDate}
                    onClick={async () => {
                        setIsCreatingEvent(true);
                        try {
                            const created = await createLocationEvent(location.id, {
                                title: newEventTitle,
                                date: newEventDate,
                                category: newEventCategory,
                                description: newEventDesc,
                            });
                            if (created) {
                                setEvents((prev) => [...prev, created].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()));
                                setNewEventTitle('');
                                setNewEventDate('');
                                setNewEventDesc('');
                                onShowToast?.('Evento publicado!', 'Já está visível na aba Agenda.', 'success');
                            } else {
                                onShowToast?.('Erro', 'Não foi possível criar o evento.', 'error');
                            }
                        } finally {
                            setIsCreatingEvent(false);
                        }
                    }}
                    className="w-full bg-dirole-primary hover:bg-dirole-primary/80 text-white font-black uppercase tracking-widest py-3 rounded-xl text-xs transition-all disabled:opacity-40"
                >
                    {isCreatingEvent ? 'Publicando...' : 'Publicar Evento'}
                </button>
            </div>

            {/* Owner Flash Coupons & Table QR Poster */}
            <div className="bg-emerald-500/[0.06] border border-emerald-500/25 rounded-2xl p-5 space-y-3">
                <h4 className="text-xs font-black text-emerald-300 uppercase tracking-widest flex items-center gap-2">
                    <i className="fas fa-ticket-alt"></i>
                    Cupom Relâmpago (QR Code)
                </h4>
                <input
                    type="text"
                    value={newCouponTitle}
                    onChange={(e) => setNewCouponTitle(e.target.value)}
                    placeholder="Ex: Chopp em Dobro até 22h"
                    className="w-full bg-black/30 border border-white/10 rounded-xl p-3 text-sm text-white placeholder-slate-500"
                />
                <div className="grid grid-cols-2 gap-2">
                    <input
                        type="text"
                        value={newCouponDesc}
                        onChange={(e) => setNewCouponDesc(e.target.value)}
                        placeholder="Regra (ex: Mostre ao garçom)"
                        className="bg-black/30 border border-white/10 rounded-xl p-3 text-xs text-white placeholder-slate-500"
                    />
                    <select
                        value={newCouponHours}
                        onChange={(e) => setNewCouponHours(Number(e.target.value))}
                        className="bg-black/30 border border-white/10 rounded-xl p-3 text-xs text-white"
                    >
                        <option value={3}>Válido por 3h</option>
                        <option value={6}>Válido por 6h</option>
                        <option value={12}>Válido por 12h</option>
                        <option value={24}>Válido por 24h</option>
                    </select>
                </div>
                <button
                    type="button"
                    disabled={isCreatingCoupon || !newCouponTitle.trim() || !currentUser}
                    onClick={async () => {
                        if (!currentUser) return;
                        setIsCreatingCoupon(true);
                        try {
                            const created = await createLocationCoupon(location.id, currentUser.id, {
                                title: newCouponTitle,
                                description: newCouponDesc,
                                hoursValid: newCouponHours,
                            });
                            if (created) {
                                setCoupons((prev) => [created, ...prev]);
                                setNewCouponTitle('');
                                setNewCouponDesc('');
                                onShowToast?.('Cupom publicado! 🎟️', 'Já aparece em destaque para os usuários.', 'success');
                            }
                        } finally {
                            setIsCreatingCoupon(false);
                        }
                    }}
                    className="w-full bg-emerald-500 text-black font-black uppercase tracking-widest py-3 rounded-xl text-xs disabled:opacity-40"
                >
                    {isCreatingCoupon ? 'Criando...' : 'Ativar Cupom Relâmpago'}
                </button>

                {coupons.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-white/10">
                        {coupons.map((c) => (
                            <div key={c.id} className="flex items-center justify-between bg-black/30 rounded-xl px-3 py-2 text-xs">
                                <span className="text-white font-bold truncate">{c.title} ({c.code})</span>
                                <button
                                    type="button"
                                    onClick={async () => {
                                        const ok = await deleteLocationCoupon(c.id);
                                        if (ok) setCoupons((prev) => prev.filter((x) => x.id !== c.id));
                                    }}
                                    className="text-red-400 hover:text-red-300 px-2"
                                >
                                    <i className="fas fa-trash-alt"></i>
                                </button>
                            </div>
                        ))}
                    </div>
                )}

                <button
                    type="button"
                    onClick={async () => {
                        triggerHaptic();
                        const ok = await downloadTableQrPoster(location);
                        if (ok) onShowToast?.('Plaquinha gerada! 🖨️', 'PNG pronto para imprimir nas mesas/balcão.', 'success');
                    }}
                    className="w-full py-3 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2"
                >
                    <i className="fas fa-qrcode"></i> Baixar Plaquinha QR de Mesa (PNG)
                </button>
            </div>
        </div>
    );

    return (
        <div className="fixed inset-0 z-[500] flex items-end sm:items-center justify-center pointer-events-none sm:p-4">
            <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] pointer-events-auto transition-opacity duration-500" onClick={onClose}></div>

            <div className="bg-[#0f0518] w-full max-w-lg rounded-t-[2.5rem] sm:rounded-[2rem] border-t border-white/10 shadow-[0_-10px_40px_rgba(0,0,0,0.8)] pointer-events-auto animate-slide-up flex flex-col h-[90vh] sm:h-[85vh] overflow-hidden relative isolate">

                {/* Grabber Handle */}
                <div className="absolute top-3 left-1/2 -translate-x-1/2 w-12 h-1 bg-white/20 rounded-full z-50"></div>

                <div className="relative h-64 shrink-0">
                    <img src={location.imageUrl} alt={location.name} className="w-full h-full object-cover" />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0f0518] via-[#0f0518]/60 to-transparent"></div>

                    <button onClick={onClose} className="absolute top-4 right-4 w-9 h-9 bg-black/20 hover:bg-black/50 rounded-full flex items-center justify-center text-white backdrop-blur-md transition-all border border-white/10">
                        <i className="fas fa-times"></i>
                    </button>

                    <div className="absolute bottom-4 left-6 right-6">
                        <div className="flex justify-between items-end">
                            <div className="flex-1 pr-4">
                                <div className="flex items-center gap-2 mb-2">
                                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${location.verified ? 'text-dirole-primary bg-dirole-primary/10 border-dirole-primary/20' : 'text-slate-400 bg-slate-800/50 border-white/10'}`}>
                                        {location.type}
                                    </span>
                                    <span className="text-xs font-black text-slate-500 tracking-[0.2em] ml-2">
                                        {'$'.repeat(Math.max(1, Math.min(3, Math.round(location.stats.avgPrice || 1))))}
                                    </span>
                                    {location.verified && <span className="text-[10px] text-green-400 font-bold flex items-center gap-1"><i className="fas fa-check-circle"></i> Oficial</span>}
                                </div>
                                <h2 className="text-4xl font-black text-white leading-none tracking-tight mb-2">{location.name}</h2>
                                <p className="text-sm text-slate-300 font-medium truncate opacity-80">{location.address}</p>
                            </div>
                            <div className="text-center bg-white/5 rounded-2xl p-3 backdrop-blur-md border border-white/5 min-w-[70px]">
                                <span className="block text-2xl font-black text-white">{location.stats.reviewCount}</span>
                                <span className="text-[9px] text-slate-400 font-bold uppercase tracking-wide">Reviews</span>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="px-6 border-b border-white/5 flex gap-6 text-sm font-bold shrink-0 bg-[#0f0518]/50 backdrop-blur-md sticky top-0 z-40 overflow-x-auto no-scrollbar whitespace-nowrap">
                    <button
                        onClick={() => setActiveTab('overview')}
                        className={`py-4 relative transition-colors tracking-wide ${activeTab === 'overview' ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                        VISÃO GERAL
                        {activeTab === 'overview' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-dirole-primary to-dirole-secondary shadow-[0_0_15px_#8b5cf6]"></div>}
                    </button>
                    {isOwner && (
                        <button
                            onClick={() => setActiveTab('owner')}
                            className={`py-4 relative transition-colors tracking-wide font-black ${activeTab === 'owner' ? 'text-yellow-500' : 'text-slate-500 hover:text-yellow-500/50'}`}
                        >
                            PAINEL
                            {activeTab === 'owner' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-yellow-500 shadow-[0_0_15px_#eab308]"></div>}
                        </button>
                    )}
                    {location.isOfficial && (
                        <button
                            onClick={() => setActiveTab('agenda')}
                            className={`py-4 relative transition-colors tracking-wide ${activeTab === 'agenda' ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}
                        >
                            AGENDA
                            {activeTab === 'agenda' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-dirole-primary to-dirole-secondary shadow-[0_0_15px_#8b5cf6]"></div>}
                        </button>
                    )}
                    <button
                        onClick={() => setActiveTab('gallery')}
                        className={`py-4 relative transition-colors tracking-wide ${activeTab === 'gallery' ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                        FOTOS
                        {activeTab === 'gallery' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-dirole-primary to-dirole-secondary shadow-[0_0_15px_#8b5cf6]"></div>}
                    </button>
                    <button
                        onClick={() => { triggerHaptic(); setActiveTab('stories'); }}
                        className={`py-4 relative transition-colors tracking-wide ${activeTab === 'stories' ? 'text-white' : 'text-slate-500 hover:text-slate-300'}`}
                    >
                        STORIES {stories.length > 0 && `(${stories.length})`}
                        {activeTab === 'stories' && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-gradient-to-r from-purple-500 to-pink-500 shadow-[0_0_15px_#a855f7]"></div>}
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto px-6 pb-56 pt-6 custom-scrollbar">
                    {activeTab === 'overview' && renderOverview()}
                    {activeTab === 'owner' && isOwner && renderOwnerDashboard()}
                    {activeTab === 'agenda' && location.isOfficial && renderAgenda()}
                    {activeTab === 'gallery' && renderGallery()}
                    {activeTab === 'stories' && renderStories()}
                </div>

                {/* Floating Bottom Bar */}
                <div className="absolute bottom-0 left-0 right-0 p-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] bg-gradient-to-t from-[#0f0518] via-[#0f0518] to-transparent z-50">
                    <div className="flex flex-col gap-2">
                        {/* Row 1: Quick Actions (Icons Only / Brand Logos) */}
                        <div className="grid grid-cols-5 gap-2">
                            <a
                                href={uberLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => triggerHaptic()}
                                className="h-14 bg-black border border-white/10 rounded-xl flex items-center justify-center active:scale-95 transition-all hover:bg-slate-900 group relative overflow-hidden"
                            >
                                <svg role="img" viewBox="0 0 24 24" className="w-8 h-8 fill-white group-hover:scale-110 transition-transform" xmlns="http://www.w3.org/2000/svg">
                                    <path d="M0 7.97v4.958c0 1.867 1.302 3.101 3 3.101.826 0 1.562-.316 2.094-.87v.736H6.27V7.97H5.082v4.888c0 1.257-.85 2.106-1.947 2.106-1.11 0-1.946-.827-1.946-2.106V7.971H0zm7.44 0v7.925h1.13v-.725c.521.532 1.257.86 2.06.86a3.006 3.006 0 0 0 3.034-3.01 3.01 3.01 0 0 0-3.033-3.024 2.86 2.86 0 0 0-2.049.861V7.971H7.439zm9.869 2.038c-1.687 0-2.965 1.37-2.965 3 0 1.72 1.334 3.01 3.066 3.01 1.053 0 1.913-.463 2.49-1.233l-.826-.611c-.43.577-.996.847-1.664.847-.973 0-1.753-.7-1.912-1.64h4.697v-.373c0-1.72-1.222-3-2.886-3zm6.295.068c-.634 0-1.098.294-1.381.758v-.713h-1.131v5.774h1.142V12.61c0-.894.544-1.47 1.291-1.47H24v-1.065h-.396zm-6.319.928c.85 0 1.564.588 1.756 1.47H15.52c.203-.882.916-1.47 1.765-1.47zm-6.732.012c1.086 0 1.98.883 1.98 2.004a1.993 1.993 0 0 1-1.98 2.001A1.989 1.989 0 0 1 8.56 13.02a1.99 1.99 0 0 1 1.992-2.004z" />
                                </svg>
                            </a>
                            <a
                                href={`https://99app.com/route?end_lat=${location.latitude}&end_lng=${location.longitude}&end_name=${encodeURIComponent(location.name)}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => {
                                    e.preventDefault();
                                    triggerHaptic();
                                    const fallbackUrl = `https://99app.com/route?end_lat=${location.latitude}&end_lng=${location.longitude}&end_name=${encodeURIComponent(location.name)}`;
                                    window.open(`taxis99://call?end_lat=${location.latitude}&end_lng=${location.longitude}&end_name=${encodeURIComponent(location.name)}`, '_system');
                                    // Fallback only if app did not open (page remained visible)
                                    let timer: number | undefined;
                                    const onVisibility = () => {
                                        if (document.hidden && timer) {
                                            window.clearTimeout(timer);
                                            timer = undefined;
                                            document.removeEventListener('visibilitychange', onVisibility);
                                        }
                                    };
                                    document.addEventListener('visibilitychange', onVisibility);
                                    timer = window.setTimeout(() => {
                                        document.removeEventListener('visibilitychange', onVisibility);
                                        if (!document.hidden) {
                                            window.open(fallbackUrl, '_blank', 'noopener,noreferrer');
                                        }
                                    }, 600);
                                }}
                                className="h-14 bg-[#FFDA00] border border-yellow-500/50 rounded-xl flex items-center justify-center active:scale-95 transition-all hover:bg-yellow-400 text-black group overflow-hidden"
                            >
                                <span className="text-xl font-black tracking-tighter group-hover:scale-110 transition-transform">99</span>
                            </a>
                            <a
                                href={`https://www.google.com/maps/dir/?api=1&destination=${location.latitude},${location.longitude}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`Abrir rota no Google Maps para ${location.name}`}
                                onClick={() => triggerHaptic()}
                                className="h-14 bg-slate-800/80 backdrop-blur border border-white/10 rounded-xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-all hover:bg-slate-800 text-white"
                            >
                                <i className="fas fa-directions text-lg text-emerald-400"></i>
                                <span className="text-[8px] font-bold uppercase text-slate-400">Rota</span>
                            </a>
                            <button
                                onClick={handleShare}
                                className="h-14 bg-slate-800/80 backdrop-blur border border-white/10 rounded-xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-all hover:bg-slate-800 text-white"
                            >
                                <i className="fas fa-share-alt text-lg"></i>
                                <span className="text-[8px] font-bold uppercase text-slate-400">Enviar</span>
                            </button>
                            <button
                                onClick={() => { if (onInvite) onInvite(location); }}
                                className="h-14 bg-slate-800/80 backdrop-blur border border-white/10 rounded-xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition-all hover:bg-slate-800 text-white"
                            >
                                <i className="fas fa-user-plus text-lg"></i>
                                <span className="text-[8px] font-bold uppercase text-slate-400">Convidar</span>
                            </button>
                        </div>

                        {/* Row 2: Main Actions (Compact) */}
                        <div className="flex gap-2">
                            {onPostStory && (
                                <button
                                    onClick={() => { triggerHaptic(); onPostStory(location); }}
                                    disabled={!canPostStory}
                                    className={`flex-1 ${!canPostStory ? 'bg-slate-800 text-slate-500 border-white/5 cursor-not-allowed grayscale' : 'bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-lg'} font-black py-3.5 rounded-xl active:scale-95 transition-all flex items-center justify-center gap-2 border border-white/10 text-[10px] uppercase tracking-wider`}
                                >
                                    <i className="fas fa-camera text-sm"></i>
                                    {!userLocation ? 'Ative o GPS' : isTooFar ? 'Longe' : 'Postar Story'}
                                </button>
                            )}

                            <button
                                onClick={() => { triggerHaptic(); onClose(); onCheckIn(location); }}
                                disabled={isTooFar}
                                className={`flex-[1.5] ${isTooFar ? 'bg-slate-800 text-slate-500 border-white/5 cursor-not-allowed grayscale shadow-none' : 'bg-gradient-to-r from-dirole-primary to-dirole-secondary text-white shadow-lg'} font-black py-3.5 rounded-xl active:scale-95 transition-all flex items-center justify-center gap-2 border border-white/10 text-[10px] uppercase tracking-wider`}
                            >
                                <i className="fas fa-edit text-sm"></i>
                                {isTooFar ? 'Longe demais' : 'Check-in Detalhado'}
                            </button>
                        </div>
                    </div>
                    {isTooFar && (
                        <p className="text-center text-[9px] font-black text-red-500/80 uppercase tracking-widest mt-2">
                            Fora de alcance ({Math.round(distance || 0)}m)
                        </p>
                    )}
                </div>

                {/* Story Viewer (portaled to document.body so modal transform doesn't clip fixed fullscreen) */}
                {isStoryViewerOpen && stories.length > 0 && createPortal(
                    <StoryViewer
                        isOpen={isStoryViewerOpen}
                        stories={stories}
                        initialIndex={storyInitialIndex}
                        currentUserId={getUserProfile()?.id || ''}
                        onClose={() => setIsStoryViewerOpen(false)}
                        onStoryViewed={(storyId) => {
                            const user = getUserProfile();
                            if (user) markStoryAsViewed(storyId, user.id);
                        }}
                        onDeleteStory={async (storyId) => {
                            if (await showConfirm('Excluir este story?', { title: 'Excluir story', confirmLabel: 'Excluir', variant: 'danger' })) {
                                const ok = await deleteStory(storyId);
                                if (ok) {
                                    setStories((prev) => {
                                        const next = prev.filter((s) => s.id !== storyId);
                                        if (next.length === 0) setIsStoryViewerOpen(false);
                                        return next;
                                    });
                                    onShowToast?.('Story excluído', 'Seu story foi removido.', 'success');
                                }
                            }
                        }}
                    />,
                    document.body
                )}

                {/* Coupon QR Voucher Modal */}
                {activeVoucher && createPortal(
                    <CouponVoucherModal
                        coupon={activeVoucher}
                        locationName={location.name}
                        onClose={() => setActiveVoucher(null)}
                    />,
                    document.body
                )}

                {/* Gallery Fullscreen Lightbox */}
                {lightboxImage && createPortal(
                    <div
                        role="dialog"
                        aria-modal="true"
                        aria-label="Visualizar foto em tela cheia"
                        className="fixed inset-0 z-[9999] bg-black/95 flex items-center justify-center p-4"
                        onClick={() => setLightboxImage(null)}
                    >
                        <button
                            type="button"
                            aria-label="Fechar foto"
                            onClick={() => setLightboxImage(null)}
                            className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center"
                        >
                            <i className="fas fa-times"></i>
                        </button>
                        <img
                            src={lightboxImage}
                            alt="Foto ampliada"
                            className="max-w-full max-h-[85dvh] object-contain rounded-2xl"
                            onClick={(e) => e.stopPropagation()}
                        />
                    </div>,
                    document.body
                )}

            </div>
        </div >
    );
};
