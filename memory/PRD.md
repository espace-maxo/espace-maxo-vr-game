# Fiscus - Application de Gestion Financière Personnelle

## Problème Original
Application de gestion de mes revenus et de mes charges personnelles. Prioriser les cases à cocher.

## User Persona
- Utilisateur individuel francophone
- Gère ses finances personnelles au quotidien
- Souhaite visualiser ses revenus et dépenses par jour
- A besoin de rappels pour les échéances
- Gère plusieurs sources de fonds (MoMo, Banque, Emprunts)

## Exigences Principales (Core Requirements)
1. ✅ Cases à cocher pour marquer revenus/charges comme payés/reçus
2. ✅ Catégories personnalisables
3. ✅ Tableau de bord avec graphiques et statistiques
4. ✅ Transactions récurrentes (quotidien, hebdomadaire, mensuel, annuel)
5. ✅ Alertes/rappels pour les échéances à venir
6. ✅ Visualisation par jour
7. ✅ Application mono-utilisateur (sans authentification)
8. ✅ Devise FCFA
9. ✅ Champ texte libre pour nom de dépense avec suggestions
10. ✅ Rapport journalier instantané avec export PDF
11. ✅ Interface responsive mobile
12. ✅ Mon Portefeuille (Espèces, MoMo, Banque, Emprunts/Dettes)
13. ✅ Gestion des Projets personnels (achats, construction, rénovation, etc.)

## Architecture
- **Frontend**: React 19 + Tailwind CSS + Shadcn/UI
- **Backend**: FastAPI (Python)
- **Database**: MongoDB
- **Design**: "Bleu nuit & Or" - Fonts: Space Grotesk + Manrope
- **PWA**: Service Worker + Manifest pour installabilité

## Implémenté (12 Mars 2026)

### Backend API Endpoints
- `GET/POST /api/categories` - CRUD catégories
- `GET/POST /api/transactions` - CRUD transactions (avec wallet_source optionnel)
- `PATCH /api/transactions/{id}/toggle-paid` - Toggle payé/non payé
- `GET/POST /api/recurring` - Transactions récurrentes
- `POST /api/recurring/{id}/generate` - Générer transaction depuis récurrence
- `GET /api/alerts` - Alertes échéances
- `GET /api/dashboard/stats` - Statistiques tableau de bord
- `GET /api/report/daily` - Rapport journalier (solde temps réel)
- `GET /api/report/custom` - Rapport personnalisé avec plage de dates
- `POST /api/seed-categories` - Catégories par défaut
- **NEW** `GET/POST/PUT/DELETE /api/accounts` - Comptes MoMo et Banque
- **NEW** `GET/POST/PUT/DELETE /api/debts` - Emprunts et Dettes
- **NEW** `GET/POST /api/debts/{id}/repayments` - Remboursements

### Pages Frontend
1. **Dashboard** - Vue d'ensemble avec graphiques, solde, transactions récentes, alertes
2. **Rapport PDF** - Solde temps réel, sélection de dates, export PDF
3. **Transactions** - Liste par jour avec checkboxes, filtres, liaison optionnelle à compte
4. **Mon Portefeuille** - Onglets Espèces, MoMo, Banque, Emprunts avec soldes automatiques
5. **Projets** - Gestion de projets personnels avec budget, dépenses, progression
6. **Catégories** - Gestion des catégories avec icônes et couleurs
7. **Récurrence** - Configuration des transactions récurrentes
8. **Paramètres** - Configuration PWA et notifications

### Fonctionnalités "Mon Portefeuille"
- ✅ **Carte Disponibilité** : Solde total combiné (Espèces + MoMo + Banque) avec breakdown
- ✅ **Ajustement rapide** : Cliquer sur "Espèces" pour modifier le solde initial
- ✅ **Transferts entre comptes** : Bouton "Transfert" pour déplacer l'argent entre Espèces/MoMo/Banque
- ✅ Compte Espèces (créé automatiquement) avec solde initial + solde automatique
- ✅ Comptes MoMo avec solde initial + solde automatique
- ✅ Comptes Bancaires avec solde initial + solde automatique
- ✅ Emprunts/Dettes avec suivi (J'ai prêté / J'ai emprunté)
- ✅ Remboursements partiels avec historique
- ✅ Barre de progression des remboursements
- ✅ Marquage automatique "Soldé" quand remboursé à 100%
- ✅ Liaison optionnelle des transactions aux comptes (Espèces, MoMo, Banque)

### Fonctionnalités "Projets"
- ✅ Création de projets multiples avec catégories (Achat, Construction, Rénovation, Voyage, etc.)
- ✅ Budget prévisionnel et suivi des dépenses
- ✅ Statuts de projet (Planifié, En cours, Terminé, Annulé)
- ✅ Dépenses liées au projet avec checkbox payé/non payé
- ✅ Barre de progression budget vs dépenses
- ✅ Vue détaillée avec historique des dépenses

### Autres Fonctionnalités
- ✅ Hero Checkboxes avec animation
- ✅ Calendrier pour sélection de date
- ✅ Graphiques (BarChart, PieChart) avec Recharts
- ✅ Filtres par type et statut payé
- ✅ Format monétaire FCFA et dates en français
- ✅ Navigation responsive avec sidebar (desktop) et bottom nav (mobile)
- ✅ Toasts de notification (Sonner)
- ✅ Export PDF avec jspdf et jspdf-autotable
- ✅ PWA avec possibilité d'installation
- ✅ Badge "Emergent" masqué sur mobile, réduit sur desktop
- ✅ Badge rappels des dépenses du lendemain sur l'icône Accueil
- ✅ Alerte budget automatique à partir du 20 du mois

## Backlog P0/P1/P2

### P0 (Critique) - Complété
- [x] Toutes les fonctionnalités de base implémentées
- [x] Export PDF pour rapport
- [x] Mon Portefeuille (MoMo, Banque, Emprunts)

### P1 (Important)
- [ ] Export CSV des données
- [ ] Statistiques par période personnalisable améliorées
- [ ] Graphique d'évolution du solde

### P2 (Nice-to-have)
- [ ] Mode sombre
- [ ] Import de données bancaires
- [ ] Objectifs d'épargne

## Prochaines Actions
1. Améliorer les statistiques avec période personnalisable
2. Ajouter export CSV
3. Graphique d'évolution du solde sur le temps

## Historique des modifications

### 20 Mars 2026 - Amélioration système de notifications
- **Service Worker v2**: Refactorisé avec meilleure gestion du cache (network-first)
- **Notifications fiabilisées**: 
  - Nouvelle fonction `waitForServiceWorker()` pour attendre que le SW soit prêt
  - Fallback automatique vers notifications directes si SW non disponible
  - Tags de notifications pour éviter les doublons
  - Meilleur logging pour debug
- **Page Paramètres améliorée**:
  - Indicateurs d'état (Permission + Service Worker)
  - Bouton de test avec feedback visuel
- **App.js**: Fonction `sendAppNotification()` rendue async avec meilleure gestion d'erreurs

### 20 Mars 2026 - Profil utilisateur & rappels personnalisés
- **Profil utilisateur**:
  - Ajout du prénom "Omolade" et photo de profil
  - Affichage "Bonjour, Omolade" dans la sidebar (desktop) et avatar dans le header (mobile)
  - Photo éditable via URL dans les paramètres
- **Rappels d'échéances configurables**:
  - Options: 10 jours avant, 5 jours avant, 3 jours avant, la veille, le jour même
  - Paramètres sauvegardés en base de données
  - Notifications envoyées selon les jours configurés
- **Backend**: Nouveaux endpoints `/api/settings` pour GET/PUT des paramètres utilisateur
- **Page Paramètres enrichie**:
  - Section "Mon Profil" avec avatar et prénom
  - Section "Rappels d'échéances" avec toggles pour chaque option
  - Bouton "Enregistrer les paramètres"

### 20 Mars 2026 - Upload de photo & PWA améliorée
- **Upload de photo de profil**:
  - Bouton appareil photo sur l'avatar
  - Support pour caméra et galerie mobile
  - Stockage via Emergent Object Storage
- **PWA téléchargeable**:
  - Nouvelle icône d'application (bleu nuit avec symbole doré)
  - Manifest.json optimisé pour Android et iOS
  - Instructions d'installation claires

### 20 Mars 2026 - Mode hors ligne
- **Service Worker v3** avec mise en cache intelligente:
  - Cache des ressources statiques (HTML, CSS, JS, images)
  - Cache des données API (transactions, catégories, comptes, etc.)
  - Stratégie network-first avec fallback cache
- **IndexedDB** pour stockage local des données
- **Indicateur de connexion**:
  - Bannière "Mode hors ligne" quand déconnecté
  - Toast de confirmation à la reconnexion
- **Synchronisation automatique** quand la connexion revient
