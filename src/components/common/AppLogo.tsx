import React from 'react';

interface AppLogoProps {
  className?: string;
  size?: number;
  variant?: 'icon' | 'full';
}

export const AppLogo: React.FC<AppLogoProps> = ({
  className = 'w-9 h-9',
  size = 36,
  variant = 'icon',
}) => {
  const src =
    variant === 'full'
      ? '/assets/aistudio/IMG-20261216-WA1427_35e19dd6.jpg'
      : '/pwa-192x192.png';

  return (
    <div
      className={`relative rounded-xl overflow-hidden shadow-xs flex items-center justify-center shrink-0 select-none bg-[#000314] ring-1 ring-blue-500/30 ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src={src}
        alt="ShopSync Logo"
        className="w-full h-full object-cover"
        draggable={false}
      />
    </div>
  );
};
