-- Dua pengurus mengubah malam yang sama: yang layarnya usang ditolak.
begin;
create extension if not exists pgtap with schema extensions;
select plan(9);
delete from public.nights;

create function pg_temp.login(p_user uuid) returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', p_user, 'role', 'authenticated')::text, true);
  set local role authenticated;
$$;
create function pg_temp.slots(p_offset int) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('shift', (rn - 1) / 2 + 1, 'slot', (rn - 1) % 2 + 1, 'student_id', id))
  from (select id, row_number() over (order by nickname) as rn
        from (select id, nickname from public.students order by nickname offset p_offset limit 6) p) s;
$$;
create function pg_temp.draft(p_offset int, p_base jsonb) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('night', public.today_wib(), 'random_mode', false,
    'seed', null, 'algorithm_version', 'test', 'slots', pg_temp.slots(p_offset)) || p_base);
$$;
-- Revisi yang "sedang dilihat" seorang pengurus.
create function pg_temp.look(p_who text) returns text language sql as $$
  select set_config('test.' || p_who, (select revision::text from public.nights), true);
$$;
create function pg_temp.seen(p_who text) returns uuid language sql as $$
  select current_setting('test.' || p_who)::uuid;
$$;

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select lives_ok($$select public.save_drafts(pg_temp.draft(0, '{"base_revision": null}'))$$, 'A membuat rancangan');
select pg_temp.look('a');

select pg_temp.login('22222222-2222-2222-2222-222222222222');
select throws_ok($$select public.save_drafts(pg_temp.draft(6, '{"base_revision": null}'))$$,
  'PT409', null, 'B yang mengira malam itu kosong tidak menimpa rancangan A');
select pg_temp.look('b');
select lives_ok($$select public.replace_in_night(public.today_wib(), pg_temp.slots(1), 'Berhalangan', pg_temp.seen('b'))$$,
  'B mengganti santri dari layar terbaru');

select pg_temp.login('11111111-1111-1111-1111-111111111111');
select throws_like($$select public.replace_in_night(public.today_wib(), pg_temp.slots(2), 'Berhalangan', pg_temp.seen('a'))$$,
  '%diubah pengurus lain%', 'A dengan layar usang ditolak');
select throws_ok($$select public.publish_nights(array[public.today_wib()], array[pg_temp.seen('a')])$$,
  'PT409', null, 'A tidak bisa mengesahkan isi yang belum dilihatnya');
select throws_ok($$select public.delete_draft(public.today_wib(), pg_temp.seen('a'))$$,
  'PT409', null, 'A tidak bisa menghapus rancangan yang sudah diubah B');
select is((select jsonb_agg(student_id order by shift, slot) from public.assignments),
  (select jsonb_agg(e -> 'student_id' order by e ->> 'shift', e ->> 'slot') from jsonb_array_elements(pg_temp.slots(1)) e),
  'perubahan B utuh');

select pg_temp.look('a');
select lives_ok($$select public.publish_nights(array[public.today_wib()], array[pg_temp.seen('a')])$$,
  'setelah memuat ulang, A bisa mengesahkan');
select throws_ok($$select public.publish_nights(array[public.today_wib()], array[]::uuid[])$$,
  '22023', null, 'jumlah versi harus sama dengan jumlah malam');

reset role;
select * from finish();
rollback;
