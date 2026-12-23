import { Loading, Notice, useDocumentTitle } from '@/components/ui';
import { choreSteps, isIncidental, type ChoreStep } from '@/lib/chores';
import { ChoreHome } from './ChoreHome';
import { ChoreTabs, useChoreKind } from './ChoreTabs';
import { useChoreData, type ChoreData } from './useChoreData';

const stepsOf = (data: ChoreData): ChoreStep[] =>
  choreSteps({
    ...data,
    activeIds: data.joiningIds,
    placeCount: data.activePlaces.length,
    incidental: isIncidental(data.kind),
    ...(data.kind === 'weekly' && {
      weeklyPlaces: data.places.map((p) => ({ placeId: p.id, people: p.people })),
    }),
  });

export function CleaningHomePage() {
  useDocumentTitle('Beranda');
  const [kind, setKind] = useChoreKind();
  const all = {
    bathroom: useChoreData('bathroom'),
    weekly: useChoreData('weekly'),
    tank: useChoreData('tank'),
    scrap: useChoreData('scrap'),
  };
  const data = all[kind];
  if (data.isLoading) return <Loading />;
  if (data.error || !data.settings)
    return <Notice tone="danger">{data.error?.message ?? 'Data belum bisa dimuat.'}</Notice>;
  const steps = {
    bathroom: stepsOf(all.bathroom),
    weekly: stepsOf(all.weekly),
    tank: stepsOf(all.tank),
    scrap: stepsOf(all.scrap),
  };

  return (
    <>
      <ChoreTabs
        kind={kind}
        onChange={setKind}
        tasks={{
          bathroom: steps.bathroom.length,
          weekly: steps.weekly.length,
          tank: steps.tank.length,
          scrap: steps.scrap.length,
        }}
      />
      <ChoreHome key={kind} data={data} settings={data.settings} steps={steps[kind]} />
    </>
  );
}
