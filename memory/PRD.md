# Fiscus - Application de Gestion Financière Personnelle

## Problème Original
Application de gestion de mes revenus et de mes charges personnelles, adaptée au contexte canadien (Ottawa, Ontario).

## User Persona
- Utilisateur individuel francophone basé à Ottawa, Canada
- Gère ses finances personnelles au quotidien en dollars canadiens
- A besoin de rappels pour les échéances
- Gère plusieurs sources de fonds (Comptant, Banque, Carte de crédit)

## Exigences Principales (Core Requirements)
1. Cases à cocher pour marquer revenus/charges comme payés/reçus
2. Catégories personnalisables (adaptées Canada/Ottawa)
3. Tableau de bord avec graphiques et statistiques
4. Transactions récurrentes (quotidien, hebdomadaire, mensuel, annuel)
5. Alertes/rappels pour les échéances à venir
6. Application mono-utilisateur (sans authentification)
7. Devise CAD ($) - Format canadien-français (1 234,56 $)
8. Rapport journalier instantané avec export PDF
9. Mon Portefeuille (Comptant, Carte de crédit, Banque, Emprunts/Dettes)
10. Gestion des Projets personnels
11. Menu "À Faire" (Notes, tâches, mémos)
12. Menu "Mes Courses" (dossiers de courses, scan de reçus via IA)

## Architecture
- **Frontend**: React 19 + Tailwind CSS + Shadcn/UI
- **Backend**: FastAPI (Python)
- **Database**: MongoDB
- **Design**: "Bleu nuit & Or" - Fonts: Space Grotesk + Manrope
- **PWA**: Service Worker + Manifest pour installabilité
- **AI**: Gemini 2.0 Flash via emergentintegrations (analyse de reçus)
- **Storage**: Emergent Object Storage (photos de profil, images de reçus)

## Contexte canadien (Ottawa)
- **Devise**: CAD ($) avec format fr-CA
- **Types de comptes**: Comptant, Carte de crédit, Banque
- **Catégories**: Loyer/Hypothèque, Hydro-Ottawa, Épicerie, OC Transpo, Transport/Essence, Santé/Pharmacie, Internet/Téléphone, Assurance, Garderie/Éducation, Restaurants, Chauffage/Gaz, Impôts/Taxes, etc.

## Fonctionnalités Implémentées
- Tableau de bord avec statistiques
- Transactions avec checkbox payé/non-payé
- Portefeuille multi-comptes (Comptant, Crédit, Banque, Emprunts)
- Transferts entre comptes
- Projets personnels avec budget
- À Faire (notes, tâches, mémos)
- Mes Courses (dossiers + scan IA de reçus via Gemini)
- Profil utilisateur avec upload de photo
- Mode sombre global
- PWA installable + mode hors-ligne
- Alertes d'échéances (J-10, J-5, J-3, veille)
- Export PDF
- Catégories canadiennes

## Backlog

### P1 (Important)
- [ ] Export CSV des données
- [ ] Statistiques par période personnalisable
- [ ] Graphique d'évolution du solde

### P2 (Nice-to-have)
- [ ] Historique des transferts visible
- [ ] Import de données bancaires
- [ ] Objectifs d'épargne
- [ ] Refactoring de server.py en modules séparés

## Historique des modifications

### 19 Avril 2026 - Module "Mes Courses" corrigé et stabilisé
- Bug fix: MesCourses.jsx non routée dans App.js
- Bug fix: file_contents au lieu de image_contents pour emergentintegrations
- Bug fix: ObjectId MongoDB non sérialisable
- Optimisation: Upload non-bloquant avec BackgroundTasks
- Changement LLM: OpenAI gpt-4o → Gemini 2.0 Flash
- Tests: 21/21 backend + tous les flux frontend passés

### Avril 2026 - Audit et adaptation Canada/Ottawa
- Devise: FCFA → CAD ($) avec format fr-CA dans toute l'app
- Types de comptes: MoMo → Carte de crédit, Espèces → Comptant
- Catégories: Remplacées par catégories canadiennes (Hydro-Ottawa, OC Transpo, etc.)
- Nom par défaut: "Omolade" → "Utilisateur"
- Placeholders: Adaptés au contexte canadien (Visa TD, Compte chèques TD, etc.)
- Base de données reseedée avec données canadiennes
- Tests: 36/36 backend + tous les flux frontend passés (100%)
