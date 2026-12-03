import { useEffect, useRef, useState } from 'react';
import { Clock } from 'lucide-react';

interface CountdownTimerProps {
  endsAt: string;
  label?: string;
  compact?: boolean;
  onExpire?: () => void;
}

export function CountdownTimer({
  endsAt,
  label = 'Offer ends in',
  compact = false,
  onExpire,
}: CountdownTimerProps) {
  const [remainingMs, setRemainingMs] = useState<number>(() => {
    const ms = new Date(endsAt).getTime();
    return Number.isFinite(ms) ? Math.max(0, ms - Date.now()) : 0;
  });
  const expiredNotifiedRef = useRef(false);

  useEffect(() => {
    expiredNotifiedRef.current = false;
    const target = new Date(endsAt).getTime();
    if (!Number.isFinite(target)) {
      setRemainingMs(0);
      return;
    }
    const update = () => {
      const diff = Math.max(0, target - Date.now());
      setRemainingMs(diff);
      if (diff === 0 && onExpire && !expiredNotifiedRef.current) {
        expiredNotifiedRef.current = true;
        onExpire();
      }
    };
    update();
    const timer = window.setInterval(update, 1000);
    return () => window.clearInterval(timer);
  }, [endsAt, onExpire]);

  if (remainingMs <= 0) return null;

  const totalSeconds = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, '0');

  if (compact) {
    return (
      <div className="inline-flex items-center gap-1.5 text-xs font-medium text-[#7C3AED] dark:text-violet-400">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        <span>{label}</span>
        <span className="font-mono font-semibold tabular-nums text-[#172554] dark:text-slate-100">
          {days > 0 ? `${days}d ` : ''}
          {pad(hours)}:{pad(minutes)}:{pad(seconds)}
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center gap-2 text-xs">
      <span className="inline-flex items-center gap-1.5 font-medium text-[#172554]/80 dark:text-slate-300">
        <Clock className="h-3.5 w-3.5 text-[#2563EB] dark:text-blue-400" />
        {label}
      </span>
      <div className="flex items-center gap-1 font-mono tabular-nums">
        {days > 0 && (
          <span className="rounded-md border border-blue-200 bg-[#F4F7FF] px-2 py-0.5 font-semibold text-[#172554] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
            {days}d
          </span>
        )}
        <span className="rounded-md border border-blue-200 bg-[#F4F7FF] px-2 py-0.5 font-semibold text-[#172554] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
          {pad(hours)}h
        </span>
        <span className="rounded-md border border-blue-200 bg-[#F4F7FF] px-2 py-0.5 font-semibold text-[#172554] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100">
          {pad(minutes)}m
        </span>
        <span className="rounded-md border border-blue-200 bg-[#F4F7FF] px-2 py-0.5 font-semibold text-[#2563EB] dark:border-slate-700 dark:bg-slate-800 dark:text-blue-400">
          {pad(seconds)}s
        </span>
      </div>
    </div>
  );
}
