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
1. Cases à cocher pour marquer revenus/charges comme payés/reçus
2. Catégories personnalisables
3. Tableau de bord avec graphiques et statistiques
4. Transactions récurrentes (quotidien, hebdomadaire, mensuel, annuel)
5. Alertes/rappels pour les échéances à venir
6. Visualisation par jour
7. Application mono-utilisateur (sans authentification)
8. Devise FCFA
9. Champ texte libre pour nom de dépense avec suggestions
10. Rapport journalier instantané avec export PDF
11. Interface responsive mobile
12. Mon Portefeuille (Espèces, MoMo, Banque, Emprunts/Dettes)
13. Gestion des Projets personnels (achats, construction, rénovation, etc.)
14. Menu "À Faire" (Notes, tâches, mémos)
15. Menu "Mes Courses" (dossiers de courses, scan de reçus via IA, total par catégorie)

## Architecture
- **Frontend**: React 19 + Tailwind CSS + Shadcn/UI
- **Backend**: FastAPI (Python)
- **Database**: MongoDB
- **Design**: "Bleu nuit & Or" - Fonts: Space Grotesk + Manrope
- **PWA**: Service Worker + Manifest pour installabilité
- **AI**: Gemini 2.0 Flash via emergentintegrations (analyse de reçus)
- **Storage**: Emergent Object Storage (photos de profil, images de reçus)

## Fonctionnalités Implémentées

### Backend API Endpoints
- `GET/POST /api/categories` - CRUD catégories
- `GET/POST /api/transactions` - CRUD transactions (avec wallet_source optionnel)
- `PATCH /api/transactions/{id}/toggle-paid` - Toggle payé/non payé
- `GET/POST /api/recurring` - Transactions récurrentes
- `POST /api/recurring/{id}/generate` - Générer transaction depuis récurrence
- `GET /api/alerts` - Alertes échéances
- `GET /api/dashboard/stats` - Statistiques tableau de bord
- `GET /api/report/daily` - Rapport journalier
- `GET /api/report/custom` - Rapport personnalisé avec plage de dates
- `GET/POST/PUT/DELETE /api/accounts` - Comptes MoMo et Banque
- `GET/POST/PUT/DELETE /api/debts` - Emprunts et Dettes
- `GET/POST /api/debts/{id}/repayments` - Remboursements
- `GET/POST/PUT/DELETE /api/projects` - Projets
- `GET/POST /api/todos` - À Faire (notes, tâches, mémos)
- `GET/POST/PUT/DELETE /api/shopping/folders` - Dossiers de courses
- `POST /api/shopping/folders/{id}/receipts` - Upload de reçu (analyse IA en arrière-plan)
- `GET/PUT/DELETE /api/shopping/receipts/{id}` - CRUD reçus
- `GET/PUT /api/settings` - Paramètres utilisateur
- `POST /api/upload/profile-photo` - Upload photo de profil
- `GET /api/files/{path}` - Servir les fichiers stockés

### Pages Frontend
1. **Dashboard** (`/`) - Vue d'ensemble avec graphiques, solde, transactions récentes
2. **Rapport PDF** (`/report`) - Solde temps réel, sélection de dates, export PDF
3. **Transactions** (`/transactions`) - Liste par jour avec checkboxes, filtres
4. **Mon Portefeuille** (`/portefeuille`) - Espèces, MoMo, Banque, Emprunts
5. **Projets** (`/projets`) - Budget, dépenses, progression
6. **À Faire** (`/afaire`) - Notes, tâches, mémos, chiffres
7. **Mes Courses** (`/mes-courses`) - Dossiers, scan de reçus IA, total par catégorie
8. **Catégories** (`/categories`) - Gestion des catégories avec icônes
9. **Récurrence** (`/recurring`) - Transactions récurrentes
10. **Paramètres** (`/settings`) - Profil, rappels, PWA, mode sombre

### Fonctionnalités Transversales
- Mode sombre global
- PWA installable avec mode hors-ligne (IndexedDB + Service Worker)
- Alertes d'échéances (J-10, J-5, J-3, veille)
- Navigation responsive (sidebar desktop + bottom nav mobile)
- Export PDF (jspdf + jspdf-autotable)
- Profil utilisateur avec upload de photo via Object Storage
- Upload et analyse IA de reçus de courses (Gemini 2.0 Flash, asynchrone)

## Backlog

### P1 (Important)
- [ ] Export CSV des données
- [ ] Statistiques par période personnalisable améliorées
- [ ] Graphique d'évolution du solde

### P2 (Nice-to-have)
- [ ] Historique des transferts visible
- [ ] Import de données bancaires
- [ ] Objectifs d'épargne
- [ ] Refactoring de server.py en modules séparés

## Historique des modifications

### 19 Avril 2026 - Module "Mes Courses" corrigé et stabilisé
- **Bug fix critique**: MesCourses.jsx n'était pas importée ni routée dans App.js
- **Bug fix**: Paramètre `image_contents` corrigé en `file_contents` pour emergentintegrations
- **Bug fix**: ObjectId MongoDB non sérialisable dans les réponses d'upload
- **Optimisation**: Upload de reçu non-bloquant (BackgroundTasks FastAPI)
- **Fix LLM**: Changement de OpenAI gpt-4o (non répondant) vers Gemini 2.0 Flash
- **UX mobile**: Boutons edit/delete des dossiers rendus visibles sur mobile (sm:opacity-0)
- **Tests**: 21/21 backend + tous les flux frontend passés (100%)

### 20 Mars 2026 - Mode hors ligne + Mode sombre + À Faire + Profil
- Service Worker v3 avec cache intelligent
- IndexedDB pour stockage local
- Mode sombre global avec variables CSS
- Menu "À Faire" (notes, tâches, mémos, chiffres)
- Upload de photo de profil via Object Storage
- Rappels d'échéances configurables (J-10, J-5, J-3, veille)
