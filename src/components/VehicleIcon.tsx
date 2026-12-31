import {Bike, Bus, Car, CarTaxiFront, Ship, Truck} from 'lucide-react';
import type {VehicleIconKey} from '../services/api';

export const VEHICLE_ICON_OPTIONS: Array<{key: VehicleIconKey; label: string}> = [
  {key: 'bajaja', label: 'Bajaja (Tuk-tuk)'},
  {key: 'taxi', label: 'Taxi'},
  {key: 'moto', label: 'Moto'},
  {key: 'car', label: 'Voiture'},
  {key: 'suv', label: '4x4 / SUV'},
  {key: 'van', label: 'Van / Minibus'},
  {key: 'boat', label: 'Bateau / Vedette'},
  {key: 'bike', label: 'Vélo / Scooter'},
];

interface VehicleIconProps {
  iconKey?: VehicleIconKey | string | null;
  className?: string;
}

export function VehicleIcon({iconKey, className = 'h-5 w-5'}: VehicleIconProps) {
  switch (iconKey) {
    case 'bajaja':
      return (
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          className={className}
          aria-hidden="true"
        >
          {/* Toit bajaja / tuk-tuk */}
          <path d="M5 10V7.5A2.5 2.5 0 0 1 7.5 5h6.5c1.8 0 3.2 1 3.8 2.6L19.5 12" />
          {/* Pare-brise & cabine */}
          <path d="M4 16V10h10.5l3 2.5H20a1 1 0 0 1 1 1V16" />
          <path d="M11 10v6" />
          {/* Sol / châssis */}
          <path d="M3 16h18" />
          {/* Roues */}
          <circle cx="6.8" cy="18" r="2" />
          <circle cx="17.8" cy="18" r="2" />
        </svg>
      );
    case 'taxi':
      return <CarTaxiFront className={className} aria-hidden="true" />;
    case 'moto':
    case 'bike':
      return <Bike className={className} aria-hidden="true" />;
    case 'van':
      return <Bus className={className} aria-hidden="true" />;
    case 'suv':
      return <Truck className={className} aria-hidden="true" />;
    case 'boat':
      return <Ship className={className} aria-hidden="true" />;
    default:
      return <Car className={className} aria-hidden="true" />;
  }
}
