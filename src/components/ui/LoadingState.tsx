import React from 'react';
import { Loader2 } from 'lucide-react';

export const PageTransitionBar: React.FC<{ active: boolean }> = ({ active }) => {
  if (!active) return null;
  return (
    <div className="pointer-events-none absolute left-0 right-0 top-0 z-40 h-[2.5px] overflow-hidden bg-[#81b64c]/20">
      <div className="h-full w-1/3 rounded-full bg-[#81b64c] animate-[progressSweep_650ms_ease-in-out_infinite]" />
    </div>
  );
};

export const SkeletonRows: React.FC<{
  count?: number;
  heightClass?: string;
}> = ({ count = 4, heightClass = 'h-9' }) => {
  return (
    <div className="space-y-2">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className={`w-full rounded-md bg-[#2f2d2a] animate-pulse ${heightClass}`}
          style={{ opacity: Math.max(0.4, 1 - idx * 0.1) }}
        />
      ))}
    </div>
  );
};

export const InlineLoader: React.FC<{ label?: string }> = ({
  label = 'Loading...',
}) => {
  return (
    <div className="flex items-center justify-center gap-2.5 py-6 text-[13px] font-medium text-[#a8a5a0]">
      <Loader2 className="h-4 w-4 animate-spin text-[#81b64c]" />
      <span>{label}</span>
    </div>
  );
};

export const BoardLoadingOverlay: React.FC<{ label?: string }> = ({
  label = 'Loading...',
}) => {
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center rounded-[4px] bg-[#211f1c]/70 backdrop-blur-[2px]">
      <div className="flex items-center gap-2.5 rounded-lg border border-[#3d3a37] bg-[#262421] px-4 py-2.5 text-[13px] font-bold text-white shadow-xl">
        <Loader2 className="h-4 w-4 animate-spin text-[#81b64c]" />
        <span>{label}</span>
      </div>
    </div>
  );
};
