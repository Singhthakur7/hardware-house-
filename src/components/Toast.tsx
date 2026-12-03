import React from 'react';
import { CheckCircle2, Info, AlertCircle } from 'lucide-react';

export interface ToastMessage {
  id: number;
  text: string;
  type: 'success' | 'info' | 'error';
}

interface ToastProps {
  toast: ToastMessage | null;
}

export const Toast: React.FC<ToastProps> = ({ toast }) => {
  if (!toast) return null;

  const icon =
    toast.type === 'success' ? (
      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
    ) : toast.type === 'error' ? (
      <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
    ) : (
      <Info className="w-4 h-4 text-orange-300 shrink-0" />
    );

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 bottom-20 z-[70] w-[calc(100%-32px)] max-w-[390px] pointer-events-none animate-fade-in"
    >
      <div className="flex items-center gap-2.5 bg-neutral-900/95 text-white px-4 py-3 rounded-xl shadow-xl text-xs font-medium leading-snug backdrop-blur-sm">
        {icon}
        <span className="flex-1">{toast.text}</span>
      </div>
    </div>
  );
};
