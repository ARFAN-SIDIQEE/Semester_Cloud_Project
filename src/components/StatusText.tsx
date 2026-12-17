interface StatusTextProps {
  status: 'ACTIVE' | 'INACTIVE' | string;
  activeLabel?: string;
  inactiveLabel?: string;
}

export function StatusText({
  status,
  activeLabel = 'Active',
  inactiveLabel = 'Inactive',
}: StatusTextProps) {
  const isActive = status === 'ACTIVE';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${
        isActive
          ? 'bg-[#E6F4EA] text-[#1E8E3E]'
          : 'bg-[#FCE8E6] text-[#D93025]'
      }`}
    >
      <span>{isActive ? activeLabel : inactiveLabel}</span>
    </span>
  );
}
