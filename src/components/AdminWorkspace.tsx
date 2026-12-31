import {useState} from 'react';
import {Check, X} from 'lucide-react';
import type {
  AppUser,
  DisputeTicket,
  LanguageCode,
  PlatformConfig,
  VehicleType,
} from '../types/ride';
import {LANGUAGES, type TranslationDict} from '../i18n/translations';

interface AdminWorkspaceProps {
  t: TranslationDict;
  users: AppUser[];
  disputes: DisputeTicket[];
  config: PlatformConfig;
  onUpdateUser: (id: string, patch: Partial<AppUser>) => void;
  onUpdateConfig: (next: PlatformConfig) => void;
  onUpdateDispute: (id: string, status: DisputeTicket['status']) => void;
}

type AdminSection = 'accounts' | 'fares' | 'ai' | 'languages' | 'disputes';

export function AdminWorkspace({
  t,
  users,
  disputes,
  config,
  onUpdateUser,
  onUpdateConfig,
  onUpdateDispute,
}: AdminWorkspaceProps) {
  const [section, setSection] = useState<AdminSection>('accounts');

  const proUsers = users.filter((u) => u.role !== 'admin' && u.role !== 'passenger');
  const pendingCount = proUsers.filter((u) => u.status === 'pending').length;
  const openDisputes = disputes.filter((d) => d.status !== 'resolved').length;

  const sections: {id: AdminSection; label: string}[] = [
    {id: 'accounts', label: `Comptes pros (${pendingCount})`},
    {id: 'fares', label: 'Tarifs'},
    {id: 'ai', label: 'Paramètres IA'},
    {id: 'languages', label: '8 langues'},
    {id: 'disputes', label: `Litiges (${openDisputes})`},
  ];

  return (
    <section className="space-y-5">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#0F2027]">
          Back-office {t.roles.admin}
        </h1>
        <p className="mt-0.5 text-sm text-[#51666F]">
          Validation des pros, commissions, tarification, IA, langues et modération
        </p>
      </div>

      {/* Onglets de section */}
      <div className="no-scrollbar flex gap-1.5 overflow-x-auto rounded-xl bg-white p-1 border border-[#DCE6E9]">
        {sections.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => setSection(s.id)}
            className={`min-h-[40px] shrink-0 rounded-lg px-3.5 text-xs font-semibold whitespace-nowrap transition-colors ${
              section === s.id
                ? 'bg-[#0E7C94] text-white'
                : 'text-[#51666F] hover:bg-[#F4F7F8] hover:text-[#0F2027]'
            }`}
          >
            {s.label}
          </button>
        ))}
      </div>

      {section === 'accounts' && (
        <div className="overflow-hidden rounded-3xl border border-[#DCE6E9] bg-white">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-[#ECF1F3] bg-[#F8FAFB] text-xs text-[#51666F]">
                  <th className="px-4 py-3 font-medium">Compte</th>
                  <th className="px-4 py-3 font-medium">Rôle</th>
                  <th className="px-4 py-3 font-medium">Statut</th>
                  <th className="px-4 py-3 font-medium">Commission (%)</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECF1F3]">
                {proUsers.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-[#0F2027]">{u.fullName}</p>
                      <p className="text-xs text-[#51666F]">{u.email}</p>
                    </td>
                    <td className="px-4 py-3 text-xs text-[#354A52]">
                      {t.roles[u.role]}
                    </td>
                    <td className="px-4 py-3 text-xs font-medium text-[#354A52]">
                      {u.status === 'active'
                        ? 'Validé'
                        : u.status === 'pending'
                          ? 'En attente'
                          : 'Refusé'}
                    </td>
                    <td className="px-4 py-3">
                      <input
                        type="number"
                        min={0}
                        max={40}
                        value={u.commissionPct}
                        onChange={(e) =>
                          onUpdateUser(u.id, {
                            commissionPct: Math.min(40, Math.max(0, Number(e.target.value))),
                          })
                        }
                        className="min-h-[36px] w-20 rounded-lg border border-[#DCE6E9] bg-[#F4F7F8] px-2.5 text-xs tabular-nums"
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => onUpdateUser(u.id, {status: 'active'})}
                          aria-label="Valider"
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#4E7A55] px-2.5 text-xs font-semibold text-white"
                        >
                          <Check className="h-3.5 w-3.5" />
                          <span>Valider</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onUpdateUser(u.id, {status: 'rejected'})}
                          aria-label="Refuser"
                          className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-[#EBCBC8] bg-[#FDF4F3] px-2.5 text-xs font-semibold text-[#9F2E24]"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Refuser</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {section === 'fares' && (
        <div className="grid gap-4 sm:grid-cols-2">
          {(['tuktuk', 'confort', 'suv', 'moto'] as VehicleType[]).map((type) => {
            const rule = config.fareRules[type];
            return (
              <div
                key={type}
                className="space-y-3 rounded-3xl border border-[#DCE6E9] bg-white p-5"
              >
                <div>
                  <h2 className="font-display text-base font-semibold text-[#0F2027]">
                    {rule.label}
                  </h2>
                  <p className="text-xs text-[#51666F]">
                    {rule.subtitle} · {rule.capacity} places
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs text-[#51666F]">
                      Prise en charge (Ar)
                    </label>
                    <input
                      type="number"
                      step={500}
                      min={1000}
                      value={rule.baseAr}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          fareRules: {
                            ...config.fareRules,
                            [type]: {
                              ...rule,
                              baseAr: Math.max(500, Number(e.target.value)),
                            },
                          },
                        })
                      }
                      className="min-h-[42px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-sm tabular-nums"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs text-[#51666F]">
                      Prix / km (Ar)
                    </label>
                    <input
                      type="number"
                      step={200}
                      min={500}
                      value={rule.perKmAr}
                      onChange={(e) =>
                        onUpdateConfig({
                          ...config,
                          fareRules: {
                            ...config.fareRules,
                            [type]: {
                              ...rule,
                              perKmAr: Math.max(200, Number(e.target.value)),
                            },
                          },
                        })
                      }
                      className="min-h-[42px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-sm tabular-nums"
                    />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {section === 'ai' && (
        <div className="max-w-2xl space-y-4 rounded-3xl border border-[#DCE6E9] bg-white p-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold text-[#0F2027]">
                Estimation tarifaire assistée par IA
              </h2>
              <p className="text-xs text-[#51666F]">
                Exécutée côté serveur via Gemini sans exposer de clé dans le navigateur
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={config.aiSettings.enabled}
              onClick={() =>
                onUpdateConfig({
                  ...config,
                  aiSettings: {
                    ...config.aiSettings,
                    enabled: !config.aiSettings.enabled,
                  },
                })
              }
              className={`relative h-8 w-14 shrink-0 rounded-full transition-colors ${
                config.aiSettings.enabled ? 'bg-[#0E7C94]' : 'bg-[#CBD6DA]'
              }`}
            >
              <span
                className={`absolute top-1 left-1 h-6 w-6 rounded-full bg-white transition-transform ${
                  config.aiSettings.enabled ? 'translate-x-6' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-[#51666F]">
                Heure de pointe (%)
              </label>
              <input
                type="number"
                min={0}
                max={60}
                value={config.aiSettings.peakSurchargePct}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    aiSettings: {
                      ...config.aiSettings,
                      peakSurchargePct: Number(e.target.value),
                    },
                  })
                }
                className="min-h-[42px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#51666F]">Nuit (%)</label>
              <input
                type="number"
                min={0}
                max={60}
                value={config.aiSettings.nightSurchargePct}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    aiSettings: {
                      ...config.aiSettings,
                      nightSurchargePct: Number(e.target.value),
                    },
                  })
                }
                className="min-h-[42px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-sm tabular-nums"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-[#51666F]">Pluie (%)</label>
              <input
                type="number"
                min={0}
                max={60}
                value={config.aiSettings.rainSurchargePct}
                onChange={(e) =>
                  onUpdateConfig({
                    ...config,
                    aiSettings: {
                      ...config.aiSettings,
                      rainSurchargePct: Number(e.target.value),
                    },
                  })
                }
                className="min-h-[42px] w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] px-3 text-sm tabular-nums"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs text-[#51666F]">
              Contexte local transmis à l’estimation IA
            </label>
            <textarea
              rows={3}
              maxLength={220}
              value={config.aiSettings.localContextNote}
              onChange={(e) =>
                onUpdateConfig({
                  ...config,
                  aiSettings: {
                    ...config.aiSettings,
                    localContextNote: e.target.value,
                  },
                })
              }
              className="w-full rounded-xl border border-[#DCE6E9] bg-[#F4F7F8] p-3 text-sm focus:border-[#0E7C94] focus:bg-white focus:outline-none"
            />
          </div>
        </div>
      )}

      {section === 'languages' && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {LANGUAGES.map((l) => {
            const enabled = config.enabledLanguages[l.code] !== false;
            return (
              <button
                key={l.code}
                type="button"
                onClick={() => {
                  const nextLangs: Record<LanguageCode, boolean> = {
                    ...config.enabledLanguages,
                    [l.code]: !enabled,
                  };
                  // Garder au moins une langue active
                  if (Object.values(nextLangs).some(Boolean)) {
                    onUpdateConfig({...config, enabledLanguages: nextLangs});
                  }
                }}
                className={`flex min-h-[68px] items-center justify-between rounded-2xl border px-4 text-start transition-colors ${
                  enabled
                    ? 'border-[#0E7C94] bg-[#EEF7F9]'
                    : 'border-[#DCE6E9] bg-white opacity-70'
                }`}
              >
                <div>
                  <p className="font-semibold text-[#0F2027]">{l.nativeName}</p>
                  <p className="text-xs text-[#51666F]">
                    {l.name} · {l.dir.toUpperCase()}
                  </p>
                </div>
                <span className="text-xs font-semibold text-[#0E7C94]">
                  {enabled ? 'Actif' : 'Off'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {section === 'disputes' && (
        <div className="space-y-3">
          {disputes.length === 0 ? (
            <div className="rounded-3xl border border-[#DCE6E9] bg-white p-8 text-center text-sm text-[#51666F]">
              Aucun litige ouvert.
            </div>
          ) : (
            disputes.map((d) => (
              <div
                key={d.id}
                className="flex flex-col gap-3 rounded-3xl border border-[#DCE6E9] bg-white p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div>
                  <p className="text-xs text-[#51666F] tabular-nums">
                    {d.rideReference} · {d.reporterName} ({t.roles[d.reporterRole]}) ·{' '}
                    {d.status === 'open'
                      ? 'Ouvert'
                      : d.status === 'reviewing'
                        ? 'En examen'
                        : 'Résolu'}
                  </p>
                  <h3 className="mt-0.5 font-semibold text-[#0F2027]">{d.subject}</h3>
                  <p className="mt-0.5 text-sm text-[#51666F]">{d.description}</p>
                </div>
                <div className="flex shrink-0 gap-2">
                  <button
                    type="button"
                    onClick={() => onUpdateDispute(d.id, 'reviewing')}
                    className="min-h-[40px] rounded-xl border border-[#DCE6E9] px-3 text-xs font-semibold text-[#0F2027]"
                  >
                    Examiner
                  </button>
                  <button
                    type="button"
                    onClick={() => onUpdateDispute(d.id, 'resolved')}
                    className="min-h-[40px] rounded-xl bg-[#4E7A55] px-3 text-xs font-semibold text-white"
                  >
                    Résoudre
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </section>
  );
}
