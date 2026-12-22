-- Audit log (FR-6.3): dicatat oleh trigger database, bukan oleh frontend.

create function public.audit_row_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end;
begin
  insert into public.audit_log (actor_id, action, table_name, row_key, old_data, new_data, reason)
  values (
    auth.uid(),
    tg_op,
    tg_table_name,
    coalesce(v_new, v_old) ->> tg_argv[0],
    v_old,
    v_new,
    nullif(current_setting('gilir.reason', true), '')
  );
  return null;
end;
$$;

create trigger staff_audit after insert or update or delete on public.staff
  for each row execute function public.audit_row_change('user_id');
create trigger students_audit after insert or update or delete on public.students
  for each row execute function public.audit_row_change('id');
create trigger unavailabilities_audit after insert or update or delete on public.unavailabilities
  for each row execute function public.audit_row_change('id');
create trigger wa_template_audit after insert or update on public.wa_template
  for each row execute function public.audit_row_change('id');

-- Kolom updated_by template diisi server, tidak bisa dipalsukan klien.
create function public.set_template_updated_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_by := auth.uid();
  return new;
end;
$$;

create trigger wa_template_updated_by before update on public.wa_template
  for each row execute function public.set_template_updated_by();

-- Audit log append-only bahkan bagi pemilik tabel lewat jalur biasa.
create function public.audit_log_immutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'audit_log bersifat append-only' using errcode = 'insufficient_privilege';
end;
$$;

create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function public.audit_log_immutable();
