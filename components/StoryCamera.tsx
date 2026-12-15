import React, { useState, useRef, useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { Camera, CameraResultType, CameraSource } from '@capacitor/camera';
import { triggerHaptic, uploadFile, createStory, getUserProfile } from '../services/mockService';
import { showAlert } from '../services/dialogService';

interface StoryCameraProps {
    isOpen: boolean;
    locationId: string;
    locationName: string;
    onClose: () => void;
    onStoryPosted: () => void;
}

export const StoryCamera: React.FC<StoryCameraProps> = ({
    isOpen,
    locationId,
    locationName,
    onClose,
    onStoryPosted
}) => {
    const [isUploading, setIsUploading] = useState(false);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const webFileInputRef = useRef<HTMLInputElement>(null);

    const clearPreview = () => {
        if (previewUrl && previewUrl.startsWith('blob:')) {
            URL.revokeObjectURL(previewUrl);
        }
        setPreviewUrl(null);
        setSelectedFile(null);
    };

    useEffect(() => {
        if (!isOpen) return;
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') handleClose();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    });

    useEffect(() => {
        return () => {
            if (previewUrl && previewUrl.startsWith('blob:')) {
                URL.revokeObjectURL(previewUrl);
            }
        };
    }, [previewUrl]);

    if (!isOpen) return null;

    const handleWebFilePick = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
            void showAlert('A imagem deve ter no máximo 5MB.', { title: 'Arquivo muito grande', variant: 'danger' });
            return;
        }
        if (file.type && !file.type.startsWith('image/')) {
            void showAlert('Selecione um arquivo de imagem válido.', { title: 'Formato inválido', variant: 'danger' });
            return;
        }
        clearPreview();
        setSelectedFile(file);
        setPreviewUrl(URL.createObjectURL(file));
    };

    const takePhoto = async () => {
        if (!Capacitor.isNativePlatform()) {
            webFileInputRef.current?.click();
            return;
        }
        try {
            triggerHaptic();
            const photo = await Camera.getPhoto({
                quality: 90,
                allowEditing: true,
                resultType: CameraResultType.Uri,
                source: CameraSource.Camera
            });

            if (photo.webPath) {
                clearPreview();
                setPreviewUrl(photo.webPath);
            }
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            if (!msg.toLowerCase().includes('cancel')) {
                void showAlert('Não foi possível abrir a câmera. Verifique as permissões.', { title: 'Erro na câmera', variant: 'danger' });
            }
        }
    };

    const pickFromGallery = async () => {
        if (!Capacitor.isNativePlatform()) {
            webFileInputRef.current?.click();
            return;
        }
        try {
            triggerHaptic();
            const photo = await Camera.getPhoto({
                quality: 90,
                allowEditing: true,
                resultType: CameraResultType.Uri,
                source: CameraSource.Photos
            });

            if (photo.webPath) {
                clearPreview();
                setPreviewUrl(photo.webPath);
            }
        } catch (e: unknown) {
            const msg = e instanceof Error ? e.message : String(e);
            if (!msg.toLowerCase().includes('cancel')) {
                void showAlert('Não foi possível acessar a galeria. Verifique as permissões.', { title: 'Erro na galeria', variant: 'danger' });
            }
        }
    };

    const postStory = async () => {
        if (!previewUrl) return;

        setIsUploading(true);
        triggerHaptic();

        try {
            const currentUser = getUserProfile();
            if (!currentUser || currentUser.id.startsWith('guest_')) {
                void showAlert('Você precisa estar logado para postar stories.', { title: 'Login necessário' });
                setIsUploading(false);
                return;
            }

            let fileToUpload = selectedFile;
            if (!fileToUpload) {
                const response = await fetch(previewUrl);
                const blob = await response.blob();
                if (blob.size > 5 * 1024 * 1024) {
                    void showAlert('A imagem deve ter no máximo 5MB.', { title: 'Arquivo muito grande', variant: 'danger' });
                    setIsUploading(false);
                    return;
                }
                const mime = blob.type || 'image/jpeg';
                const ext = mime.split('/')[1]?.replace('jpeg', 'jpg') || 'jpg';
                fileToUpload = new File([blob], `story_${Date.now()}.${ext}`, { type: mime });
            }

            // Upload to Supabase Storage
            const photoUrl = await uploadFile(fileToUpload);

            const success = await createStory(
                currentUser.id,
                currentUser.name,
                currentUser.nickname || currentUser.name.split(' ')[0],
                currentUser.avatar,
                locationId,
                locationName,
                photoUrl
            );

            if (success) {
                onStoryPosted();
                handleClose();
            } else {
                void showAlert('Erro ao postar story. Tente novamente.', { title: 'Erro', variant: 'danger' });
            }
        } catch (e) {
            console.error('Failed to post story:', e);
            void showAlert('Erro ao postar story. Tente novamente.', { title: 'Erro', variant: 'danger' });
        } finally {
            setIsUploading(false);
        }
    };

    const handleClose = () => {
        clearPreview();
        onClose();
    };

    return (
        <div role="dialog" aria-modal="true" aria-label="Publicar story" className="fixed inset-0 z-[9999] bg-black flex flex-col">
            <input
                ref={webFileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleWebFilePick}
            />

            {/* Header */}
            <div className="absolute top-0 left-0 right-0 z-50 px-4 pb-4 pt-[calc(env(safe-area-inset-top,0px)+1rem)] bg-gradient-to-b from-black/80 to-transparent">
                <div className="flex items-center justify-between gap-2">
                    <button
                        type="button"
                        aria-label="Fechar câmera de story"
                        onClick={handleClose}
                        className="w-10 h-10 shrink-0 rounded-full bg-white/10 backdrop-blur flex items-center justify-center text-white"
                    >
                        <i className="fas fa-times"></i>
                    </button>
                    <div className="text-center min-w-0 flex-1">
                        <p className="text-white font-black text-sm truncate">{locationName}</p>
                        <p className="text-white/60 text-xs">Story • Expira em 6h</p>
                    </div>
                    <div className="w-10 shrink-0"></div>
                </div>
            </div>

            {/* Preview or Camera Placeholder */}
            <div className="flex-1 flex items-center justify-center relative">
                {previewUrl ? (
                    <img
                        src={previewUrl}
                        alt="Preview do story"
                        className="max-w-full max-h-full object-contain"
                    />
                ) : (
                    <div className="text-center">
                        <i className="fas fa-camera text-white/30 text-6xl mb-4"></i>
                        <p className="text-white/60 text-sm">Tire uma foto do rolê</p>
                    </div>
                )}
            </div>

            {/* Bottom Actions */}
            <div className="absolute bottom-0 left-0 right-0 px-6 pt-6 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] bg-gradient-to-t from-black/80 to-transparent">
                {previewUrl ? (
                    <div className="flex gap-3">
                        <button
                            type="button"
                            onClick={clearPreview}
                            className="flex-1 bg-white/10 backdrop-blur text-white font-black py-4 rounded-2xl"
                        >
                            Refazer
                        </button>
                        <button
                            type="button"
                            onClick={postStory}
                            disabled={isUploading}
                            className="flex-1 bg-gradient-to-r from-dirole-primary to-dirole-secondary text-white font-black py-4 rounded-2xl disabled:opacity-50"
                        >
                            {isUploading ? (
                                <><i className="fas fa-circle-notch fa-spin mr-2"></i>Postando...</>
                            ) : (
                                'Postar Story'
                            )}
                        </button>
                    </div>
                ) : (
                    <div className="flex gap-3">
                        <button
                            type="button"
                            onClick={pickFromGallery}
                            className="flex-1 bg-white/10 backdrop-blur text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2"
                        >
                            <i className="fas fa-images"></i>
                            Galeria
                        </button>
                        <button
                            type="button"
                            onClick={takePhoto}
                            className="flex-1 bg-gradient-to-r from-dirole-primary to-dirole-secondary text-white font-black py-4 rounded-2xl flex items-center justify-center gap-2"
                        >
                            <i className="fas fa-camera"></i>
                            Câmera
                        </button>
                    </div>
                )}
            </div>
        </div>
    );
};
