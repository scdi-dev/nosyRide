import type {PaymentMethod, RideStatus} from '../types/ride';

export function formatAriary(amount: number): string {
  return `${new Intl.NumberFormat('fr-FR').format(amount)} Ar`;
}

export function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  cash: 'Espèces',
  mvola: 'MVola',
  orange_money: 'Orange Money',
  airtel_money: 'Airtel Money',
};

export const RIDE_STATUS_LABELS: Record<RideStatus, {title: string; detail: string}> = {
  searching: {
    title: 'Recherche d’un chauffeur',
    detail: 'Nous prévenons les chauffeurs proches de votre point de départ.',
  },
  assigned: {
    title: 'Chauffeur confirmé',
    detail: 'Votre chauffeur a accepté la course et se prépare.',
  },
  arriving: {
    title: 'Arrivée imminente',
    detail: 'Votre véhicule approche du point de rendez-vous.',
  },
  in_progress: {
    title: 'Course en cours',
    detail: 'Bonne route avec nosyRide.',
  },
  completed: {
    title: 'Course terminée',
    detail: 'Merci d’avoir voyagé avec nosyRide.',
  },
  cancelled: {
    title: 'Course annulée',
    detail: 'Aucun montant n’a été facturé.',
  },
};
