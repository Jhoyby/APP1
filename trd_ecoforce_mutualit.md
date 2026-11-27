# Technical Requirements Document (TRD)
**Nom du Projet :** ECOFORCE App  
**Version :** 1.0  
**Architecture :** Application Mobile Cross-Platform (PWA / Android / iOS) & API Sécurisée  

---

## 1. Stack Technique Recommandée
* **Frontend (Mobile & Web) :** Flutter ou React Native (Expo) pour une interface fluide, native et capable de fonctionner hors-ligne (cache local).
* **Backend (API & Moteur Financier) :** Node.js avec **NestJS** (TypeScript) ou Python avec **FastAPI** — choisis pour leur rigueur dans le typage des calculs financiers.
* **Base de Données Principale :** **PostgreSQL** (garantit l'intégrité transactionnelle ACID indispensable pour la finance).
* **Planificateur de Tâches (Cron Jobs) :** `node-cron` ou Celery pour exécuter automatiquement le calcul des intérêts de 10 % chaque fin de mois.
* **Stockage des Preuves (Réclamations) :** Cloudinary ou AWS S3 (stockage sécurisé des images de reçus).

---

## 2. Modélisation de la Base de Données (Schéma Relationnel)

### 2.1 Table `FiscalCycles` (Exercices de 12 mois)
* `id` (UUID, PK)
* `name` (String - ex: "Exercice 2026-2027")
* `start_date` (Date)
* `end_date` (Date - strictement +12 mois)
* `interest_rate` (Decimal - défaut: `0.10` pour 10%)
* `status` (Enum: `ACTIVE`, `CLOSED`)

### 2.2 Table `Users` (Membres & Admin)
* `id` (UUID, PK)
* `member_code` (String, Unique - ex: `ECO-001`)
* `full_name` (String)
* `phone_number` (String, Unique)
* `password_hash` (String - bcrypt/Argon2)
* `role` (Enum: `MEMBER`, `SUPER_ADMIN`)
* `monthly_commitment` (Decimal - montant de cotisation mensuelle engagé)
* `is_active` (Boolean)
* `created_at` (Timestamp)

### 2.3 Table `Contributions` (Cotisations Mensuelles)
* `id` (UUID, PK)
* `user_id` (FK -> `Users.id`)
* `cycle_id` (FK -> `FiscalCycles.id`)
* `month_number` (Integer - `1` à `12`)
* `amount_paid` (Decimal)
* `payment_date` (Timestamp)
* `recorded_by` (FK -> `Users.id` - ID de l'Admin ayant validé)

### 2.4 Table `Debts` (Dettes & Intérêts Composés)
* `id` (UUID, PK)
* `user_id` (FK -> `Users.id`)
* `cycle_id` (FK -> `FiscalCycles.id`)
* `initial_principal` (Decimal - montant emprunté au départ)
* `current_balance` (Decimal - solde actuel incluant les 10% cumulés)
* `accrued_interest` (Decimal - total des intérêts générés par cette dette)
* `last_compounded_at` (Timestamp - date de la dernière application des 10%)
* `status` (Enum: `ACTIVE`, `PAID_OFF`, `DEDUCTED_AT_CLOSING`)

### 2.5 Table `TransactionsLedger` (Grand Livre / Audit)
* `id` (UUID, PK)
* `user_id` (FK -> `Users.id`)
* `type` (Enum: `CONTRIBUTION`, `DEBT_ISSUED`, `DEBT_REPAYMENT`, `INTEREST_APPLIED`, `FINAL_PAYOUT`)
* `amount` (Decimal)
* `balance_after` (Decimal)
* `description` (String)
* `created_at` (Timestamp)

### 2.6 Table `Claims` (Réclamations Membres)
* `id` (UUID, PK)
* `user_id` (FK -> `Users.id`)
* `category` (Enum: `MISSING_CONTRIBUTION`, `DEBT_CALCULATION`, `OTHER`)
* `description` (Text)
* `proof_image_url` (String, Optionnel)
* `status` (Enum: `OPEN`, `IN_REVIEW`, `RESOLVED`, `REJECTED`)
* `admin_response` (Text, Optionnel)
* `created_at` (Timestamp)

---

## 3. Logique Mathématique & Algorithmes Critiques

### 3.1 Formule des Intérêts Composés (10 % Mensuel)
La dette à la période $n$ (exprimée en mois écoulés sans remboursement) suit une suite géométrique :
$$D_n = D_0 \times (1 + 0.10)^n$$

**Implémentation technique (Cron Job mensuel) :**
Chaque mois à la date d'échéance (à 23h59), un script automatisé exécute la transaction suivante pour toutes les dettes ayant `status = ACTIVE` et `current_balance > 0` :
1. Calcul de l'intérêt du mois : $\text{Interet} = \text{current\_balance} \times 0.10$ (arrondi à 2 décimales selon la règle financière `ROUND_HALF_UP`).
2. Mise à jour de la dette : 
   * `current_balance = current_balance + Interet`
   * `accrued_interest = accrued_interest + Interet`
3. Création d'une ligne dans `TransactionsLedger` avec `type = INTEREST_APPLIED` pour que le membre voie exactement quand et comment les 10 % ont été ajoutés.

### 3.2 Algorithme de Répartition en Fin d'Exercice (Mois 12)
À la clôture du cycle de 12 mois, le système calcule la part nette $P_i$ de chaque membre $i$ :
1. Total de l'épargne du groupe : $E_{\text{total}} = \sum E_i$
2. Total des intérêts générés durant les 12 mois : $I_{\text{total}} = \sum \text{accrued\_interest}$
3. Part des bénéfices du membre $i$ : $B_i = \left(\frac{E_i}{E_{\text{total}}}\right) \times I_{\text{total}}$
4. Montant final net à recevoir par le membre $i$ :
   $$P_i = E_i + B_i - \text{DetteRestante}_i$$

---

## 4. Architecture de Sécurité & Espace Admin Caché

### 4.1 Dissimulation et Protection de l'Espace Admin
* **Zéro exposition UI :** L'interface client ne contient aucun lien vers `/admin`.
* **Déclencheur Secret (Gesture Trigger) :** Sur l'écran de connexion membre, un geste spécifique (ex: 5 clics rapides sur le numéro de version en bas de page + appui long sur le logo **ECOFORCE**) déverrouille la modale de connexion Administrateur.
* **Authentification Renforcée :**
  * Mot de passe maître haché avec **Argon2id**.
  * Limitation des tentatives (Rate Limiting) : blocage de l'IP/appareil pendant 30 minutes après 3 échecs consécutifs.
  * Token JWT Admin avec durée de vie courte (30 minutes d'inactivité = déconnexion automatique).

### 4.2 Précision des Calculs Financiers
* **Interdiction des nombres à virgule flottante (`Float` / `Double`) :** Toutes les valeurs monétaires en base de données et dans le code doivent impérativement utiliser le type `DECIMAL(15, 2)` ou être calculées en centimes (`INTEGER`) pour éviter toute perte de précision.

---

## 5. Spécifications des Endpoints API Principaux

| Méthode | Endpoint | Description | Rôle |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/member/login` | Connexion standard d'un membre | Public |
| `POST` | `/api/auth/admin/login` | Authentification sur le portail Admin (nom + mot de passe) | Public (Furtif) |
| `GET` | `/api/member/dashboard` | Récupère cotisations, dettes, intérêts et projection fin d'année | Membre |
| `POST` | `/api/member/claims` | Soumettre une réclamation avec photo de preuve | Membre |
| `POST` | `/api/admin/members` | Créer un nouveau compte membre | Admin |
| `POST` | `/api/admin/contributions` | Enregistrer une cotisation mensuelle pour un membre | Admin |
| `POST` | `/api/admin/debts` | Attribuer une nouvelle dette à un membre | Admin |
| `POST` | `/api/admin/debts/:id/repay` | Enregistrer un remboursement partiel ou total | Admin |
| `PATCH` | `/api/admin/claims/:id` | Traiter et clôturer une réclamation membre | Admin |
| `GET` | `/api/admin/cycle/close-preview` | Simuler le partage final des 12 mois | Admin |