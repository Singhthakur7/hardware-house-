import React from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Video,
  ShieldCheck,
  PackageCheck,
  Truck,
  AlertTriangle,
} from 'lucide-react';
import { SubOrderStatus } from '../types/store';

interface OrderTrackingTimelineProps {
  status: SubOrderStatus;
  awbCode?: string;
  logisticsPartner?: string;
  rejectionNote?: string;
  rtoReason?: string;
  cancellationReason?: string;
  stockConfirmed?: boolean;
  hasPackingVideo?: boolean;
  enablePackagingVideo?: boolean;
  compact?: boolean;
}

const TIMELINE_STEPS_WITH_VIDEO = [
  {
    key: 'placed',
    label: 'Order Placed',
    shortLabel: 'Placed',
    icon: ClipboardList,
  },
  {
    key: 'stock_label',
    label: 'Stock & Label',
    shortLabel: 'Label Ready',
    icon: PackageCheck,
  },
  {
    key: 'video_uploaded',
    label: 'Packing Video',
    shortLabel: 'Video',
    icon: Video,
  },
  {
    key: 'ready_pickup',
    label: 'Ready for Dispatch',
    shortLabel: 'Ready',
    icon: ShieldCheck,
  },
  {
    key: 'in_transit',
    label: 'In Transit / Live Tracking',
    shortLabel: 'In Transit',
    icon: Truck,
  },
  {
    key: 'delivered',
    label: 'Delivered',
    shortLabel: 'Delivered',
    icon: CheckCircle2,
  },
] as const;

const TIMELINE_STEPS_STANDARD = [
  {
    key: 'placed',
    label: 'Order Placed',
    shortLabel: 'Placed',
    icon: ClipboardList,
  },
  {
    key: 'stock_label',
    label: 'Stock & Label',
    shortLabel: 'Label Ready',
    icon: PackageCheck,
  },
  {
    key: 'ready_pickup',
    label: 'Ready for Dispatch',
    shortLabel: 'Ready',
    icon: ShieldCheck,
  },
  {
    key: 'in_transit',
    label: 'In Transit / Live Tracking',
    shortLabel: 'In Transit',
    icon: Truck,
  },
  {
    key: 'delivered',
    label: 'Delivered',
    shortLabel: 'Delivered',
    icon: CheckCircle2,
  },
] as const;

function getCompletedStepIndex(
  status: SubOrderStatus,
  stockConfirmed?: boolean,
  hasPackingVideo?: boolean,
  enablePackagingVideo = false
): number {
  if (!enablePackagingVideo) {
    switch (status) {
      case 'New Order':
        return stockConfirmed ? 1 : 0;
      case 'Packed':
      case 'Pending Video Approval':
      case 'Video Rejected':
        return 1;
      case 'Ready for Dispatch':
        return 2;
      case 'In Transit':
      case 'RTO Initiated':
      case 'RTO Received':
      case 'RTO Delivered':
        return 3;
      case 'Delivered':
        return 4;
      default:
        return 0;
    }
  }
  switch (status) {
    case 'New Order':
      return stockConfirmed ? 1 : 0;
    case 'Packed':
      return hasPackingVideo ? 2 : 1;
    case 'Pending Video Approval':
    case 'Video Rejected':
      return 2;
    case 'Ready for Dispatch':
      return 3;
    case 'In Transit':
    case 'RTO Initiated':
    case 'RTO Received':
    case 'RTO Delivered':
      return 4;
    case 'Delivered':
      return 5;
    default:
      return 0;
  }
}

export const OrderTrackingTimeline: React.FC<OrderTrackingTimelineProps> = ({
  status,
  awbCode,
  logisticsPartner,
  rejectionNote,
  rtoReason,
  cancellationReason,
  stockConfirmed,
  hasPackingVideo,
  enablePackagingVideo = false,
  compact = false,
}) => {
  const steps = enablePackagingVideo
    ? TIMELINE_STEPS_WITH_VIDEO
    : TIMELINE_STEPS_STANDARD;
  const activeIdx = getCompletedStepIndex(
    status,
    stockConfirmed,
    hasPackingVideo,
    enablePackagingVideo
  );
  const isRejected = enablePackagingVideo && status === 'Video Rejected';
  const isRto =
    status === 'RTO Initiated' ||
    status === 'RTO Received' ||
    status === 'RTO Delivered';
  const isCancelled = status === 'Cancelled';

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-slate-600">
          Live Dispatch &amp; Tracking Progress
        </span>
        {awbCode && (
          <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
            {logisticsPartner ? `${logisticsPartner} · ` : ''}
            {awbCode}
          </span>
        )}
      </div>

      {isRejected && (
        <div className="mb-2.5 px-2.5 py-2 rounded-lg bg-red-50 border border-red-200 flex items-start gap-2 text-xs text-red-700">
          <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">
              Packing Video Rejected — Re-Upload Required
            </p>
            {rejectionNote && (
              <p className="text-[11px] mt-0.5">{rejectionNote}</p>
            )}
          </div>
        </div>
      )}

      {isRto && (
        <div className="mb-2.5 px-2.5 py-2 rounded-lg bg-orange-50 border border-orange-300 flex items-start gap-2 text-xs text-orange-900">
          <AlertTriangle className="w-4 h-4 text-orange-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">
              {status === 'RTO Delivered'
                ? 'RTO Delivered — Return Completed'
                : status === 'RTO Received'
                ? 'RTO Received at Origin Warehouse'
                : 'Return to Origin (RTO) Initiated'}
            </p>
            {rtoReason && (
              <p className="text-[11px] text-orange-800 mt-0.5">
                Reason: {rtoReason}
              </p>
            )}
          </div>
        </div>
      )}

      {isCancelled && (
        <div className="mb-2.5 px-2.5 py-2 rounded-lg bg-rose-50 border border-rose-200 flex items-start gap-2 text-xs text-rose-800">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-extrabold">
              {cancellationReason || 'Order Cancelled'} — Payout Voided
            </p>
          </div>
        </div>
      )}

      <div
        className={`grid gap-1 ${
          enablePackagingVideo ? 'grid-cols-6' : 'grid-cols-5'
        }`}
      >
        {steps.map((step, idx) => {
          const Icon = step.icon;
          const isDone = idx <= activeIdx && !(isRejected && idx === 2);
          const isCurrent = idx === activeIdx;
          const isRejectedStep = isRejected && idx === 2;

          return (
            <div key={step.key} className="flex flex-col items-center text-center">
              <div className="w-full flex items-center">
                <div
                  className={`h-0.5 flex-1 ${
                    idx === 0
                      ? 'bg-transparent'
                      : idx <= activeIdx
                      ? 'bg-emerald-500'
                      : 'bg-slate-200'
                  }`}
                />
                <div
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    isRejectedStep
                      ? 'bg-red-600 text-white ring-2 ring-red-200'
                      : isDone
                      ? isCurrent
                        ? 'bg-[#E65100] text-white ring-2 ring-orange-200'
                        : 'bg-emerald-600 text-white'
                      : 'bg-white border border-slate-300 text-slate-400'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                </div>
                <div
                  className={`h-0.5 flex-1 ${
                    idx === steps.length - 1
                      ? 'bg-transparent'
                      : idx < activeIdx
                      ? 'bg-emerald-500'
                      : 'bg-slate-200'
                  }`}
                />
              </div>
              <span
                className={`mt-1 text-[9px] leading-tight font-bold ${
                  isRejectedStep
                    ? 'text-red-700'
                    : isDone
                    ? 'text-slate-900'
                    : 'text-slate-400'
                }`}
              >
                {compact ? step.shortLabel : step.label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};
