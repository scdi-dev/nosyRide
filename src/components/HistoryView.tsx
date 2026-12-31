import {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ArrowLeft,
  Calendar,
  Car,
  CheckCircle2,
  CreditCard,
  MapPin,
  MessageSquare,
  Receipt,
  RefreshCw,
  Send,
  Star,
  XCircle,
} from 'lucide-react';
import {supabase} from '../lib/supabase';
import {formatUserError} from '../utils/errorMessages';
import {
  confirmCashPayment,
  getBookingDetails,
  getDriverLocation,
  getMyBookings,
  initiatePayment,
  listCustomFields,
  listMessages,
  markMessagesRead,
  sendMessage,
  submitRating,
  subscribeToMessages,
  updateBookingStatus,
  type BookingDetails,
  type BookingMessage,
  type BookingSummary,
  type CustomFieldDefinition,
  type DriverLocation,
  type SupabasePaymentMethod,
} from '../services/api';
import {
  BOOKING_STATUS_META,
  formatDateTimeFR,
  formatMGA,
  formatShortTimeFR,
  PAYMENT_METHOD_LABELS,
  PAYMENT_STATUS_META,
} from '../services/bookingLabels';
import {NosyBeMap, type MapMarker} from './NosyBeMap';
import {CustomFieldsSummary} from './CustomFieldsForm';

interface HistoryViewProps {
  currentUserId: string;
  initialBookingId?: string | null;
  onClearInitialBooking?: () => void;
}

export function HistoryView({
  currentUserId,
  initialBookingId = null,
  onClearInitialBooking,
}: HistoryViewProps) {
  const [bookings, setBookings] = useState<BookingSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(initialBookingId);
  const [detail, setDetail] = useState<BookingDetails | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [driverLoc, setDriverLoc] = useState<DriverLocation | null>(null);
  const [messages, setMessages] = useState<BookingMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [actionNotice, setActionNotice] = useState<{type: 'ok' | 'err'; text: string} | null>(
    null,
  );
  const [ratingValue, setRatingValue] = useState(5);
  const [ratingComment, setRatingComment] = useState('');
  const [payMethod, setPayMethod] = useState<Exclude<SupabasePaymentMethod, 'cash'>>('mvola');
  const [filter, setFilter] = useState<'all' | 'active' | 'done'>('all');
  const [bookingFieldDefs, setBookingFieldDefs] = useState<CustomFieldDefinition[]>([]);
  const debounceRef = useRef<number | null>(null);
  const driverIdRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listCustomFields('CLIENT', 'booking').then((defs) => {
      if (!cancelled) setBookingFieldDefs(defs);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    driverIdRef.current = detail?.driver_id ?? null;
  }, [detail?.driver_id]);

  useEffect(() => {
    if (initialBookingId) {
      setSelectedId(initialBookingId);
      onClearInitialBooking?.();
    }
  }, [initialBookingId, onClearInitialBooking]);

  const loadList = useCallback(async () => {
    try {
      const rows = await getMyBookings();
      setBookings(rows);
      setError(null);
    } catch (err) {
      setError(formatUserError(err, 'Impossible de charger vos courses pour le moment.'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (bookingId: string) => {
    setDetailLoading(true);
    try {
      const data = await getBookingDetails(bookingId);
      setDetail(data);
      if (data.payment_method !== 'cash') {
        setPayMethod(data.payment_method);
      }
      if (data.driver_id) {
        const loc = await getDriverLocation(data.driver_id).catch(() => null);
        setDriverLoc(loc);
      } else {
        setDriverLoc(null);
      }
      const msgs = await listMessages(bookingId).catch(() => []);
      setMessages(msgs);
      void markMessagesRead(bookingId).catch(() => {});
    } catch (err) {
      setActionNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de charger le détail de la course.'),
      });
    } finally {
      setDetailLoading(false);
    }
  }, []);

  // Chargement initial + Realtime rides-live (debounce 400 ms)
  useEffect(() => {
    void loadList();
    if (!supabase) return;
    const channel = supabase
      .channel('rides-live')
      .on('postgres_changes', {event: '*', schema: 'public', table: 'bookings'}, () => {
        if (debounceRef.current) window.clearTimeout(debounceRef.current);
        debounceRef.current = window.setTimeout(() => {
          void loadList();
        }, 400);
      })
      .subscribe();
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      void supabase?.removeChannel(channel);
    };
  }, [loadList]);

  // Détail + Realtime booking-detail:<id> + messages
  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setMessages([]);
      setDriverLoc(null);
      return;
    }
    setActionNotice(null);
    void loadDetail(selectedId);

    const unsubscribeMsg = subscribeToMessages(selectedId, (msg) => {
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      if (msg.sender_id !== currentUserId) {
        void markMessagesRead(selectedId).catch(() => {});
      }
    });

    const client = supabase;
    const channel = client
      ? client
          .channel(`booking-detail:${selectedId}`)
          .on(
            'postgres_changes',
            {
              event: '*',
              schema: 'public',
              table: 'bookings',
              filter: `id=eq.${selectedId}`,
            },
            () => {
              void loadDetail(selectedId);
            },
          )
          .on(
            'postgres_changes',
            {event: '*', schema: 'public', table: 'driver_locations'},
            (payload) => {
              const row = payload.new as DriverLocation | undefined;
              if (row && driverIdRef.current && row.driver_id === driverIdRef.current) {
                setDriverLoc(row);
              }
            },
          )
          .subscribe()
      : null;

    return () => {
      unsubscribeMsg();
      if (client && channel) {
        void client.removeChannel(channel);
      }
    };
  }, [selectedId, loadDetail, currentUserId]);

  const filteredBookings = useMemo(() => {
    if (filter === 'active') {
      return bookings.filter((b) =>
        ['requested', 'offered', 'accepted', 'in_progress'].includes(b.status),
      );
    }
    if (filter === 'done') {
      return bookings.filter((b) => ['completed', 'cancelled'].includes(b.status));
    }
    return bookings;
  }, [bookings, filter]);

  const handleCancel = async () => {
    if (!detail) return;
    setActionBusy(true);
    setActionNotice(null);
    try {
      await updateBookingStatus(detail.id, 'cancelled');
      await Promise.all([loadDetail(detail.id), loadList()]);
      setActionNotice({type: 'ok', text: 'Course annulée.'});
    } catch (err) {
      setActionNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’annuler cette course pour le moment.'),
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleInitiateElectronicPayment = async () => {
    if (!detail) return;
    setActionBusy(true);
    setActionNotice(null);
    try {
      const intent = await initiatePayment(detail.id, payMethod);
      await Promise.all([loadDetail(detail.id), loadList()]);
      setActionNotice({
        type: 'ok',
        text: `Demande de paiement enregistrée (référence ${intent.provider_reference}). En attente de confirmation opérateur.`,
      });
    } catch (err) {
      setActionNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’initier le paiement pour le moment.'),
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleConfirmCash = async () => {
    if (!detail) return;
    setActionBusy(true);
    setActionNotice(null);
    try {
      await confirmCashPayment(detail.id);
      await Promise.all([loadDetail(detail.id), loadList()]);
      setActionNotice({
        type: 'ok',
        text: 'Encaissement en espèces confirmé et enregistré.',
      });
    } catch (err) {
      setActionNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible de confirmer l’encaissement en espèces.'),
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleRatingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    setActionBusy(true);
    setActionNotice(null);
    try {
      await submitRating(detail.id, ratingValue, ratingComment.trim() || undefined);
      await Promise.all([loadDetail(detail.id), loadList()]);
      setRatingComment('');
      setActionNotice({type: 'ok', text: 'Merci pour votre note !'});
    } catch (err) {
      setActionNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’enregistrer votre note pour le moment.'),
      });
    } finally {
      setActionBusy(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail || !draft.trim()) return;
    setSending(true);
    try {
      const msg = await sendMessage(detail.id, draft);
      setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
      setDraft('');
    } catch (err) {
      setActionNotice({
        type: 'err',
        text: formatUserError(err, 'Impossible d’envoyer votre message pour le moment.'),
      });
    } finally {
      setSending(false);
    }
  };

  if (selectedId) {
    const markers: MapMarker[] = detail
      ? [
          {
            id: 'pickup',
            lat: detail.pickup_lat,
            lng: detail.pickup_lng,
            kind: 'pickup',
            label: 'Départ',
          },
          {
            id: 'dropoff',
            lat: detail.dropoff_lat,
            lng: detail.dropoff_lng,
            kind: 'dropoff',
            label: 'Arrivée',
          },
          ...(driverLoc && driverLoc.lat !== null && driverLoc.lng !== null
            ? [
                {
                  id: 'driver',
                  lat: driverLoc.lat,
                  lng: driverLoc.lng,
                  kind: 'driver' as const,
                  label: detail.driver_name || 'Chauffeur',
                },
              ]
            : []),
        ]
      : [];

    const canCancel =
      detail &&
      (detail.status === 'requested' ||
        detail.status === 'offered' ||
        detail.status === 'accepted');

    const isCustomer = Boolean(detail && detail.customer_id === currentUserId);
    const isAssignedDriver = Boolean(detail && detail.driver_id === currentUserId);
    const canManageElectronicPayment =
      Boolean(detail) &&
      isCustomer &&
      detail!.status !== 'cancelled' &&
      detail!.payment_status === 'pending';
    const hasPendingElectronicIntent = Boolean(
      detail?.payment_intent &&
        detail.payment_intent.status === 'pending' &&
        detail.payment_intent.provider !== 'cash',
    );
    const canDriverConfirmCash = Boolean(
      detail &&
        isAssignedDriver &&
        detail.payment_method === 'cash' &&
        detail.payment_status === 'pending' &&
        (detail.status === 'in_progress' || detail.status === 'completed'),
    );

    const canRate =
      detail && isCustomer && detail.status === 'completed' && !detail.rating;

    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSelectedId(null)}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-[#DCE6E9] bg-white px-4 text-sm font-semibold text-[#043F46] hover:bg-[#F4F7F8]"
          >
            <ArrowLeft className="h-4 w-4" />
            <span>Retour aux courses</span>
          </button>
          <button
            type="button"
            onClick={() => void loadDetail(selectedId)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#DCE6E9] bg-white px-4 text-xs font-semibold text-[#51666F] hover:bg-[#F4F7F8]"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Actualiser</span>
          </button>
        </div>

        {detailLoading && !detail ? (
          <div className="rounded-3xl border border-[#DCE6E9] bg-white p-10 text-center text-sm text-[#51666F]">
            Chargement de la course…
          </div>
        ) : detail ? (
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Colonne gauche : carte + itinéraire + actions */}
            <div className="space-y-4 lg:col-span-7">
              <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${BOOKING_STATUS_META[detail.status].badgeClass}`}
                      >
                        {BOOKING_STATUS_META[detail.status].label}
                      </span>
                      <span
                        className={`rounded-full px-3 py-1 text-xs font-semibold ${PAYMENT_STATUS_META[detail.payment_status].badgeClass}`}
                      >
                        {PAYMENT_STATUS_META[detail.payment_status].label}
                      </span>
                    </div>
                    <h2 className="mt-2 font-display text-lg font-bold text-[#0F2027]">
                      {detail.category_label} ·{' '}
                      {formatMGA(detail.final_price ?? detail.estimated_price)}
                    </h2>
                    <p className="text-xs text-[#667B83]">
                      {formatDateTimeFR(detail.created_at)} · {detail.distance_km} km ·{' '}
                      {PAYMENT_METHOD_LABELS[detail.payment_method]}
                    </p>
                  </div>
                  {canCancel && (
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleCancel()}
                      className="inline-flex h-10 items-center gap-1.5 rounded-full border border-[#D4A09B] bg-white px-4 text-xs font-semibold text-[#9A2C22] hover:bg-[#FDF4F3] disabled:opacity-50"
                    >
                      <XCircle className="h-4 w-4" />
                      <span>Annuler</span>
                    </button>
                  )}
                </div>

                {actionNotice && (
                  <p
                    role={actionNotice.type === 'err' ? 'alert' : 'status'}
                    className={`mt-3 rounded-xl px-4 py-2.5 text-xs font-medium ${
                      actionNotice.type === 'err'
                        ? 'bg-[#FDF4F3] text-[#9F2E24]'
                        : 'bg-[#E8F6EE] text-[#145C35]'
                    }`}
                  >
                    {actionNotice.text}
                  </p>
                )}

                <div className="mt-4 space-y-2 rounded-2xl bg-[#F4F7F8] p-4 text-sm">
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#0E7C94]" />
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667B83]">
                        Départ
                      </p>
                      <p className="font-medium text-[#0F2027]">
                        {detail.pickup_address ||
                          `${detail.pickup_lat.toFixed(4)}, ${detail.pickup_lng.toFixed(4)}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <span className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full bg-[#D97706]" />
                    <div>
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-[#667B83]">
                        Destination
                      </p>
                      <p className="font-medium text-[#0F2027]">
                        {detail.dropoff_address ||
                          `${detail.dropoff_lat.toFixed(4)}, ${detail.dropoff_lng.toFixed(4)}`}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="rounded-2xl border border-[#E6ECEE] p-3.5 text-xs">
                    <p className="font-semibold text-[#667B83]">Passager</p>
                    <p className="mt-1 font-bold text-[#0F2027]">
                      {detail.customer_name || '—'}
                    </p>
                    {detail.customer_phone && (
                      <p className="text-[#51666F]">{detail.customer_phone}</p>
                    )}
                  </div>
                  <div className="rounded-2xl border border-[#E6ECEE] p-3.5 text-xs">
                    <p className="font-semibold text-[#667B83]">Chauffeur & véhicule</p>
                    <p className="mt-1 font-bold text-[#0F2027]">
                      {detail.driver_name || 'En attente d’attribution'}
                    </p>
                    {detail.vehicle_label && (
                      <p className="text-[#51666F]">
                        {detail.vehicle_label}{' '}
                        {detail.vehicle_plate ? `(${detail.vehicle_plate})` : ''}
                      </p>
                    )}
                    {detail.driver_rating !== null && detail.driver_name && (
                      <p className="mt-0.5 inline-flex items-center gap-1 font-semibold text-[#8A5A00]">
                        <Star className="h-3 w-3 fill-[#E6B24C] text-[#E6B24C]" />
                        {Number(detail.driver_rating).toFixed(1)}
                      </p>
                    )}
                  </div>
                </div>

                {detail.notes && (
                  <p className="mt-3 rounded-xl bg-[#EEF6F7] px-3.5 py-2 text-xs text-[#043F46]">
                    Note : {detail.notes}
                  </p>
                )}
                <CustomFieldsSummary
                  data={detail.custom_data}
                  definitions={bookingFieldDefs}
                  className="mt-2.5"
                />
              </div>

              <NosyBeMap
                centerLat={(detail.pickup_lat + detail.dropoff_lat) / 2}
                centerLng={(detail.pickup_lng + detail.dropoff_lng) / 2}
                zoom={12}
                markers={markers}
                routePoints={[
                  {lat: detail.pickup_lat, lng: detail.pickup_lng},
                  {lat: detail.dropoff_lat, lng: detail.dropoff_lng},
                ]}
                heightClass="h-[260px] sm:h-[300px]"
              />

              {/* Paiement électronique (confirmation par webhook serveur sécurisé) */}
              {canManageElectronicPayment && (
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
                  <div className="flex items-start gap-2.5">
                    <CreditCard className="mt-0.5 h-5 w-5 shrink-0 text-[#0E7C94]" />
                    <div className="flex-1">
                      <h3 className="text-sm font-bold text-[#0F2027]">
                        {hasPendingElectronicIntent
                          ? 'Paiement en attente de confirmation'
                          : detail.payment_method === 'cash'
                            ? 'Règlement en espèces ou paiement mobile'
                            : 'Régler la course'}
                      </h3>

                      {hasPendingElectronicIntent && detail.payment_intent ? (
                        <div className="mt-2 space-y-2 text-xs text-[#354A52]">
                          <div className="rounded-2xl bg-[#F4F7F8] p-3 space-y-1">
                            <p className="flex justify-between gap-2">
                              <span className="text-[#667B83]">Opérateur</span>
                              <span className="font-semibold text-[#0F2027]">
                                {PAYMENT_METHOD_LABELS[detail.payment_intent.provider]}
                              </span>
                            </p>
                            <p className="flex justify-between gap-2">
                              <span className="text-[#667B83]">Référence</span>
                              <span className="font-mono font-bold text-[#043F46]">
                                {detail.payment_intent.provider_reference}
                              </span>
                            </p>
                            <p className="flex justify-between gap-2">
                              <span className="text-[#667B83]">Montant exact</span>
                              <span className="font-bold text-[#0F2027]">
                                {formatMGA(detail.payment_intent.amount)}
                              </span>
                            </p>
                          </div>
                          <p className="text-[11px] leading-relaxed text-[#667B83]">
                            Utilisez cette référence auprès de votre opérateur. La
                            validation est effectuée automatiquement dès réception de la
                            confirmation sécurisée.
                          </p>
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void loadDetail(detail.id)}
                              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#043F46] px-5 text-xs font-semibold text-white hover:bg-[#06555F] disabled:opacity-50"
                            >
                              <RefreshCw className="h-3.5 w-3.5" />
                              <span>Vérifier le statut</span>
                            </button>
                            <select
                              value={payMethod}
                              onChange={(e) =>
                                setPayMethod(
                                  e.target.value as Exclude<SupabasePaymentMethod, 'cash'>,
                                )
                              }
                              aria-label="Changer de moyen de paiement"
                              className="h-10 rounded-xl border border-[#CBD6DA] bg-white px-3 text-xs font-semibold text-[#0F2027]"
                            >
                              <option value="mvola">MVola</option>
                              <option value="orange_money">Orange Money</option>
                              <option value="airtel_money">Airtel Money</option>
                              <option value="card">Carte bancaire</option>
                            </select>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleInitiateElectronicPayment()}
                              className="h-10 rounded-full border border-[#DCE6E9] px-4 text-xs font-semibold text-[#043F46] hover:bg-[#F4F7F8] disabled:opacity-50"
                            >
                              Mettre à jour
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="mt-1 text-xs leading-relaxed text-[#51666F]">
                            {detail.payment_method === 'cash'
                              ? 'Réglez directement le chauffeur en espèces à l’arrivée, ou initiez un paiement mobile/carte ci-dessous.'
                              : 'Initiez votre demande de paiement pour générer votre référence officielle de transaction.'}
                          </p>
                          <div className="mt-3 flex flex-wrap items-center gap-2">
                            <select
                              value={payMethod}
                              onChange={(e) =>
                                setPayMethod(
                                  e.target.value as Exclude<SupabasePaymentMethod, 'cash'>,
                                )
                              }
                              aria-label="Moyen de paiement"
                              className="h-10 rounded-xl border border-[#CBD6DA] bg-white px-3 text-xs font-semibold text-[#0F2027]"
                            >
                              <option value="mvola">MVola</option>
                              <option value="orange_money">Orange Money</option>
                              <option value="airtel_money">Airtel Money</option>
                              <option value="card">Carte bancaire</option>
                            </select>
                            <button
                              type="button"
                              disabled={actionBusy}
                              onClick={() => void handleInitiateElectronicPayment()}
                              className="inline-flex h-10 items-center gap-2 rounded-full bg-[#043F46] px-5 text-xs font-semibold text-white hover:bg-[#06555F] disabled:opacity-50"
                            >
                              <CheckCircle2 className="h-4 w-4" />
                              <span>
                                Initier le paiement (
                                {formatMGA(detail.final_price ?? detail.estimated_price)})
                              </span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Encaissement espèces (chauffeur assigné uniquement) */}
              {canDriverConfirmCash && (
                <div className="rounded-3xl border border-[#0E7C94]/40 bg-[#EEF6F7] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F2027]">
                        Encaissement espèces à confirmer
                      </h3>
                      <p className="mt-0.5 text-xs text-[#51666F]">
                        Montant à percevoir :{' '}
                        <strong className="text-[#043F46]">
                          {formatMGA(detail.final_price ?? detail.estimated_price)}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={actionBusy}
                      onClick={() => void handleConfirmCash()}
                      className="inline-flex h-10 items-center gap-2 rounded-full bg-[#145C35] px-5 text-xs font-semibold text-white hover:bg-[#0F4729] disabled:opacity-50"
                    >
                      <CheckCircle2 className="h-4 w-4" />
                      <span>Confirmer l’encaissement</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Notation 1 à 5 étoiles */}
              {canRate && (
                <form
                  onSubmit={(e) => void handleRatingSubmit(e)}
                  className="rounded-3xl border border-[#DCE6E9] bg-white p-5 space-y-3"
                >
                  <h3 className="text-sm font-bold text-[#0F2027]">
                    Noter votre chauffeur
                  </h3>
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        key={star}
                        type="button"
                        onClick={() => setRatingValue(star)}
                        aria-label={`${star} étoile${star > 1 ? 's' : ''}`}
                        className="p-1"
                      >
                        <Star
                          className={`h-7 w-7 transition-colors ${
                            star <= ratingValue
                              ? 'fill-[#E6B24C] text-[#E6B24C]'
                              : 'text-[#CBD6DA]'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <textarea
                    value={ratingComment}
                    onChange={(e) => setRatingComment(e.target.value)}
                    placeholder="Commentaire optionnel…"
                    rows={2}
                    maxLength={400}
                    className="w-full rounded-2xl border border-[#CBD6DA] p-3 text-sm focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
                  />
                  <button
                    type="submit"
                    disabled={actionBusy}
                    className="h-10 rounded-full bg-[#043F46] px-5 text-xs font-semibold text-white hover:bg-[#06555F] disabled:opacity-50"
                  >
                    Envoyer ma note
                  </button>
                </form>
              )}

              {detail.rating && (
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
                  <p className="text-xs font-semibold text-[#667B83]">Votre note</p>
                  <div className="mt-1 flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <Star
                        key={star}
                        className={`h-4 w-4 ${
                          star <= detail.rating!.rating
                            ? 'fill-[#E6B24C] text-[#E6B24C]'
                            : 'text-[#CBD6DA]'
                        }`}
                      />
                    ))}
                  </div>
                  {detail.rating.comment && (
                    <p className="mt-1.5 text-sm text-[#0F2027]">{detail.rating.comment}</p>
                  )}
                </div>
              )}
            </div>

            {/* Colonne droite : reçu, historique et messagerie */}
            <div className="space-y-4 lg:col-span-5">
              {/* Reçu */}
              <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F2027]">
                  <Receipt className="h-4 w-4 text-[#0E7C94]" />
                  <span>Reçu & transactions</span>
                </div>
                {detail.payment_intent ? (
                  <div className="mt-3 space-y-1.5 rounded-2xl bg-[#F4F7F8] p-3.5 text-xs">
                    <div className="flex justify-between">
                      <span className="text-[#667B83]">Référence</span>
                      <span className="font-mono font-semibold text-[#0F2027]">
                        {detail.payment_intent.provider_reference}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#667B83]">Moyen</span>
                      <span className="font-semibold text-[#0F2027]">
                        {PAYMENT_METHOD_LABELS[detail.payment_intent.provider]}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#667B83]">Montant</span>
                      <span className="font-bold text-[#043F46]">
                        {formatMGA(detail.payment_intent.amount)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[#667B83]">Statut</span>
                      <span className="font-semibold text-[#0F2027]">
                        {detail.payment_intent.status}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-[#667B83]">
                    Aucun paiement électronique initié pour cette course.
                  </p>
                )}

                {detail.transactions.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {detail.transactions.map((tx) => (
                      <div
                        key={tx.id}
                        className="flex items-center justify-between rounded-xl border border-[#E6ECEE] px-3 py-2 text-xs"
                      >
                        <div>
                          <p className="font-semibold capitalize text-[#0F2027]">
                            {tx.type}
                          </p>
                          <p className="text-[11px] text-[#667B83]">
                            {formatDateTimeFR(tx.created_at)}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold text-[#0F2027]">{formatMGA(tx.amount)}</p>
                          {tx.commission_amount > 0 && (
                            <p className="text-[11px] text-[#667B83]">
                              Comm. {formatMGA(tx.commission_amount)}
                            </p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Historique des statuts */}
              {detail.status_history.length > 0 && (
                <div className="rounded-3xl border border-[#DCE6E9] bg-white p-5">
                  <h3 className="text-sm font-bold text-[#0F2027]">
                    Suivi de la course
                  </h3>
                  <ol className="mt-3 space-y-2.5 border-l-2 border-[#DCE6E9] pl-4 text-xs">
                    {detail.status_history.map((step, i) => (
                      <li key={`${step.new_status}-${i}`} className="relative">
                        <span className="absolute -left-[21px] top-1 h-2.5 w-2.5 rounded-full bg-[#0E7C94] ring-2 ring-white" />
                        <p className="font-semibold text-[#0F2027]">
                          {BOOKING_STATUS_META[step.new_status as keyof typeof BOOKING_STATUS_META]
                            ?.label || step.new_status}
                        </p>
                        <p className="text-[#667B83]">
                          {formatDateTimeFR(step.created_at)}
                        </p>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Messagerie interne */}
              <div className="flex flex-col rounded-3xl border border-[#DCE6E9] bg-white p-5">
                <div className="flex items-center gap-2 text-sm font-bold text-[#0F2027]">
                  <MessageSquare className="h-4 w-4 text-[#0E7C94]" />
                  <span>Chat de la course</span>
                </div>
                <div className="mt-3 max-h-64 space-y-2 overflow-y-auto rounded-2xl bg-[#F4F7F8] p-3">
                  {messages.length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#667B83]">
                      Aucun message pour le moment.
                    </p>
                  ) : (
                    messages.map((msg) => {
                      const mine = msg.sender_id === currentUserId;
                      return (
                        <div
                          key={msg.id}
                          className={`flex ${mine ? 'justify-end' : 'justify-start'}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-3.5 py-2 text-xs ${
                              mine
                                ? 'bg-[#043F46] text-white'
                                : 'bg-white text-[#0F2027] shadow-xs'
                            }`}
                          >
                            <p className="whitespace-pre-wrap">{msg.content}</p>
                            <p
                              className={`mt-1 text-[10px] ${
                                mine ? 'text-white/70' : 'text-[#667B83]'
                              }`}
                            >
                              {formatShortTimeFR(msg.created_at)}
                            </p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
                <form onSubmit={(e) => void handleSendMessage(e)} className="mt-3 flex gap-2">
                  <input
                    type="text"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    placeholder="Écrire un message…"
                    maxLength={2000}
                    className="h-11 flex-1 rounded-full border border-[#CBD6DA] px-4 text-sm focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
                  />
                  <button
                    type="submit"
                    disabled={sending || !draft.trim()}
                    aria-label="Envoyer"
                    className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#043F46] text-white hover:bg-[#06555F] disabled:opacity-50"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </form>
              </div>
            </div>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold text-[#0F2027]">Mes courses</h1>
          <p className="text-xs text-[#667B83]">
            Suivi temps réel, reçus, paiements et messagerie par course.
          </p>
        </div>
        <div className="flex items-center gap-1.5 rounded-full border border-[#DCE6E9] bg-white p-1 text-xs font-semibold">
          {(
            [
              {id: 'all', label: 'Toutes'},
              {id: 'active', label: 'En cours'},
              {id: 'done', label: 'Terminées'},
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setFilter(item.id)}
              className={`rounded-full px-3.5 py-1.5 transition-colors ${
                filter === item.id
                  ? 'bg-[#043F46] text-white'
                  : 'text-[#51666F] hover:bg-[#F4F7F8]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-2xl bg-[#FDF4F3] px-4 py-3 text-xs font-medium text-[#9F2E24]"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="rounded-3xl border border-[#DCE6E9] bg-white p-10 text-center text-sm text-[#51666F]">
          Chargement de vos courses…
        </div>
      ) : filteredBookings.length === 0 ? (
        <div className="rounded-3xl border border-[#DCE6E9] bg-white p-10 text-center">
          <Car className="mx-auto h-9 w-9 text-[#0E7C94]/50" />
          <p className="mt-3 text-sm font-semibold text-[#0F2027]">
            Aucune course à afficher
          </p>
          <p className="mt-1 text-xs text-[#667B83]">
            Réservez un trajet depuis l’onglet Accueil pour le retrouver ici.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredBookings.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setSelectedId(b.id)}
              className="flex flex-col rounded-3xl border border-[#DCE6E9] bg-white p-5 text-left transition-colors hover:border-[#043F46]/45 hover:bg-[#FAFCFC]"
            >
              <div className="flex w-full items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${BOOKING_STATUS_META[b.status].badgeClass}`}
                  >
                    {BOOKING_STATUS_META[b.status].label}
                  </span>
                  <span className="rounded-full bg-[#F4F7F8] px-2.5 py-0.5 text-[11px] font-semibold text-[#51666F]">
                    {b.is_driver ? 'Chauffeur' : 'Passager'}
                  </span>
                </div>
                <span className="font-display text-sm font-bold text-[#043F46]">
                  {formatMGA(b.final_price ?? b.estimated_price)}
                </span>
              </div>

              <div className="mt-3 space-y-1 text-xs text-[#0F2027]">
                <p className="flex items-center gap-2 truncate">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#0E7C94]" />
                  <span className="truncate font-medium">
                    {b.pickup_address || `${b.pickup_lat.toFixed(3)}, ${b.pickup_lng.toFixed(3)}`}
                  </span>
                </p>
                <p className="flex items-center gap-2 truncate">
                  <MapPin className="h-3.5 w-3.5 shrink-0 text-[#D97706]" />
                  <span className="truncate font-medium">
                    {b.dropoff_address ||
                      `${b.dropoff_lat.toFixed(3)}, ${b.dropoff_lng.toFixed(3)}`}
                  </span>
                </p>
              </div>

              <div className="mt-3 flex w-full items-center justify-between border-t border-[#EEF2F3] pt-3 text-[11px] text-[#667B83]">
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3 w-3" />
                  {formatDateTimeFR(b.scheduled_at ?? b.created_at)}
                </span>
                <span>
                  {b.category_label} · {PAYMENT_METHOD_LABELS[b.payment_method]}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
