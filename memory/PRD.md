# Fiscus - Application de Gestion Financière Personnelle

## Problème Original
Application de gestion de mes revenus et de mes charges personnelles. Prioriser les cases à cocher.

## User Persona
- Utilisateur individuel francophone
- Gère ses finances personnelles au quotidien
- Souhaite visualiser ses revenus et dépenses par jour
- A besoin de rappels pour les échéances

## Exigences Principales (Core Requirements)
1. ✅ Cases à cocher pour marquer revenus/charges comme payés/reçus
2. ✅ Catégories personnalisables
3. ✅ Tableau de bord avec graphiques et statistiques
4. ✅ Transactions récurrentes (quotidien, hebdomadaire, mensuel, annuel)
5. ✅ Alertes/rappels pour les échéances à venir
6. ✅ Visualisation par jour
7. ✅ Application mono-utilisateur (sans authentification)

## Architecture
- **Frontend**: React 19 + Tailwind CSS + Shadcn/UI
- **Backend**: FastAPI (Python)
- **Database**: MongoDB
- **Design**: "Swiss Organic" - Fonts: Space Grotesk + Manrope

## Implémenté (10 Mars 2026)

### Backend API Endpoints
- `GET/POST /api/categories` - CRUD catégories
- `GET/POST /api/transactions` - CRUD transactions
- `PATCH /api/transactions/{id}/toggle-paid` - Toggle payé/non payé
- `GET/POST /api/recurring` - Transactions récurrentes
- `POST /api/recurring/{id}/generate` - Générer transaction depuis récurrence
- `GET /api/alerts` - Alertes échéances
- `GET /api/dashboard/stats` - Statistiques tableau de bord
- `POST /api/seed-categories` - Catégories par défaut

### Pages Frontend
1. **Dashboard** - Vue d'ensemble avec graphiques, solde, transactions récentes, alertes
2. **Transactions** - Liste par jour avec checkboxes, filtres, ajout/modification
3. **Catégories** - Gestion des catégories avec icônes et couleurs
4. **Récurrence** - Configuration des transactions récurrentes

### Fonctionnalités
- ✅ Hero Checkboxes avec animation
- ✅ Calendrier pour sélection de date
- ✅ Graphiques (BarChart, PieChart) avec Recharts
- ✅ Filtres par type et statut payé
- ✅ Format monétaire et dates en français
- ✅ Navigation responsive avec sidebar
- ✅ Toasts de notification (Sonner)

## Backlog P0/P1/P2

### P0 (Critique) - Complété
- [x] Toutes les fonctionnalités de base implémentées

### P1 (Important)
- [ ] Export CSV/PDF des données
- [ ] Statistiques par période personnalisable
- [ ] Graphique d'évolution du solde

### P2 (Nice-to-have)
- [ ] Mode sombre
- [ ] Notifications push pour alertes
- [ ] Import de données bancaires
- [ ] Objectifs d'épargne

## Prochaines Actions
1. Ajouter export CSV/PDF
2. Améliorer les statistiques avec période personnalisable
3. Ajouter graphique d'évolution du solde sur le temps
