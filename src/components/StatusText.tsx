import { AlertCircle, CheckCircle2, PauseCircle } from 'lucide-react';

interface StatusTextProps {
  status: 'ACTIVE' | 'INACTIVE' | 'PENDING' | string;
  activeLabel?: string;
  inactiveLabel?: string;
}

export function StatusText({
  status,
  activeLabel = 'Active',
  inactiveLabel = 'Inactive',
}: StatusTextProps) {
  const isActive = status === 'ACTIVE';
  const isPending = status === 'PENDING';

  if (isActive) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#15803D] whitespace-nowrap">
        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{activeLabel}</span>
      </span>
    );
  }

  if (isPending) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B45309] whitespace-nowrap">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Pending</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#B91C1C] whitespace-nowrap">
      <PauseCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{inactiveLabel}</span>
    </span>
  );
}
