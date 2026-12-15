import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Story } from '../types';
import { triggerHaptic } from '../services/mockService';
import UserAvatar from './UserAvatar';

interface StoryViewerProps {
    isOpen: boolean;
    stories: Story[];
    initialIndex?: number;
    currentUserId: string;
    onClose: () => void;
    onStoryViewed: (storyId: string) => void;
    onDeleteStory?: (storyId: string) => void;
}

export const StoryViewer: React.FC<StoryViewerProps> = ({
    isOpen,
    stories,
    initialIndex = 0,
    currentUserId,
    onClose,
    onStoryViewed,
    onDeleteStory
}) => {
    const [currentIndex, setCurrentIndex] = useState(initialIndex);
    const [progress, setProgress] = useState(0);
    const [isImageLoaded, setIsImageLoaded] = useState(false);
    const [isPaused, setIsPaused] = useState(false);
    const onCloseRef = useRef(onClose);
    const onStoryViewedRef = useRef(onStoryViewed);
    onCloseRef.current = onClose;
    onStoryViewedRef.current = onStoryViewed;

    useEffect(() => {
        if (isOpen) {
            const safeIndex = Math.max(0, Math.min(initialIndex, Math.max(0, stories.length - 1)));
            setCurrentIndex(safeIndex);
            setProgress(0);
            setIsImageLoaded(false);
            setIsPaused(false);
        }
    }, [isOpen, initialIndex, stories.length]);

    const currentStory = stories[currentIndex];

    const currentIndexRef = useRef(currentIndex);
    currentIndexRef.current = currentIndex;

    const handleNext = useCallback(() => {
        triggerHaptic();
        if (currentIndexRef.current < stories.length - 1) {
            setProgress(0);
            setIsImageLoaded(false);
            setCurrentIndex(currentIndexRef.current + 1);
        } else {
            onCloseRef.current();
        }
    }, [stories.length]);

    const handlePrevious = useCallback(() => {
        triggerHaptic();
        if (currentIndexRef.current > 0) {
            setProgress(0);
            setIsImageLoaded(false);
            setCurrentIndex(currentIndexRef.current - 1);
        }
    }, []);

    useEffect(() => {
        if (!isOpen) return;
        const handleKey = (e: KeyboardEvent) => {
            if (e.key === 'Escape') onCloseRef.current();
            else if (e.key === 'ArrowRight') handleNext();
            else if (e.key === 'ArrowLeft') handlePrevious();
        };
        window.addEventListener('keydown', handleKey);
        return () => window.removeEventListener('keydown', handleKey);
    }, [isOpen, handleNext, handlePrevious]);

    const isPausedRef = useRef(isPaused);
    isPausedRef.current = isPaused;

    useEffect(() => {
        if (!isOpen || !currentStory) return;

        if (!(currentStory.viewedBy || []).includes(currentUserId)) {
            onStoryViewedRef.current(currentStory.id);
        }

        if (!isImageLoaded) return;

        const duration = 5000;
        const interval = 50;
        let elapsed = 0;

        const timer = setInterval(() => {
            if (isPausedRef.current) return;
            elapsed += interval;
            setProgress(Math.min(100, (elapsed / duration) * 100));

            if (elapsed >= duration) {
                clearInterval(timer);
                handleNext();
            }
        }, interval);

        return () => clearInterval(timer);
    }, [currentIndex, isOpen, currentStory, currentUserId, isImageLoaded, handleNext]);

    if (!isOpen || !currentStory) return null;

    const timeAgo = (date: Date) => {
        const diff = Math.max(0, Date.now() - new Date(date).getTime());
        const hours = Math.floor(diff / (1000 * 60 * 60));
        const minutes = Math.floor(diff / (1000 * 60));

        if (hours > 0) return `há ${hours}h`;
        if (minutes < 1) return 'agora';
        return `há ${minutes}min`;
    };

    return (
        <div
            role="dialog"
            aria-modal="true"
            aria-label={`Story de ${currentStory.userNickname || currentStory.userName}`}
            className="fixed inset-0 z-[9999] bg-black flex flex-col select-none"
            onPointerDown={() => setIsPaused(true)}
            onPointerUp={() => setIsPaused(false)}
            onPointerCancel={() => setIsPaused(false)}
        >
            {/* Progress Bars */}
            <div className="absolute top-[env(safe-area-inset-top,0px)] left-0 right-0 z-50 p-2 flex gap-1">
                {stories.map((story, idx) => (
                    <div key={story.id} className="flex-1 h-1 bg-white/30 rounded-full overflow-hidden">
                        <div
                            className="h-full bg-white"
                            style={{
                                width: idx === currentIndex ? `${progress}%` : idx < currentIndex ? '100%' : '0%'
                            }}
                        />
                    </div>
                ))}
            </div>

            {/* Header */}
            <div className="absolute top-[calc(env(safe-area-inset-top,0px)+1rem)] left-0 right-0 z-50 px-4 pt-3">
                <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                        <UserAvatar avatar={currentStory.userAvatar} className="!w-10 !h-10 shrink-0" />
                        <div className="min-w-0">
                            <p className="text-white font-black text-sm truncate">{currentStory.userNickname || currentStory.userName}</p>
                            <p className="text-white/60 text-xs">{timeAgo(currentStory.createdAt)}</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                        {onDeleteStory && currentStory.userId === currentUserId && (
                            <button
                                type="button"
                                aria-label="Excluir meu story"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteStory(currentStory.id);
                                }}
                                className="w-10 h-10 rounded-full bg-red-500/20 backdrop-blur flex items-center justify-center text-red-400 hover:bg-red-500/30"
                            >
                                <i className="fas fa-trash-alt text-xs"></i>
                            </button>
                        )}
                        <button
                            type="button"
                            aria-label="Fechar story"
                            onClick={onClose}
                            className="w-10 h-10 rounded-full bg-black/30 backdrop-blur flex items-center justify-center text-white"
                        >
                            <i className="fas fa-times"></i>
                        </button>
                    </div>
                </div>
            </div>

            {/* Story Image */}
            <div className="flex-1 flex items-center justify-center relative">
                {!isImageLoaded && (
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                        <div className="w-8 h-8 border-2 border-dirole-primary border-t-transparent rounded-full animate-spin"></div>
                    </div>
                )}
                <img
                    key={currentStory.id}
                    src={currentStory.photoUrl}
                    alt={`Story em ${currentStory.locationName}`}
                    onLoad={() => setIsImageLoaded(true)}
                    onError={() => setIsImageLoaded(true)}
                    className="max-w-full max-h-full object-contain"
                />

                {/* Navigation Areas */}
                <div className="absolute inset-0 flex">
                    <button
                        type="button"
                        aria-label="Story anterior"
                        onClick={handlePrevious}
                        className="flex-1 active:bg-white/5"
                        disabled={currentIndex === 0}
                    />
                    <button
                        type="button"
                        aria-label="Próximo story"
                        onClick={handleNext}
                        className="flex-1 active:bg-white/5"
                    />
                </div>
            </div>

            {/* Location Badge */}
            <div className="absolute bottom-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] left-1/2 -translate-x-1/2 max-w-[85vw] bg-black/50 backdrop-blur px-4 py-2 rounded-full">
                <div className="flex items-center gap-2">
                    <i className="fas fa-map-marker-alt text-dirole-primary text-sm shrink-0"></i>
                    <span className="text-white text-xs font-bold truncate">{currentStory.locationName}</span>
                </div>
            </div>
        </div>
    );
};
