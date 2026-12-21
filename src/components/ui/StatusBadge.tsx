import {
  AlertCircle,
  CheckCircle2,
  Clock,
  RotateCcw,
  Truck,
  UserCheck,
} from 'lucide-react';
import { DeliveryStatus, RunStatus } from '../../types/dms';

interface StatusMeta {
  label: string;
  classes: string;
  Icon: typeof Clock;
}

const DELIVERY_STATUS_META: Record<DeliveryStatus, StatusMeta> = {
  [DeliveryStatus.PENDING]: {
    label: 'Pending',
    classes: 'bg-[#F7F1E3] text-[#7D5B1F]',
    Icon: Clock,
  },
  [DeliveryStatus.ASSIGNED]: {
    label: 'Assigned',
    classes: 'bg-[#ECF2F6] text-[#2C5574]',
    Icon: UserCheck,
  },
  [DeliveryStatus.IN_TRANSIT]: {
    label: 'In Transit',
    classes: 'bg-[#E5F1F0] text-[#1F5654]',
    Icon: Truck,
  },
  [DeliveryStatus.DELIVERED]: {
    label: 'Delivered',
    classes: 'bg-[#E8F3EC] text-[#215C3F]',
    Icon: CheckCircle2,
  },
  [DeliveryStatus.FAILED]: {
    label: 'Failed',
    classes: 'bg-[#F9ECEC] text-[#8C2D2D]',
    Icon: AlertCircle,
  },
  [DeliveryStatus.RETURNED]: {
    label: 'Returned',
    classes: 'bg-[#F4EEE8] text-[#664A33]',
    Icon: RotateCcw,
  },
};

const RUN_STATUS_META: Record<RunStatus, { label: string; classes: string }> = {
  [RunStatus.ASSIGNED]: { label: 'Assigned', classes: 'bg-[#ECF2F6] text-[#2C5574]' },
  [RunStatus.IN_TRANSIT]: { label: 'In Transit', classes: 'bg-[#E5F1F0] text-[#1F5654]' },
  [RunStatus.COMPLETED]: { label: 'Completed', classes: 'bg-[#E8F3EC] text-[#215C3F]' },
  [RunStatus.CANCELLED]: { label: 'Cancelled', classes: 'bg-[#F2F1EE] text-[#5C625E]' },
};

export function StatusBadge({ status }: { status: DeliveryStatus }) {
  const meta = DELIVERY_STATUS_META[status] ?? DELIVERY_STATUS_META[DeliveryStatus.PENDING];
  const Icon = meta.Icon;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${meta.classes}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{meta.label}</span>
    </span>
  );
}

export function RunStatusLabel({ status }: { status: RunStatus }) {
  const meta = RUN_STATUS_META[status] ?? RUN_STATUS_META[RunStatus.ASSIGNED];
  return (
    <span className={`inline-flex items-center rounded px-2 py-0.5 text-xs font-medium whitespace-nowrap ${meta.classes}`}>
      {meta.label}
    </span>
  );
}
