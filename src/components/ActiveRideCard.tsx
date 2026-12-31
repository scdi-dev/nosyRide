import {useState} from 'react';
import {Car, Share2, Star, XCircle, CheckCircle2, ArrowRight} from 'lucide-react';
import type {RideBooking, RideStatus} from '../types/ride';
import {formatAriary, PAYMENT_LABELS, RIDE_STATUS_LABELS} from '../services/format';
import {platformService} from '../services/platformService';

interface ActiveRideCardProps {
  ride: RideBooking;
  cancelling: boolean;
  onCancel: () => void;
  onDismiss: () => void;
}

const PROGRESS_STEPS: {key: RideStatus; label: string}[] = [
  {key: 'searching', label: 'Recherche'},
  {key: 'assigned', label: 'Confirmé'},
  {key: 'arriving', label: 'Arrivée'},
  {key: 'in_progress', label: 'En route'},
];

function getStepIndex(status: RideStatus): number {
  if (status === 'completed') return PROGRESS_STEPS.length;
  const idx = PROGRESS_STEPS.findIndex((s) => s.key === status);
  return idx === -1 ? 0 : idx;
}

export function ActiveRideCard({
  ride,
  cancelling,
  onCancel,
  onDismiss,
}: ActiveRideCardProps) {
  const [shareFeedback, setShareFeedback] = useState<string | null>(null);
  const statusInfo = RIDE_STATUS_LABELS[ride.status];
  const currentIndex = getStepIndex(ride.status);
  const isFinished = ride.status === 'completed' || ride.status === 'cancelled';

  const handleShare = async () => {
    const text = `Je suis en trajet avec nosyRide (${ride.reference}) : ${ride.pickup.name} → ${ride.dropoff.name}. Véhicule : ${ride.driver.vehicleModel} (${ride.driver.plateNumber}).`;
    const result = await platformService.shareText('Suivi de course nosyRide', text);
    if (result === 'copied') {
      setShareFeedback('Lien copié dans le presse-papiers.');
      window.setTimeout(() => setShareFeedback(null), 2600);
    }
  };

  return (
    <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-[#51666F] tabular-nums">
            Référence {ride.reference} · {ride.vehicleLabel}
          </p>
          <h2 className="mt-0.5 font-display text-xl font-semibold text-[#0F2027]">
            {statusInfo.title}
          </h2>
          <p className="mt-1 text-sm text-[#51666F]">{statusInfo.detail}</p>
        </div>
        {isFinished && (
          <CheckCircle2
            className={`h-6 w-6 shrink-0 ${
              ride.status === 'completed' ? 'text-[#4E7A55]' : 'text-[#768C94]'
            }`}
          />
        )}
      </div>

      {/* Progression du trajet */}
      {ride.status !== 'cancelled' && (
        <div className="mt-4">
          <div className="grid grid-cols-4 gap-1.5">
            {PROGRESS_STEPS.map((step, index) => {
              const active = index <= currentIndex;
              return (
                <div key={step.key}>
                  <div
                    className={`h-1.5 rounded-full transition-colors duration-300 ${
                      active ? 'bg-[#0E7C94]' : 'bg-[#E5ECEE]'
                    }`}
                  />
                  <p
                    className={`mt-1.5 text-[11px] font-medium truncate ${
                      active ? 'text-[#0E7C94]' : 'text-[#768C94]'
                    }`}
                  >
                    {step.label}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Itinéraire & tarif */}
      <div className="mt-5 flex items-center justify-between gap-3 border-y border-[#ECF1F3] py-3.5 text-sm">
        <div className="flex min-w-0 items-center gap-2 text-[#0F2027]">
          <span className="truncate font-medium">{ride.pickup.name}</span>
          <ArrowRight className="h-3.5 w-3.5 shrink-0 text-[#768C94]" />
          <span className="truncate font-medium">{ride.dropoff.name}</span>
        </div>
        <span className="shrink-0 font-display text-base font-bold text-[#0F2027] tabular-nums">
          {formatAriary(ride.fareAr)}
        </span>
      </div>

      {/* Informations chauffeur */}
      <div className="mt-4 flex items-center gap-3.5">
        <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EEF7F9] text-[#0E7C94]">
          <Car className="h-5 w-5" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-semibold text-[#0F2027]">{ride.driver.name}</p>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#51666F] tabular-nums">
              <Star className="h-3.5 w-3.5 fill-[#C89222] text-[#C89222]" />
              {ride.driver.rating.toFixed(1)}
            </span>
          </div>
          <p className="truncate text-xs text-[#51666F]">
            {ride.driver.vehicleModel} · {ride.driver.plateNumber}
          </p>
          <p className="mt-0.5 text-xs text-[#768C94] tabular-nums">
            {PAYMENT_LABELS[ride.paymentMethod]} · Arrivée estimée {ride.etaMinutes} min
          </p>
        </div>
      </div>

      {ride.note && (
        <p className="mt-3 rounded-xl bg-[#F4F7F8] px-3.5 py-2 text-xs text-[#354A52]">
          Note chauffeur : {ride.note}
        </p>
      )}

      {shareFeedback && (
        <p className="mt-3 text-xs font-medium text-[#0E7C94]">{shareFeedback}</p>
      )}

      {/* Actions tactiles */}
      <div className="mt-5 flex flex-wrap gap-2.5">
        {!isFinished ? (
          <>
            <button
              type="button"
              onClick={handleShare}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#DCE6E9] bg-white px-4 py-2.5 text-sm font-semibold text-[#0F2027] whitespace-nowrap transition-colors hover:bg-[#F4F7F8]"
            >
              <Share2 className="h-4 w-4 text-[#0E7C94]" />
              <span>Partager</span>
            </button>
            <button
              type="button"
              onClick={onCancel}
              disabled={cancelling}
              className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl border border-[#EBCBC8] bg-[#FDF4F3] px-4 py-2.5 text-sm font-semibold text-[#9F2E24] whitespace-nowrap transition-colors hover:bg-[#F9E7E5] disabled:opacity-60"
            >
              <XCircle className="h-4 w-4" />
              <span>{cancelling ? 'Annulation…' : 'Annuler'}</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={onDismiss}
            className="flex min-h-[48px] w-full items-center justify-center rounded-xl bg-[#0E7C94] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#0A5D6F]"
          >
            Réserver une nouvelle course
          </button>
        )}
      </div>
    </div>
  );
}
