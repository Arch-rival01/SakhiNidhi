import React from 'react';

/**
 * Full-screen loading fallback for top-level route switches
 */
export function LoadingFallback({ message = 'सखीनिधि लोड हो रहा है...' }) {
  return (
    <div className="min-h-[100dvh] flex flex-col items-center justify-center bg-[#F8F9FA] p-6 text-center select-none">
      <div className="w-12 h-12 rounded-2xl bg-[#165A3E] text-white flex items-center justify-center font-black text-2xl shadow-md animate-pulse mb-3">
        ₹
      </div>
      <h2 className="font-bold text-base text-[#165A3E]">सखीनिधि (SakhiNidhi)</h2>
      <p className="text-xs text-slate-400 mt-1">{message}</p>
    </div>
  );
}

/**
 * Inline tab loading fallback for AppShell tab switches (preserves header/sidebar)
 */
export function TabLoadingFallback() {
  return (
    <div className="w-full py-20 flex flex-col items-center justify-center text-center select-none">
      <div className="w-10 h-10 rounded-xl bg-emerald-100 text-[#165A3E] flex items-center justify-center font-black text-lg animate-pulse mb-2">
        ₹
      </div>
      <p className="text-xs text-slate-500 font-medium">लोड हो रहा है...</p>
    </div>
  );
}

export default LoadingFallback;
