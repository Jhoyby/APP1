# Product Requirements Document (PRD)
**Nom du Projet :** ECOFORCE – Gestion Intelligente de Mutualité (Avec-Intérêts / Tontine Rotative)  
**Version :** 1.0  
**Statut :** Spécification Complète  

---

## 1. Vision et Objectif du Produit
### 1.1 Présentation
**ECOFORCE** est une application numérique conçue pour automatiser, sécuriser et rendre 100 % transparente la gestion financière d'une mutualité (caisse d'épargne et de crédit solidaire) sur un **cycle d'exercice strict de 12 mois**. 

L'application élimine les erreurs de calcul manuel, automatise le calcul complexe des pénalités/intérêts composés sur les dettes (10 % cumulés mensuellement), permet aux membres de suivre leur épargne en temps réel et calcule automatiquement la répartition équitable des bénéfices à la clôture de l'exercice.

### 1.2 Public Cible & Rôles
* **Les Membres (Épargnants / Emprunteurs) :** Consultent leur solde, le calendrier des cotisations, le détail de leurs dettes et intérêts, et peuvent soumettre des réclamations ou des preuves de versement.
* **L'Administrateur (Trésorier / Président) :** Accède à un panneau de contrôle furtif (caché) protégé par mot de passe renforcé pour créer les comptes, valider les entrées/sorties d'argent, accorder des crédits et gérer les réclamations.

---

## 2. Règles Métier & Logique Financière (Cœur du Système)

### 2.1 Cycle d'Exercice (12 Mois)
* Un exercice financier dure exactement **12 mois** (Mois 1 à Mois 12).
* À la fin du 12ème mois, le système déclenche la **Clôture d'Exercice** : gel des cotisations, calcul final des intérêts générés par la caisse et génération du tableau de partage entre les membres.

### 2.2 Cotisations Mensuelles
* Chaque membre s'engage sur un montant de cotisation mensuelle fixe (ou un nombre de parts/actions).
* Le tableau de bord affiche le taux de progression (ex: *8/12 mois payés*) et le montant total épargné par le membre.

### 2.3 Gestion des Dettes et Calcul des Intérêts Composés (10 %/mois)
* Lorsqu'un membre contracte une dette (prêt) ou accuse un retard assimilé à une dette, un taux d'intérêt de **10 %** s'applique chaque mois.
* **Règle de capitalisation (Intérêts composés) :** Si la dette n'est pas remboursée à l'échéance mensuelle, les 10 % du mois précédent s'ajoutent au capital dû, et le mois suivant est facturé à 10 % sur ce nouveau montant global.
  * *Exemple concret :* Dette initiale de $100\$$. 
    * Mois 1 : $100\$ + 10\% = 110\$$.
    * Si impayé au Mois 2 : $110\$ + 10\% = 121\$$.
    * Si impayé au Mois 3 : $121\$ + 10\% = 133,10\$$.
* **Remboursement partiel :** Si un membre paie une partie de sa dette (ex: $50\$$ sur $110\$$), le système déduit d'abord le paiement, et les 10 % du mois suivant ne s'appliquent que sur le reste dû ($60\$ + 10\% = 66\$$).

### 2.4 Algorithme de Partage en Fin d'Exercice (Mois 12)
Pour être parfaitement juste envers ceux qui ont beaucoup cotisé, le partage des bénéfices (total des intérêts de 10 % collectés durant l'année) se fait au **prorata de l'épargne de chaque membre** :
* **Capital restitué :** Chaque membre récupère 100 % de ses cotisations versées.
* **Dividende (Gain) :** $(\text{Épargne du membre} \div \text{Épargne totale de la mutualité}) \times \text{Total des intérêts générés}$.
* *Sécurité :* Si un membre a encore une dette impayée au Mois 12, le système la déduit automatiquement de sa part finale avant versement.

---

## 3. Fonctionnalités Détaillées

### 3.1 Espace Membre
* **Connexion sécurisée :** Accès via Identifiant/Numéro de téléphone et code PIN/Mot de passe (avec changement obligatoire à la première connexion).
* **Tableau de Bord (Dashboard) :**
  * Jauge visuelle des 12 mois de l'exercice.
  * Total des cotisations versées vs Reste à cotiser.
  * Encours de dette actuel avec simulation en direct du montant qui sera dû le mois prochain si aucun paiement n'est effectué.
  * Estimation en temps réel de sa part finale (Capital + Dividendes estimés).
* **Système de Réclamation (Litiges & Preuves) :**
  * Bouton **"Faire une réclamation"** permettant au membre de signaler une erreur (ex: cotisation payée en espèces non enregistrée, calcul contesté).
  * Possibilité de joindre une photo (reçu bancaire, capture Mobile Money) et un commentaire.
  * Suivi du statut de la réclamation (*En attente*, *Résolue*, *Rejetée avec motif*).

### 3.2 Espace Administrateur Caché (Mode Furtif)
* **Accès Discret :** Aucun bouton "Admin" n'est visible sur l'écran d'accueil public. L'administrateur accède à son portail via une combinaison secrète (ex: appui long de 5 secondes sur le logo **ECOFORCE** ou saisie d'une URL/code secret) suivie d'une authentification par mot de passe maître fort.
* **Gestion des Membres :** Création de nouveaux comptes membres, attribution des parts, réinitialisation des mots de passe, suspension de compte.
* **Opérations Financières :**
  * Enregistrement rapide d'une cotisation mensuelle.
  * Octroi d'une dette (prêt) à un membre avec date de départ.
  * Enregistrement d'un remboursement (total ou partiel).
* **Centre de Traitement des Réclamations :** Notification immédiate lorsqu'un membre ouvre un ticket, visualisation des preuves et régularisation en un clic.
* **Simulateur et Clôture Annuelle :** Génération du rapport PDF/Excel complet de fin d'exercice à distribuer lors de l'assemblée générale.

---

## 4. Fonctionnalités "Aller Plus Loin" (Valeur Ajoutée)
1. **Alertes Préventives Automatiques :** Envoi automatique d'une notification (Push/SMS/WhatsApp) **5 jours avant l'échéance mensuelle** pour prévenir le membre : *"Attention, sans paiement d'ici le [Date], votre dette de 110$ passera à 121$"*.
2. **Journal d'Audit Inaltérable (Transparence) :** Chaque action de l'administrateur (ajout d'une cotisation, modification d'une dette) est horodatée dans un historique visible par le membre concerné, empêchant toute fraude ou soupçon.
3. **Mode Hors-Ligne (Offline-First) :** Permet de consulter les soldes même sans connexion internet (synchronisation automatique dès le retour du réseau).
4. **Caisse de Secours / Fonds Social (Optionnel) :** Possibilité de séparer la cotisation "Épargne partageable" d'une petite cotisation "Fonds social" non remboursable dédiée aux urgences des membres.