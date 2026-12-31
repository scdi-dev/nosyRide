import type {
  BookingStatus,
  DriverAvailabilityStatus,
  PaymentStatus,
  SupabasePaymentMethod,
  UserRoleCode,
} from './api';

export const BOOKING_STATUS_META: Record<
  BookingStatus,
  {label: string; badgeClass: string}
> = {
  requested: {
    label: 'Demandée',
    badgeClass: 'bg-[#FFF5E0] text-[#8A5A00]',
  },
  offered: {
    label: 'Proposée',
    badgeClass: 'bg-[#EEF6F7] text-[#043F46]',
  },
  accepted: {
    label: 'Acceptée',
    badgeClass: 'bg-[#E6F4F7] text-[#0A5A6A]',
  },
  in_progress: {
    label: 'En cours',
    badgeClass: 'bg-[#E5F2FF] text-[#0C4F8F]',
  },
  completed: {
    label: 'Terminée',
    badgeClass: 'bg-[#E8F6EE] text-[#145C35]',
  },
  cancelled: {
    label: 'Annulée',
    badgeClass: 'bg-[#FDECEB] text-[#9A2C22]',
  },
};

export const PAYMENT_METHOD_LABELS: Record<SupabasePaymentMethod, string> = {
  mvola: 'MVola',
  orange_money: 'Orange Money',
  airtel_money: 'Airtel Money',
  card: 'Carte bancaire',
  cash: 'Espèces',
};

export const PAYMENT_STATUS_META: Record<
  PaymentStatus,
  {label: string; badgeClass: string}
> = {
  pending: {label: 'En attente', badgeClass: 'bg-[#FFF5E0] text-[#8A5A00]'},
  paid: {label: 'Payé', badgeClass: 'bg-[#E8F6EE] text-[#145C35]'},
  refunded: {label: 'Remboursé', badgeClass: 'bg-[#EEF1F3] text-[#42555E]'},
  failed: {label: 'Échec', badgeClass: 'bg-[#FDECEB] text-[#9A2C22]'},
  cancelled: {label: 'Annulé', badgeClass: 'bg-[#FDECEB] text-[#9A2C22]'},
};

export const DRIVER_STATUS_META: Record<
  DriverAvailabilityStatus,
  {label: string; badgeClass: string}
> = {
  online: {label: 'En ligne', badgeClass: 'bg-[#E8F6EE] text-[#145C35]'},
  offline: {label: 'Hors ligne', badgeClass: 'bg-[#EEF1F3] text-[#42555E]'},
  busy: {label: 'En course', badgeClass: 'bg-[#E5F2FF] text-[#0C4F8F]'},
  suspended: {label: 'Suspendu', badgeClass: 'bg-[#FDECEB] text-[#9A2C22]'},
};

export const ROLE_LABELS: Record<UserRoleCode, string> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Administrateur',
  FLEET_MANAGER: 'Gestionnaire de flotte',
  DRIVER: 'Chauffeur',
  CLIENT: 'Client',
};

export function formatMGA(amount: number | null | undefined): string {
  const safe = Number.isFinite(Number(amount)) ? Math.round(Number(amount)) : 0;
  return `${new Intl.NumberFormat('fr-FR').format(safe)} Ar`;
}

export function formatDateTimeFR(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function formatShortTimeFR(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}
