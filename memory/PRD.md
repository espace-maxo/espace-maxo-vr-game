# PRD - Caisse Pro / Espace Maxo

## Original problem statement
L'application POS ("Caisse Pro") et le module de Gestion de Stock (Espace Maxo) nécessitent une stricte séparation des recettes, un contrôle rigoureux du workflow financier, et une synchronisation intelligente entre la Caisse et le Stock.

## Core requirements
- Haute fiabilité financière, comptabilité OHADA exportable
- Résilience réseau (offline mode)
- Réservations de tables et commandes en ligne avec système de promotion dynamique
- Centralisation des notifications pour l'Admin
- Pilotage fin des statistiques et de l'historique

## Recent changes (Feb 2026)
- **🆕 Sidebar Desktop refonte "Rail + Panneau" — Layout A (Feb 2026)** :
  - `CaisseVerticalHub.jsx` entièrement réécrit sur le modèle "rail 64px + panneau 256px" (Piste A validée par l'utilisateur qui trouvait la version précédente trop touffue).
  - Rail à gauche : 6 icônes de familles seulement, indicateur latéral coloré sur la famille active, badge rouge agrégé si items en attente.
  - Panneau 256px : header catégorie (icône + label coloré + description), champ de recherche ⌘K, liste verticale ultra-aérée des items de la famille sélectionnée.
  - Auto-switch : quand `activeTab` change (via palette, breadcrumb, etc.), la famille contenant l'onglet est ouverte automatiquement.
  - Persistance localStorage : famille sélectionnée + état collapsed.
  - Mode collapsed : rail seul 64px, panneau caché. Padding du contenu : `md:pl-16` (collapsed) ou `md:pl-80` (déplié, 320px total).
  - Route de démo `/caisse-layouts` conservée pour comparer visuellement les 3 pistes proposées.
- **🆕 Design Flat Pro appliqué aussi sur Mobile (Feb 2026)** :
  - `MobileMenuHub.jsx` et `CaisseTopNav.jsx` alignés sur le style validé par l'utilisateur pour le Desktop (`CaisseVerticalHub.jsx`).
  - Suppression totale des dégradés `bg-gradient-to-br/-r`, grains et halos décoratifs.
  - Cartes flat pro : fond `slate-800/60` uni + `border-left 3px` (hub) ou `border-top 3px` (top nav) colorée selon le module. Icônes en petites pastilles à faible opacité (`${hex}22`). Texte blanc/slate uniforme.
  - Cohérence visuelle 100% Desktop ↔ Mobile.
- **🆕 Sidebar verticale Notion-style — Caisse Pro Desktop (Feb 2026)** :
  - L'ancien mega-menu horizontal est désactivé sur desktop (`md:hidden`) au profit d'une **sidebar verticale fixed left** (`/app/frontend/src/components/admin/AdminSidebar.jsx`)
  - 6 familles toujours visibles en colonne + accordion vertical inline (pas de dropdown qui couvre l'écran)
  - Famille active pré-dépliée automatiquement, item actif highlighted (barre accent gauche + gradient)
  - Badges live agrégés par famille + badges individuels par item
  - **Mode rétracté** (64px, icônes only + tooltips au hover) persistant via localStorage
  - Bouton de recherche Ctrl+K en haut de la sidebar
  - Le contenu principal a `md:pl-64` (déplié) ou `md:pl-16` (rétracté), transition fluide 300ms
  - Mobile inchangé : Sheet drawer (AdminMegaMenu) + bottom nav (AdminBottomNav) restent en place
- **🆕 Refonte navigation Admin (Feb 2026)** :
  - L'ancien `TabsList` à 30+ onglets aplatis (260 lignes de markup) est remplacé par un **AdminMegaMenu** pro :
    - **6 grandes familles** : Opérations · Stock & Appro · Finances & Rapports · Catalogue & Clients · Cuisine & Jeux · Administration
    - Mega-dropdown élégant au clic avec icônes colorées, halo, sous-modules en grille 4 colonnes
    - **Breadcrumb** "Famille › Module" sous le menu
    - **Badges live** agrégés au niveau de la famille (somme des sous-badges) + badges individuels par module
    - **Command palette** Ctrl+K / Cmd+K avec recherche fuzzy sur tous les modules
    - Filtrage dynamique selon le rôle (admin / manager / server) : items inappropriés cachés
    - Style dark obsidian + accents dorés + grain subtil + micro-animation fade-in
  - Composant : `/app/frontend/src/components/admin/AdminMegaMenu.jsx` (config-driven, ~360 lignes)
  - Gain : -241 lignes dans `CaissePage.jsx`, lisibilité immense, scalable pour ajouter de nouveaux modules.
- **🆕 Système d'Accès Invité — Caisse Pro (Feb 2026)** :
  - Workflow complet : Admin génère un code à 6 chiffres (à usage unique) avec rôle attribué (`manager`, `coach_jeux`, ou `both`=au choix). Invité saisit le code via bouton « Accès Invité » sur l'écran de login. Une demande `pending` est créée, l'Admin voit une **bannière rouge clignotante** en haut de la CaissePage avec boutons Approuver Resp Op / Approuver Coach / Refuser. À l'approbation, le code est **automatiquement désactivé** (USAGE UNIQUE) et l'invité reçoit une session valide jusqu'à 23:59 ou révocation.
  - **LockScreen DÉSACTIVÉ** pour les sessions invité (`is_guest=true`) → l'Admin n'a plus à déverrouiller la caisse pour le staff opérationnel.
  - Surveillance temps réel : si l'Admin révoque ou si la session expire, le frontend détecte et déconnecte automatiquement l'invité (toast d'info).
  - Backend `routers/guest_access.py` : 12 endpoints (CRUD codes, login-request, status polling, approve/reject/revoke, logout, pending-count).
  - Frontend : `GuestLoginModal.jsx`, `GuestRequestsBanner.jsx` (rouge clignotante, polling 4s), `GuestCodesManagerPanel.jsx` (onglet Admin « Codes Invité »).
  - Badge `INVITÉ` (rouge) visible dans le header de CaissePage et CoachJeuxPage.
  - Collections MongoDB : `guest_codes`, `guest_access_requests`.
  - **Tests** : 27/27 pytest backend ✅, e2e frontend validé (iter124).

- **🆕 Refonte profil Coach Jeux (Feb 2026)** :
  - Header pro/industriel violet avec logo Gamepad2 + dashboard KPI chunky (En attente / Validés / Refusés / CA Jeux).
  - Bouton **CLÔTURER** + modal de confirmation simple.
  - Backend `POST /api/jeux/close-day` agrège tous les bons du jour (snapshot avec total_bons, total_parties, total_revenue, status_breakdown, top_jeux, bons) dans collection `jeux_day_closures`. Marque les bons avec `coach_day_closed_at` → onglet "Mes bons" du Coach se vide.
  - Endpoints admin : `GET /api/jeux/day-closures[/{id}]`, `DELETE` avec audit log.
  - Nouveau composant `CoachDayClosuresList.jsx` intégré dans `RecoupementPanel` (onglet renommé "Clôtures Chef & Coach") — affiche sous la liste Chef.
  - CSS chunky `.coach-jeux-menu` similaire au menu Caisse Pro.
  - **Tests** : 20/20 pytest backend ✅ (iter123).
- **🆕 Catalogue de menus dynamique + Admin CRUD (Feb 2026)** :
  - Nouveau backend `routers/delivery_menu.py` : collection MongoDB `delivery_menu_items` (auto-seed 92 items au 1er appel).
  - Endpoints : `GET /api/delivery-menu` (public), `GET/POST/PATCH/DELETE /api/admin/delivery-menu/items[/{id}]` (JWT Bearer admin write-access).
  - **Plats locaux sur commande sans prix** : `price=null` → affichage public « Sur devis · contactez-nous » + bouton **Devis WhatsApp** (lien wa.me pré-rempli avec nom du plat).
  - **Page publique `/livraison`** désormais dynamique : `useEffect` charge `dynamicItems`, fusionne avec META catégories (icônes/couleurs en dur) pour produire `liveMenuData`. Fallback sur menu hardcoded si l'API échoue.
  - **Nouveau panel Admin** `/admin/dashboard` → onglet « Carte de menus » : composant `MenuManagerPanel.jsx` avec CRUD complet (modifier prix, ajouter plat, masquer/réafficher, supprimer), filtre par catégorie, toggle "Sur devis" via prix vide.
  - **Tests** : 25/25 pytest backend ✅ (iter122).
- **🆕 Workflow Cuisine — Clôture de journée Chef (Feb 2026)** :
  - Le Chef Cuisinier dispose désormais d'un bouton **CLÔTURER** dans le header de son dashboard.
  - Modal de confirmation simple → POST `/api/cuisine/close-day` agrège tous les bons cuisine du jour, calcule (total_orders, total_items, total_quantity, total_revenue, top_items), enregistre dans la collection `cuisine_day_closures`, et marque les `caisse_tables` avec `cuisine_day_closed_at`.
  - Effet côté Chef : onglets **Commandes** et **Historique** se vident automatiquement (filtre `cuisine_day_closed_at` exclu pour `actor_role=cuisinier`). L'Admin conserve la visibilité complète.
  - Menu Admin renommé **"Rapports Cuisine & Jeux"** (anciennement "Cuisine & Jeux").
  - Nouvel onglet **"Clôtures Chef"** dans RecoupementPanel (1ère position, defaultValue) avec :
    - Vue résumé agrégée (bons, lignes, plats préparés, CA cuisine)
    - Liste des clôtures avec top plats inline
    - Filtres date_from / date_to
    - Modal détail : KPIs, top 10 plats préparés, détail bon par bon avec items
    - Suppression (admin) avec audit_log
  - Endpoints : `POST /api/cuisine/close-day`, `GET /api/cuisine/day-closures`, `GET /api/cuisine/day-closures/{id}`, `DELETE /api/cuisine/day-closures/{id}`.
  - Composant frontend : `/app/frontend/src/pages/caisse/components/CuisineDayClosuresList.jsx`
  - **Tests** : 16/16 pytest passent (iter121).
- **Point de stock terrain (Resp Op)** : nouveau bouton 📋 dans la top bar de Caisse Pro (manager + admin). Modal avec 3 onglets : Nouveau relevé (catégories sélectionnables · saisie qty libre · notes justificatives), Mes/Tous les rapports, Détail. Backend `routers/field_stock.py` avec création, listing filtré par rôle, détail, suppression, et `POST /reconcile` (Admin) créant des mouvements d'ajustement pour rapprocher le stock système.
- **Suivi sélectif des Prévisions d'épuisement** : nouveau champ `is_tracked` sur stock_products. Endpoints `PATCH /api/stock/products/{id}/track` et `GET /api/stock/products/tracked-count`. Le forecast filtre `is_tracked=True`. Bouton Target dans Produits & Mouvements, empty state + CTA dans Prévisions.
- **Fix bug stock forecast** : mapping `quantity` / `stock_min` corrigé dans `GET /api/stock/forecast`
- **Refonte navigation Stock** (Feb 2026) :
  - Catalogue : 5 → 3 onglets (Produits & Catégories / Recettes & Portions / Liaisons Caisse↔Stock)
  - Stocks : 6 → 3 onglets (Stock & Mouvements / Inventaire & Appro / Prévisions épuisement)
  - Segmented control interne pour les sous-vues fusionnées
- **Épuration page Produits** : 5 → 3 KPIs (Catalogue, Valeur du stock, Alertes), filtres compactés avec bouton "Plus de filtres"

## Roadmap
- **P2** : Export PDF/Excel du "Compte courant"
- **P3** : Email "Mot de passe oublié" via Resend
- **P4** : Refactoring fichiers monolithiques (CaissePage, StockPage, BookingPage, DeliveryPage)

## Credentials
Voir `/app/memory/test_credentials.md`
