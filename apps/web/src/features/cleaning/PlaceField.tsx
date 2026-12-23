import { useId } from 'react';
import { Field } from '@/components/ui';
import type { ChorePlace } from '@/services/chores';

/** Boleh mengetik tempat baru; yang pernah dipakai muncul sebagai saran. */
export function PlaceField({
  places,
  value,
  onChange,
  required = true,
  hint,
}: {
  places: readonly ChorePlace[];
  value: string;
  onChange: (name: string) => void;
  required?: boolean;
  hint?: string;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <Field
        label="Tempat"
        list={id}
        value={value}
        maxLength={60}
        pattern=".*\S.*"
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        required={required}
        {...(hint && { hint })}
      />
      <datalist id={id}>
        {places.map((p) => (
          <option key={p.id} value={p.name} />
        ))}
      </datalist>
    </div>
  );
}
