# Métadonnées audio (Camelot, BPM, Énergie)

## Périmètre

Ces métadonnées sont **réservées au Studio** (tri harmonique / BPM / énergie). Elles sont stockées dans Supabase (`public.playlist_items`) et **ne sont pas incluses** dans `create_public_release()` ni affichées sur `lacurio.site`.

## Pourquoi ReccoBeats ?

Spotify a bloqué `GET /v1/audio-features` (`403 Forbidden`) pour toutes les applications en *Development Mode* depuis novembre 2024. Le Studio interroge désormais le proxy serveur `POST /api/audio-features` qui délègue à l'API gratuite **ReccoBeats** (`https://api.reccobeats.com/v1/audio-features`, sans clé API, lots de 40 IDs Spotify max, avec gestion `429 Retry-After`).

Les résultats sont persistés en base dès leur récupération : les morceaux déjà renseignés ne sont plus ré-interrogés.

## Mise en place & backfill des playlists existantes

1. **Appliquer la migration Supabase** :
   `supabase/migrations/20261226120000_playlist_item_audio_features.sql`
   (via SQL Editor Supabase ou `supabase db push`).
2. **Déployer le Studio** sur `master`.
3. **Mettre à jour les playlists existantes** (au choix) :
   - **Depuis le Studio (Catalogue)** : cliquer sur **Enrichir BPM / Camelot (toutes)** pour parcourir toutes les playlists existantes en une passe et persister les données en base.
   - **Depuis une playlist** : l'enrichissement se lance automatiquement à l'ouverture, ou à la demande via **Actualiser BPM / Camelot**.
   - **En CLI (optionnel)** :
     - Simulation Supabase : `npm run backfill:audio`
     - Application Supabase : `npm run backfill:audio -- --apply`
     - Fichier local `src/data/playlists-data.json` : `npm run backfill:audio -- --local --apply`

## Colonnes DB

| Colonne `playlist_items` | Champ Studio | Description |
|---|---|---|
| `bpm` (`numeric(6,2)`) | `bpm` | Tempo en BPM (> 0) |
| `musical_key` (`smallint`) | `key` | Pitch class `0..11` (`null` si inconnu / `-1`) |
| `musical_mode` (`smallint`) | `mode` | `0` mineur, `1` majeur |
| `camelot` (`text`) | `camelot` | Code roue de Camelot (`1A`..`12B`) |
| `energy` (`numeric(5,4)`) | `energy` | Intensité entre `0` et `1` |
