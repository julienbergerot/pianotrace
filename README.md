# PianoTrace

> Transformer un tutoriel piano YouTube (« notes qui tombent ») en partition interactive, pour apprendre un morceau à son rythme.

**🎹 [pianotrace.vercel.app](https://pianotrace.vercel.app)** — accès sur mot de passe, quand le backend tourne sur mon PC.

<!-- Capture d'écran : déposer l'image dans docs/ puis décommenter
![PianoTrace](docs/screenshot.png)
-->

## En bref

- **Un lien YouTube suffit** : la vidéo est analysée image par image et transcrite en partition (notes, main gauche / main droite, tempo, mesures).
- **Vision par ordinateur sans modèle entraîné** : détection du clavier et des touches noires, détection des touches enfoncées, séparation des mains par k-means sur la teinte, quantification rythmique.
- **Lecteur interactif** joué avec de vrais échantillons de piano (Salamander Grand Piano).
- **Pipeline en étapes reprenables**, sans base de données : chaque étape écrit ses fichiers et peut être relancée seule.
- **Déploiement léger** : frontend sur Vercel, backend sur mon PC derrière un tunnel Cloudflare, accès protégé par mot de passe.

**Stack** : Python · FastAPI · OpenCV · NumPy · uv — Next.js · TypeScript · Tailwind · shadcn/ui

---

## Architecture

```
backend/   FastAPI + uv   — pipeline de transcription, un dossier par vidéo (pas de BDD)
frontend/  Next.js + pnpm — accueil, bibliothèque, import, lecteur (shadcn/ui + Tailwind)
```

## Lancer

```bash
# Backend  → http://localhost:8000  (docs : /docs)
cd backend
uv sync
uv run python scripts/generate_demo.py      # (re)crée data/demo-fur-elise
uv run uvicorn app.main:app --reload

# Frontend → http://localhost:3000
cd frontend
pnpm install
pnpm dev
```

## Stockage (`backend/data/<id>/`)

| fichier       | rôle                                                         |
|---------------|--------------------------------------------------------------|
| `meta.json`   | url, titre, auteur, vignette, durée                          |
| `state.json`  | statut / progression / erreur de chaque étape                |
| `video.mp4`   | étape `download` — vidéo H.264 ≤ 1080p                        |
| `audio.m4a`   | étape `download` — piste audio                                |
| `score.json`  | partition finale lue par le lecteur                           |

`<id>` = identifiant YouTube (11 caractères), donc une même vidéo = un même dossier,
quelle que soit la forme de l'URL (`watch?v=`, `youtu.be/`, `shorts/`…).

## Étapes de transcription (vidéos « notes qui tombent »)

| étape      | fichier produit       | principe |
|------------|-----------------------|----------|
| `download` | `video.mp4`, `audio.m4a` | pytubefix, H.264 ≤ 1080p |
| `keyboard` | `layout.json`, `keyboard_debug.jpg` | image médiane → bande des blanches, touches noires (groupes 2/3 → noms), largeur via l'octave |
| `frames`   | `scan.npz`            | chaque image : couleur de chaque touche + de la zone de chute |
| `notes`    | `notes_raw.json`      | touche saturée + lumineuse = enfoncée ; une plage continue = une note |
| `hands`    | `notes_hands.json`    | 2 familles de teintes (k-means circulaire) ; la plus grave = main gauche |
| `rhythm`   | `rhythm.json`         | tempo par alignement des attaques, 1er temps = notes les plus graves, quantification par temps (binaire / triolets) |
| `score`    | `score.json`          | assemblage ; 1re mesure numérotée 0 si c'est une levée |

Tester une étape sans serveur : `uv run python scripts/run_pipeline.py <url> --from rhythm`

## Pipeline & reprise

Les étapes sont déclarées dans `backend/app/pipeline/__init__.py` (`STEPS`).
Une étape est terminée si `state.json` la marque `done` **et** que ses fichiers `outputs` existent.

- `POST /api/songs {"url": ...}` → crée le dossier si besoin et lance/reprend le pipeline en tâche de fond.
  Les étapes déjà faites sont sautées ; le pipeline s'arrête avant la première étape non implémentée.
- `POST /api/songs {"url": ..., "restart_from": "notes"}` → refait `notes` et toutes les suivantes (pour tester une étape).
- Supprimer un fichier de sortie à la main force aussi la ré-exécution de l'étape.

Pour ajouter une étape : créer une sous-classe de `Step` (`id`, `outputs`, `run(ctx)`) et remplacer le
`PlannedStep` correspondant dans `STEPS`. `ctx.report(progress, message)` met à jour la progression live.

## Format `score.json`

```jsonc
{
  "version": 1, "title": "...", "composer": "...", "bpm": 79, "timeSignature": [3, 8],
  "duration": 34.6,                                  // secondes
  "measures": [{ "number": 1, "start": 0.38, "end": 1.52 }],
  "notes":    [{ "id": 0, "midi": 76, "start": 0.0, "end": 0.18, "velocity": 0.78, "hand": "right" }]
}
```

## Son

Le lecteur joue de vrais échantillons de piano : **Salamander Grand Piano V3** (Alexander Holm, CC-BY 3.0),
30 fichiers MP3 dans `frontend/public/piano/` (un toutes les 3 demi-tons, transposés de ±1 demi-ton).
Étouffoirs, vélocité, réverbération : voir `frontend/src/lib/synth.ts`.

## Déploiement (frontend Vercel + backend sur ton PC)

Le navigateur n'appelle jamais le backend directement : Next relaie `/api/*` vers `BACKEND_URL`
(`frontend/next.config.ts`). Le cookie de session est donc sur le domaine du site, et il n'y a pas de CORS.

**Backend (sur ton PC), exposé par ngrok**

Une fois : créer un compte ngrok gratuit, réserver le domaine statique offert
(`xxx.ngrok-free.app`), puis `ngrok config add-authtoken <token>`. Ensuite :

```powershell
cd backend
.\serve.ps1 -Domain xxx.ngrok-free.app -Password "le-mot-de-passe-des-amis"
```

Le script lance le backend dans une autre fenêtre et ouvre le tunnel. `frontend/src/proxy.ts`
ajoute l'en-tête `ngrok-skip-browser-warning` aux appels `/api/*` relayés : sans lui, ngrok
gratuit répondrait par sa page d'avertissement HTML au lieu de l'API.

| Variable backend           | Rôle                                                            |
|----------------------------|-----------------------------------------------------------------|
| `PIANOTRACE_PASSWORD`      | mot de passe partagé ; absent = API ouverte (dev local)         |
| `PIANOTRACE_SECRET`        | optionnel, clé de signature du cookie (défaut : dérivée du mot de passe) |
| `PIANOTRACE_SESSION_DAYS`  | durée du cookie (défaut 90 jours)                               |

Changer le mot de passe déconnecte tout le monde.

**Frontend (Vercel)** : importer le dossier `frontend/`, puis définir :

| Variable Vercel              | Exemple                          |
|------------------------------|----------------------------------|
| `BACKEND_URL`                | `https://xxx.ngrok-free.app`     |
| `NEXT_PUBLIC_OWNER_NAME`     | `Juline`                         |
| `NEXT_PUBLIC_OWNER_CONTACT`  | `mailto:…` ou `https://wa.me/…`  |

Les rewrites sont figés au build : si l'URL du tunnel change, il faut redéployer.
D'où l'intérêt du domaine statique ngrok, qui ne change pas d'un lancement à l'autre.

Quand le PC est éteint, le site affiche « Le piano est fermé pour l'instant » avec le bouton de contact.
Il se rouvre tout seul dès que le backend répond à nouveau.
