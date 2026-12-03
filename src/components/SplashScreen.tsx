import React, { useEffect, useState } from 'react';
import { BrandLogo } from './HardwareArtwork';

interface SplashScreenProps {
  storeName: string;
  location: string;
  onFinish: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({
  storeName,
  location,
  onFinish,
}) => {
  const [fading, setFading] = useState(false);

  useEffect(() => {
    const fadeTimer = setTimeout(() => setFading(true), 950);
    const doneTimer = setTimeout(() => onFinish(), 1200);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [onFinish]);

  return (
    <div
      className={`absolute inset-0 z-50 flex flex-col items-center justify-center brand-gradient text-white transition-opacity duration-300 ${
        fading ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="animate-scale-in flex flex-col items-center px-8 text-center">
        <div className="w-28 h-28 rounded-full bg-white p-2 shadow-2xl shadow-black/20 flex items-center justify-center">
          <BrandLogo className="w-full h-full" />
        </div>
        <h1 className="mt-5 text-2xl font-extrabold tracking-tight text-white">
          {storeName}
        </h1>
        <p className="mt-1 text-sm font-medium text-orange-100">{location}</p>
        <div className="mt-6 w-32 h-1 rounded-full bg-white/25 overflow-hidden">
          <div className="h-full bg-white rounded-full animate-pulse w-2/3" />
        </div>
      </div>
      <p className="absolute bottom-8 text-xs font-medium text-orange-100/90 tracking-wide">
        Door Fittings · Fasteners · Locks
      </p>
    </div>
  );
};
