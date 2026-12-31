# Système financier

Devise : **Ariary malgache (MGA)**. Tous les montants sont calculés et stockés côté serveur (numeric 19,4).

## 1. Tarification (`pricing_rules`)

- Règles versionnées par catégorie : `base_fare`, `per_km_rate`, `minimum_fare`, `valid_from`, `valid_to` (une règle active `valid_to IS NULL` par catégorie et organisation).
- Grille active (migration 0011) :

| Catégorie | Prise en charge | Par km | Minimum |
|---|---|---|---|
| Standard | 3 000 Ar | 1 500 Ar | 5 000 Ar |
| Confort | 5 000 Ar | 2 500 Ar | 8 000 Ar |
| Van | 8 000 Ar | 3 500 Ar | 12 000 Ar |

- Calcul (`estimate_price`) :
  1. `distance_km = round(max(haversine_km(départ, arrivée) × 1,3, 0,2), 2)` ;
  2. `prix = max(minimum_fare, base_fare + per_km_rate × distance_km)` ;
  3. arrondi au cent Ar supérieur : `ceil(prix / 100) × 100`.
- `estimate_price` (migration 0013) retourne une ligne par catégorie active, triée par `sort_order`, lorsque `p_category_id` est NULL, ou uniquement la catégorie demandée, avec le détail du calcul.
- La réservation (`create_booking_request`) recalcule le prix côté serveur et fige `estimated_price`, `final_price = NULL` (renseigné à l'acceptation / clôture via `coalesce(final_price, estimated_price)`).

## 2. Moyens de paiement

`payment_method` / `provider` : `mvola` (Telma), `orange_money`, `airtel_money`, `card`, `cash` (espèces à bord).

- À la création de la course, un **intent** `payment_intents` est créé en statut `pending` avec une référence unique `NR-XXXXXXXXXXXXXXXX`.
- `initiate_payment(p_booking_id, p_method)` (client propriétaire ou admin) :
  - refuse une course annulée ou déjà payée (`captured` existant) ;
  - réutilise l'intent `pending` le plus récent (met à jour `provider` et `amount`) ou en crée un nouveau ;
  - montant = `coalesce(final_price, estimated_price)` ;
  - méthodes acceptées : `mvola`, `orange_money`, `airtel_money`, `card` (les espèces sont confirmées à la fin de la course).
- **Mode démo (MVP)** : `confirm_payment_demo(p_provider_ref)` simule la confirmation fournisseur pour le client propriétaire (ou un admin), refuse `cash`, puis capture l'intent. L'application affiche clairement un bandeau « mode démo » et la référence à transmettre.
- **Production** : l'Edge Function `payment-webhook` (POST, secret `x-webhook-secret`) appelle `process_payment_webhook(p_provider_ref, p_status, p_org_id)` avec la clé `service_role`. Statuts supportés : `captured`, `failed`, `refunded`.
- **Espèces** : lors du passage d'une course à `completed` (`update_booking_status`), l'intent `cash` en attente est capturé automatiquement (encaissement à bord).

## 3. Capture et commissions

`_capture_payment_intent(p_intent_id)` (interne, `SECURITY DEFINER`) :

1. verrouille l'intent (`FOR UPDATE`) ;
2. **idempotence** : si déjà `captured`, retourne l'intent tel quel ; si `failed`/`refunded`, erreur ;
3. passe l'intent à `captured` avec `captured_at` ;
4. lit le taux de commission (`get_commission_rate()`, `platform_settings.commission_rate`, défaut 10 %) ;
5. calcule `commission = round(montant × taux, 2)` et `net = montant − commission` ;
6. insère une écriture `transactions` de type `payment` avec `idempotency_key = intent.id` (`ON CONFLICT DO NOTHING`) ;
7. met `bookings.payment_status = 'paid'`.

Le taux de commission est modifiable par un administrateur via `admin_update_commission(p_rate)` (0 à 0,5, soit 0 à 50 %) ; toute modification est tracée dans `platform_settings` (`updated_by`, `updated_at`) et auditée.

## 4. Ledger (`transactions`)

- **Append-only** : trigger `trg_transactions_append_only` (`block_modifications`) interdit `UPDATE` et `DELETE`.
- Colonnes : `booking_id`, `org_id`, `type` (`payment`, `refund`, `commission`, `adjustment`, `payout`), `amount` (négatif pour les remboursements), `currency`, `commission_amount`, `net_amount`, `idempotency_key`, `metadata`.
- Les corrections se font par écritures compensatrices.

## 5. Remboursements (`record_refund`)

- Réservé aux admins (`is_any_admin()` + admin de l'organisation ou super admin).
- Montant > 0 ; contrôle `cumul_remboursé + montant ≤ cumul_payé` (somme des `transactions` de type `payment` de la course).
- Insère une transaction `refund` de montant négatif (`net_amount = -montant`).
- Si le remboursement solde le paiement : `bookings.payment_status = 'refunded'` et les intents `captured` associés passent à `refunded`.
- Côté admin (`src/app/admin/index.tsx`) : onglet Paiements, bouton « Rembourser » sur les intents `captured`, validation du montant avant confirmation.

## 6. Revenus et statistiques

- **Chauffeur** (`get_driver_stats`) : `total_rides`, `today_rides`, `active_rides`, `gross_revenue` (somme `amount` des paiements de ses courses), `net_earnings` (`net_amount`), `commission_total`, `rating`, `rating_count`, `status`, `is_verified`.
- **Administrateur** (`admin_get_stats`) : revenus total / jour / mois, commissions, remboursements, panier moyen (`average_fare`), meilleure répartition par statut et méthode, série `revenue_last_7_days`.
- **Administrateur** (`admin_get_payments`) : `commission_rate`, totaux (`gross_revenue`, `commission_total`, `net_drivers_total`, `refunds_total`, `paid_bookings`), 200 derniers intents, 300 dernières transactions.

## 7. Contrôles d'accès (RLS)

- `payment_intents` et `transactions` lisibles uniquement par un admin ou un participant de la course concernée ; aucune écriture directe (`GRANT SELECT` seulement).
- `platform_settings` lisible par les authentifiés ; écriture uniquement via RPC admin.
- `process_payment_webhook` exécutable uniquement par `service_role`.
