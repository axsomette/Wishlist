-- Réserver un cadeau verrouille sa ligne et y laisse un numéro de transaction
-- dans la colonne système `xmax`. Un droit de lecture sur toute la table couvre
-- aussi ces colonnes : le créateur aurait pu y lire ce qui est réservé.
-- On n'ouvre donc que les vraies colonnes, une par une.
revoke select on public.items, public.wishlists from authenticated;

grant select (id, wishlist_id, title, url, image_url, price, original_price, currency, note, removed_at, created_at)
  on public.items to authenticated;
grant select (id, owner_id, title, recipient, message, paper, ends_at, share_token, revealed_at, created_at)
  on public.wishlists to authenticated;
