-- Limites contre les abus : un compte ne peut ni remplir la base, ni se servir
-- de la lecture de produits comme d'un robot.

-- Nombre de lectures de produits du jour, par compte. Aucun rôle de l'API n'y accède directement.
create table public.preview_usage (
  user_id uuid primary key references auth.users (id) on delete cascade,
  day     date not null default current_date,
  used    integer not null default 1
);
alter table public.preview_usage enable row level security;
revoke all on public.preview_usage from public, anon, authenticated;

create function public.count_preview() returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  n integer;
begin
  if auth.uid() is null then
    raise exception 'NOT_SIGNED_IN' using errcode = 'insufficient_privilege';
  end if;
  insert into public.preview_usage as u (user_id) values (auth.uid())
    on conflict (user_id) do update
      set used = case when u.day = current_date then u.used + 1 else 1 end, day = current_date
    returning u.used into n;
  return n <= 150;
end $$;

create function public.check_list_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.wishlists w where w.owner_id = new.owner_id) >= 50 then
    raise exception 'TOO_MANY_LISTS' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger wishlists_check_limit
  before insert on public.wishlists
  for each row execute function public.check_list_limit();

create function public.check_item_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.items i where i.wishlist_id = new.wishlist_id) >= 300 then
    raise exception 'TOO_MANY_ITEMS' using errcode = 'check_violation';
  end if;
  return new;
end $$;
create trigger items_check_limit
  before insert on public.items
  for each row execute function public.check_item_limit();

revoke execute on function public.count_preview(), public.check_list_limit(), public.check_item_limit()
  from public, anon, authenticated;
grant execute on function public.count_preview() to authenticated;
