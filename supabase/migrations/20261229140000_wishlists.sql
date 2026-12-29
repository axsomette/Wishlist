-- Principe : le créateur d'une liste ne doit jamais pouvoir savoir ce qui a été
-- réservé avant d'avoir ouvert sa liste terminée, et personne ne doit savoir qui
-- a réservé quoi. La table `claims` n'est donc accessible par aucun rôle de
-- l'API : tout passe par les fonctions ci-dessous.

create table public.wishlists (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title       text not null check (char_length(btrim(title)) between 1 and 80),
  recipient   text not null check (char_length(btrim(recipient)) between 1 and 40),
  message     text not null default '' check (char_length(message) <= 500),
  paper       text not null default 'pois' check (paper in ('pois', 'rayures', 'confettis', 'damier', 'etoiles')),
  ends_at     timestamptz,
  share_token text not null unique default replace(gen_random_uuid()::text, '-', ''),
  revealed_at timestamptz,
  created_at  timestamptz not null default now()
);
create index wishlists_owner_idx on public.wishlists (owner_id);

create table public.items (
  id             uuid primary key default gen_random_uuid(),
  wishlist_id    uuid not null references public.wishlists (id) on delete cascade,
  title          text not null check (char_length(btrim(title)) between 1 and 200),
  url            text check (url ~* '^https?://' and char_length(url) <= 2048),
  image_url      text check (image_url ~* '^https?://' and char_length(image_url) <= 2048),
  price          numeric(10, 2) check (price >= 0),
  original_price numeric(10, 2) check (original_price >= 0),
  currency       text not null default 'EUR' check (currency ~ '^[A-Z]{3}$'),
  note           text not null default '' check (char_length(note) <= 300),
  -- Retrait logique : une personne qui a déjà réservé doit continuer à voir le cadeau.
  removed_at     timestamptz,
  created_at     timestamptz not null default now()
);
create index items_wishlist_idx on public.items (wishlist_id);

-- La clé primaire sur item_id rend une double réservation impossible.
-- Pas de date ni de compte : seulement l'empreinte d'un secret gardé par le navigateur.
create table public.claims (
  item_id      uuid primary key references public.items (id) on delete cascade,
  visitor_hash bytea not null
);

alter table public.wishlists enable row level security;
alter table public.items enable row level security;
alter table public.claims enable row level security;

revoke all on public.wishlists, public.items, public.claims from public, anon, authenticated;

grant select, delete on public.wishlists to authenticated;
grant insert (title, recipient, message, paper, ends_at) on public.wishlists to authenticated;
grant update (title, recipient, message, paper, ends_at) on public.wishlists to authenticated;

grant select on public.items to authenticated;
grant insert (wishlist_id, title, url, image_url, price, original_price, currency, note) on public.items to authenticated;
grant update (title, url, image_url, price, original_price, currency, note, removed_at) on public.items to authenticated;

create policy "le créateur gère ses listes" on public.wishlists
  for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "le créateur gère ses cadeaux" on public.items
  for all to authenticated
  using (exists (select 1 from public.wishlists w where w.id = wishlist_id and w.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.wishlists w where w.id = wishlist_id and w.owner_id = (select auth.uid())));

-- Date de fin : toujours dans le futur, et figée une fois la liste ouverte
-- (sinon on pourrait rouvrir les réservations après avoir vu les résultats).
create function public.check_ends_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.ends_at is not distinct from old.ends_at then
      return new;
    end if;
    if old.revealed_at is not null then
      raise exception 'ENDS_AT_LOCKED' using errcode = 'check_violation';
    end if;
  end if;
  if new.ends_at <= now() then
    raise exception 'ENDS_AT_PAST' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger wishlists_check_ends_at
  before insert or update on public.wishlists
  for each row execute function public.check_ends_at();

-- Vue « invité », à partir du lien d'invitation. Si c'est le créateur qui
-- regarde, `taken` et `mine` valent toujours null.
create function public.get_shared_wishlist(p_token text, p_visitor text default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'title', w.title,
    'recipient', w.recipient,
    'message', w.message,
    'paper', w.paper,
    'ends_at', w.ends_at,
    'ended', coalesce(w.ends_at <= now(), false),
    'is_owner', o.is_owner,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id, 'title', i.title, 'url', i.url, 'image_url', i.image_url,
        'price', i.price, 'original_price', i.original_price, 'currency', i.currency,
        'note', i.note,
        'removed', i.removed_at is not null,
        'taken', case when o.is_owner then null else c.item_id is not null end,
        'mine', case when o.is_owner then null else m.mine end
      ) order by i.created_at, i.id)
      from public.items i
      left join public.claims c on c.item_id = i.id
      cross join lateral (
        select coalesce(c.visitor_hash = sha256(convert_to(p_visitor, 'UTF8')), false) as mine
      ) m
      where i.wishlist_id = w.id
        and (i.removed_at is null or (m.mine and not o.is_owner))
    ), '[]'::jsonb)
  )
  from public.wishlists w
  cross join lateral (select coalesce(w.owner_id = auth.uid(), false) as is_owner) o
  where w.share_token = p_token
$$;

create function public.claim_item(p_token text, p_item uuid, p_visitor text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  w public.wishlists;
  h bytea := sha256(convert_to(p_visitor, 'UTF8'));
begin
  if p_visitor is null or char_length(p_visitor) not between 32 and 100 then
    raise exception 'BAD_VISITOR' using errcode = 'invalid_parameter_value';
  end if;
  select l.* into w
    from public.wishlists l join public.items i on i.wishlist_id = l.id
    where l.share_token = p_token and i.id = p_item and i.removed_at is null;
  if not found then return 'not_found'; end if;
  -- Même réponse que l'article soit pris ou non : le créateur n'apprend rien.
  if w.owner_id = auth.uid() then return 'owner'; end if;
  if w.ends_at <= now() then return 'ended'; end if;

  insert into public.claims (item_id, visitor_hash) values (p_item, h)
    on conflict (item_id) do nothing;
  if found then return 'claimed'; end if;
  if exists (select 1 from public.claims c where c.item_id = p_item and c.visitor_hash = h) then
    return 'claimed';
  end if;
  return 'taken';
end $$;

create function public.release_item(p_token text, p_item uuid, p_visitor text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  w public.wishlists;
begin
  select l.* into w
    from public.wishlists l join public.items i on i.wishlist_id = l.id
    where l.share_token = p_token and i.id = p_item;
  if not found then return 'not_found'; end if;
  if w.owner_id = auth.uid() then return 'owner'; end if;
  if w.ends_at <= now() then return 'ended'; end if;
  delete from public.claims c
    where c.item_id = p_item and c.visitor_hash = sha256(convert_to(p_visitor, 'UTF8'));
  return 'released';
end $$;

-- Le créateur ouvre sa liste terminée : renvoie les cadeaux qui ont été pris.
create function public.reveal_wishlist(p_id uuid) returns uuid[]
language plpgsql security definer set search_path = '' as $$
begin
  update public.wishlists w set revealed_at = coalesce(w.revealed_at, now())
    where w.id = p_id and w.owner_id = auth.uid() and w.ends_at <= now();
  if not found then
    raise exception 'NOT_ENDED' using errcode = 'insufficient_privilege';
  end if;
  return coalesce((
    select array_agg(i.id order by i.created_at, i.id)
    from public.items i join public.claims c on c.item_id = i.id
    where i.wishlist_id = p_id
  ), '{}');
end $$;

-- Repart sur une nouvelle liste avec ce qui n'a pas été offert.
create function public.copy_remaining(p_id uuid, p_title text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  insert into public.wishlists (owner_id, title, recipient, message, paper)
    select w.owner_id, p_title, w.recipient, w.message, w.paper
    from public.wishlists w
    where w.id = p_id and w.owner_id = auth.uid() and w.revealed_at is not null
    returning id into new_id;
  if new_id is null then
    raise exception 'NOT_REVEALED' using errcode = 'insufficient_privilege';
  end if;
  insert into public.items (wishlist_id, title, url, image_url, price, original_price, currency, note, created_at)
    select new_id, i.title, i.url, i.image_url, i.price, i.original_price, i.currency, i.note, i.created_at
    from public.items i
    where i.wishlist_id = p_id and i.removed_at is null
      and not exists (select 1 from public.claims c where c.item_id = i.id);
  return new_id;
end $$;

revoke execute on function
  public.check_ends_at(), public.get_shared_wishlist(text, text), public.claim_item(text, uuid, text),
  public.release_item(text, uuid, text), public.reveal_wishlist(uuid), public.copy_remaining(uuid, text)
  from public, anon, authenticated;
grant execute on function public.get_shared_wishlist(text, text) to anon, authenticated;
grant execute on function public.claim_item(text, uuid, text) to anon, authenticated;
grant execute on function public.release_item(text, uuid, text) to anon, authenticated;
grant execute on function public.reveal_wishlist(uuid) to authenticated;
grant execute on function public.copy_remaining(uuid, text) to authenticated;
