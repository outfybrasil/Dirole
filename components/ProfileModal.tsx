
import React, { useState, useEffect, useRef } from 'react';
import { User } from '../types';
import { signOut, deleteCurrentAccount, updateUserPassword } from '../services/authService';
import { triggerHaptic, uploadAvatar, updateUserProfile, getBlockedUserProfiles, unblockUser } from '../services/mockService';
import { showAlert } from '../services/dialogService';
import { LEVEL_THRESHOLDS } from '../constants';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import UserAvatar from './UserAvatar';
import { getPerfModePreference, setPerfModePreference, isLowEndDevice, PerfMode } from '../services/perfMode';

interface ProfileModalProps {
    isOpen: boolean;
    currentUser: User | null;
    onSave: (user: User) => void;
    onClose: () => void;
    onOpenPrivacy: () => void;
    onOpenData?: () => void;
    onOpenFriends: (tab: 'my_friends' | 'requests' | 'search') => void;
    onOpenOwnerList?: () => void;
    onOpenAdmin?: () => void;
    onLogout?: () => void;
    onShowToast?: (message: string, type: 'success' | 'error' | 'info') => void;
}

const AVATARS = ['😎', '👽', '👾', '🦊', '🐯', '🦁', '🐷', '🦄', '🐝', '🤠', '🥳', '💃', '🕺', '🍻', '🌮', '🔥'];

export const ProfileModal: React.FC<ProfileModalProps> = ({
    isOpen,
    currentUser,
    onSave,
    onClose,
    onOpenPrivacy,
    onOpenData,
    onOpenFriends,
    onOpenOwnerList,
    onOpenAdmin,
    onLogout,
    onShowToast
}) => {
    const [perfMode, setPerfMode] = useState<PerfMode>(getPerfModePreference());
    const [name, setName] = useState('');
    const [nickname, setNickname] = useState('');
    const [avatar, setAvatar] = useState(AVATARS[0]);
    const [isSaving, setIsSaving] = useState(false);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const blobUrlRef = useRef<string | null>(null);

    // Deletion State
    const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
    const [deleteConfirmText, setDeleteConfirmText] = useState('');
    const [isDeleting, setIsDeleting] = useState(false);
    const [activeTab, setActiveTab] = useState<'stats' | 'edit' | 'settings'>('stats');
    const [blockedList, setBlockedList] = useState<Array<{ id: string; name: string; nickname?: string; avatar: string }>>([]);
    const [showBlocked, setShowBlocked] = useState(false);
    const [showChangePassword, setShowChangePassword] = useState(false);
    const [newPass, setNewPass] = useState('');
    const [isUpdatingPass, setIsUpdatingPass] = useState(false);

    useEffect(() => {
        if (!isOpen || activeTab !== 'settings' || !currentUser || currentUser.id.startsWith('guest_')) return;
        let active = true;
        void getBlockedUserProfiles(currentUser.id).then((list) => {
            if (active) setBlockedList(list);
        });
        return () => { active = false; };
    }, [isOpen, activeTab, currentUser]);

    const isGuest = currentUser?.id.startsWith('guest_');

    const currentLevel = LEVEL_THRESHOLDS.find(l => l.level === (currentUser?.level || 1)) || LEVEL_THRESHOLDS[0];
    const nextLevel = LEVEL_THRESHOLDS.find(l => l.level === (currentUser?.level || 1) + 1);
    const progressPercent = nextLevel && currentUser
        ? Math.min(100, Math.max(0, ((currentUser.xp - currentLevel.xp) / (nextLevel.xp - currentLevel.xp)) * 100))
        : 100;

    useEffect(() => {
        return () => {
            if (blobUrlRef.current) {
                URL.revokeObjectURL(blobUrlRef.current);
                blobUrlRef.current = null;
            }
        };
    }, []);

    useEffect(() => {
        if (!isOpen) {
            setShowDeleteConfirm(false);
            setDeleteConfirmText('');
            setIsDeleting(false);
            return;
        }
        if (currentUser) {
            setName(currentUser.name);
            setNickname(currentUser.nickname || '');
            setAvatar(currentUser.avatar || AVATARS[0]);
        }
    }, [currentUser, isOpen]);

    if (!isOpen) return null;

    const handleAvatarChange = (newAvatar: string) => {
        triggerHaptic();
        setAvatar(newAvatar);
    };

    const takePicture = async () => {
        try {
            let permissions = await Camera.checkPermissions();

            if (permissions.camera === 'prompt') {
                permissions = await Camera.requestPermissions();
            }

            if (permissions.camera !== 'granted') {
                if (onShowToast) onShowToast('Permissão da câmera necessária', 'error');
                else void showAlert('A permissão da câmera é necessária para tirar fotos.', { title: 'Permissão necessária' });
                return;
            }

            const image = await Camera.getPhoto({
                quality: 90,
                allowEditing: true,
                resultType: CameraResultType.Uri
            });

            if (image.webPath) {
                setAvatar(image.webPath);
            }
        } catch (e) {
            console.warn("Camera failed:", e);
            if (onShowToast) onShowToast('Não foi possível acessar a câmera', 'error');
        }
    };

    const handleWebFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;
        if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
        const url = URL.createObjectURL(file);
        blobUrlRef.current = url;
        setAvatar(url);
        e.target.value = '';
    };

    const pickFromGallery = async () => {
        if (!(window as any).Capacitor?.isNativePlatform?.()) {
            fileInputRef.current?.click();
            return;
        }
        try {
            const image = await Camera.getPhoto({
                quality: 90,
                allowEditing: true,
                resultType: CameraResultType.Uri,
                source: CameraSource.Photos
            });

            if (image.webPath) {
                setAvatar(image.webPath);
            }
        } catch (e) {
            console.warn("Gallery pick failed:", e);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        const trimmedName = name.trim();
        const trimmedNickname = nickname.trim();

        if (!trimmedName || !trimmedNickname || isSaving) {
            if (!trimmedNickname && onShowToast) {
                onShowToast('Informe um apelido válido.', 'error');
            }
            return;
        }

        setIsSaving(true);
        triggerHaptic();

        try {
            let finalAvatar = avatar;

            // 1. Upload do Avatar se for um caminho local (web blob ou Capacitor webPath)
            const isLocalPath = /^(blob:|file:|capacitor:|https?:\/\/localhost\/_capacitor_file_)/i.test(avatar);
            if (isLocalPath) {
                if (currentUser && !currentUser.id.startsWith('guest_')) {
                    try {
                        const uploadedUrl = await uploadAvatar(currentUser.id, avatar);
                        if (uploadedUrl) finalAvatar = uploadedUrl;
                    } catch (upErr) {
                        console.warn("[Profile] Falha no upload do avatar:", upErr);
                        finalAvatar = currentUser.avatar || '😎';
                        if (onShowToast) onShowToast("Não foi possível enviar a foto; mantivemos o avatar anterior.", 'error');
                    }
                } else {
                    // Guests cannot upload to Storage; avoid saving ephemeral blob: URLs to localStorage
                    finalAvatar = currentUser?.avatar && !currentUser.avatar.startsWith('blob:') ? currentUser.avatar : '😎';
                    if (onShowToast) onShowToast("Faça login para usar foto personalizada; visitantes usam emojis.", 'info');
                }
            }

            const updatedUser = {
                ...currentUser!,
                name: trimmedName,
                nickname: trimmedNickname,
                avatar: finalAvatar
            };

            // 2. Atualizar no Supabase primeiro (antes de gravar no localStorage)
            if (!updatedUser.id.startsWith('guest_')) {
                const result = await updateUserProfile(updatedUser.id, {
                    name: trimmedName,
                    nickname: trimmedNickname,
                    avatar: finalAvatar
                });

                if (!result.success) {
                    if (onShowToast) onShowToast(result.error || "Erro ao atualizar perfil", 'error');
                    setIsSaving(false);
                    return;
                }
            }

            // 3. Salvar localmente somente após confirmação
            localStorage.setItem('dirole_user_profile', JSON.stringify(updatedUser));

            // 4. Fechar e Atualizar App
            onSave(updatedUser);
            if (onClose) onClose();
            if (onShowToast) onShowToast("Perfil atualizado! 🚀", 'success');

        } catch (err: any) {
            console.error("[Profile] Erro crítico:", err);
            if (onShowToast) onShowToast("Erro ao salvar perfil", 'error');
        } finally {
            setIsSaving(false);
        }
    };

    const handleLogout = async () => {
        triggerHaptic();
        if (onLogout) {
            onLogout();
        } else {
            await signOut();
        }
        onClose();
    };

    const handleDeleteAccount = async () => {
        if (deleteConfirmText !== 'DELETAR' || isDeleting) return;
        setIsDeleting(true);
        try {
            if (currentUser && !currentUser.id.startsWith('guest_')) {
                await deleteCurrentAccount();
            } else {
                localStorage.removeItem('dirole_user_profile');
            }
            if (onLogout) {
                onLogout();
            } else {
                window.location.reload();
            }
            onClose();
        } catch (e: any) {
            console.error("Delete account flow failed:", e);
            if (onShowToast) {
                onShowToast("Não foi possível excluir a conta agora. Tente novamente mais tarde.", 'error');
            } else {
                void showAlert("Não foi possível excluir a conta agora. Tente novamente mais tarde.", { title: 'Erro', variant: 'danger' });
            }
        } finally {
            setIsDeleting(false);
        }
    };

    return (
        <div className="fixed inset-0 z-[500] flex items-end sm:items-center justify-center pointer-events-none">
            <div className="absolute inset-0 bg-black/60 backdrop-blur-[2px] pointer-events-auto transition-opacity" onClick={onClose}></div>
            <div className="bg-[#0f0518] w-full max-w-lg rounded-t-[2.5rem] sm:rounded-[2rem] border-t border-white/10 shadow-[0_-10px_40px_rgba(0,0,0,0.8)] pointer-events-auto animate-slide-up flex flex-col h-[90vh] sm:h-[80vh] overflow-hidden relative isolate">

                <div className="absolute top-3 left-1/2 -translate-x-1/2 w-12 h-1 bg-white/20 rounded-full z-50"></div>

                <div className="p-6 sm:p-8 pt-10 pb-4 relative z-10 flex justify-between items-center gap-3">
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                        <div className="relative shrink-0">
                            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full p-1 bg-gradient-to-tr from-dirole-primary to-dirole-secondary shadow-[0_0_20px_rgba(139,92,246,0.4)] flex items-center justify-center">
                                <UserAvatar
                                    avatar={avatar}
                                    className="border-2 border-slate-900 !w-full !h-full shadow-none"
                                />
                            </div>
                            {!isGuest && (
                                <div className="absolute -bottom-1 -right-1 bg-yellow-500 text-black font-black text-[10px] px-2.5 py-1 rounded-full shadow-lg border-2 border-[#0f0518] whitespace-nowrap">
                                    LVL {currentUser?.level || 1}
                                </div>
                            )}
                        </div>
                        <div className="min-w-0 flex-1">
                            <h2 className="text-xl sm:text-2xl font-black text-white leading-tight tracking-tighter italic uppercase truncate">{nickname || name || 'Paparazzo'}</h2>
                            <p className="text-dirole-secondary font-black text-[10px] tracking-[0.2em] uppercase mt-1 truncate">
                                {isGuest ? 'CONVIDADO' : currentLevel.label.toUpperCase()}
                            </p>
                        </div>
                    </div>

                    <button
                        type="button"
                        aria-label="Fechar perfil"
                        onClick={() => { triggerHaptic(); onClose(); }}
                        className="w-10 h-10 shrink-0 flex items-center justify-center rounded-full bg-white/5 text-slate-400 hover:text-white hover:bg-white/10 transition-all active:scale-90"
                    >
                        <i className="fas fa-times"></i>
                    </button>
                </div>

                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    <div className="px-8 mb-6 mt-2">
                        <div className="flex bg-white/5 p-1.5 rounded-2xl border border-white/5 relative">
                            <div
                                className="absolute top-1.5 bottom-1.5 transition-all duration-300 ease-out bg-white/10 rounded-xl"
                                style={{
                                    width: 'calc(33.33% - 4px)',
                                    left: activeTab === 'stats' ? '6px' : activeTab === 'edit' ? 'calc(33.33% + 4px)' : 'calc(66.66% + 2px)'
                                }}
                            />
                            <button
                                onClick={() => setActiveTab('stats')}
                                className={`flex-1 relative z-10 py-2.5 text-[10px] font-black uppercase tracking-wider transition-colors ${activeTab === 'stats' ? 'text-white' : 'text-slate-500'}`}
                            >
                                <i className="fas fa-chart-line mr-2"></i>Status
                            </button>
                            <button
                                onClick={() => setActiveTab('edit')}
                                className={`flex-1 relative z-10 py-2.5 text-[10px] font-black uppercase tracking-wider transition-colors ${activeTab === 'edit' ? 'text-white' : 'text-slate-500'}`}
                            >
                                <i className="fas fa-pen mr-2"></i>Perfil
                            </button>
                            <button
                                onClick={() => setActiveTab('settings')}
                                className={`flex-1 relative z-10 py-2.5 text-[10px] font-black uppercase tracking-wider transition-colors ${activeTab === 'settings' ? 'text-white' : 'text-slate-500'}`}
                            >
                                <i className="fas fa-cog mr-2"></i>Ajustes
                            </button>
                        </div>
                    </div>

                    <div className="px-8 pb-10">
                        {showDeleteConfirm ? (
                            <div className="bg-red-500/5 border border-red-500/20 rounded-3xl p-6 animate-fade-in">
                                <div className="flex items-center gap-3 mb-4">
                                    <i className="fas fa-exclamation-triangle text-red-500 text-xl"></i>
                                    <h3 className="text-red-500 font-black text-sm uppercase tracking-widest">Zona de Perigo</h3>
                                </div>
                                <p className="text-xs text-slate-400 mb-6 leading-relaxed">
                                    Tem certeza? Isso apagará <strong>permanentemente</strong> seu perfil, pontos, amigos e dados. Essa ação não pode ser desfeita.
                                </p>
                                <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-2">Confirme digitando <strong>DELETAR</strong>:</label>
                                <input
                                    type="text"
                                    value={deleteConfirmText}
                                    onChange={(e) => setDeleteConfirmText(e.target.value)}
                                    className="w-full bg-white/5 border border-red-500/20 rounded-2xl p-4 text-white mb-6 focus:border-red-500 focus:outline-none focus:bg-red-500/5 transition-all text-sm font-bold placeholder-slate-700"
                                    placeholder="DELETAR"
                                />
                                <div className="flex gap-3">
                                    <button
                                        onClick={() => setShowDeleteConfirm(false)}
                                        className="flex-1 bg-white/5 hover:bg-white/10 text-white font-black text-[11px] uppercase tracking-widest py-4 rounded-2xl transition-all"
                                    >
                                        Cancelar
                                    </button>
                                    <button
                                        onClick={handleDeleteAccount}
                                        disabled={deleteConfirmText !== 'DELETAR' || isDeleting}
                                        className="flex-1 bg-red-600 hover:bg-red-500 text-white font-black text-[11px] uppercase tracking-widest py-4 rounded-2xl disabled:opacity-30 disabled:grayscale transition-all shadow-lg shadow-red-900/40"
                                    >
                                        {isDeleting ? 'Excluindo...' : 'Excluir Conta'}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="animate-fade-in">
                                {activeTab === 'stats' && (
                                    <div className="space-y-8">
                                        {!isGuest && (
                                            <div className="bg-white/5 p-6 rounded-[2rem] border border-white/5">
                                                <div className="flex justify-between items-end mb-3">
                                                    <div>
                                                        <p className="text-[9px] font-black text-slate-500 uppercase tracking-widest mb-1">Seu Progresso</p>
                                                        <span className="text-lg font-black text-white uppercase tracking-tight">Nível {currentUser?.level || 1}</span>
                                                    </div>
                                                    <span className="text-[10px] font-black text-dirole-primary bg-dirole-primary/10 px-3 py-1.5 rounded-full uppercase">
                                                        {currentUser?.xp || 0} / {nextLevel ? nextLevel.xp : 'MAX'} XP
                                                    </span>
                                                </div>
                                                <div className="h-2.5 bg-black/40 rounded-full overflow-hidden border border-white/5 p-[1px]">
                                                    <div
                                                        className="h-full bg-gradient-to-r from-dirole-primary via-dirole-secondary to-orange-400 rounded-full shadow-[0_0_15px_rgba(139,92,246,0.3)] transition-all duration-1000"
                                                        style={{ width: `${progressPercent}%` }}
                                                    ></div>
                                                </div>
                                            </div>
                                        )}

                                        <div className="grid grid-cols-2 gap-4">
                                            <button
                                                onClick={() => onOpenFriends('my_friends')}
                                                className="group relative h-40 bg-gradient-to-br from-dirole-secondary/20 to-transparent border border-white/10 rounded-[2rem] p-6 flex flex-col items-start justify-between hover:bg-white/5 transition-all shadow-xl overflow-hidden"
                                            >
                                                <div className="absolute -right-4 -top-4 w-24 h-24 bg-dirole-secondary/10 rounded-full blur-2xl group-hover:bg-dirole-secondary/20 transition-all"></div>
                                                <div className="w-12 h-12 rounded-2xl bg-dirole-secondary/20 flex items-center justify-center text-dirole-secondary text-2xl shadow-[0_0_20px_rgba(167,139,250,0.2)]">
                                                    <i className="fas fa-user-friends"></i>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-black text-dirole-secondary uppercase tracking-[0.2em] mb-1">Social</p>
                                                    <span className="text-sm font-black text-white uppercase tracking-widest">Meus Amigos</span>
                                                </div>
                                            </button>
                                            <button
                                                onClick={() => onOpenFriends('search')}
                                                className="group relative h-40 bg-gradient-to-br from-dirole-primary/20 to-transparent border border-white/10 rounded-[2rem] p-6 flex flex-col items-start justify-between hover:bg-white/5 transition-all shadow-xl overflow-hidden"
                                            >
                                                <div className="absolute -right-4 -top-4 w-24 h-24 bg-dirole-primary/10 rounded-full blur-2xl group-hover:bg-dirole-primary/20 transition-all"></div>
                                                <div className="w-12 h-12 rounded-2xl bg-dirole-primary/20 flex items-center justify-center text-dirole-primary text-2xl shadow-[0_0_20px_rgba(139,92,246,0.2)]">
                                                    <i className="fas fa-globe-americas"></i>
                                                </div>
                                                <div>
                                                    <p className="text-[10px] font-black text-dirole-primary uppercase tracking-[0.2em] mb-1">Global</p>
                                                    <span className="text-sm font-black text-white uppercase tracking-widest">Explorar</span>
                                                </div>
                                            </button>

                                            {/* Painel Owner Button */}
                                            {!isGuest && (
                                                <button
                                                    onClick={() => { if (onOpenOwnerList) onOpenOwnerList(); }}
                                                    className="col-span-2 group relative h-32 bg-gradient-to-br from-yellow-500/20 to-transparent border border-yellow-500/20 rounded-[2rem] p-6 flex items-center gap-6 hover:bg-white/5 transition-all shadow-xl overflow-hidden"
                                                >
                                                    <div className="absolute -right-10 -top-10 w-32 h-32 bg-yellow-500/10 rounded-full blur-3xl group-hover:bg-yellow-500/20 transition-all"></div>
                                                    <div className="w-14 h-14 rounded-2xl bg-yellow-500/20 flex shrink-0 items-center justify-center text-yellow-500 text-2xl shadow-[0_0_20px_rgba(234,179,8,0.2)]">
                                                        <i className="fas fa-crown"></i>
                                                    </div>
                                                    <div className="text-left flex-1 relative z-10">
                                                        <p className="text-[10px] font-black text-yellow-500 uppercase tracking-[0.2em] mb-1">Exclusivo</p>
                                                        <span className="text-sm font-black text-white uppercase tracking-widest block">Meu Negócio</span>
                                                        <p className="text-[9px] text-slate-400 font-bold mt-1 leading-tight">Painel de gerenciamento para proprietários</p>
                                                    </div>
                                                    <i className="fas fa-chevron-right text-yellow-500/50 group-hover:text-yellow-500 relative z-10"></i>
                                                </button>
                                            )}
                                        </div>

                                        {/* Troféus Section */}
                                        {!isGuest && currentUser?.badges && currentUser.badges.length > 0 && (
                                            <div className="bg-white/5 p-6 rounded-[2rem] border border-white/5">
                                                <div className="flex items-center gap-2 mb-4">
                                                    <i className="fas fa-trophy text-yellow-500 text-lg"></i>
                                                    <h3 className="text-sm font-black text-white uppercase tracking-widest">Troféus Desbloqueados</h3>
                                                </div>
                                                <div className="grid grid-cols-4 gap-3">
                                                    {currentUser.badges.map((badge) => (
                                                        <div
                                                            key={badge.id}
                                                            className="group relative bg-white/5 border border-white/10 rounded-2xl p-3 flex flex-col items-center justify-center hover:bg-white/10 hover:border-yellow-500/30 transition-all cursor-pointer"
                                                            title={`${badge.name}: ${badge.description}`}
                                                        >
                                                            <span className="text-3xl mb-1">{badge.icon}</span>
                                                            <span className="text-[8px] font-black text-slate-400 uppercase text-center leading-tight group-hover:text-yellow-500 transition-colors">{badge.name}</span>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                    </div>
                                )}

                                {activeTab === 'edit' && (
                                    <form onSubmit={handleSubmit} className="space-y-8">
                                        <div className="space-y-5 bg-white/[0.02] p-6 rounded-[2.5rem] border border-white/5">
                                            <div className="flex flex-col items-center gap-6 mb-2">
                                                <div className="relative group flex items-center justify-center">
                                                    <div className="w-24 h-24 rounded-full p-1 bg-gradient-to-tr from-dirole-primary to-dirole-secondary shadow-[0_0_30px_rgba(139,92,246,0.5)] flex items-center justify-center">
                                                        <UserAvatar avatar={avatar} className="!w-full !h-full border-4 border-[#0f0518] shadow-none" />
                                                    </div>
                                                </div>
                                                <div className="flex gap-3 w-full">
                                                    <input
                                                        ref={fileInputRef}
                                                        type="file"
                                                        accept="image/*"
                                                        onChange={handleWebFilePick}
                                                        className="hidden"
                                                    />
                                                    <button
                                                        type="button"
                                                        onClick={takePicture}
                                                        className="flex-1 bg-white/5 border border-white/10 rounded-2xl py-4 text-[9px] font-black uppercase tracking-widest text-white flex flex-col items-center justify-center gap-2 hover:bg-white/10 transition-all"
                                                    >
                                                        <i className="fas fa-camera text-dirole-primary text-lg"></i>
                                                        Câmera
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={pickFromGallery}
                                                        className="flex-1 bg-white/5 border border-white/10 rounded-2xl py-4 text-[9px] font-black uppercase tracking-widest text-white flex flex-col items-center justify-center gap-2 hover:bg-white/10 transition-all"
                                                    >
                                                        <i className="fas fa-images text-dirole-secondary text-lg"></i>
                                                        Galeria
                                                    </button>
                                                </div>
                                            </div>

                                            <div className="flex gap-2 overflow-x-auto py-3 px-1 no-scrollbar mask-linear-fade">
                                                {AVATARS.map(av => (
                                                    <button
                                                        key={av}
                                                        type="button"
                                                        onClick={() => handleAvatarChange(av)}
                                                        className={`w-12 h-12 rounded-xl flex items-center justify-center text-xl shrink-0 transition-all active:scale-90 ${avatar === av ? 'bg-dirole-primary text-white shadow-[0_0_15px_rgba(139,92,246,0.5)]' : 'bg-white/5 border border-white/5 opacity-50'}`}
                                                    >
                                                        {av}
                                                    </button>
                                                ))}
                                            </div>
                                        </div>

                                        <div className="space-y-4">
                                            <div className="space-y-2">
                                                <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] ml-1">Como quer ser visto</label>
                                                <input
                                                    type="text"
                                                    value={nickname}
                                                    onChange={(e) => setNickname(e.target.value)}
                                                    placeholder="Seu Apelido"
                                                    maxLength={15}
                                                    required
                                                    className="w-full bg-white/5 border border-white/10 rounded-2xl py-5 px-6 text-white focus:outline-none focus:border-dirole-primary focus:bg-white/[0.08] transition-all font-black text-lg shadow-inner"
                                                />
                                            </div>
                                            <div className="space-y-2">
                                                <label className="text-[10px] font-black text-slate-500 uppercase tracking-[0.2em] ml-1">Nome Completo</label>
                                                <input
                                                    type="text"
                                                    value={name}
                                                    onChange={(e) => setName(e.target.value)}
                                                    placeholder="Seu Nome"
                                                    required
                                                    className="w-full bg-white/5 border border-white/10 rounded-2xl py-5 px-6 text-white focus:outline-none focus:border-dirole-primary focus:bg-white/[0.08] transition-all text-sm font-medium shadow-inner"
                                                />
                                            </div>
                                        </div>

                                        <button
                                            type="submit"
                                            disabled={isSaving}
                                            className="w-full bg-white text-black font-black py-5 rounded-[1.5rem] hover:bg-slate-100 active:scale-95 transition-all flex items-center justify-center text-xs uppercase tracking-[0.2em] shadow-xl"
                                        >
                                            {isSaving ? <i className="fas fa-circle-notch fa-spin mr-2"></i> : 'Atualizar Perfil'}
                                        </button>
                                    </form>
                                )}

                                {activeTab === 'settings' && (
                                    <div className="space-y-8">
                                        <div className="bg-white/5 rounded-[2.5rem] border border-white/5 overflow-hidden">
                                            <button
                                                onClick={onOpenPrivacy}
                                                className="w-full flex items-center justify-between p-6 hover:bg-white/5 transition-all group"
                                            >
                                                <div className="flex items-center gap-4">
                                                    <div className="w-10 h-10 rounded-xl bg-orange-400/10 flex items-center justify-center text-orange-400">
                                                        <i className="fas fa-shield-alt"></i>
                                                    </div>
                                                    <div className="text-left">
                                                        <p className="text-sm font-black text-white uppercase tracking-wider">Privacidade</p>
                                                        <p className="text-[10px] text-slate-500 font-bold uppercase mt-0.5">Visibilidade e Dados</p>
                                                    </div>
                                                </div>
                                                <i className="fas fa-chevron-right text-slate-700 group-hover:text-white transition-colors"></i>
                                            </button>

                                            <div className="w-full p-6 border-t border-white/5">
                                                <div className="flex items-center gap-4 mb-4">
                                                    <div className="w-10 h-10 rounded-xl bg-emerald-400/10 flex items-center justify-center text-emerald-400">
                                                        <i className="fas fa-bolt"></i>
                                                    </div>
                                                    <div className="text-left">
                                                        <p className="text-sm font-black text-white uppercase tracking-wider">Modo Leve</p>
                                                        <p className="text-[10px] text-slate-500 font-bold uppercase mt-0.5">
                                                            Menos efeitos, mais fluidez{perfMode === 'auto' ? (isLowEndDevice() ? ' • ativo neste aparelho' : ' • desligado neste aparelho') : ''}
                                                        </p>
                                                    </div>
                                                </div>
                                                <div className="grid grid-cols-3 gap-2">
                                                    {([['auto', 'Automático'], ['lite', 'Ligado'], ['full', 'Desligado']] as [PerfMode, string][]).map(([value, label]) => (
                                                        <button
                                                            key={value}
                                                            type="button"
                                                            onClick={() => { triggerHaptic(); setPerfModePreference(value); setPerfMode(value); }}
                                                            className={`py-2.5 rounded-xl text-[11px] font-black uppercase tracking-wider border transition-all ${perfMode === value ? 'bg-dirole-primary/30 border-dirole-primary text-white' : 'bg-white/5 border-white/10 text-slate-400'}`}
                                                        >
                                                            {label}
                                                        </button>
                                                    ))}
                                                </div>
                                            </div>

                                            {!isGuest && (
                                                <button
                                                    onClick={() => { if (onOpenData) onOpenData(); }}
                                                    className="w-full flex items-center justify-between p-6 border-t border-white/5 hover:bg-white/5 transition-all group"
                                                >
                                                    <div className="flex items-center gap-4">
                                                        <div className="w-10 h-10 rounded-xl bg-blue-400/10 flex items-center justify-center text-blue-400">
                                                            <i className="fas fa-database"></i>
                                                        </div>
                                                        <div className="text-left">
                                                            <p className="text-sm font-black text-white uppercase tracking-wider">Meus Dados</p>
                                                            <p className="text-[10px] text-slate-500 font-bold uppercase mt-0.5">Relatório LGPD</p>
                                                        </div>
                                                    </div>
                                                    <i className="fas fa-chevron-right text-slate-700 group-hover:text-white transition-colors"></i>
                                                </button>
                                            )}

                                            {!isGuest && currentUser?.isAdmin && onOpenAdmin && (
                                                <button
                                                    type="button"
                                                    onClick={onOpenAdmin}
                                                    className="w-full flex items-center justify-between p-6 border-t border-white/5 hover:bg-purple-500/10 transition-all group"
                                                >
                                                    <div className="flex items-center gap-4">
                                                        <div className="w-10 h-10 rounded-xl bg-purple-500/20 flex items-center justify-center text-purple-300">
                                                            <i className="fas fa-user-shield"></i>
                                                        </div>
                                                        <div className="text-left">
                                                            <p className="text-sm font-black text-purple-200 uppercase tracking-wider">Painel Admin</p>
                                                            <p className="text-[10px] text-slate-400 font-bold uppercase mt-0.5">Aprovar Donos • Boost • Moderação</p>
                                                        </div>
                                                    </div>
                                                    <i className="fas fa-chevron-right text-purple-400"></i>
                                                </button>
                                            )}

                                            {!isGuest && (
                                                <div className="border-t border-white/5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowChangePassword((v) => !v)}
                                                        className="w-full flex items-center justify-between p-6 hover:bg-white/5 transition-all group"
                                                    >
                                                        <div className="flex items-center gap-4">
                                                            <div className="w-10 h-10 rounded-xl bg-indigo-400/10 flex items-center justify-center text-indigo-400">
                                                                <i className="fas fa-key"></i>
                                                            </div>
                                                            <div className="text-left">
                                                                <p className="text-sm font-black text-white uppercase tracking-wider">Alterar Senha</p>
                                                                <p className="text-[10px] text-slate-500 font-bold uppercase mt-0.5">Segurança da conta</p>
                                                            </div>
                                                        </div>
                                                        <i className={`fas fa-chevron-${showChangePassword ? 'up' : 'down'} text-slate-600`}></i>
                                                    </button>
                                                    {showChangePassword && (
                                                        <div className="px-6 pb-5 flex gap-2">
                                                            <input
                                                                type="password"
                                                                value={newPass}
                                                                onChange={(e) => setNewPass(e.target.value)}
                                                                placeholder="Nova senha (mín. 8 caracteres)"
                                                                minLength={8}
                                                                className="flex-1 bg-black/40 border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white"
                                                            />
                                                            <button
                                                                type="button"
                                                                disabled={isUpdatingPass || newPass.length < 8}
                                                                onClick={async () => {
                                                                    setIsUpdatingPass(true);
                                                                    try {
                                                                        await updateUserPassword(newPass);
                                                                        setNewPass('');
                                                                        setShowChangePassword(false);
                                                                        onShowToast?.('Senha atualizada com sucesso!', 'success');
                                                                    } catch (err) {
                                                                        onShowToast?.(err instanceof Error ? err.message : 'Erro ao alterar senha.', 'error');
                                                                    } finally {
                                                                        setIsUpdatingPass(false);
                                                                    }
                                                                }}
                                                                className="px-4 py-2.5 rounded-xl bg-dirole-primary text-white text-xs font-black uppercase disabled:opacity-40"
                                                            >
                                                                Salvar
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            {!isGuest && (
                                                <div className="border-t border-white/5">
                                                    <button
                                                        type="button"
                                                        onClick={() => setShowBlocked((v) => !v)}
                                                        className="w-full flex items-center justify-between p-6 hover:bg-white/5 transition-all group"
                                                    >
                                                        <div className="flex items-center gap-4">
                                                            <div className="w-10 h-10 rounded-xl bg-red-400/10 flex items-center justify-center text-red-400">
                                                                <i className="fas fa-user-slash"></i>
                                                            </div>
                                                            <div className="text-left">
                                                                <p className="text-sm font-black text-white uppercase tracking-wider">Bloqueados ({blockedList.length})</p>
                                                                <p className="text-[10px] text-slate-500 font-bold uppercase mt-0.5">Gerenciar bloqueios</p>
                                                            </div>
                                                        </div>
                                                        <i className={`fas fa-chevron-${showBlocked ? 'up' : 'down'} text-slate-600 group-hover:text-white transition-colors`}></i>
                                                    </button>
                                                    {showBlocked && (
                                                        <div className="px-6 pb-5 space-y-2">
                                                            {blockedList.length === 0 ? (
                                                                <p className="text-xs text-slate-500 text-center py-3">Nenhum usuário bloqueado.</p>
                                                            ) : (
                                                                blockedList.map((u) => (
                                                                    <div key={u.id} className="flex items-center justify-between bg-black/30 rounded-xl p-3 border border-white/5">
                                                                        <div className="flex items-center gap-2.5 min-w-0">
                                                                            <UserAvatar avatar={u.avatar} size="xs" className="shrink-0" />
                                                                            <span className="text-xs font-bold text-white truncate">{u.nickname || u.name}</span>
                                                                        </div>
                                                                        <button
                                                                            type="button"
                                                                            onClick={async () => {
                                                                                if (!currentUser) return;
                                                                                const ok = await unblockUser(currentUser.id, u.id);
                                                                                if (ok) {
                                                                                    setBlockedList((prev) => prev.filter((b) => b.id !== u.id));
                                                                                    onShowToast?.(`${u.nickname || u.name} desbloqueado.`, 'success');
                                                                                }
                                                                            }}
                                                                            className="text-[10px] font-black uppercase text-dirole-primary hover:text-white px-3 py-1.5 rounded-lg bg-dirole-primary/10 transition-colors shrink-0"
                                                                        >
                                                                            Desbloquear
                                                                        </button>
                                                                    </div>
                                                                ))
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            )}

                                            <div className="p-6 border-t border-white/5 bg-black/20">
                                                <p className="text-[9px] font-black text-slate-700 uppercase tracking-widest text-center mb-4 italic">Versão {typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.3.6'}</p>

                                                {isGuest ? (
                                                    <button
                                                        onClick={() => { if (onLogout) onLogout(); onClose(); }}
                                                        className="w-full bg-gradient-to-r from-dirole-primary to-dirole-secondary text-white font-black py-5 rounded-2xl shadow-lg active:scale-95 transition-all text-[10px] uppercase tracking-[0.2em]"
                                                    >
                                                        Fazer Login Oficial
                                                    </button>
                                                ) : (
                                                    <button
                                                        onClick={handleLogout}
                                                        className="w-full bg-white/5 text-slate-400 font-black py-4 rounded-2xl hover:bg-white/10 active:scale-95 transition-all text-[10px] uppercase tracking-widest"
                                                    >
                                                        <i className="fas fa-sign-out-alt mr-2"></i> Sair da Conta
                                                    </button>
                                                )}
                                            </div>
                                        </div>

                                        {!isGuest && (
                                            <div className="pt-4 flex justify-center">
                                                <button
                                                    type="button"
                                                    onClick={() => setShowDeleteConfirm(true)}
                                                    className="text-red-400/80 hover:text-red-400 text-[10px] font-black uppercase tracking-widest transition-all py-2 px-4 rounded-xl hover:bg-red-500/10"
                                                >
                                                    Excluir minha conta permanentemente
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};
