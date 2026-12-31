import type {CustomFieldDefinition} from '../services/api';

interface CustomFieldsFormProps {
  fields: CustomFieldDefinition[];
  values: Record<string, unknown>;
  onChange: (key: string, value: unknown) => void;
  compact?: boolean;
}

export function validateCustomFields(
  fields: CustomFieldDefinition[],
  values: Record<string, unknown>,
): string | null {
  for (const field of fields) {
    if (!field.is_required || !field.is_active) continue;
    const raw = values[field.field_key];
    if (field.field_type === 'checkbox') {
      if (raw !== true) {
        return `Le champ obligatoire « ${field.label} » doit être coché.`;
      }
    } else if (raw === undefined || raw === null || String(raw).trim() === '') {
      return `Le champ obligatoire « ${field.label} » doit être rempli.`;
    }
  }
  return null;
}

export function CustomFieldsForm({
  fields,
  values,
  onChange,
  compact = false,
}: CustomFieldsFormProps) {
  if (fields.length === 0) return null;

  const inputClass = compact
    ? 'h-10 w-full rounded-xl border border-[#CBD6DA] bg-white px-3 text-sm text-[#0F2027] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15'
    : 'h-12 w-full rounded-2xl border border-[#CBD6DA] bg-white px-4 text-sm text-[#0F2027] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15';

  return (
    <div className="space-y-3">
      {fields.map((field) => {
        const val = values[field.field_key];

        if (field.field_type === 'checkbox') {
          return (
            <label
              key={field.id}
              className="flex cursor-pointer items-center gap-2.5 rounded-2xl border border-[#E2EAEC] bg-[#F9FBFC] px-3.5 py-2.5 text-xs font-medium text-[#0F2027]"
            >
              <input
                type="checkbox"
                checked={val === true}
                onChange={(e) => onChange(field.field_key, e.target.checked)}
                className="h-4 w-4 rounded border-[#CBD6DA] text-[#043F46] accent-[#043F46]"
              />
              <span>
                {field.label}
                {field.is_required && <span className="ml-1 text-[#9A2C22]">*</span>}
              </span>
            </label>
          );
        }

        return (
          <div key={field.id}>
            <label className="mb-1 block text-xs font-semibold text-[#51666F]">
              {field.label}
              {field.is_required && <span className="ml-1 text-[#9A2C22]">*</span>}
            </label>

            {field.field_type === 'textarea' ? (
              <textarea
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => onChange(field.field_key, e.target.value)}
                placeholder={field.placeholder || undefined}
                required={field.is_required}
                rows={2}
                className="w-full rounded-2xl border border-[#CBD6DA] bg-white px-3.5 py-2.5 text-sm text-[#0F2027] focus:border-[#043F46] focus:outline-none focus:ring-2 focus:ring-[#043F46]/15"
              />
            ) : field.field_type === 'select' ? (
              <select
                value={typeof val === 'string' ? val : ''}
                onChange={(e) => onChange(field.field_key, e.target.value)}
                required={field.is_required}
                className={inputClass}
              >
                <option value="">{field.placeholder || 'Sélectionner…'}</option>
                {(Array.isArray(field.options) ? field.options : []).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            ) : (
              <input
                type={
                  field.field_type === 'number'
                    ? 'number'
                    : field.field_type === 'tel'
                      ? 'tel'
                      : field.field_type === 'date'
                        ? 'date'
                        : 'text'
                }
                value={val === undefined || val === null ? '' : String(val)}
                onChange={(e) =>
                  onChange(
                    field.field_key,
                    field.field_type === 'number' && e.target.value !== ''
                      ? Number(e.target.value)
                      : e.target.value,
                  )
                }
                placeholder={field.placeholder || undefined}
                required={field.is_required}
                className={inputClass}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

interface CustomFieldsSummaryProps {
  data?: Record<string, unknown> | null;
  definitions?: CustomFieldDefinition[];
  className?: string;
}

export function CustomFieldsSummary({
  data,
  definitions = [],
  className = '',
}: CustomFieldsSummaryProps) {
  if (!data || typeof data !== 'object') return null;
  const entries = Object.entries(data).filter(
    ([, value]) =>
      value !== null &&
      value !== undefined &&
      value !== '' &&
      value !== false,
  );
  if (entries.length === 0) return null;

  const labelMap = new Map(definitions.map((d) => [d.field_key, d.label]));

  return (
    <div className={`flex flex-wrap gap-1.5 ${className}`}>
      {entries.map(([key, value]) => {
        const label = labelMap.get(key) ?? key.replace(/_/g, ' ');
        const display = value === true ? 'Oui' : String(value);
        return (
          <span
            key={key}
            className="inline-flex items-center gap-1 rounded-full bg-[#EEF6F7] px-2.5 py-0.5 text-[11px] font-medium text-[#043F46]"
          >
            <span className="font-semibold">{label} :</span>
            <span>{display}</span>
          </span>
        );
      })}
    </div>
  );
}
