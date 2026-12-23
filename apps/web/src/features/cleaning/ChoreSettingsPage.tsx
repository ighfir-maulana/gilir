import { useState, type FormEvent } from 'react';
import { TemplateEditor } from '@/components/TemplateEditor';
import { useToast } from '@/components/Toast';
import { Button, Dialog, Field, Loading, Notice, PageTitle, SelectField } from '@/components/ui';
import { CHORE_TEMPLATE, formatDeadline, nextStart, renderChoreText } from '@/lib/chores';
import { addDays, formatWaDate, WEEKDAYS } from '@/lib/dates';
import { parseNames } from '@/lib/names';
import {
  addChorePlaces,
  saveChoreSettings,
  updateChorePlace,
  type ChorePlace,
  type ChoreSettings,
} from '@/services/chores';
import { useInvalidatingMutation } from '@/services/queries';
import { useChoreData } from './useChoreData';

const SAMPLE_PLACES = ['Kamar mandi 1', 'Kamar mandi 2'];
const SAMPLE_PEOPLE = ['Ahmad', 'Budi', 'Candra', 'Dimas', 'Eko', 'Fajar', 'Galih', 'Hadi'];

/** CR-11: tempat, waktu, dan teks diatur admin sie kebersihan sendiri. */
export function ChoreSettingsPage() {
  const data = useChoreData();
  const save = useInvalidatingMutation(saveChoreSettings);
  if (data.isLoading) return <Loading />;
  if (data.error || !data.settings)
    return <Notice tone="danger">{data.error?.message ?? 'Data belum bisa dimuat.'}</Notice>;
  const { settings } = data;

  const start = nextStart(data.today, settings.start_weekday, []);
  const sample = {
    starts_on: start,
    due_on: addDays(start, settings.due_days),
    due_time: settings.due_time,
    lines: (data.activePlaces.length > 0
      ? data.activePlaces.map((p) => p.name)
      : SAMPLE_PLACES
    ).map((place, i) => ({ place, name: SAMPLE_PEOPLE[i % SAMPLE_PEOPLE.length]! })),
  };

  return (
    <div className="space-y-10">
      <div>
        <PageTitle>Atur kuras kamar mandi</PageTitle>
        <PlaceSection places={data.activePlaces} />
      </div>
      <TimeSection key={settings.updated_at} settings={settings} today={data.today} />
      <section aria-labelledby="teks">
        <TemplateEditor
          saved={settings.template ?? CHORE_TEMPLATE.starter}
          version={settings.updated_at}
          spec={CHORE_TEMPLATE}
          canEdit
          preview={(body) => renderChoreText(body, [sample])}
          save={({ body, seen }) =>
            save.mutateAsync({ patch: { template: body }, seen: seen ?? settings.updated_at })
          }
          header={(action) => (
            <>
              <div className="flex items-end justify-between gap-3">
                <h2 id="teks" className="text-lg font-extrabold">
                  Teks WhatsApp
                </h2>
                {action}
              </div>
              <p className="mt-1 mb-4 max-w-prose text-ink-soft">
                Tanggal, tempat, dan nama diisi otomatis setiap kali jadwal dibagikan.
                {!settings.template && ' Teks di bawah ini contoh bawaan, silakan disesuaikan.'}
              </p>
            </>
          )}
        />
      </section>
    </div>
  );
}

function PlaceSection({ places }: { places: readonly ChorePlace[] }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<ChorePlace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const add = useInvalidatingMutation(addChorePlaces);
  const { fresh, duplicates, tooLong } = parseNames(
    text,
    places.map((p) => p.name),
  );
  const skipped = [...duplicates, ...tooLong];

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await add.mutateAsync({
        names: fresh,
        after: Math.max(0, ...places.map((p) => p.sort_order)),
      });
      setText('');
      toast(`${fresh.length} tempat ditambahkan.`);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section aria-labelledby="tempat">
      <h2 id="tempat" className="text-lg font-extrabold">
        Tempat ({places.length})
      </h2>
      <p className="mt-1 max-w-prose text-ink-soft">
        Satu orang mengerjakan satu tempat. Dua kamar mandi yang dikerjakan satu orang ditulis di
        satu baris.
      </p>
      {places.length > 0 && (
        <ul className="mt-3 grid gap-x-8 sm:grid-cols-2">
          {places.map((p) => (
            <li
              key={p.id}
              className="flex min-h-12 items-center justify-between gap-3 border-b border-line"
            >
              <span className="min-w-0 font-semibold wrap-anywhere">{p.name}</span>
              <Button variant="quiet" onClick={() => setEditing(p)}>
                Ubah<span className="sr-only"> {p.name}</span>
              </Button>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={onAdd} className="mt-4 max-w-xl">
        <label className="block">
          <span className="text-sm font-semibold">Tambah tempat, satu per baris</span>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            placeholder={'Contoh:\nKamar mandi 1\nKamar mandi 2 + 3'}
            className="mt-1 block w-full rounded-lg border border-control bg-paper p-3 text-base"
          />
        </label>
        <div className="mt-2 space-y-2" aria-live="polite">
          {skipped.length > 0 && (
            <Notice tone="warn">
              Dilewati karena sudah ada atau terlalu panjang: {skipped.join(', ')}.
            </Notice>
          )}
          {error && <Notice tone="danger">{error}</Notice>}
        </div>
        <Button
          type="submit"
          variant="secondary"
          className="mt-2"
          disabled={fresh.length === 0 || add.isPending}
        >
          {fresh.length > 0 ? `Tambahkan ${fresh.length} tempat` : 'Tambahkan'}
        </Button>
      </form>
      {editing && <PlaceDialog place={editing} onClose={() => setEditing(null)} />}
    </section>
  );
}

function PlaceDialog({ place, onClose }: { place: ChorePlace; onClose: () => void }) {
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const mutate = useInvalidatingMutation(async (patch: Parameters<typeof updateChorePlace>[1]) =>
    updateChorePlace(place.id, patch),
  );

  async function run(patch: Parameters<typeof updateChorePlace>[1], done: string) {
    setError(null);
    try {
      await mutate.mutateAsync(patch);
      toast(done);
      onClose();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function onRename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get('name')).trim();
    if (name) void run({ name }, 'Nama tempat disimpan.');
  }

  return (
    <Dialog open onClose={onClose} title={place.name}>
      <form onSubmit={onRename} className="space-y-3">
        <Field label="Nama tempat" name="name" defaultValue={place.name} maxLength={60} required />
        {error && <Notice tone="danger">{error}</Notice>}
        <Button type="submit" className="min-h-12 w-full" disabled={mutate.isPending}>
          Simpan nama
        </Button>
      </form>
      <div className="mt-5 border-t border-line pt-3">
        <Button
          variant="danger"
          disabled={mutate.isPending}
          onClick={() => void run({ is_active: false }, `${place.name} tidak dibagi lagi.`)}
        >
          Tidak dipakai lagi
        </Button>
        <p className="mt-2 text-sm text-ink-soft">
          Tidak ikut dibagi di jadwal baru. Riwayat dan jadwal yang sudah dibuat tetap ada.
        </p>
      </div>
    </Dialog>
  );
}

function TimeSection({ settings, today }: { settings: ChoreSettings; today: string }) {
  const toast = useToast();
  const [weekday, setWeekday] = useState(settings.start_weekday);
  const [days, setDays] = useState(settings.due_days);
  const [time, setTime] = useState(settings.due_time.slice(0, 5));
  const [error, setError] = useState<string | null>(null);
  const save = useInvalidatingMutation(saveChoreSettings);
  const changed =
    weekday !== settings.start_weekday ||
    days !== settings.due_days ||
    time !== settings.due_time.slice(0, 5);
  const start = nextStart(today, weekday, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      await save.mutateAsync({
        patch: { start_weekday: weekday, due_days: days, due_time: time },
        seen: settings.updated_at,
      });
      toast('Hari dan batas waktu disimpan.');
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section aria-labelledby="waktu">
      <h2 id="waktu" className="text-lg font-extrabold">
        Hari dan batas waktu
      </h2>
      <form onSubmit={onSubmit} className="mt-3 max-w-xl">
        <div className="grid gap-3 sm:grid-cols-3">
          <SelectField
            label="Mulai hari"
            value={weekday}
            onChange={(e) => setWeekday(Number(e.target.value))}
          >
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={i}>
                {d}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Paling lambat hari"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {WEEKDAYS.map((_, i) => (
              <option key={i} value={i}>
                {WEEKDAYS[(weekday + i) % 7]}
                {i === 0 && ' (hari itu juga)'}
              </option>
            ))}
          </SelectField>
          <Field
            label="Jam"
            type="time"
            value={time}
            onChange={(e) => e.target.value && setTime(e.target.value)}
            required
          />
        </div>
        <p className="mt-3 text-ink-soft" role="status">
          Contoh: mulai {formatWaDate(start)}, paling lambat{' '}
          {formatDeadline({ starts_on: start, due_on: addDays(start, days), due_time: time })}.
        </p>
        {error && (
          <div className="mt-3">
            <Notice tone="danger">{error}</Notice>
          </div>
        )}
        <Button
          type="submit"
          variant="secondary"
          className="mt-3"
          disabled={!changed || save.isPending}
        >
          Simpan waktu
        </Button>
        <p className="mt-2 text-sm text-ink-soft">Berlaku untuk jadwal yang dibuat setelah ini.</p>
      </form>
    </section>
  );
}
