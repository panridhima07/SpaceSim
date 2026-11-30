-- In-app account deletion (Google Play account-deletion policy, App Store guideline 5.1.1(v)).
--
-- The app first removes the caller's objects in the rocket-files bucket through the Storage API
-- (Supabase refuses direct deletes from storage.objects), then calls this function. Deleting the
-- auth.users row cascades to profiles, designs, rocket_files, import_corrections, sim_runs and
-- admins (all "references auth.users on delete cascade"). Usage counts hold no user id and are
-- not linked to the account.
--
-- security definer: runs as the owner (postgres), the only role that may delete from auth.users.
-- It can only ever delete the caller: the id comes from auth.uid(), never from an argument.
-- p_dry_run = true checks the caller and returns without deleting: the app calls it first, so
-- uploaded files are only removed once the deletion is known to be possible.

create or replace function public.delete_my_account(p_dry_run boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  uid uuid := auth.uid();
begin
  if uid is null then
    raise exception 'not signed in' using errcode = '42501';
  end if;
  if p_dry_run then
    return;
  end if;
  delete from auth.users where id = uid;
end;
$$;

revoke all on function public.delete_my_account(boolean) from public;
revoke all on function public.delete_my_account(boolean) from anon;
grant execute on function public.delete_my_account(boolean) to authenticated;
