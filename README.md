# ECOFORCE — Gestion intelligente de mutualité

Application complète de gestion d'une mutualité (tontine rotative / épargne avec intérêts) : API sécurisée, moteur financier déterministe, base transactionnelle et PWA installable avec espace membre et portail administrateur caché.

## Sommaire

1. [Démarrage rapide](#démarrage-rapide)
2. [Comptes de démonstration](#comptes-de-démonstration)
3. [Fonctionnalités](#fonctionnalités)
4. [Analyse intelligente (IA)](#analyse-intelligente-ia)
5. [Architecture](#architecture)
6. [Règles financières](#règles-financières)
7. [Sécurité](#sécurité)
8. [Tests](#tests)
9. [Structure du projet](#structure-du-projet)
10. [Déploiement (Render)](#déploiement-render)
11. [Passage à PostgreSQL / production](#passage-à-postgresql--production)

---

## Démarrage rapide

Prérequis : **Node.js ≥ 22.5** (tests effectués avec Node 26). Aucune base externe, aucun Docker, aucun Python requis.

```bash
# 1. Installer les dépendances (une seule fois)
npm install

# 2. Copier/adapter la configuration (déjà fournie avec des valeurs de démo)
cp .env.example .env        # sous Windows : copy .env.example .env

# 3. Lancer l'API (port 3001) et la PWA (port 5173)
npm run dev
```

Ouvrez ensuite **http://localhost:5173**.

Scripts utiles :

| Commande | Rôle |
|---|---|
| `npm run dev` | API + frontend en parallèle (watch) |
| `npm run dev:api` / `npm run dev:web` | Un seul service |
| `npm run build` | Compile l'API et construit la PWA (`apps/web/dist`) |
| `npm start` | Lance l'API compilée |
| `npm test` | Tests unitaires + tests d'intégration (30 tests) |
| `npm run seed` | Régénère le jeu de démonstration dans une base vide |

> Au premier lancement, la base `data/ecoforce.db` est créée et automatiquement remplie avec 5 membres, des cotisations sur 8 mois, des dettes avec intérêts composés, des réclamations et des notifications. Le cycle de démonstration est glissant : il commence 7 mois avant la date du jour et dure 12 mois.

Variables d'environnement principales (voir `.env.example`) :

| Variable | Défaut | Description |
|---|---|---|
| `PORT` | `3001` | Port de l'API |
| `JWT_SECRET` | clé de dev | **À remplacer en production** |
| `ADMIN_USERNAME` | `admin` | Nom de connexion du portail admin |
| `ADMIN_MASTER_PASSWORD` | `test123` | Mot de passe administrateur |
| `INTEREST_RATE_BPS` | `1000` | Taux mensuel en points de base (10 %) |
| `SEED_DEMO_DATA` | `true` | Désactiver le seed automatique en production |
| `ALLOWED_ORIGINS` | `localhost:5173,4173` | Origines autorisées (CORS) |
| `UPLOAD_DIR` | `./uploads` | Stockage des preuves de réclamation |
| `SMTP_HOST` | vide | Serveur SMTP pour l’envoi réel des mails (ex. `smtp.gmail.com`) |
| `SMTP_PORT` | `25` | Port SMTP |
| `SMTP_USER` / `SMTP_PASSWORD` | vide | Identifiants SMTP |
| `SMTP_FROM` | `bo@ecoforce.local` | Adresse d’expédition des mails |
| `SMTP_TIMEOUT_MS` | `15000` | Délai max d’un appel SMTP |
| `AI_PROVIDER` | `local` | `local`, `openai`, `anthropic`, `gemini` ou `ollama` |
| `AI_MODEL` | selon fournisseur | Modèle LLM (ex. `gpt-4o-mini`) |
| `AI_API_KEY` | vide | Clé API du fournisseur (inutile pour Ollama) |
| `AI_BASE_URL` | selon fournisseur | Endpoint personnalisé / passerelle compatible |
| `AI_TIMEOUT_MS` | `15000` | Délai maximal d'un appel LLM |

Le frontend lit `VITE_API_URL` (défaut `http://localhost:3001`) — voir `apps/web/.env.example` si présent.

## Comptes de démonstration

**Espace membre :**

| Membre | Téléphone | Mot de passe |
|---|---|---|
| Alice Mukendi (ECO-001) | `+243810000001` | `123456` |
| Bob Kalonji (ECO-002) | `+243810000002` | `123456` |
| Chantal Nsimba, David Kabeya, Esther Tshala | `+243810000003` … `005` | `123456` |

La connexion membre se fait avec le **nom** (`Alice Mukendi`, insensible à la casse) et le **mot de passe attribué par l'administrateur**.

**Portail admin caché :**

1. Sur l'écran de connexion, effectuez **5 clics rapides** (moins de 3 s) sur le numéro de version en bas de page.
2. Puis **appuyez longuement (1,5 s) sur le logo ECOFORCE**.
3. Une modale discrète apparaît : saisissez le nom d'administrateur `admin` et le mot de passe `test123` (tentatives illimitées).

L'URL directe `/admin/gate` affiche également cette modale. **Aucun lien ni bouton admin n'est présent dans l'interface membre.**

## Fonctionnalités

### Espace membre
- Connexion **nom + mot de passe attribué par l’administrateur** ; le membre peut ensuite changer son mot de passe.
- Tableau de bord : jauge des **12 mois**, cotisations versées / restant, fonds social, encours de dette, **simulation « mois prochain »**, estimation en direct de la part finale (capital + dividende – dette), **conseil IA personnalisé** (score de risque, part nette projetée, conseils).
- **Validation de paiement** : si une cotisation a été enregistrée avec consentement du membre, une carte liste le montant et le mois à valider (ou abandonner).
- Réclamations avec **photo de preuve** (PNG/JPEG/WebP, 4 Mo max), catégories, suivi des statuts et réponse de l'administrateur.
- Notifications préventives **J-5**, grand livre et **journal d'audit** consultables, historique des exercices clos.
- Mode **hors-ligne** : service worker avec cache de l'app shell et des réponses GET, indicateur « Hors ligne ».
- **Conseil IA personnalisé** : score de risque, part nette projetée et recommandations concrètes (régularisation, dette, réclamations).

### Espace administrateur (furtif)
- Authentification Argon2id + nom d'administrateur, **tentatives illimitées**, JWT avec **déconnexion après 30 min d'inactivité**.
- Gestion des membres : création avec **mot de passe attribué par l’admin** (généré si vide), modification, suspension, **réattribution du mot de passe**.
- Opérations : cotisation mensuelle (épargne / fonds social), octroi de prêt, remboursement total ou partiel.
- Centre de réclamations : preuves, réponse, **régularisation en un clic** qui crédite une cotisation.
- Clôture d'exercice : aperçu prorata, **export CSV**, clôture transactionnelle + création automatique du cycle suivant.
- Déclenchement manuel des intérêts et des rappels (utile pour la démonstration).
- **Analyse IA** : synthèse du portefeuille, prévision de clôture, scoring de risque par membre, détection d'anomalies, recommandations et questions en langage naturel.
- **Diffusion de mails** (`/admin/mails`) : outbox des mails envoyés aux membres (cotisations, dettes, paiements, clôtures, reminders) avec statut et renvoi manuel. Sans SMTP configuré, les mails restent dans l'outbox avec l'erreur de livraison.
- **Évolution des cotisations** (`/admin/evolution`) : graphique par mois de l'évolution des cotisations de tous les membres, plus la série détaillée par membre.
- **Paramètres globaux** (`/admin/settings`) : modification du **taux d'intérêt** du cycle actif, des **montants mensuels standards** (épargne et fonds social, avec application à tous les membres) et activation du **mode 404** (toutes les pages affichent une erreur 404 jusqu'à désactivation).

### Automatisations
- Cron quotidien (UTC, 23h59) : intérêts composés le **dernier jour du mois**, rappels **5 jours avant l'échéance**, clôture automatique à la fin du 12ᵉ mois.
- Toutes les opérations sensibles sont horodatées dans `AuditLog` et `TransactionsLedger`.

## Analyse intelligente (IA)

L'application intègre une couche d'analyse **hybride** qui fonctionne par défaut **sans clé API ni connexion externe** :

- **Moteur local déterministe** (`apps/api/src/ai/analytics.ts`) : régression linéaire des cotisations, prévision de clôture, z-score pour les anomalies, scoring de risque pondéré (régularité 40, dette 30, réclamations 15, tendance 15 → 0 sain, 100 critique).
- **Enrichissement LLM optionnel** (`apps/api/src/ai/llm.provider.ts`) : si `AI_PROVIDER` est défini (`openai`, `anthropic`, `gemini`, `ollama`), la synthèse et les réponses sont reformulées par le modèle. Délai maximal configurable, disjoncteur après 3 échecs, et **repli silencieux** sur le moteur local.
- **Confidentialité** : seuls des agrégats anonymisés (épargne, intérêts, dettes, scores, libellés d'anomalies) sont transmis. Aucun téléphone, mot de passe ou identifiant sensible.
- **Cache** : la synthèse est mémorisée 60 s (`?refresh=1` pour forcer le recalcul).

Côté interface :
- **Admin → Analyse IA** (`/admin/analyse-ia`) : synthèse, indicateurs, graphique réalisé/projection, tableau des scores de risque, anomalies, recommandations et interrogation libre.
- **Membre** : carte « Conseil de l'assistant IA » sur le tableau de bord (score personnel, projection nette, conseils).

Exemple d'activation avec un LLM :

```bash
AI_PROVIDER=openai
AI_API_KEY=sk-...
AI_MODEL=gpt-4o-mini
```

Ou en local avec [Ollama](https://ollama.com) (aucune clé) :

```bash
AI_PROVIDER=ollama
AI_MODEL=llama3.1
```

## Architecture

```
apps/api  NestJS 11 (TypeScript) + node:sqlite (ACID)
         .domain : auth / finance / claims / admin / ai / mail / settings / scheduler / seed
apps/web  React 19 + Vite 7 + React Router 7 + PWA (service worker)
docs/API.md : contrat d'API complet
```

Choix techniques :

- **NestJS + TypeScript** pour la rigueur du typage et la modularité (recommandation TRD).
- **Montants en centimes `INTEGER`** partout (aucun float monétaire), avec `ROUND_HALF_UP` en `BigInt`. Le schéma SQLite est l'équivalent direct du `DECIMAL(15,2)` demandé (voir [Passage à PostgreSQL](#passage-à-postgresql--production)).
- **Argon2id** (`@noble/hashes`) pour les mots de passe, **JWT HMAC-SHA256** maison (pas de dépendance opaque).
- **SQLite en WAL** : transactions ACID, `SAVEPOINT` pour les opérations imbriquées, suffisant pour une mutualité mono-instance et idéal pour le mode offline-first.

## Règles financières

Implémentées dans `apps/api/src/finance/finance.service.ts` et `apps/api/src/common/money.ts` :

Tous les montants affichés sont en **FC (francs congolais)** : le formatage côté API utilise `Intl.NumberFormat('fr-CD', { style: 'currency', currency: 'CDF' })` et le formatage côté front `Intl.NumberFormat('fr-CD', { style: 'currency', currency: 'CDF' })`. Les centimes restent l'unité stockée côté base de données (`INTEGER`).

1. **Intérêts composés 10 %/mois** : `Intérêt = arrondi(solde × 1000 / 10000)` au centime près (`ROUND_HALF_UP`), ajouté au capital ; le mois suivant porte sur le nouveau solde. `100 → 110 → 121 → 133,10`.
2. **Remboursement partiel** : paiement déduit d'abord du solde, puis intérêts du mois suivants calculés sur le reste (`110 − 50 = 60 → 66`).
3. **Idempotence** : un seul intérêt par dette et par période `YYYY-MM` (`last_compounded_period`).
4. **Clôture (Mois 12)** : `Capital restitué = 100 % des cotisations` ; `Dividende = (Épargne membre / Épargne totale) × Intérêts collectés` ; `Net = Capital + Dividende − Dette restante`. La dette est déduite automatiquement et marquée `DEDUCTED_AT_CLOSING`.
5. **Gel** : aucune cotisation ni nouveau prêt sur un exercice clôturé.

## Sécurité

- Hachage **Argon2id** (m=19 456 KiB, t=2, p=1, sel aléatoire 16 octets).
- Rate limiting persistant : 5 échecs membre → 15 min, 3 échecs admin → 30 min.
- Token admin à courte durée (8 h) avec expiration sur **30 min d'inactivité** et révocation par `token_version`.
- Secret du portail caché comparé en temps constant (SHA-256 + `timingSafeEqual`).
- Validation stricte des DTO (`class-validator`, whitelist), CORS restreint, photos de preuve validées par type MIME et taille.
- Journal d'audit visible par le membre concerné (traçabilité des actions admin).

> Pour la production : remplacez `JWT_SECRET` et les mots de passe par des valeurs fortes, désactivez `SEED_DEMO_DATA`, mettez l'API derrière HTTPS et limitez les origines CORS.

## Tests

```bash
npm test
```

- **money.test.ts** : conversions centimes, `ROUND_HALF_UP`, intérêts, prorata, taux.
- **finance.test.ts** : composition mensuelle, idempotence, remboursement partiel, clôture et déduction de dette.
- **analytics.test.ts** : statistiques, régression, projections, détection d'anomalies, bornes et niveaux du score de risque.
- **api.e2e.test.ts** : santé, gardes JWT, portail admin (nom + mot de passe), parcours membre/admin complet, connexion membre par nom + mot de passe attribué par l’admin, endpoints IA (insights, scores, prévision, question libre, conseil membre), paramètres globaux (taux d'intérêt, montants mensuels, mode 404), mails (broadcast, outbox), évolution des cotisations et validation de paiement membre.

## Structure du projet

```
Ecoforce/
├─ apps/api/
│  ├─ src/{auth,common,config,database,finance,admin,claims,ai,scheduler,seed}/
│  ├─ test/{money,finance,analytics,api.e2e}.test.ts
│  └─ dist/                      # sortie tsc
├─ apps/web/
│  ├─ src/{api,components,context,pages}/
│  └─ public/{manifest.webmanifest,icon.svg,sw.js}
├─ data/ecoforce.db               # généré au 1er lancement
├─ uploads/                       # preuves générées
├─ docs/API.md
└─ .env / .env.example
```

## Déploiement (Render)

Le projet est prêt pour un déploiement « one-click » avec **[Render](https://render.com)** — notre recommandation pour une Mutualité (gestion web + base de données gérée, EU disponible, très équilibré prix/qualité) :

1. Créez un compte sur [render.com](https://render.com).
2. **New Web Service** : connectez votre dépôt GitHub/GitLab (ou fichier ZIP si nécessaire).
3. Configurez :
   - **Repo** → racine du dépôt
   - **Region** → *Frankfurt / Europe (EU)* si vous voulez les données en zone européenne
   - **Plan** → `starter` ou plus selon la charge
   - **Environment Variables** :
     - `NODE_ENV=production`, `PORT=3001`
     - `JWT_SECRET` (clé aléatoire 12+ chars)
     - `ADMIN_USERNAME` (nom de connexion admin, ex. `admin`)
     - `ADMIN_MASTER_PASSWORD` (mot de passe admin)
     - `ALLOWED_ORIGINS=https://votre-domaine.onrender.com,http://localhost:5173`
     - `SEED_DEMO_DATA=true` pour générer les données de démo au premier déploiement.
4. Optionnel : ajoutez le `render.yaml` en racine du dépôt (Render détecte la configuration automatiquement).
5. **Variable d’environnement typique en production** : le service tourne l’API sur `https://<votre-service>.onrender.com` ; enregistrez ce domaine dans `ALLOWED_ORIGINS`.

> Le déploiement **utilise SQLite** (`data/ecoforce.db`) — suffisant pour une mutualité de taille modérée. Pour une gestion durable des données plus importante (franchise, cartographie des risques), le [passage à PostgreSQL](#passage-à-postgresql--production) est disponible.

**Pour déployer le frontend Vite seul** (sur un second service Render ou Vercel) :

```bash
npm run dev:web   # développement local
npm run build -w @ecoforce/web  # production
```

---

## Passage à PostgreSQL / production

Le schéma (`apps/api/src/database/database.service.ts`) utilise les mêmes tables et colonnes que le TRD (`FiscalCycles`, `Users`, `Contributions`, `Debts`, `TransactionsLedger`, `Claims`, plus `Payouts`, `Notifications`, `AuditLog`, `AuthAttempts`). Les montants sont des `INTEGER` centimes, ce qui satisfait la règle `DECIMAL(15,2)` / calcul en centimes du TRD.

Pour migrer :

1. Remplacer `DatabaseService` par un adaptateur `pg.Pool` exposant `one/all/run/transaction` (l'API de ce service est volontairement réduite à ces 4 méthodes).
2. Convertir les `?` en `$1, $2, …` (ou utiliser un query builder) et mapper `INTEGER` → `DECIMAL(15,2)` si désiré, en conservant les centimes côté code.
3. Remplacer `node-cron` par un cron externe (Celery / cron Kubernetes) si plusieurs instances sont déployées.
4. Stocker les preuves sur S3/Cloudinary au lieu de `UPLOAD_DIR`.

---

*ECOFORCE v1.0 — Spécifications PRD/TRD implémentées.*
