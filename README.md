# Emballé

Une liste de cadeaux partagée par un simple lien : les proches voient ce qui est déjà pris, le créateur non.

- **Site** : `docs/`, HTML/CSS/JS sans étape de build, publié par GitHub Pages.
- **Données et comptes** : Supabase (`supabase/migrations`).
- **Lecture des fiches produit** : fonction Supabase `product-preview` (nom, photos, prix, prix barré).

## Comment le secret est gardé

Les règles sont dans la base, pas dans la page :

- La table `claims` (réservations) n'est lisible par personne via l'API. Tout passe par des fonctions SQL.
- Si le créateur connecté ouvre le lien d'invitation, la base ne renvoie aucun état de réservation.
- `reveal_wishlist` refuse de répondre avant la date de fin. Une fois la liste ouverte, sa date ne peut plus changer.
- Une réservation ne contient ni nom, ni compte, ni date : seulement l'empreinte d'un secret aléatoire gardé par le navigateur de l'invité, qui lui permet d'annuler.
- Un cadeau ne peut avoir qu'une réservation (clé primaire), même si deux personnes cliquent en même temps.

Limite : les invités n'ayant pas de compte, un créateur qui ouvre son lien déconnecté, sur un autre appareil, est vu comme un invité.

## Développer

```sh
npm install
npx supabase start           # base locale
npm run dev                  # http://localhost:8080
npm run test:api             # règles de secret, contre la base locale
npm run test:preview         # lecture des fiches produit (Deno)
npm run vendor               # après une mise à jour des bibliothèques
```

`docs/config.js` contient l'adresse du projet Supabase et sa clé publique, qui peut être visible.

## Déployer

```sh
npx supabase link --project-ref <ref>
npx supabase db push
npx supabase functions deploy product-preview
```

Dans Supabase, *Authentication → Email → Confirm email* est désactivé, car l'envoi d'e-mails intégré est réservé aux membres du projet. Pour activer la confirmation et le mot de passe oublié, il faut brancher un SMTP.

GitHub Pages : *Settings → Pages → Deploy from a branch*, dossier `/docs`.
