import React, { useMemo } from 'react';

const COLORS = ['#8b5cf6', '#d946ef', '#06b6d4', '#10b981', '#f59e0b', '#ec4899'];

export const Confetti: React.FC = () => {
  const pieces = useMemo(
    () =>
      Array.from({ length: 50 }, (_, i) => ({
        id: i,
        left: `${Math.random() * 100}%`,
        backgroundColor: COLORS[i % COLORS.length],
        animationDelay: `${Math.random() * 0.5}s`,
        animationDuration: `${1.5 + Math.random() * 1.5}s`,
        transform: `rotate(${Math.random() * 360}deg)`,
      })),
    []
  );

  return (
    <div className="fixed inset-0 pointer-events-none z-[1000] overflow-hidden">
      {pieces.map((p) => (
        <div
          key={p.id}
          className="absolute w-2.5 h-2.5 rounded-sm animate-confetti"
          style={{
            left: p.left,
            top: '-10px',
            backgroundColor: p.backgroundColor,
            animationDelay: p.animationDelay,
            animationDuration: p.animationDuration,
            transform: p.transform,
          }}
        />
      ))}
      <style>{`
        @keyframes confetti {
          0% { transform: translateY(0) rotate(0deg); opacity: 1; }
          100% { transform: translateY(100vh) rotate(720deg); opacity: 0; }
        }
        .animate-confetti {
          animation-name: confetti;
          animation-timing-function: ease-out;
          animation-fill-mode: forwards;
        }
      `}</style>
    </div>
  );
};
