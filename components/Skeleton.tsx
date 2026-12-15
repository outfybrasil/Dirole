import React from 'react';

interface SkeletonProps {
    className?: string;
    variant?: 'rect' | 'circle' | 'text';
    width?: string | number;
    height?: string | number;
}

export const Skeleton: React.FC<SkeletonProps> = ({
    className = '',
    variant = 'rect',
    width,
    height
}) => {
    const baseClasses = "animate-pulse bg-white/5 rounded";
    const variantClasses = {
        rect: "rounded-2xl",
        circle: "rounded-full",
        text: "rounded h-4"
    };

    return (
        <div
            className={`${baseClasses} ${variantClasses[variant]} ${className}`}
            style={{ width, height }}
        />
    );
};

export const LocationCardSkeleton = () => {
    return (
        <div aria-hidden="true" className="w-full bg-[#1a0b2e] rounded-[2rem] border border-white/10 overflow-hidden relative mb-4">
            <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/5 to-transparent skew-x-12 animate-shimmer pointer-events-none z-10" />
            <Skeleton variant="rect" className="w-full h-52 rounded-none" />
            <div className="p-6 space-y-4">
                <div className="flex justify-between items-start gap-3">
                    <div className="flex-1 space-y-2">
                        <Skeleton variant="text" width="70%" className="h-6" />
                        <Skeleton variant="text" width="45%" className="h-3.5" />
                    </div>
                    <Skeleton variant="rect" width={64} height={28} className="rounded-full" />
                </div>
                <Skeleton variant="rect" className="w-full h-14 rounded-2xl" />
                <div className="flex gap-3">
                    <Skeleton variant="rect" className="flex-1 h-12 rounded-2xl" />
                    <Skeleton variant="rect" width={56} height={48} className="rounded-2xl" />
                </div>
            </div>
        </div>
    );
};
