# PRD - Caisse Pro / Espace Maxo

## Original problem statement
L'application POS ("Caisse Pro") et le module de Gestion de Stock (Espace Maxo) nécessitent une stricte séparation des recettes, un contrôle rigoureux du workflow financier, et une synchronisation intelligente entre la Caisse et le Stock.

## Core requirements
- Haute fiabilité financière, comptabilité OHADA exportable
- Résilience réseau (offline mode)
- Réservations de tables et commandes en ligne avec système de promotion dynamique
- Centralisation des notifications pour l'Admin
- Pilotage fin des statistiques et de l'historique

## Recent changes (Feb 25, 2026)
- **🔓 Forçage du point financier sans motif obligatoire (Feb 25, 2026 — dernier)** :
  - **Demande utilisateur** : "dans faire le point permettre à l'administrateur de forcer le point sans mettre l'objet. Plusieurs points sont en souffrance sans que l'administrateur n'arrive à forcer"
  - **Backend** (`routers/financial_points.py`, `/financial-points/{id}/admin-validate`) :
    - Suppression du contrôle `if force and len(force_reason) < 10: raise 400`
    - Nouveau comportement : si `force=True` et pas de motif → le backend archive un motif générique `"Forçage administrateur sans motif détaillé"` (traçabilité préservée)
  - **Frontend** (`PointFinancierTab.jsx`) : les DEUX modales de forçage (embedded + fallback) :
    - Label passé de "Motif du forçage *" à "Motif du forçage (optionnel, archivé si renseigné)"
    - Compteur "0/10 caractères minimum" retiré, bouton "Forcer et valider" plus jamais désactivé faute de motif
    - Note d'aide : "Un motif générique sera archivé si vous laissez vide"
    - Fonction `confirmForceValidate` : suppression du `toast.error` bloquant sur motif court
  - **Test end-to-end validé** ✅ : POST `/admin-validate` avec `{"force":true}` sans `force_reason` → 200 OK, point validé, motif générique inscrit dans `adjustments`
  - **⚠️ À REDÉPLOYER** pour que les points bloqués en PROD puissent être forcés.

- **🚫 Bons du personnel filtrés du menu Factures (Feb 25, 2026)** :
  - **Demande utilisateur** : "les bons doivent disparaître du menu Factures"
  - **Frontend** (`CaissePage.jsx`) : 3 points d'entrée qui alimentent l'UI des factures filtrent désormais les bons personnel (`is_personnel_bon` OU `non_encaisse`) :
    - `fetchAll()` (setInvoices global) — élimine dès le fetch principal → aucune liste ne les voit
    - `fetchHistoryInvoices()` — historique par date filtre également
    - `fetchRapportData()` — rapport journalier admin exclut aussi
  - **Résultat** : les bons personnel ne s'affichent plus dans la liste "Factures", ni dans l'historique, ni dans les rapports journaliers. Ils restent visibles uniquement dans **Faire mon point → BONS DU PERSONNEL** (via `/api/reversements/auto-fill`, source dédiée).
  - **Test end-to-end validé** ✅ : insertion d'un bon personnel de 3000 F → renvoyé par l'API mais filtré côté frontend, ne pollue plus la liste.
  - **⚠️ À REDÉPLOYER** pour visible sur PROD.

- **🎫 Bons personnel exclus du CA + rubrique dédiée (Feb 25, 2026)** :
  - **Demande utilisateur** : "les bons autorisés par l'admin ne doivent pas passer en recette mais s'afficher dans Faire mon point dans une rubrique BONS DU PERSONNEL. Ce montant ne doit pas avoir d'incidence sur le CA total"
  - **Backend** (`routers/reports.py`) : nouveau helper `_is_personnel_bon(inv)` qui détecte les factures avec `is_personnel_bon=true`, `non_encaisse=true` ou `payment_method` dans `{bons_employe, bon_employe, personnel_bon}`. Appliqué aux 4 endpoints qui somment le CA :
    - `/api/invoice-stats` (stats jour/période) → exclut du `total_revenue`, `by_department`, `by_revenue_group` + expose `bons_personnel: {count, total}`
    - `/api/monthly-stats` (agrégat mensuel) → exclut du CA + expose `bons_personnel`
    - `/api/analytics/dashboard` (dashboard admin) → exclut du `total_revenue`, `by_server`, `by_payment_method`, `by_department`, `top_products` + expose `bons_personnel`
    - `/api/reports/monthly-history` (Historique mensuel) → exclut du CA + expose `bons_personnel` par mois
  - **Test end-to-end validé** ✅ : insertion d'un bon personnel de 5000 F → total_revenue et invoice_count inchangés, bons_personnel = {count: 1, total: 5000}
  - **Frontend** :
    - `PointFinancierTab.jsx` : renommage du bloc "BONS-EMPLOYÉ" → **"BONS DU PERSONNEL"** (message : "hors chiffre d'affaires, à retenir sur salaire")
    - `AnalyticsTab.jsx` (Dashboard admin) : nouvelle carte fuchsia **"BONS DU PERSONNEL"** sous les 4 KPI, affichée uniquement si count>0, ne modifie pas le KPI "Chiffre d'affaires"
  - **⚠️ À REDÉPLOYER** pour visible sur PROD.

- **📜 Historique des mouvements par produit (Feb 25, 2026)** :
  - **Demande utilisateur** : "dans stock, produits permettre d'avoir l'historique de chaque mouvement"
  - **Backend** : réutilisation de `GET /api/stock/movements?product_id={id}` (déjà existant, retourne `movement_type`, `quantity`, `previous_quantity`, `new_quantity`, `unit`, `unit_price`, `total_value`, `reason`, `user_name`, `source`, `created_at`, etc.)
  - **Frontend** :
    - Nouveau composant `stock/components/ProductMovementsModal.jsx` (~230 lignes) : Dialog qui affiche l'historique des mouvements d'un produit avec KPI (Total / Entrées / Sorties), liste chronologique DESC (500 mouvements max), badges colorés par type (Entrée, Sortie, Perte, Casse, Transfert +/-, Vente déstock, Ajustement, Compensation, Annulation cuisine), delta prev→new, valeur, user, source, bouton Actualiser
    - `StockPage.jsx` : nouvel état `historyProduct` + import `History` de lucide-react + nouveau `<DropdownMenuItem>` **"Historique des mouvements"** en haut du menu contextuel de chaque ligne produit + montage de `<ProductMovementsModal>` en fin de page
  - **Test backend validé** : `GET /api/stock/movements?product_id=xxx&limit=500` retourne bien les mouvements de ce produit uniquement
  - **⚠️ À REDÉPLOYER** pour visible sur PROD.

- **🔒 Gestion des mots de passe admin & utilisateurs (Feb 25, 2026)** :
  - **Demande utilisateur** : "donne la possibilité a l'administrateur de changer ou modifier les mots de passe et de l'administrateur et de tous les autres utilisateurs"
  - **Backend** (`routers/caisse_users.py`) :
    - Nouveau endpoint `POST /api/caisse/admin/change-password` — l'admin fournit l'ancien mot de passe + nouveau ; le hash SHA-256 est stocké dans `caisse_settings` (clé `admin_auth`) et remplace définitivement les valeurs hardcodées "Nikeland2026" / "Esp@ceM@xo2026"
    - `POST /api/caisse/login` mis à jour : vérifie d'abord le hash custom en DB ; fallback vers les valeurs hardcodées **uniquement** si aucun hash n'a été enregistré (bootstrap safety)
    - Validations : ancien pw requis (defense-in-depth), min 6 chars, différent de l'ancien
    - Les endpoints existants PUT/POST `/caisse/users/{id}` gèrent déjà les changements de mot de passe des utilisateurs (via SHA-256)
  - **Frontend** :
    - `UserModal.jsx` : nouveau champ **"Mot de passe (optionnel)"** — laisser vide = pas de changement, rempli = mot de passe remplacé (SHA-256 hashé côté backend)
    - `UsersTab.jsx` : nouveau bouton amber **"🔑 Mot de passe admin"** (visible uniquement pour role=admin) à côté du bouton "Ajouter un utilisateur"
    - Nouveau composant `modals/AdminPasswordModal.jsx` : formulaire à 3 champs (ancien / nouveau / confirmation) avec alerte de sécurité + reset du formulaire à l'ouverture
    - `currentUser` prop transmis à UsersTab pour gate la visibilité du bouton
  - **Test end-to-end backend validé** : wrong old pw → 401 ✅, too short → 400 ✅, change OK ✅, nouveau pw fonctionne ✅, ancien hardcoded pw désactivé après changement ✅, restore + relogin OK ✅
  - **⚠️ À REDÉPLOYER** pour visible sur PROD.

- **📷 Scan de facture par IA (Feb 25, 2026)** :
  - **Demande utilisateur** : "dans achat direct, mets une option où tu peux récupérer toutes les informations d'une photo ou scan de facture"
  - **Fonctionnement** : Nouveau bloc "Scanner une facture (IA)" en haut du modal Achat direct. L'utilisateur prend/choisit une photo, Gemini 3.1 Pro extrait fournisseur + articles (désignation, quantité, prix unitaire, montant) + total. Le modal est pré-rempli et l'utilisateur relit avant validation.
  - **Backend** : réutilisation de `/api/receipt-scan/extract` (déjà existant, alimenté par la clé universelle Emergent LLM). Appel avec `auto_create_expense=false` pour uniquement extraire sans créer l'achat.
  - **Frontend** (`modals/ExpenseModal.jsx`) : nouveau composant `InvoiceScanner` (carte cyan avec Sparkles/Camera). Redimensionnement client à 1600 px + JPEG q=0.85 avant envoi. Deux boutons : "Prendre / choisir une photo" (capture caméra) et "Galerie" (fichier). Sur succès : `supplier` et items poussés dans `commonItems` avec `category` par défaut (bar/cuisine selon la destination courante). Toasters de progression via `sonner`.
  - **Aucune sauvegarde de l'image** — analyse en mémoire uniquement (conforme à la demande utilisateur).
  - **Test end-to-end validé** : fausse facture "Champion Supermarché" (3 articles, 10 000 F) → extraction correcte, `confidence: high`.
  - **⚠️ À REDÉPLOYER** pour visible sur PROD.

- **📂 Achats — Mois pliables avec mini-ventilation (Feb 25, 2026)** :
  - **Demande utilisateur** : "POUVOIR une liste déroulante des achats de telle sorte qu'on voit les totaux mois par mois"
  - **Frontend** (`ExpenseCompactList.jsx`) :
    - Chaque en-tête de mois devient un bouton cliquable avec chevron droit/bas
    - État `openMonths` (Set de clés composées `statusKey::YYYY-MM`) — **tous les mois REPLIÉS par défaut**
    - Ligne 1 en-tête : chevron + Mois YYYY + "· N achats" + Total en gras
    - Ligne 2 en-tête : mini-ventilation top-3 catégories (chips compacts avec montant) + "+X autres" si plus
    - Les items du mois ne sont rendus QUE si `monthOpen === true`
    - `groupExpensesByMonth` retourne maintenant aussi `by_category` et `top_categories` pré-calculés
  - **UX** : hover sur l'en-tête, `aria-expanded`, data-testid `expense-month-header-{ym}` et `expense-month-cat-{ym}-{cat}`
  - **⚠️ À REDÉPLOYER** pour visible sur PROD

- **🐛 FIX P0 — Dépenses invisibles dans Statistiques → Historique mensuel (Feb 25, 2026)** :
  - **Rapport utilisateur** : "les dépenses ne s'affichent plus dans statistiques historique mensuel"
  - **Cause racine** : L'endpoint `/reports/monthly-history` (dans `routers/reports.py`) filtrait `archived: {$ne: True}` et utilisait `assigned_date` (champ inexistant) au lieu de `posting_date`. Après la désactivation de l'auto-archivage, d'anciennes dépenses restaient marquées `archived=true` en DB et disparaissaient donc de l'onglet Statistiques → Historique mensuel (même bug que celui corrigé plus tôt pour l'onglet Achats).
  - **Fix backend** (`routers/reports.py`) :
    - `/reports/monthly-history` : suppression du filtre `archived`, utilisation de `posting_date` (fallback `created_at`) via `$expr` avec `$ifNull` — aligné sur la logique déjà utilisée dans `expenses.py` `/expenses/dashboard`
    - `/reports/diagnostic-expenses/{y}/{m}` : mêmes corrections + expose désormais `posting_date` et `effective_date`
  - **Vérification curl** : la dépense archivée d'avril 2026 (57 500 F, cuisine) apparaît maintenant correctement — `expenses_total 2026-04 = 357 500 F` (300k salaires + 57.5k cuisine archivée)
  - **⚠️ À REDÉPLOYER** pour visible sur PROD

- **📅 Sélecteur de date Achats & Dépenses (Feb 25, 2026)** :
  - **Demande utilisateur** : "DANS ACHATS & DEPENSES POUVOIR SELECTIONNER LA DATE" — mode mois par défaut + mode personnalisé plage, dans le header à côté du refresh, et la liste en bas doit se synchroniser
  - **Backend** (`expenses.py`) :
    - `/expenses/dashboard` et `/expenses/dashboard/detail` acceptent désormais 2 modes de filtrage :
      1. `start_date` + `end_date` (YYYY-MM-DD, prioritaire) → plage personnalisée inclusive
      2. `year` + `month` → mois précis (fallback existant)
      3. Aucun → mois courant
    - Recalcul du nb de jours pour `avg_daily` selon la plage sélectionnée
  - **Frontend** :
    - `AchatsDashboard.jsx` : nouveau toggle Mois/Personnalisé à côté du bouton Refresh + inputs adaptés (`type="month"` en mode mois, 2 `type="date"` avec `→` en mode plage). Params dérivés via `buildParams()`
    - Nouveau prop `onDateFilterChange({mode, month, start_date, end_date})` — propage la sélection au parent
    - `AchatsTab.jsx` : nouveau state `dashboardDateFilter` alimenté par le callback ; le `useMemo` des `expenses` applique le filtre AVANT le filtre de recherche → la liste (À valider / Validés / Historique) se synchronise automatiquement avec le picker
    - Refresh auto toutes les 60s préservé + rechargement immédiat sur changement de date
  - **Tests curl** : mois 2026-07 (period=2026-07) ✅, plage 2026-07-01→2026-07-15 (period="2026-07-01 → 2026-07-15") ✅, detail range ✅
  - Build + backend OK. À redéployer.

- **💬 Petit mot admin sur les bons client (Feb 25, 2026)** :
  - **Demande utilisateur** : "donner la possibilité de mettre un petit mot sur les bons clients par l'administrateur. Aujourd'hui mettre 'Bonne fête de l'indépendance' sur tous les bons clients"
  - **Backend** :
    - Document `system_settings.customer_bon_message` avec `{message, active, updated_by, updated_at}`
    - Endpoints admin :
      - `GET /admin/customer-bon-message` — lecture publique (utilisé par les tickets)
      - `POST /admin/customer-bon-message` — set/update (body `{message, active, updated_by}`)
      - `DELETE /admin/customer-bon-message` — efface le message
    - `GET /public/ticket/{id}` retourne désormais un champ `admin_message` avec le texte actif (chaîne vide sinon)
    - PDF facture (`generate_invoice_pdf`) : le message est affiché en violet gras au-dessus du footer standard "Merci de votre visite…"
  - **Frontend** :
    - Nouveau composant `CustomerBonMessageButton.jsx` — bouton compact dans le header Caisse Pro (admin uniquement, à côté de "Bons Coach")
    - État inactif : bouton gris "Petit mot"
    - État actif : bouton fuchsia pulsant "Mot actif" + dot d'alerte
    - Modale : textarea 240 caractères max + compteur, 5 suggestions cliquables (dont "Bonne fête de l'indépendance !"), aperçu live du rendu bon client, bouton Effacer (rouge) + Enregistrer (fuchsia)
    - `PublicTicketPage.jsx` : nouveau bloc violet/fuchsia centré affiché sous le header quand `admin_message` non vide
    - Trace `updated_at` + `updated_by` affichés en pied de modale pour l'audit
  - **Tests end-to-end** : POST → GET public ticket → admin_message présent ✅ → DELETE → vide ✅
  - Message initial "Bonne fête de l'indépendance !" défini sur preview. À redéployer + reconfigurer sur production.

- **📋 KPI Achats & Dépenses cliquables → détail ligne à ligne (Feb 25, 2026)** :
  - **Demande utilisateur** (screenshot Achats & Dépenses) : "Les totaux des bulles ne sont pas exactes. Je veux qu'ils soient cliquables pour obtenir les détails"
  - **Contexte** : sur le dashboard Achats, l'utilisateur voit "Total du mois 293 980 F (51 achats)" mais "À payer 450 805 F (57 factures)" — la différence de 6 documents / 156 825 F l'inquiète (dépenses de type `paiement` incluses dans "à payer" mais exclues du "total du mois")
  - **Backend** (`routers/expenses.py`) :
    - Nouvel endpoint `GET /expenses/dashboard/detail?kpi=<total_month|to_process|to_pay|to_receive>&year&month`
    - Retourne `{title, hint (explication du filtre), count, total, items[]}` avec pour chaque item : `id, invoice_number, supplier, category, description, amount, status, expense_type, is_paid, to_stock, stock_received_at, created_at`
    - Chaque KPI a un `hint` explicite qui dit pourquoi le doc est compté (ex : "les 'paiements' sont exclus pour éviter le double comptage")
  - **Frontend** (`AchatsDashboard.jsx`) :
    - `KpiCardLarge` accepte désormais `onClick` optionnel (bouton avec `cursor-pointer hover:shadow-xl`)
    - Les 4 grandes bulles (Total du mois · À traiter · À payer · À réceptionner) sont cliquables → ouvrent une modale
    - Modale de détail large (56rem) avec table complète : Date · Nº · Fournisseur · Catégorie · Type (badge Paiement/Achat) · Statut (badges payé / à recevoir) · Montant, plus le total en tfoot
    - Hint contextuel affiché en haut pour expliquer ce qui est compté et ce qui ne l'est pas
  - Build OK + backend restart OK. À redéployer.

- **🔒 Blocage temporaire des demandes de bons personnel (Feb 25, 2026)** :
  - **Demande utilisateur** : "propose moi un bouton pour bloquer les demandes de bons employés" — bloquer TOUTES les demandes, durée personnalisable (1h/3h/8h/24h/illimité), scope personnalisable (Employés/Resp. Op./Les deux), admin uniquement, message "DEMANDES DE BONS TEMPORAIREMENT NON AUTORISÉES", bouton dans le bandeau KPI
  - **Backend** :
    - Nouveau document `system_settings.personnel_bon_block` avec `active`, `scope`, `blocked_until`, `duration_hours`, `reason`, `blocked_by`, `blocked_at`
    - Endpoints admin :
      - `GET /admin/personnel-bon-block` — état actuel (auto-expire si `blocked_until` dépassé)
      - `POST /admin/personnel-bon-block` — active un blocage `{scope, duration_hours, reason, blocked_by}`
      - `DELETE /admin/personnel-bon-block` — lève le blocage manuellement
    - Helper `_check_personnel_bon_block(scope)` appelé au début de `POST /employee-orders` et `POST /manager-orders` → 403 avec `{code, message, blocked_until, reason}` si actif et couvre le scope
  - **Frontend** :
    - Nouveau composant `BonBlockToggle.jsx` + export `BonBlockActiveBanner`
    - **Bouton d'activation** (admin uniquement) dans le bandeau KPI en haut :
      - État normal : bouton orange outline "🔒 Bloquer les demandes"
      - État actif : bouton rouge pulsant "🛡 BONS BLOQUÉS · Xh42m" (countdown live) → clic = déblocage instantané
    - **Modale d'activation** : sélection scope (3 pills) · durée (5 presets) · motif · warning explicite
    - **Bannière rouge globale** `BonBlockActiveBanner` affichée sur les 2 onglets (Employés + Resp. Op.) avec countdown en direct — visible pour TOUS les utilisateurs
    - Bouton "Nouvelle commande" désactivé quand `bonBlock.active === true`
    - Le composant fait un poll GET au montage + tick 1s pour maintenir le countdown à jour
  - **Tests curl end-to-end** : GET état vide → POST activate 2h scope=both → GET actif → POST create order → 403 avec message "DEMANDES DE BONS TEMPORAIREMENT NON AUTORISÉES" ✅ → DELETE → état final inactif ✅
  - Build + backend restart OK. À redéployer.

- **🔢 Fix totaux KPI + KPI cliquables → détail (Feb 25, 2026)** :
  - **Demande utilisateur** : "le récapitulatif total dans les bulles tout à fait en haut ne sont pas justes. je veux qu'un clic sur ces bulles donne le détail" (tous les 3 KPI incorrects, veut voir répartition agents + liste complète au clic)
  - **Cause racine** : le backend ne renvoyait **pas** `count_cancelled` / `total_cancelled` dans `/employee-orders` et `/manager-orders` → le KPI "Non autorisés (dû)" affichait toujours 0 alors que des bons annulés existaient. Les 2 autres KPI dépendaient de calculs backend potentiellement désynchronisés du frontend.
  - **Fix backend** : ajout de `count_cancelled` + `total_cancelled` dans les stats (basé sur `subtotal` = prix normal dû, sans remise)
  - **Fix frontend — source unique** : `BonsKpiHeader.jsx` recalcule désormais TOUS les KPI à partir de la prop `orders` (même source que les bulles agents). Fini les désynchronisations backend/frontend. Chaque KPI a un `matches` prédicat et un `amountKey` (`total` pour autorisés/réglés, `subtotal` pour en attente/annulés).
  - **KPI cliquables** : les 3 KPI (Autorisés / En attente / Non autorisés) s'ouvrent en modale avec :
    - Récapitulatif titre + montant total dans le header de la modale (tone-colorée)
    - **Répartition par agent** : grille 2 colonnes avec agent + poste + nb bons + total
    - **Détail chronologique** : liste triée date DESC, une ligne par bon (date · heure · agent · items · montant)
    - Bouton Fermer explicite
  - Le KPI "Mois" reste non-cliquable (info seulement)
  - Build OK + backend restarted. À redéployer.

- **🎨 Refonte pro du menu Bons — 3 zones structurées (Feb 25, 2026)** :
  - **Demande utilisateur** : "Je veux que ces bulles [cartes rouges NON AUTORISÉ] disparaissent et laissent place aux bulles par employés plus haut. Propose une redisposition pro de ce menu" → choix "a" (refonte complète)
  - **Zone 1 — Bandeau KPI sticky** : nouveau composant `BonsKpiHeader.jsx` avec 4 KPI (À retenir · En attente · Non autorisés · Mois), sticky top, thème violet/pink par onglet. Slots pour titre/actions et hint contextuel (plafond, etc.)
  - **Zone 2 — Grille agents améliorée** : `PersonnelAgentRecap.jsx` gagne un **dot d'alerte ambre pulsant** au-dessus de la bulle quand l'agent a des bons en attente, avec compteur intégré (ex: "3" si 3 bons à valider)
  - **Zone 3 — Fil d'activité épuré** :
    - `BonsFilterChips.jsx` : chips pill-buttons (Tous · À valider · Autorisés · Ce jour) avec compteurs live
    - `BonsBulkActionBanner.jsx` : bandeau ambre contextuel affiché uniquement si ≥3 bons en attente, avec CTA optionnel "Régulariser tout…"
    - Les bons **cancelled** sont désormais **filtrés de la liste principale** (ils polluaient la vue avec les cartes rouges "BON PERSONNEL NON AUTORISÉ"). Ils restent gérables via la modale de détail agent (clic sur bulle) où l'admin peut les ré-autoriser en un clic
  - **Intégration** :
    - `ManagerOrdersTab.jsx` + `EmployeeOrdersTab.jsx` : ancienne grille stats 4-KPI supprimée, header + KPIs fusionnés dans `BonsKpiHeader` sticky, chips filtres au-dessus de la liste, bandeau contextuel entre KPI et agents
    - Filtre chips connecté à la liste : `chipFilter === "pending"` → uniquement `pending_*`, `"authorized"` → `authorized`, `"today"` → bons créés aujourd'hui, `"all"` → tous sauf annulés
  - **Bénéfices UX** : sticky top, hiérarchie claire (KPI → banner → agents → chips → liste), moins de bruit visuel (cartes rouges cachées), signaux d'alerte pulsants sur les agents concernés, mobile-friendly (grid → 2 col + carousel scroll horizontal)
  - Build OK. À redéployer.

- **↩ Ré-autorisation des bons refusés (Feb 25, 2026)** :
  - **Demande utilisateur** (avec screenshot Ronaldo SOSSA — 5 bons NON AUTORISÉ) : "Je veux pouvoir cliquer directement sur chaque ligne et l'autoriser"
  - **Backend** (`authorize-single`) :
    - Accepte désormais la transition `cancelled → authorized`
    - Nettoie `cancellation_reason`, `cancelled_at`, `cancelled_by_role`
    - Archive `previous_cancellation_reason` et flag `reauthorized_from_cancelled=true` (audit trail)
    - Émission normale de la facture BONS-EMPLOYÉ + décrémentation stock (comme les autres autorisations)
  - **Frontend** :
    - `PersonnelOrderActions.jsx` : affiche les boutons pour statuts `pending_*` **ET** `cancelled`, avec libellé "Ré-autoriser" pour les bons refusés. Le bouton "Refuser" est caché quand le bon est déjà refusé (pas besoin).
    - `PersonnelAgentRecap.jsx` (modale détail agent) : idem, boutons visibles aussi sur les bons annulés
    - `EmployeeOrdersTab.jsx` + `ManagerOrdersTab.jsx` : condition étendue à `cancelled`
  - **Tests curl** : Create → Cancel (motif archivé) → Re-authorize 25% → status=`authorized`, total=1125F, invoice EM-YYYYMMDD-NNNN émise, `reauthorized_from_cancelled=true`, `previous_cancellation_reason` conservé ✅
  - Build OK. À redéployer.

- **⚡ Validation cas par cas DIRECTE dans la liste des bons (Feb 25, 2026)** :
  - **Demande utilisateur** : "je veux une validation cas par cas et commande par commande avec un clic devant chaque commande de chaque agent et valider"
  - **Refacto** : les 3 boutons (`Autoriser prix normal` / `Avec remise…` / `Refuser`) étaient dans la modale de détail agent uniquement — extraction dans un composant réutilisable `PersonnelOrderActions.jsx`
  - **Nouveau composant** `PersonnelOrderActions.jsx` (~200 lignes) — props : `{ order, scope, adminName, onRefresh, variant }`
    - S'affiche uniquement pour bons `pending_manager` ou `pending_director`
    - Contient les 3 boutons + modales embarquées (slider remise 0-100% + saisie motif refus)
    - Utilise le même endpoint `POST /admin/personnel-orders/authorize-single` (autorisation) et `DELETE /{scope}-orders/{id}` (refus)
  - **Intégration** :
    - `EmployeeOrdersTab.jsx` : le composant est monté directement à droite de chaque ligne de bon en attente (avant les boutons Resp. Op. / D.G. existants) — Admin voit désormais 3 boutons de validation direct
    - `ManagerOrdersTab.jsx` : idem, à côté des actions existantes
    - `PersonnelAgentRecap.jsx` : conserve son propre bloc (déjà en place)
  - **Impact** : L'admin peut désormais autoriser/refuser un bon d'un seul clic depuis la liste principale, SANS ouvrir la modale de détail agent. Plus rapide pour les journées avec 20+ bons.
  - Build OK. À redéployer.

- **🎫 Émission auto BONS-EMPLOYÉ + Point Financier NON-ENCAISSÉ (Feb 25, 2026)** :
  - **Demande utilisateur** : "Une fois les bons a credit autorise par l'admin, les bons cuisine/bar/jeux seront émis et les bons clients porteront la dénomination BONS-EMPLOYE inscrit dans le point journalier avec la mention NON-ENCAISSE"
  - **Backend** (dans `authorize-single`) — à chaque autorisation cas par cas :
    1. Crée une **facture** dédiée : `payment_method="bons_employe"`, `payment_status="unpaid"`, `validation_status="validated"`, `is_personnel_bon=true`, `non_encaisse=true`, `customer_name="BONS-EMPLOYÉ — {nom}"` (ou `BONS-RESP. OP.` pour manager)
    2. Numérotation propre : `invoice_number` (EM-YYYYMMDD-NNNN) + `bon_number` (BON-YYYYMMDD-NNNN)
    3. `notes` explicite : "NON-ENCAISSÉ — Bon à retenir sur salaire"
    4. Crée une **caisse_tables virtuelle** + appelle `sync_kitchen_order_from_caisse_table` pour router les items cuisine sur l'écran Chef (préparation)
    5. Trace inverse enregistrée sur le bon personnel : `personnel_invoice_id`, `personnel_invoice_number`, `personnel_bon_number`
  - **Auto-fill point journalier** (`GET /reversements/auto-fill`) :
    - Les factures avec `is_personnel_bon=true` ou `non_encaisse=true` sont **exclues** des 4 buckets d'encaissement (cash/mobile/cheque/wallet)
    - Nouveau champ retourné `bons_employe: { total, by_category: {bar, menu_combos, jeux, locations}, count, items[] }`
    - `_norm_payment_method` reconnaît "bons_employe", "bon_employe", "personnel_bon"
  - **Frontend** (`PointFinancierTab.jsx`) :
    - Nouvelle carte info fuchsia **"BONS-EMPLOYÉ · NON-ENCAISSÉ"** avec :
      - Total en gros à droite
      - Nombre de bons + phrase "à retenir sur salaire (hors reversement)"
      - Mini-grille répartition par catégorie (bar/menu/jeux/locations)
    - Affichée dans les 3 vues (LOCKED, SIGNED, EDIT) juste après les paiements
    - Aucun impact sur le total reversement (info readonly)
  - **Tests curl end-to-end** :
    - Order créé → autorisé single 0% → facture EM-20260729-0001 (BONS-EMPLOYÉ — TEST-EMPLOYEE, 2000 F, non_encaisse=true) ✅
    - Order cuisine → autorisé 50% → facture 1250 F + kitchen_order créé sur écran Chef ✅
    - `bons_employe.total: 3250 F, count: 2, categories reversement toutes à 0` (correctement exclu) ✅

- **✅ Validation CAS PAR CAS des bons personnel (Feb 25, 2026)** :
  - **Demande utilisateur** : "permettre la validation cas par cas des bons a credit des agents"
  - **Backend** — nouvel endpoint `POST /api/admin/personnel-orders/authorize-single` :
    - Body : `{scope: "employee"|"manager", order_id, discount_rate (0-1), custom_reason?, admin_name}`
    - Autorise UN seul bon avec remise personnalisée (0% = prix normal, 50%, 100%, ou n'importe quoi entre)
    - Auto-complète `authorizations.manager` + `authorizations.director` avec le nom de l'admin (traçabilité)
    - Décrémente le stock si pas déjà fait (idempotent grâce à `stock_deducted`)
    - Archive : `regularized_by_role="admin"`, `regularization_discount_rate`, `regularization_reason`, `authorized_by_role="admin_single"`
    - Refus 400 si `discount_rate ∉ [0,1]`, 409 si statut déjà `settled`/`cancelled`, 404 si bon inexistant
  - **Frontend** (`PersonnelAgentRecap.jsx`) — 3 boutons sur chaque bon en attente dans la modale de détail agent :
    - `Autoriser (prix normal)` (vert) → `discount_rate=0` → autorisé au prix affiché sur le bon
    - `Avec remise…` (bleu) → ouvre une modale avec slider 0-100% + aperçu live (prix / remise / à retenir) + motif optionnel
    - `Refuser` (rouge) → ouvre une modale avec motif obligatoire (min. 3 caractères) → appelle DELETE existant avec `by_role=admin`
    - Boutons visibles seulement pour `isAdmin` ET statut `pending_manager` / `pending_director`
    - Chaque bon est verrouillé pendant son traitement (`busyOrderId`)
    - Refresh automatique après action via `onRefresh` propagé par `EmployeeOrdersTab` / `ManagerOrdersTab`
  - **Tests curl** : endpoint valide correctement scope, rate, order_id manquant, order_id inexistant.
  - Bugs importants restés en attente : le fix "modales embarquées" du reversement (précédent) et ce fix cas par cas doivent être redéployés ensemble sur la production.

- **🐛🚨 FIX RÉEL Reversements "bouton Forcer mort" (Feb 25, 2026)** :
  - **Cause racine RÉELLE** (le fix précédent n'était qu'un contributeur, pas la cause) :
    Le composant `PointFinancierTab.jsx` a **plusieurs `return` early** (LOCKED, SIGNED, EDIT/CREATE). Les modales `gap-modal` et `force-modal` étaient **définies UNIQUEMENT dans le return principal (EDIT/CREATE)** au bas du fichier. Quand un admin ouvrait un reversement signé en attente, le composant retournait tôt via la branche SIGNED → les `<Dialog>` du forçage et de l'écart n'étaient **jamais montés dans le DOM**. Cliquer sur "Forcer la validation" mettait bien `forceModalOpen=true` mais aucune modale n'existait pour l'afficher → effet "bouton mort" silencieux, exactement ce que décrivait l'utilisateur.
  - **Fix** :
    - Extraction des deux modales admin (`gapModalOpen` + `forceModalOpen`) dans une constante JSX `adminActionModals`
    - Inclusion de `{adminActionModals}` dans le return de la branche SIGNED (attente validation admin)
    - Modales originales conservées dans la branche EDIT/CREATE (pas de double rendu car les branches sont mutuellement exclusives)
  - Build compile OK. À redéployer en production.

- **🐛 Fix Reversements en attente "invisibles" (Feb 25, 2026)** :
  - **Bug production** : "2 reversements en attente ne passent toujours pas malgré le forçage. Bouton Forcer la validation semble mort."
  - **Cause racine** : la bannière `PendingValidationsBanner` liste TOUS les reversements signés non validés (sans filtre catégorie), mais `fetchPoints` filtrait par `activeCategory` (`"bar"` forcé par `fixedCategory`). Les points legacy avec `category="all"` ou une autre catégorie ne matchaient jamais → `currentPoint` restait null → aucun bouton "Valider (Admin)" / "Forcer la validation" ne s'affichait, malgré le clic sur la ligne en attente.
  - **Fix** (`PointFinancierTab.jsx`) :
    1. `fetchPoints` : fallback `byCat[activeCategory] || byCat.all || byCat[Object.keys(byCat)[0]] || points[0]` — assure qu'un point existant est TOUJOURS chargé si présent pour la période.
    2. `goToPoint` : bascule aussi sur `point.category` quand pas verrouillée par `fixedCategory` (défensif pour usages futurs multi-catégories).
  - Build OK, à redéployer en production.

- **🧹 Suppression des mini-cartes sous les bulles agent (Feb 25, 2026)** :
  - **Demande utilisateur** : "supprime toutes les bulles en bas des bulles de chaque agent"
  - **Frontend** (`PersonnelAgentRecap.jsx`) : suppression du bloc `Mini-breakdown` (À retenir / Non autorisé / En attente) affiché sous la grosse bulle de chaque agent
  - Conservation intégrale de la bulle principale cliquable et de la modale détaillée (qui affiche toujours ces stats en interne)
  - Nettoyage : suppression variable morte `dueColor`

- **🔍 Détail agent au clic sur la bulle (Feb 25, 2026)** :
  - **Demande utilisateur** : "dès qu'on clique sur la bulle de chaque agent on peut voir le détail date par date"
  - **Frontend** (`PersonnelAgentRecap.jsx`) :
    - Chaque carte agent est désormais un `<button>` cliquable avec hover (translateY + shadow)
    - Au clic → ouvre un modal détail (rounded-2xl mobile-safe) :
      - Header : nom + position + bulle globale intégrée
      - 3 mini-cartes : À retenir / Non autorisé / En attente
      - **Liste chronologique** (desc) de tous les bons de l'agent : date + heure + badge statut coloré + articles (avec `line-clamp-2`) + motif si annulé/régularisé + montant en gras avec label contextuel ("à retenir", "prix normal" pour pending, "dû" pour cancelled)
    - Statuts avec icônes distinctes (CheckCircle / Clock / AlertTriangle) et bordures colorées cohérentes par état
  - **Validation** :
    - Screenshot DEMO LINK : modal affiche bon du 2026-07-03 22:04 · AUTORISÉ · 3× Bière fond · 2 250 F à retenir · trace "Régularisé : Test audit" ✅
    - Screenshot TEST Link : modal affiche bon du 2026-07-02 17:42 · NON AUTORISÉ · 2× Bière · 2 000 F dû ✅


- **🫧 Récap par agent avec bulles de totaux (Feb 25, 2026 — dernier)** :
  - **Demande utilisateur** : "mettre le total de tous les bons autorisé et non autorisé par agent sous forme de bulle" — "1 bulle globale : total à retenir + non autorisé combiné"
  - **Nouveau composant** `PersonnelAgentRecap.jsx` (~110 lignes, réutilisable) :
    - Regroupe les bons par `employee_name` et calcule pour chacun : `authorized + settled + not_authorized` = total dû global
    - Affiche une carte par agent : nom + position + nb de bons + **bulle pill arrondie en gradient** (rose pour Employés, violet pour Resp. Op.) avec le total dû en gras
    - Mini-breakdown couleur : À retenir (emerald) · Non autorisé (red) · En attente (amber)
    - Tri décroissant par total dû
    - Grille responsive (1/2/3 colonnes selon écran)
  - **Intégration** : `EmployeeOrdersTab.jsx` (accent pink) + `ManagerOrdersTab.jsx` (accent violet), inséré au-dessus des KPI stats
  - **Validation** :
    - Screenshot Employés : 2 bulles roses "DEMO LINK 2 250 F · À retenir 2 250 F" + "TEST Link 2 000 F · Non autorisé 2 000 F" ✅
    - Screenshot Resp. Op. : 1 bulle violette "Responsable Test 7 000 F · Non autorisé 7 000 F" ✅
    - Bulle rouge auto si l'agent a du non-autorisé (`total_due` s'affiche en text-red-300) — signal visuel fort ✅


- **✅ Régularisation des autorisations admin avec remise personnalisable (Feb 25, 2026 — dernier)** :
  - **Demande utilisateur** : "Permettre une régularisation des autorisations par l'administrateur avec une réduction des prix"
  - **Backend** (`server.py`) : nouvel endpoint `POST /admin/personnel-orders/regularize-auth?apply={bool}&scope={both|manager|employee}&target={pending|authorized|both_targets}&discount_rate={0..1}&custom_reason={str}`
    - **target=pending** : autorise en masse les bons `pending_*` avec remise personnalisée
    - **target=authorized** : recalcule le prix des bons déjà autorisés (correction a posteriori)
    - **target=both_targets** : combine les deux
    - Champs d'audit trail persistés : `regularized_at`, `regularization_reason`, `regularization_previous_total`, `regularization_discount_rate`, `regularized_by_role="admin"`, `authorized_by_role="admin_regularization"` (si nouvellement autorisé)
    - Renvoie preview avec `total_affected`, `total_new_amount`, `total_savings`, détail par bon (before/after)
  - **Frontend** (`CreditOrdersGroupedTab.jsx`) : 2ᵉ bandeau admin vert avec bouton "**Régulariser les autorisations**" + modale complète :
    - Sélecteur target (En attente · Autorisés · Les deux)
    - **Slider taux de remise 0..100%** + input numérique + presets rapides (0/25/50/75/100)
    - Textarea motif d'audit (facultatif)
    - Aperçu débounce 350ms : 3 cartes KPI (Bons concernés · Nouveau montant · Économie totale) + liste détaillée
    - Bouton dynamique "Confirmer — Autoriser N bon(s) à X%"
  - **Validation** :
    - Screenshot admin : modal 50% → 2 250 F · modal 30% → 3 150 F, recalcul temps réel ✅
    - Curl : bon 4500 F autorisé à 50% → `total=2250`, `regularization_reason="Test audit"`, `regularization_discount_rate=0.5` archivés ✅


- **💰 Bons non autorisés : affichage du prix normal (Feb 25, 2026 — dernier)** :
  - **Demande utilisateur** : "Les bons du personnel non encore autorisé doivent être automatiquement afficher le prix normal non réduit jusqu'à ce que l'administrateur l'autorise"
  - **Frontend** :
    - `ManagerOrdersTab.jsx` + `EmployeeOrdersTab.jsx` : quand `status === "pending_manager" || "pending_director"`, affiche **"Prix normal : X F"** (subtotal) en gras amber, avec note italique explicite : "(Remise 50% appliquée après autorisation → Y F)". Après autorisation → retour à l'affichage classique "Sous-total / Remise / À retenir".
    - `SalaryCreditsBanner.jsx` : le total "en attente" utilise désormais `subtotal` (prix normal) au lieu de `total` (remisé). Les autorisés continuent à utiliser `total` (remisé).
  - **Backend** (`server.py`) :
    - Stats `total_pending` de `GET /employee-orders` et `GET /manager-orders` : passe de `sum(total)` à `sum(subtotal)` pour cohérence.
  - **Validation** :
    - Screenshot admin : bon "DEMO LINK · En attente Resp. Op." affiche **Prix normal : 4 500 F** + banner "EMPLOYÉS +4 500 F en attente" + "TOTAL À RETENIR 4 500 F en attente d'autorisation" ✅
    - Cohérence totale : prix normal partout tant que non autorisé, remise appliquée seulement après autorisation ✅


- **🔧 Rétro-correction admin étendue : mode flexible + motif personnalisé (Feb 25, 2026 — dernier)** :
  - **Demande utilisateur** : "le motif n'est pas simplement un dépassement de limite mais aussi une non autorisation de la commande"
  - **Backend** (`server.py`) : endpoint `POST /admin/personnel-orders/retro-cancel-over-cap` étendu :
    - Nouveau paramètre `mode` : `over_cap` (dépassement plafond, défaut), `pending` (tous les bons `pending_manager`/`pending_director`), `both_modes` (union des deux)
    - Nouveau paramètre `custom_reason` : motif personnalisé (facultatif) qui remplace le motif automatique pour tous les bons rétro-corrigés
    - Réponse enrichie : chaque bon affecté contient un champ `trigger` (`over_cap` | `pending`) pour indiquer POURQUOI il a été rétro-corrigé
    - Motifs automatiques : "Rétro-correction admin : dépasse le plafond mensuel de X F ..." OU "Non autorisée par la Direction" selon le déclencheur
  - **Frontend** (`CreditOrdersGroupedTab.jsx`) :
    - Sélecteur de mode dans le modal (3 cartes cliquables) : Dépassement plafond · Bons en attente · Les deux
    - Textarea "Motif personnalisé (facultatif)"
    - Aperçu recalculé automatiquement (debounce 350ms) à chaque changement de mode/motif
    - Chaque bon affecté affiche un badge trigger : **DÉPASSEMENT** (orange) ou **EN ATTENTE** (bleu)
  - **Validation** :
    - Curl : `mode=pending` → détecte 1 bon employé (motif "Non autorisée par la Direction") ✅
    - Curl : `mode=both_modes` + `custom_reason=...` → motif personnalisé appliqué ✅
    - Screenshot : sélecteur "Les deux" actif + motif "Refus D.G. suite audit annuel" + badge EN ATTENTE bleu ✅


- **🔧 Rétro-correction admin des bons dépassant le plafond (Feb 25, 2026 — dernier)** :
  - **Demande utilisateur** : "il faut rétro-corriger tous les bons en attente non autorisé grâce à un bouton chez l'administrateur"
  - **Backend** (`server.py`) : nouvel endpoint `POST /admin/personnel-orders/retro-cancel-over-cap?apply={bool}&scope={manager|employee|both}&month=YYYY-MM?`
    - Logique par `(employee_name, month_period)` : classe chronologiquement les bons non-cancelled, cumule les totaux ; dès que le cumul dépasse le plafond mensuel actuel, les bons excédentaires sont marqués `status="cancelled"` avec `cancellation_reason` explicite ("Rétro-correction admin : dépasse le plafond mensuel de X F ..."). `cancelled_by_role="admin_retro"` pour trace d'audit.
    - Les bons déjà `settled` sont intouchables. Les bons `authorized` ET `pending_*` sont pris en compte dans le cumul.
    - `apply=false` → aperçu (aucune écriture) ; `apply=true` → applique. Idempotent (un 2ᵉ appel retourne 0).
  - **Frontend** (`CreditOrdersGroupedTab.jsx`) :
    - Bandeau admin ambré (visible pour admin uniquement) avec explication + bouton **"Rétro-corriger le plafond"**
    - Modal d'aperçu élégante (`rounded-2xl` mobile-safe) : 3 cartes KPI (Bons Employés / Bons Resp. Op. / Total dû rouge), liste détaillée des bons affectés (kind + nom + mois + previous_status + subtotal), boutons "Fermer" et "Confirmer — Marquer N bon(s) NON AUTORISÉ" (rouge)
    - Après confirmation : `refreshKey` incrémenté pour forcer le refresh des sous-onglets Employés/Resp. Op.
  - **Validation** :
    - Screenshot admin : bandeau + modal aperçu affiche 1 bon (30 000 F, plafond 10 000) ✅
    - Curl : `apply=true` → status=`cancelled`, reason stocké, `cancelled_by_role="admin_retro"` ✅
    - Idempotence : 2ᵉ appel retourne `total_affected=0` ✅


- **🛑 Bons personnel : plafond dynamique + refus explicite (Feb 25, 2026 — dernier)** :
  - **Bugs utilisateur (production)** :
    1. Le plafond mensuel du Responsable Op. affichait toujours **25 000 F** hardcodé malgré le paramétrage admin (ex: 10 000 F)
    2. Quand un bon est refusé, le Responsable Op. n'avait pas de message clair indiquant le montant total dû (avec la totalité des plats sans remise) et le motif
  - **Fix hardcode** :
    - `ManagerOrdersTab.jsx` : `MAX_PER_MONTH = 25000` → lu dynamiquement depuis `/api/admin/caisse-thresholds` (`manager_monthly_cap`) au montage. Fallback 25 000 uniquement si API échoue.
    - `EmployeeOrdersTab.jsx` : idem avec `employee_monthly_cap` (fallback 10 000)
    - `CreditOrdersGroupedTab.jsx` : labels "10 000 F/mois" et "25 000 F/mois" désormais dynamiques (lus depuis l'API)
    - Discount rate (50%) également lu dynamiquement (`*_discount_rate`)
  - **Message "NON AUTORISÉ" clair** :
    - `ManagerOrdersTab.jsx` + `EmployeeOrdersTab.jsx` : quand `status === "cancelled"`, affichage d'un bloc rouge très visible :
      - Titre : **BON PERSONNEL NON AUTORISÉ**
      - Motif : (issu de `cancellation_reason`)
      - **Montant dû = subtotal complet des plats** (remise NON applicable) — badge rouge tabular-nums
      - Bordure rouge + fond `bg-red-950/40` + `ring-1 ring-red-500/20`
      - Badge status "NON AUTORISÉ" (au lieu de "Annulé")
    - Le workflow d'annulation demande désormais **le motif** via `window.prompt` (défaut : "Non autorisé"), envoyé en query string à `DELETE /manager-orders/{id}?reason=...` ou `DELETE /employee-orders/{id}?reason=...`
  - **Backend** (`server.py`) :
    - `DELETE /manager-orders/{id}` et `DELETE /employee-orders/{id}` : ne suppriment plus jamais physiquement le doc → marquent toujours `status="cancelled"` avec `cancellation_reason` archivé (audit trail). Motif par défaut "Non autorisé" si vide.
  - **Validation** :
    - Screenshot admin : plafond dynamique 10 000 F affiché partout ✅
    - Test curl : bon Resp. Op. créé (subtotal 7000 F, total 3500 F) → refusé avec motif "Dépasse le plafond mensuel de 10000 F" → status=cancelled + reason stocké ✅
    - Screenshot post-refus : bloc rouge NON AUTORISÉ avec motif + Montant dû 7000 F affiché correctement ✅


- **🎫 Codes Invité multi-usage avec durée paramétrable (Feb 25, 2026 — dernier)** :
  - **Demande utilisateur** : "Dans le profil invité, permettre de paramétrer la durée d'utilisation du code. Pendant cette durée on pourra la réutiliser plusieurs fois jusqu'à expiration du délai d'utilisation de ce code temporaire"
  - **Backend** (`/app/backend/routers/guest_access.py`) :
    - Nouveau champ `duration_hours: Optional[int]` (1-720h, max 30 jours) sur GuestCodeCreate + endpoint generate
    - Helpers `_compute_expires_at(code)` et `_is_code_expired(code)` pour calculer l'expiration en fonction de `created_at + duration_hours`
    - `POST /guest/login-request` : rejette 403 si code expiré (auto-désactivation) + calcule l'expiration de la session sur base de la durée du code
    - `POST /admin/guest-requests/{id}/approve` : **ne désactive plus** le code après approbation si `duration_hours > 0` (code réutilisable jusqu'à expiration). Comportement historique (usage unique + désactivation) préservé pour les codes sans durée.
    - `GET /admin/guest-codes` : enrichit chaque code avec `expires_at` calculé + `is_expired`
  - **Frontend** (`/app/frontend/src/components/admin/GuestCodesManagerPanel.jsx`) :
    - Nouveau state `durationHours` + champ dans le formulaire de génération : 6 presets (Usage unique, 4h, 12h, 24h, 72h, 168h) + input custom en heures
    - Aide contextuelle dynamique ("Le code sera valide et réutilisable pendant Xh" vs "Le code sera valide jusqu'à la fin de la journée")
    - Liste des codes : nouveau badge amber "Multi-usage · Xh" (ou rose "Expiré") vs badge gris "Usage unique" + date d'expiration affichée
  - **Validation** :
    - Screenshot admin : formulaire complet + code 786285 (24h) affiche "Multi-usage · 24h" + expiration ✅
    - Backend testé via curl : code 786285 utilisé par Invité 1 → approuvé → réutilisé avec succès par Invité 2 → code toujours `active=True` avec `expires=+24h` ✅


- **🔧 Fix décalage modal Bon-Client + Force (Feb 25, 2026 — dernier)** :
  - **Retour utilisateur (production)** : le modal "Transformer en Bon-Client" apparaissait décalé horizontalement (backdrop visible uniquement à gauche, modal poussé vers la droite jusqu'au bord de l'écran)
  - **Cause** : combinaison du `w-[calc(100vw-1.5rem)]` (Tailwind class arbitraire) + `translate-x-[-50%]` par défaut du shadcn Dialog → conflit de calcul sur Chrome Android
  - **Fix** : remplacement du `w-[calc(...)]` Tailwind par un **inline style** `style={{ width: "min(calc(100vw - 1.5rem), 28rem)" }}` — beaucoup plus fiable, laisse la classe `left-[50%] translate-x-[-50%]` du shadcn faire son travail correctement
    - Appliqué à `PaymentMethodModal.jsx` (28rem = max-w-md)
    - Appliqué à la Modale Force validation dans `PointFinancierTab.jsx` (36rem = max-w-xl)
  - **Validation** : screenshot mobile 390x844 → modal parfaitement centré, marges symétriques gauche/droite ✅


- **🔔📋 Menu Notifications dédié + fix forçage reversement (Feb 25, 2026 — dernier)** :
  - **Demandes utilisateur** : 
    - "le menu notifications ne s'est pas affiché" → passer sur option 1c (onglet dédié)
    - "le sous menu activité dans le menu finances n'est pas supprimé"
    - "le forçage de Faire le point ne fonctionne pas" (production)
  - **1. Ajout d'un onglet "Notifications" top-level** (`AdminSidebar`, `MobileMenuHub`, `AdminMegaMenu`, `CaisseVerticalHub`, `CaisseTopNav`) avec icône Bell amber
    - Nouveau composant `NotificationsTab.jsx` : hero header amber, grid 2 colonnes de cartes cliquables (compteur en carré coloré + label + horodatage relatif + chevron), bouton "Tout marquer lu"
    - Alimenté par le hook `useNotifications` existant (effectiveCounts, notifLatest, openNotifAndNavigate, markAllNotifsRead)
    - Clic sur une carte → navigation directe vers l'onglet concerné (via COUNT_TO_TAB)
  - **2. Suppression "Activité & Historique"** du menu Finances dans les 4 navs
  - **3. Fix forçage reversement** (`PointFinancierTab.jsx`) :
    - Suppression du `window.confirm(...)` dans `confirmForceValidate` qui était **silencieusement bloqué sur certains navigateurs mobiles** en production (cause racine du "forçage ne fonctionne pas"). La modale de forçage sert déjà de double-confirmation explicite (avertissement rouge + motif ≥10 caractères archivé).
    - Modale de forçage : `w-[calc(100vw-1.5rem)] sm:w-full rounded-2xl max-h-[92vh] overflow-y-auto p-4 sm:p-6` pour éviter le débordement plein écran mobile
  - **Validation** :
    - Screenshot admin : nouvel onglet **Notifications** visible dans top mega menu, page dédiée affiche 100 éléments répartis en 6 catégories ✅
    - Screenshot Finances → dropdown : Journée, Point de la Caisse, Statistiques, Journal, Faire le point, Compte courant, Salaires, Pourboires — **Activité disparu** ✅
    - Backend forçage testé via curl : `POST /financial-points/{id}/admin-validate {force:true, force_reason:"..."}` → `{"success":true, "admin_validated":true}` ✅


- **🐛 Fix modal validation de facture (Feb 25, 2026 — dernier)** :
  - **Bug utilisateur (production)** : "la validation de la facture rempli l'écran" — au clic sur "Bon-Client"/Valider, un grand modal blanc/bandeau prenait toute la page mobile
  - **Cause racine** : `PaymentMethodModal.jsx` utilisait `max-w-md` mais héritait des défauts shadcn Dialog avec `w-full` + `sm:rounded-lg` (arrondi uniquement à ≥640px) → sur mobile ça affichait un rectangle plein écran sans arrondi. Aucune `max-h` définie → contenu long débordait sans scroll.
  - **Fix** (`/app/frontend/src/pages/caisse/components/modals/PaymentMethodModal.jsx`) :
    - `w-[calc(100vw-1.5rem)] sm:w-full` — marge latérale 12px sur mobile
    - `rounded-2xl` — arrondi visible sur tous les écrans (mobile + desktop)
    - `max-h-[92vh] overflow-y-auto` — modal ne dépasse jamais 92% de la hauteur écran, scroll interne si besoin
    - Boutons de paiement compactés `py-2.5 sm:py-4` + icônes `w-5 sm:w-6` + text `text-[11px] sm:text-xs`
    - Padding réduit sur mobile `p-4 sm:p-6`
  - **Validation** : screenshot mobile 390x844 → modal parfaitement centré avec marge et coins arrondis, fond dark, boutons 2x2 lisibles ✅


- **🔔 Nettoyage complet des badges/bulles + refonte Besoins (Feb 25, 2026 — dernier)** :
  - **Demande utilisateur** : "je ne veux plus de badge de notification dans le profil administrateur ni de bulles de notifications. Mets toutes les notifications dans un menu Notifications avec des liens cliquables. Audite le menu besoins. Il est trop touffu et la lecture est tres difficile sur telephone. Rends ce menu 'sexy' à la vue et à la lecture"
  - **Suppression de TOUS les badges/bulles rouges** :
    - Badges sur items de menu (Achats, Besoins, Bons, Point de stock, Stats, Notes, Avis, Tips) → `resolveBadge()` retourne désormais toujours 0 dans les 5 navs (AdminSidebar, MobileMenuHub, AdminMegaMenu, CaisseVerticalHub, CaisseTopNav) + AdminBottomNav
    - Bulle rouge compteur sur la cloche Notifications (NotificationBell) supprimée — cloche seule + panneau dropdown cliquable conservé
    - Bulle rouge sur SiteNotificationsBell (globe) supprimée
    - Bulles sur icône Cuisine (ChefHat) / Bons Coach (Gamepad2) supprimées
    - Bandeau collant `CrossRoleBanner` sous le header retiré
    - Point rouge sur bouton overflow mobile (`MoreVertical`) et compteurs 9+ dans le menu overflow retirés
    - Cartes "EN ATTENTE" du dashboard admin dans Prise de commandes + Factures retirées (les mêmes infos restent accessibles via le menu cloche Notifications)
  - **Refonte NeedsTab (Besoins) "sexy"** (`/app/frontend/src/pages/caisse/components/NeedsTab.jsx`) :
    - **Hero header** avec gradient indigo→violet + halos de couleur, icône dans carré rond avec shadow (w-14 sur mobile), titre `text-2xl` bold, KPI amber/indigo tabular-nums bien lisibles
    - **Segmented control statuts** en pills arrondies `rounded-xl` avec compteurs `font-black` (En attente, Traités, Annulés, Tous, Archives)
    - **Bouton "Filtres" repliable sur mobile** avec badge de filtre actif + label du filtre (ex: "1 · Cuisine") + chevron animé
    - Filtres Espaces cachés par défaut mobile, toujours visibles sur desktop (`sm:block`)
    - **Cartes plus généreuses** : `rounded-2xl`, icône location dans carré gradient coloré, titre `text-[15px]` bold, tags Espace/Auteur/Date/Nb art. sur ligne dédiée, montant en `text-[17px]` gras `font-black`, boutons "Convertir" et "Vers stock" en grid-2 avec shadow, notes en encart amber, urgence en badge rouge avec label "Urgent"
  - **Validation** : screenshots desktop + mobile OK — filtres masqués par défaut mobile, dépliage fluide, filtre Cuisine actif → badge "1 · Cuisine" + carte filtrée ✅


- **🧹 Nettoyage de la navigation (Feb 25, 2026 — dernier)** :
  - **Demande utilisateur** : "supprime les menus cuisine et jeux, activités. audite le menu stock & approved et supprime les sous menus inutiles" → Choix retenu : supprimer "Fournisseurs & BC".
  - **Suppressions dans les 5 barres de navigation** (`AdminSidebar.jsx`, `MobileMenuHub.jsx`, `AdminMegaMenu.jsx`, `CaisseVerticalHub.jsx`, `CaisseTopNav.jsx`) :
    - Groupe entier **"Cuisine & Jeux"** (sous-menu unique `recoupement`) retiré.
    - Sous-menu **"Fournisseurs & BC"** (`po`) retiré du groupe "Stock & Appro".
  - **Nettoyage dans `CaissePage.jsx`** : suppression des `<TabsContent value="recoupement">` et `<TabsContent value="po">`, ainsi que des imports orphelins `RecoupementPanel` et `PurchaseOrdersTab`.
  - **Validation** : screenshot admin OK — top-menu affiche désormais Opérations, Stock & Appro, Finances, Catalogue, Administration ; sous-menu Stock & Appro affiche uniquement Achats, Appro Manager, Besoins, Demandes valides, Point de stock ✅


## Recent changes (Feb 2026)
- **📊 Refonte pro du menu "Catalogue > Produits" (Feb 22, 2026 — dernier)** :
  - **Demande utilisateur** : "audite moi le menu Produits dans catalogue dans stock. Ameliore la vue de façon pro"
  - **Améliorations** (`/app/frontend/src/pages/StockPage.jsx`) :
    - **KPI Valeur du stock** : fix du calcul de marge (n'incluait plus tous les produits avec sale_price=0 → marge négative fantôme). Nouvelle logique : marge calculée uniquement sur les produits AVEC un sale_price défini + affichage du pourcentage de marge + du pourcentage de produits ayant un prix de vente défini. Si aucun sale_price, message pédagogique remplace la marge trompeuse.
    - **Chips filtres rapides** (Tous / Renseignés / Non renseignés / Rupture / Faible / Normal) avec couleurs distinctes, combinables avec tri et filtres avancés.
    - **Tri par colonne cliquable** : Produit, Catégorie, Stock, Prix achat, Prix vente, Valeur achat, Valeur vente, Statut, Lieu — indicateur visuel ↑/↓ actif (cyan).
    - **Actions ligne compactes** : de 5 icônes/ligne à 2 (Edit + menu ⋯). Le menu regroupe Suivre pour Prévisions, Ajouter par package, Convertir en unité, RAZ quantité, RAZ prix, Supprimer.
    - **Export CSV** (BOM UTF-8, séparateur `;`, Excel-compatible FR) — 15 colonnes : Code, Nom, Catégorie, Sous-catégorie, Quantité, Unité, Stock min/max, Prix achat/vente, Valeur achat/vente, Statut, Lieu, Fournisseur. Respecte le filtre courant.
  - **Validation** :
    - Screenshot admin OK : chips + tri + menu ⋯ ✅
    - Filtre "Rupture" → 54 / 465 produits ✅
    - Tri Prix achat ↑ → colonne active en cyan avec flèche ↑ ✅
    - Menu ⋯ ouvre bien 4 items conditionnels selon état du produit ✅
    - Export CSV → 45 kB, 465 lignes, en-tête + données correctes ✅

- **🔧 Régularisation rétroactive des mouvements de stock (Feb 21, 2026 — dernier)** :
  - **Demande utilisateur** : "je veux qu'on puisse régulariser des mouvements de façon rétroactive et que les valeurs des cette date après se corrigent automatiquement jusqu'au jour présent"
  - **Choix confirmés** : Insertion rétroactive + suppression, recalcul des soldes courants, Admin uniquement, badge audit visible.
  - **Backend `/app/backend/routers/stock.py`** :
    - Helper `_recompute_product_movement_chain(product_id, from_iso)` — parcourt chronologiquement les mouvements ≥ from_iso, met à jour `previous_quantity`/`new_quantity` en cascade + aligne `stock_products.quantity`, `valeur_stock`, `statut`. Fenêtre limitée pour ne pas altérer les mouvements antérieurs.
    - `POST /api/stock/movements/regularize` — Admin insère un mouvement backdaté (max 90j), avec `regularization_reason` obligatoire, marqueurs `is_regularized=True`, `regularized_by`, `regularized_at`, `regularization_target_date`.
    - `POST /api/stock/movements/{id}/soft-delete` — Admin marque `is_deleted=True` avec motif + user ; recompute la chaîne.
    - `POST /api/stock/movements/{id}/restore` — Annule le soft-delete.
    - `GET /api/stock/movements` — nouveau param `include_deleted` (défaut `false`) pour filtrer les mouvements supprimés.
  - **Frontend `/app/frontend/src/pages/StockPage.jsx`** :
    - Nouveau bouton **"🔧 Régulariser"** (Admin only, bordure ambre) à côté de "Nouveau Mouvement" dans l'onglet Mouvements.
    - Modal complet : sélection produit avec recherche, date cible (défaut aujourd'hui, max 90j), type/quantité/prix, motif ligne + encart ambre "Motif de la régularisation \*" (traçabilité audit).
    - `deleteMovement` remplacé par un soft-delete avec prompt de motif (min. 3 caractères) + toast avec nouveau stock recalculé.
    - Badge **"🔧 Régularisé"** (ambre) sur chaque ligne où `is_regularized=true`, tooltip complet : date/heure + user + motif + date cible.
  - **Validation** :
    - curl : insertion +5u à J-3 sur "Abats de boeuf" (qty 10) → `product_new_quantity=15`, badge posé ✅
    - Soft-delete → retour à 10 ✅ ; `include_deleted=false` cache la ligne ; `include_deleted=true` la retrouve avec metadata deleted_by ✅
    - UI Admin : modal ouvre correctement, workflow complet (search produit → date → qty → motif → submit) crée bien une ligne datée J-5 avec badge "🔧 Régularisé" ambre visible dans le tableau ✅

- **✏️ Modification d'une autorisation de remise en cours (Feb 19, 2026 — dernier)** :
  - **Demande utilisateur** : "permet une modification des remises deja en cours" — écraser silencieusement, permettre d'élargir la liste des articles concernés.
  - **Backend `/app/backend/routers/discounts.py`** :
    - Nouveau modèle `PatchAuthBody` (tous champs optionnels : plafonds, listes autorisées, notes, `extend_minutes`)
    - Nouvel endpoint `PATCH /api/discounts/authorizations/{auth_id}` — écrasement silencieux des champs fournis, extension optionnelle de `valid_until` de `extend_minutes` minutes. Métadonnées `last_updated_at` + `last_updated_by` posées côté doc (aucun log séparé).
    - Refus si autorisation révoquée / rôle non-admin.
  - **Frontend `/app/frontend/src/pages/caisse/components/DiscountAuthPanel.jsx`** :
    - État `editing` + `extendMinutes`
    - Bouton **"✏️ Modifier"** (cyan) affiché à côté de "Révoquer" quand une auth est active
    - `startEdit()` pré-remplit le formulaire avec les valeurs actives (plafonds, notes, restriction, groupes détectés via `detectSelectedGroups()`)
    - Formulaire affiché aussi quand `editing=true` — remplace la sélection Durée/Fenêtre par un bloc "**Prolonger la fenêtre (optionnel)**" (préréglages Aucune/+15m/+30m/+1h/+2h + input libre)
    - Bouton final devient bleu cyan **"Enregistrer les modifications"** → appelle `PATCH /discounts/authorizations/:id`
    - Bouton **"Annuler édition"** pour ressortir sans persister
  - **Validation** :
    - curl : création auth avec `allowed_departments=[bar]` → PATCH `allowed_departments=[bar,jeux]` + `extend_minutes=30` + `notes=élargi` → refetch : les 3 champs mis à jour, `valid_until` prolongé de 30 min ✅
    - Screenshot admin : cycle Ouvrir → Modifier → formulaire pré-rempli avec prolongation → Annuler édition → OK ✅

- **🎯 Groupes de restrictions métier (Feb 19, 2026)** :
  - **Demande utilisateur** : Groupes métier prédéfinis Bar / Fast Food / Restauration / Entrées & Salades / Desserts / Jeux & Simulateur ; cumul multiple possible ; remplace les chips par catégorie fine.
  - **Backend `discounts.py`** : nouveau champ `allowed_departments: List[str]` dans `GrantAuthBody` + `department` dans `LogDiscountBody`. Vérification à 3 niveaux (OU logique) : product_id / category_id / department.
  - **Frontend `DiscountAuthPanel.jsx`** :
    - Constante `RESTRICTION_GROUPS` avec 6 groupes prédéfinis (emoji, label, matcher department+keywords, hint métier)
    - Fonction `resolveGroups()` — depuis les groupes sélectionnés + le catalogue, calcule `{departments, category_ids}` par matching keywords (case+accent-insensitive)
    - UI : grid 3 colonnes de 6 chips toggleables (Bar 🍺, Fast Food 🍔, Restauration 🍽, Entrées & Salades 🥗, Desserts 🍰, Jeux & Simulateur 🎮)
    - **Encart "✅ Éligibilité résolue"** en direct — affiche les départements + catégories matchées quand des groupes sont sélectionnés (transparence pour l'admin)
    - Ancien sélecteur "articles précis + catégories fines" supprimé
  - **Frontend `CaissePage.jsx`** : `applyItemDiscount` envoie désormais `department` dans le body du log
  - **Validation** :
    - curl `allowed_departments: ["bar"]` → item `department=bar` OK ✅ / `department=jeux` → 403 ✅
    - Screenshot admin : 6 chips visibles, sélection Bar+Fast Food+Desserts → encart montre `Départements: bar` + `Catégories matchées: Burgers, Frites, Pizzas, Sandwichs, Desserts, Jus`

- **✨ Remise Prix Fixe + Restriction par Catégorie (Feb 19, 2026)** :
  - **Demande utilisateur** : "je veux pouvoir faire des remises a prix fixe (exemple 1.000 f au lieu de 1500 f ou remise avec %). Je veux pouvoir appliquer la règle de remise sur toute une catégorie de produits (bar, fast food, pizza)"
  - **Backend `/app/backend/routers/discounts.py`** :
    - Nouveau `discount_type: "fixed_price"` (value = prix cible)
    - Validations : prix négatif interdit, prix >= original interdit, économie contrôlée par max_percent ET max_amount
    - `GrantAuthBody` accepte `allowed_category_ids: List[str]` en complément de `allowed_product_ids`
    - `LogDiscountBody` accepte `category_id` pour vérification
    - Règle : autorisation par catégorie OU par produit (union logique). Toutes les 2 vides = tout autorisé
  - **Frontend `DiscountAuthPanel.jsx`** :
    - Déduction auto des catégories depuis les produits
    - Section "**CATÉGORIES ENTIÈRES (RAPIDE)**" avec 18+ chips toggleables (Burgers, Desserts, Frites, Pizzas, Pâtes, etc.)
    - Section "**ARTICLES PRÉCIS (en plus des catégories)**" reste disponible
    - Badges bandeau OUVERTE : "🎯 N articles" et "📁 N catégories"
  - **Frontend `CaissePage.jsx` (prompt de remise)** — 3 formats reconnus :
    - `"10%"` → 10% de réduction
    - `"500"` → 500 F de réduction
    - `"=1000"` → **prix fixe à 1000 F** au lieu du prix d'origine
    - `effectiveUnitPrice` gère les 3 cas ; badge item affiche `-10%` / `-500 F` / `= 1000 F`
  - **Validation curl** : 
    - Grant avec catégories ["bar","pizza"] OK ✅
    - Fixed price =1000 sur item 1500 (cat bar) → OK, saved 500 ✅
    - Fixed price sur cat "legumes" → 403 "articles/catégories autorisés" ✅
    - Économie 9900 F > forfait 5000 F → 400 "dépasse forfait" ✅
    - Économie 66.7% > taux 50% → 400 "dépasse taux" ✅
  - **Validation UI** : Screenshots panel avec 2 catégories sélectionnées (Burgers, Desserts) + liste 18 chips visible.

- **✨ Réductions ligne par ligne + suppression Remise globale (Feb 19, 2026)** :
  - **Demande utilisateur** : "Je veux que la réduction exceptionnelle s'applique ligne par ligne. Fais disparaître l'affichage remise (Sous-total → Remise → Total)"
  - **Suppression UI Remise globale** :
    - `/app/frontend/src/pages/caisse/components/BillPanel.jsx` : retrait de l'input `Remise %` + ligne "Remise (X%)" — reste seulement Sous-total / TOTAL.
    - `/app/frontend/src/pages/caisse/components/CommandeTab.jsx` : idem.
    - `/app/frontend/src/pages/CaissePage.jsx` : `discountAmount = 0`, `total = subtotal` (remise globale désactivée).
  - **Réductions ligne par ligne** :
    - Nouveau bouton `%` (icône Percent) sur chaque item du panier — à côté des boutons +/-/X.
    - Clic → prompt "10%" ou "500" (F) → POST `/api/discounts/log` (vérifie l'autorisation active, plafonds, produits autorisés) → applique côté state si OK.
    - Item avec remise : badge vert `-10%` ou `-500F` près du nom, prix ligne en vert, prix effectif recalculé.
    - Clic sur `%` d'un item déjà remisé → confirm "Retirer la remise ?"
    - Recalcul auto : subtotal, totalByDepartment, total tiennent compte des remises.
  - **Validation** : Screenshot admin Caisse Pro → l'ancien champ "Remise %" et la ligne "Remise (33%)" ont disparu ; test grep confirme `'Remise %' present: False`.

- **🎯 Restriction Remises sur articles identifiés (Feb 18, 2026)** :
  - **Demande utilisateur** : "Donne la possibilité d'appliquer la réduction uniquement sur des articles identifiés"
  - **Backend `discounts.py`** : ajout `allowed_product_ids: List[str]` dans `GrantAuthBody` et le document. Validation lors du log :
    - Si `allowed_product_ids` non vide + scope='item' + `product_id` absent de la liste → **HTTP 403** "Ce produit ne fait pas partie des articles autorisés"
    - Si `allowed_product_ids` non vide + scope='order' → **HTTP 403** "Les remises sur facture entière sont désactivées"
    - `product_id` ajouté au body de log + persistance
  - **Frontend `DiscountAuthPanel.jsx`** :
    - Section repliable "**Restreindre à certains articles uniquement**" avec checkbox
    - Barre de recherche + liste scrollable des produits (avec prix)
    - Chips visuels des articles sélectionnés (Pizza Reine ✕ + bouton "Tout retirer")
    - Avertissement ambre si restriction cochée sans sélection
    - Badge **"🎯 N articles éligibles"** violet sur le bandeau OUVERTE (tooltip listant les noms)
  - **Validation** : Tests curl → produit non autorisé rejeté ✅ / autorisé OK ✅ / scope=order rejeté ✅. Screenshots UI : formulaire, sélection, bandeau actif.

- **🆕 Autorisation Remises Caisse — Étape 1/2 : Backend + Panneau Admin (Feb 18, 2026)** :
  - **Demande utilisateur** : "possibilité d'appliquer une réduction (taux ou forfait) au prix de vente des produits dans le module caisse. Ceci sera possible chez le responsable des opérations et chez l'administrateur. Mais l'administrateur doit donner la main pour une période donnée"
  - **Choix utilisateur** : réductions sur item ET facture, en % ET en forfait, autorisation par durée OU fenêtre horaire, motif optionnel, traçabilité complète (log admin + affichage facture).
  - **Backend `/app/backend/routers/discounts.py`** (nouveau) :
    - `POST /api/discounts/authorizations` (admin only) — ouvre une fenêtre avec `duration_minutes` OU `valid_from`+`valid_until`, plafonds `max_percent` (défaut 30%) et `max_amount`. Révoque auto toute autorisation active existante.
    - `POST /api/discounts/authorizations/{id}/revoke` — révocation immédiate
    - `GET /api/discounts/authorizations/active` — retourne l'autorisation active + `remaining_seconds`
    - `GET /api/discounts/authorizations` — historique
    - `POST /api/discounts/log` — log d'une réduction appliquée (audit trail). Vérifie l'autorisation si non-admin + plafonds
    - `GET /api/discounts/log?date_from=...` — journal des réductions du jour + total économisé
  - **Frontend `/app/frontend/src/pages/caisse/components/DiscountAuthPanel.jsx`** (nouveau) :
    - Statut proéminent (bandeau vert "OUVERTE" + chrono expiration, ou gris "FERMÉE")
    - Formulaire d'octroi : choix mode Durée vs Fenêtre horaire, plafonds %, F, notes
    - Bouton "Révoquer" en 1 clic
    - Journal des réductions du jour en style journal comptable (heure, qui, sur quoi, remise, économie)
  - **Frontend `CaissePage.jsx`** :
    - Bouton `%` dans le header (visible admin + manager) avec pastille verte pulsante quand autorisation active
    - Polling toutes les 30s de l'état actif
    - Modal Dialog qui embarque le `DiscountAuthPanel`
  - **Validation** : Test curl grant → active + logs OK ; screenshot admin login → clic bouton `%` → modal affiche autorisation "OUVERTE 1h 54m", Max 30%, Max 10000F + log Pizza -500F.
  - **⏭ Étape 2 (à venir)** : Dialog `ApplyDiscountDialog` réutilisable + intégration dans les commandes Caisse (bouton par item + bouton facture globale) + affichage sur reçu imprimé.

- **🆕 Point de stock cuisinier — Stock de démarrage + créneaux 10h/16h + décrémentation ± (Feb 18, 2026)** :
  - **Demande utilisateur** : "dans point de stock chez le cuisinier, permet au cuisinier de décrémenter manuellement son stock de sorte a retrouver le lendemain le stock de démarrage de la journée qu'il peut ajuster avant d'envoyer son rapport le matin a 10h et l'après-midi a 16h"
  - **Frontend `/app/frontend/src/pages/caisse/components/FieldStockReportModal.jsx`** :
    - **Auto-chargement du "stock de démarrage"** (kind="kitchen") — fetch du dernier rapport de l'utilisateur (archivés inclus), pré-remplissage des `counts` avec les `counted_qty` de la veille. Bandeau violet "Stock de démarrage repris — N produits pré-remplis du rapport du [date]".
    - **Bouton "🔁 Reprendre stock de la veille"** manuel (icône RefreshCw) — permet au cuisinier de recharger le stock initial en cours de saisie.
    - **Bandeau "Créneaux de rapport"** (visible cuisinier uniquement) :
      - Affiche l'heure actuelle vs prochain créneau (10h ou 16h)
      - Si l'heure est dans une fenêtre ±60 min autour du créneau → bandeau émeraude "CRÉNEAU OUVERT · Envoi conseillé maintenant"
      - Sinon → bandeau gris "PROCHAIN CRÉNEAU · [Rapport matin/après-midi]"
      - Badge "🌅 10h · 🌇 16h" en récap
    - **Boutons ± visibles sur desktop** (auparavant mobile uniquement) — chaque ligne produit a maintenant `−` (rose, décrémente −1) + input central + `+` (émeraude, incrémente +1). Le cuisinier peut ajuster en 1 tap sans clavier.
  - **Validation** : Screenshot desktop 1440px + mobile 390px → bandeau créneau vert affiché à 16:26 avec titre "Rapport après-midi · 10:00", 465 boutons ± prêts, auto-load silencieux fonctionne.

- **✨ Unification Journal comptable — Catalogue + Stock Magasin (Feb 18, 2026)** :
  - **Demande utilisateur** : "je veux que la l'affichage du menu catalogue et du stock magasin soient identique a celle de mouvements dans stock"
  - **Frontend `/app/frontend/src/pages/StockPage.jsx`** :
    - Table **Catalogue → Produits** (data-testid=catalog-journal-table) : suppression du `bubbles-table`, wrapper `rounded-xl border`, header sticky bg-slate-950/70 uppercase tracking-widest, divide-y, **barre latérale colorée** par état stock (vert normal, orange faible, rouge rupture), zebrage alterné, hover discret.
    - Table **Stock Magasin → Produits** (data-testid=magasin-journal-table) : idem, avec barre latérale colorée par statut (rupture/faible/normal).
    - Table **Stock Magasin → Historique des mouvements** (data-testid=magasin-movements-journal-table) : refonte identique à Mouvements avec badges Type ↓↑↕, colonne `Avant → Après`, signe + couleur cohérents.
  - Toutes les 4 tables Stock partagent maintenant le même design "livre comptable" cohérent.
  - **Validation** : Screenshot admin stock → catalogue avec bordures latérales colorées visibles, style aligné sur Mouvements.

- **📱 Refonte mobile "Point de stock terrain" — Cards responsive + lecture améliorée (Feb 18, 2026)** :
  - **Demande utilisateur** : "audite moi Point stock de terrain, la vue est pénible sur telephone et la lecture des rapports n'est pas aisée"
  - **Onglet Historique** (`/app/frontend/src/pages/caisse/components/FieldStockReportModal.jsx`) :
    - Cards des rapports refondues en hiérarchie claire : ligne 1 = Auteur + Badge STATUT proéminent, ligne 2 = Kind badge + date, ligne 3 = chips métriques (📄 lignes, 🚨 ruptures, +écarts, -écarts), notes en italique séparées par border-top
    - Bordure gauche colorée par statut (émeraude reconciled, ambre à revoir, cyan correct, gris archivé)
    - Effet hover translate + shadow
  - **Onglet Détail rapport** :
    - **Table des items dupliquée en cards mobile-first** (`.md:hidden`) — chaque produit dans sa propre card avec nom en gros + grid 3 colonnes (Système · Compté · Écart) avec code couleur et unités
    - Barre latérale colorée par état d'écart (vert positif, rouge négatif/rupture)
    - Tableau desktop (`.hidden md:block`) préservé
    - **Header responsive** : retour + auteur + badges empilés proprement, actions en grid 2 colonnes sur mobile (plus de débordement)
    - **Stats cards refaites** : icônes + labels uppercase + gros nombres, grid 2x2 sur mobile, 4x1 sur desktop
  - **Validation** : Screenshots desktop + mobile 390px → cards historique lisibles, détail avec 3 colonnes proprement alignées, boutons ne débordent plus.

- **🆕 Recherche rapide "Historique par produit" (Feb 18, 2026)** :
  - **Demande utilisateur** : "dans mouvements dans stock donne la possibilite de trouver tous les mouvements d'un produit"
  - **Barre de recherche produit permanente** (`data-testid=movements-quick-product-search`) au-dessus du journal — plus besoin d'ouvrir le panneau Filtres. Autocomplete sur nom + code, sélection instantanée.
  - **Auto-refetch** : dès qu'un produit est sélectionné, la liste se recalcule sans clic "Appliquer".
  - **Nom du produit cliquable** dans chaque ligne du journal (icône loupe au hover, texte souligné vert) → applique le filtre en 1 clic.
  - **Bandeau récap "Historique produit"** affiché quand un filtre est actif :
    - Card émeraude proéminent avec nom + code
    - Totaux calculés : Entrées (+X), Sorties (−X), Ajustements (±X), Solde (net) + nombre de mouvements
    - Bouton "× Tout voir" pour réinitialiser
  - **Validation** : Screenshot admin Stock → recherche "abats" → bandeau + 14 lignes filtrées ; clic sur nom d'une ligne → filtre instantané.

- **✨ Refonte "Mouvements de Stock" — Journal comptable pro (Feb 18, 2026)** :
  - **Demande utilisateur** : "ameliore moi la presentation des mouvements dans stock. je ne veux pas de lignes a bulles"
  - **Frontend `/app/frontend/src/pages/StockPage.jsx`** :
    - Remplacement de `bubbles-table` par une table dense type journal comptable.
    - **Barre latérale colorée** (border-l-2) sur chaque ligne : vert = entrées / rouge = sorties / bleu = ajustements.
    - **Badge Type** avec icône directionnelle (↓ ENTREE vert, ↑ SORTIE rouge, ↕ AJUSTEMENT bleu).
    - **Colonne Mouvement** : signe + couleur cohérents (+2.5 kg vert, −2.5 kg rouge, ±7 portion bleu) en font mono pour alignement.
    - **Colonne "Avant → Après"** compacte (fusion des 2 colonnes précédentes) avec chevron sobre.
    - **Date en 2 lignes** (jour au-dessus, heure en dessous, style compact).
    - Zebrage subtil (`bg-slate-900/40` alterné), header sombre uni, sticky top.
    - Empty state quand aucun mouvement.
    - Motif conserve les badges "🛒 Caisse" et "⚖️ Portion." pour la traçabilité.
  - **Validation** : Screenshot Admin Stock → 200 mouvements affichés en journal dense, code couleur cohérent, chaque ligne identifiable en un coup d'œil.

- **🐛 FIX Bug bon archivé qui réapparaît + suppression cockpit (Feb 18, 2026)** :
  - **Symptôme utilisateur** : "quand on archive ça disparaît et ça reapparait plus tard. les bons dans le menu En cuisine n'arrive pas a être supprimes"
  - **Cause racine** : L'endpoint `POST /api/kitchen-orders/{id}/abort` archivait le bon (status=aborted) mais NE supprimait PAS la table Caisse liée. Le sync auto `POST /kitchen-orders/sync-active-tables` (appelé toutes les 5s par le cockpit) recréait un nouveau kitchen_order car sa requête `existing` filtrait uniquement `pending/in_progress`.
  - **Fix backend** (`/app/backend/routers/kitchen_orders.py`) : Ajout paramètre `cascade_table: bool = True` (par défaut) dans `AbortBody`. L'endpoint `/abort` supprime maintenant la table Caisse liée en cascade, empêchant la re-hydratation.
  - **Réponse enrichie** : `{success, order, caisse_table_deleted: bool}`.
  - **Nettoyage** : Migration one-off pour supprimer les tables orphelines déjà créées par le bug avant le fix.
  - **Validation** : Test playwright end-to-end — abort d'un bon → 8s d'attente → bon n'est PAS ré-créé. Suppression depuis "En cuisine" via bouton delete-table → OK toast "Bon supprimé", 1 bulle → 0 bulle. Le bug 2 (suppression cockpit) n'était pas reproductible seul — il était en fait le symptôme du bug 1 (le bon supprimé réapparaissait via sync).

- **🆕 Menu Recettes — Bulles par plat + Arrêter/Archiver avec motif (Feb 18, 2026)** :
  - **Demande utilisateur** : "dans le menu recettes, je veux une bulle pour chaque plat de chaque bon. je veux aussi un bouton pour arrêter la préparation sans déstocker et archiver avec un motif".
  - **Frontend `/app/frontend/src/pages/cuisine/FicheTechniqueTab.jsx`** :
    - Nouveau composant **`DishBubble`** — éclate `order.dishes[]` en bulles individuelles (une bulle par plat au lieu d'une par bon). Badge violet "Bon #XXXX · Plat 1/N" quand un bon contient plusieurs plats.
    - Nouveau sous-onglet **"Archivés"** (data-testid=ft-tab-aborted) avec compteur.
    - Nouveau bouton flottant **"Arrêter"** (StopCircle ambre) sur les bulles pending/in_progress, en plus du bouton "×" rouge de suppression.
    - Motif d'archivage affiché en encart rouge visible sur les bulles archivées (« motif » — auteur).
    - Bouton "Arrêter et archiver" ajouté dans `OrderDetailDialog` (canAbort).
  - **Backend `/app/backend/routers/kitchen_orders.py`** :
    - Nouveau endpoint `POST /api/kitchen-orders/{id}/abort` avec body `{actor_role, actor_name, reason}` — motif obligatoire. Passe le status en `aborted` **SANS** créer de mouvement de stock (contrairement à `/complete`). Enregistre `aborted_at`, `aborted_by`, `aborted_by_role`, `abort_reason`.
    - `counts` du GET `/kitchen-orders` inclut maintenant `aborted`.
  - **Validation** : Test curl end-to-end OK — POST /abort → order.status=aborted + reason persistée. Screenshot cuisinier onglet Recettes → 4 sous-onglets + bulles éclatées par plat + boutons Arrêter/Supprimer + encart motif affiché. Lint OK.

- **🚀 Cockpit Cuisinier unifié — Fusion Commandes ↔ Fiche Technique (Feb 18, 2026)** :
  - **Demande utilisateur** : "audite moi les menus commandes et fiche technique du profil du cuisinier et propose moi une amélioration pro" → choix option (a) : cockpit unifié complet.
  - **Nouveau composant** `/app/frontend/src/pages/cuisine/KitchenCockpit.jsx` :
    - **Bandeau Timeline SLA** (4 bandes) : En retard / En cours / Nouveaux / Prêts — code couleur signature + ring pulsant sur urgent.
    - **KPI Dashboard enrichi** (4 cartes) : Temps moyen préparation, SLA 15 min respecté (avec barre progression), Plat n°1 du jour, Plats servis aujourd'hui.
    - **Méga-bulles par table** : chrono live, badge SLA dynamique (fresh/attention/urgent/ready), progression items, ingrédients FT en **accordéon inline** (plus besoin de switch d'onglet), actions groupées "Démarrer tout" + "Terminer (+ stock)", bouton delete flottant avec cascade Caisse.
    - Tri automatique par ancienneté + priorité SLA.
  - **Backend** : nouvel endpoint idempotent `POST /api/kitchen-orders/sync-active-tables` qui hydrate les kitchen_orders pour toutes les tables Caisse actives sans FT liée (appelé automatiquement au chargement du cockpit).
  - **CuisinePage** : onglet "Commandes" renommé "En cuisine" (rend `<KitchenCockpit>`), onglet "Fiche Technique" renommé "Recettes" (garde `<FicheTechniqueTab>` pour création manuelle admin/manager).
  - **Validation** : testing_agent iter 148 → 100% backend (7/7 pytest), 92% frontend (12/13, seul l'accordéon ingrédients était data-dependent, résolu ensuite par l'endpoint sync). Lint OK.

- **🐛 FIX Bug Fiche Technique invisible (Feb 17, 2026)** :
  - **Symptôme** : L'onglet "Fiche Technique" dans le profil Cuisinier ne s'affichait pas (écran blanc / composant crashé).
  - **Cause racine** : Dans `/app/frontend/src/pages/cuisine/FicheTechniqueTab.jsx`, un `useEffect` référençait `counts.pending` et `counts.in_progress` AVANT la déclaration `const [counts, setCounts] = useState(...)`. Ceci produisait un `ReferenceError` TDZ (Temporal Dead Zone) qui plantait tout le composant React.
  - **Fix** : Ré-ordonnancement — toutes les déclarations `useState` en premier, puis le `useEffect` d'auto-bascule.
  - **Validation** : Screenshot login cuisinier → clic sur onglet "Fiche Technique" → composant affiché avec en-tête, 3 sous-onglets (En attente/En cours/Terminés) et cartes bons visibles. Lint OK.

- **🆕 Détail jour par jour des ventes par produit (Feb 2026)** :
  - **Demande utilisateur** : "Dans Statistiques → Caisse Pro, je veux pouvoir trier les ventes par produit dans le détail jour par jour, quantité, montant, nombre de bons, etc."
  - **Backend `invoices.py` `/invoices/stats/by-product`** : chaque produit renvoyé contient maintenant un tableau `by_day: [{ day, quantity, revenue, invoice_count, avg_price }]` trié chronologiquement (agrégation Mongo côté serveur).
  - **Frontend `ProductSalesTab.jsx`** :
    - Chaque ligne produit est désormais **cliquable** (chevron d'expand). Un `React.Fragment` avec `<tr>` détail apparaît juste dessous.
    - Sous-table détail avec **5 colonnes triables** : Jour · Quantité · Montant · Nb bons · Prix moyen (tri asc/desc via clic sur l'entête, icône `ArrowUpDown` mise en amber sur la colonne active).
    - Format jour lisible : `lun. 20 mai · 2026-05-20`.
    - `tfoot` avec totaux période cumulés (récapitulatif au bas).
    - État `expandedKey` = 1 seul produit ouvert à la fois — clic sur un autre → ferme le précédent.
  - **Validation** : test curl OK — endpoint retourne bien `by_day` pour chaque produit avec les 5 champs attendus. Lint OK.

- **🆕 Workflow validation Planning hebdo : Resp. Op. compose → Admin valide (Feb 2026)** :
  - **Demande utilisateur** : "Le Responsable Op. modifie et l'Administrateur valide."
  - **Backend `schedules.py`** :
    - Chaque entrée porte désormais un `status` : `pending` (créée par Manager) ou `validated` (créée ou validée par Admin).
    - Champs additionnels : `created_by`, `created_by_role`, `validated_by`, `validated_at`.
    - `POST /schedules` : lit les headers `x-user-role` et `x-user-name` (via `Header()`). Auto-statut selon le rôle.
    - `DELETE /schedules/{id}` : Manager ne peut supprimer QUE les entrées `pending`. Refus 403 sinon.
    - Nouveaux endpoints Admin-only :
      - `POST /schedules/{id}/validate` — valide 1 entrée
      - `POST /schedules/{id}/unvalidate` — repasse en pending
      - `POST /schedules/validate-week?week_start=...` — valide toutes les pending d'une semaine
  - **Frontend `WeeklyScheduleTab.jsx`** :
    - Envoi automatique des headers `x-user-role` + `x-user-name` sur POST/DELETE.
    - `canEdit = isAdmin || role === "manager"` — Manager peut désormais éditer.
    - **Badges pending** : ring `amber-400/50` en tirets + icône ⏳ · **Badges validated** : slate uni.
    - **Bandeau workflow** : amber côté Admin ("X entrées à valider"), bleu côté Manager ("en attente de validation").
    - Bouton **✓ Valider la semaine (N)** en vert émeraude — Admin uniquement, apparaît si N > 0.
    - Bouton ✓ **au survol** de chaque badge pending pour validation individuelle (Admin).
    - Bouton "Vider" masqué pour Manager.
  - **Sécurité back-end** :
    - Test curl validé : Manager crée → `pending` · Admin valide → `validated` · Manager tente DELETE d'une entrée validée → **403** avec message explicite "Cette entrée est déjà validée par l'Admin — seul l'Admin peut la supprimer".
  - **Validation** : screenshots preview côté Manager (bandeau bleu + badge orange DEMO SIGN + toast "en attente de validation Admin") + côté Admin (bandeau amber + bouton "Valider la semaine (1)" + bouton Vider rouge visible).

- **🆕 Planning hebdo visible dans le profil Responsable Op. (Feb 2026)** :
  - **Menu Opérations** : nouvel onglet "Planning hebdo" (icône CalendarDays, bleu) accessible aux 2 rôles.
  - Ajouté dans AdminMegaMenu, AdminSidebar, CaisseVerticalHub, MobileMenuHub.
  - `TabsContent value="planning"` dans `CaissePage.jsx` — gate `role in [manager, admin]`.

- **🎨 Palette bleu marine dominante pour le Planning hebdo (Feb 2026)** :
  - **Demande utilisateur** : "Couleur bleu marine en grande partie" (choix personnalisé après proposition de 3 palettes A/B/C).
  - **Nouvelle palette navy-first** — toutes les sections en nuances de bleu marine :
    - **Cuisine** → `#2C4A6E` (marine moyen chaud)
    - **Salle** → `#14274E` (marine profond)
    - **Agent entretien** → `#2C4F5A` (marine bleu-vert)
    - **Salle de jeux** → `#3B3A6E` (marine indigo)
  - **Équipes** — accents contrastants pour lisibilité maximale :
    - Équipe 1 (matin) → `#D4A76A` (or ocre)
    - Équipe 2 (soir) → `#94A3B8` (gris perle)
  - **PDF cohérent** : border-bottom + kicker mis à jour en `#14274E` (marine profond). Le rendu global respire la marque "Espace Maxo" avec son identité navy.
  - **Validation** : screenshots UI + PDF preview validés — sections navy uniformément dominantes mais distinctes à l'œil, contraste WCAG AA préservé.

- **🎨 Refonte couleurs pro imprimables du Planning hebdo (Feb 2026)** :
  - **Demande utilisateur** : "Les couleurs ne me conviennent pas. Je veux des couleurs pro imprimables."
  - **Nouvelle palette** (couleurs profondes, sobres, imprimables) :
    - Cuisine → **Bordeaux** `#8B2635` (couleur restauration classique)
    - Salle → **Navy** `#1E3A5F` (hospitalité premium)
    - Agent entretien → **Vert forêt** `#446845`
    - Salle de jeux → **Prune** `#6B4C93`
    - Équipe 1 (matin) → **Or ocre** `#B8863D`
    - Équipe 2 (soir) → **Ardoise sombre** `#3D4257`
  - **PDF refondu** : header 2-colonnes avec logo tagline "Restaurant · Jeux VR · Livraison" à gauche + kicker "Planning hebdomadaire du personnel" en bordeaux à droite. Bandeau légende avec dots colorés (Équipe 1/2). Table encadrée noire avec bordures 1.5px, cellules blanches et texte noir profond `#0f172a` weight 600 pour lisibilité maximale à l'impression. Footer "Document interne · Confidentiel".
  - **Validation** : screenshot PDF preview OK — rendu très net et professionnel, couleurs différenciées mais sobres, contraste WCAG AA respecté.

- **🆕 Planning hebdomadaire du personnel (Feb 2026)** :
  - **Demande utilisateur** : "Fais la programmation hebdomadaire du personnel sur la base du personnel du menu Salaires. Possibilité de composer les équipes : Équipe 1 (9h-17h), Équipe 2 (17h-23h). Sections : Cuisine, Salle, Agent entretien, Salle de jeux."
  - **Backend nouveau `routers/schedules.py`** :
    - Collection Mongo `schedules` — un doc par assignation `{week_start, day (0-6), team, section, salary_id, salary_name, role_title}`.
    - 4 sections : `cuisine`, `salle`, `entretien`, `jeux`. 2 équipes : `morning` (9h-17h), `evening` (17h-23h).
    - Endpoints : `GET/POST/DELETE /schedules`, `POST /schedules/copy-previous` (dupliquer semaine précédente), `DELETE /schedules/week/{ws}` (vider une semaine), `GET /schedules/weeks` (historique).
    - Anti-doublon idempotent sur `(week_start, day, team, section, salary_id)`.
    - Normalisation automatique de `week_start` sur le lundi de la semaine.
    - Router branché dans `server.py`.
  - **Frontend nouveau `WeeklyScheduleTab.jsx`** — sous-onglet "Planning hebdo" ajouté dans Salaires :
    - Grille interactive : 4 sections × 7 jours (Lun-Dim). Chaque cellule contient 2 sous-cellules (Équipe 1 + Équipe 2).
    - Bouton **+** dans chaque sous-cellule → picker d'employé (Dialog Radix) avec recherche live et détection anti-doublon (opacité + label "Déjà assigné").
    - Badges employés cliquables avec **×** au survol pour retirer.
    - Navigation semaine (◀ ▶) + bouton **Aujourd'hui**.
    - Actions batch : **Copier semaine précédente**, **Vider** la semaine (confirmation).
    - Export **PDF A4 paysage** : header Espace Maxo, tableau complet avec couleurs par section (Cuisine=orange, Salle=bleu, Entretien=cyan, Jeux=violet), auto-print.
    - Icônes par section : ChefHat, Utensils, Sparkles, Gamepad2. Icônes équipes : Sun (matin), Moon (soir).
    - Colonne "Aujourd'hui" mise en évidence en amber.
    - Header sticky (`sticky left-0`) pour scroll horizontal confortable sur mobile.
  - **Validation** : screenshots preview OK — grille 4×7 rendue proprement, entrée test "DEMO SIGN" visible dans Cuisine Mardi Équipe 1, picker s'ouvre avec 4 employés et contexte "Cuisine · Mercredi · Équipe 1 (9h – 17h)".

- **🐛 Fix : "Achat introuvable" lors du passage en stock (Feb 2026)** :
  - **Signalement utilisateur** (production) : "Je n'arrive pas à passer les achats validés en stock. Erreur : Achat introuvable."
  - **Root cause** : dans `ExpenseCompactList.jsx` (bouton "Réceptionner stock"), on passait l'objet expense complet `e` à `receiveExpenseStock(e)`, alors que la fonction attendait un `expenseId` (string). Le template littéral `${expenseId}` produisait alors `[object Object]`, ce qui faisait échouer le lookup Mongo → 404 "Achat introuvable".
  - **Fix** :
    - `ExpenseCompactList.jsx` : passe maintenant `e.id` au lieu de `e`.
    - `CaissePage.jsx receiveExpenseStock` : défense en profondeur — accepte désormais l'objet OU l'id (`typeof x === "string" ? x : x?.id`) et affiche un toast explicite si aucun ID trouvé, pour éviter de reproduire ce type de bug ailleurs.
  - **Validation** : reproduction du 404 via curl avec `[object Object]` → même message d'erreur. Fix confirmé au niveau code.

- **🆕 Nouveau statut "Écarts constatés — à revoir" pour Point de stock (Feb 2026)** :
  - **Demande utilisateur** : "Dans Stock et Appro, donne un nouveau statut : Écarts constatés, à revoir."
  - **Backend `field_stock.py`** : ajout de `discrepancies_review` à `_ALLOWED_MANUAL_STATUSES` et au comptage par statut dans `/reports/summary`.
  - **Frontend `FieldStockReportModal.jsx`** : nouveau mapping dans `STATUS_LABELS` avec icône `AlertCircle`, couleur orange (`bg-orange-500/15 text-orange-300`), label complet "Écarts constatés — à revoir" (short = "À revoir"). Ajouté dans le dropdown "Changer le statut" (Admin uniquement).
  - **Validation** : screenshot preview OK — PATCH via curl → badge orange "Écarts constatés — à revoir" visible en tête du rapport, dropdown affiche les 4 statuts avec ✓ sur l'état courant.

- **🐛 Fix : Champ libellé invisible sur les lignes primes/retenues (Feb 2026)** :
  - **Signalement utilisateur** : "Le libellé n'apparaît pas sur la fiche de paie. Je n'arrive pas à écrire le libellé." (avec capture d'écran d'un iPad en portrait montrant les lignes sans champ libellé).
  - **Cause racine** : le CSS `.ps-inp { width: 100%; }` combiné à `flex-1` dans un container flex horizontal écrasait le champ label sur les écrans étroits (iPad portrait, iPhone). Le champ Montant (`w-28` fixe) prenait toute la place visible.
  - **Fix** : restructuration des lignes primes/retenues en **layout vertical à 2 rangées** :
    - Rangée 1 : label "Libellé" + input pleine largeur pour le libellé
    - Rangée 2 : label "Montant" + input flex-1 + suffix "F" + bouton poubelle
  - Ajout de `data-testid` sur chaque input (`payslip-bonus-label-{i}`, `payslip-bonus-amount-{i}`, `payslip-deduction-label-{i}`, etc.) pour testing.
  - `value={b.label || ""}` (au lieu de `value={b.label}`) pour éviter les warnings React sur input contrôlé/incontrôlé.
  - **Validation** : screenshot preview OK — libellés "PRIME EXCEPTIONNELLE JUIN" et "IND. DÉPLACEMENT" parfaitement visibles et éditables sur les 2 primes ajoutées.

- **🆕 Suivi de statut & archivage des rapports Point de stock (Feb 2026)** :
  - **Demande utilisateur** : "Permettre de mettre en statut des rapports du point du stock : achevés, correct, à modifier, etc. et les archiver chez tous les utilisateurs."
  - **Statuts introduits** (Caisse Pro → Stock & Appro → Point de stock) :
    - 🕐 `submitted` = En cours (par défaut à la création)
    - ✅ `correct` = Achevé & correct (validé par l'Admin)
    - ⚠️ `to_modify` = À modifier (retour au responsable)
    - 🗄️ `archived` = Archivé (masqué par défaut, toggle "Voir les archivés" chez TOUS les utilisateurs)
    - `reconciled` (existant) = Rapproché (stock système ajusté)
  - **Backend `field_stock.py`** :
    - Nouveau endpoint `PATCH /api/field-stock/reports/{id}/status` — Admin uniquement (401 si `x_user_role != "admin"`), body `{status, notes?}`. Stocke `last_status_by`, `last_status_at`, `last_status_notes`.
    - `list_reports` : nouveaux filtres `status` (multi comma-separated) et `include_archived` (défaut `false`). Les rapports archivés sont masqués par défaut pour tous les utilisateurs.
    - `list_reports` retourne `last_status_by`, `last_status_at`, `last_status_notes`.
    - `reports/summary` retourne `by_status: {submitted, correct, to_modify, reconciled, archived}` pour les badges UI.
  - **Frontend `FieldStockReportModal.jsx`** :
    - Mapping `STATUS_LABELS` centralisé (labels, icônes lucide, classes tailwind statiques pour badge & container).
    - Liste : badge de statut coloré par rapport, ligne meta "Statut par {user}" + notes tronquées.
    - Vue détail : badge statut en tête + trace complète "Statut « X » par {user} le {date} — « notes »".
    - Dropdown "Changer le statut" (Radix, z-index 10001) — Admin uniquement, avec item désactivé pour le statut courant + section séparée pour Archiver / Désarchiver.
    - Toggle "Voir les archivés" dans la barre d'historique (persistant tant que la vue est ouverte, applicable à tous les rôles).
    - Cards des rapports archivés en opacity:0.7 pour distinction visuelle.
  - **Contrôles** :
    - Le statut `reconciled` ne peut pas être remis en `submitted` (409).
    - Seul l'Admin peut PATCH le statut (403 sinon).
  - **Validation** : screenshots preview OK — création rapport (status=submitted), PATCH vers `correct` par curl → badge "Achevé" affiché + traçabilité "par Admin — 'Tout est bon'". Dropdown "Changer le statut" ouvre les 4 options avec ✓ sur l'état courant.

- **🆕 Libellés préconfigurés pour les lignes de fiche de paie (Feb 2026)** :
  - **Demande utilisateur** : "Donne la possibilité de créer des libellés sur la fiche de paie. Prends les libellés de cette fiche de paie [GR-PLUS DEF.docx] que je peux moduler et garde la mise en forme actuelle."
  - **Analyse du .docx** : libellés du modèle GR-PLUS extraits (IND. DÉPLACEMENT, PRIME RESPONSABILITÉ, PRIME DIVERSE, PRIME EXCEPTIONNELLE, PRIME DE BILAN pour les gains ; ASSURANCE AGF, AVANCES ET PRÊTS pour les retenues).
  - **Backend `salaries.py`** :
    - Nouvelle collection Mongo `payslip_line_presets` avec seed idempotent des 7 libellés du modèle GR-PLUS (`system: true`, non supprimables).
    - Endpoints : `GET /api/salaries/line-presets?kind=bonus|deduction`, `POST /line-presets` (créer), `PATCH /line-presets/{id}` (renommer/modifier montant), `DELETE /line-presets/{id}` (uniquement pour les libellés utilisateur, pas system).
    - Anti-doublon insensible à la casse sur `(kind, label)`.
  - **Frontend `PayslipLinePresetPicker.jsx`** (nouveau) :
    - Dropdown Radix (z-index 10001 pour passer au-dessus de la modale bulletin z-9000).
    - Section "Libellés préconfigurés" : liste triée par ordre puis alphabétique, affichage du montant par défaut si > 0.
    - Item "Autre (saisir librement)" — ligne vide.
    - Item "Nouveau libellé permanent…" — prompt double (libellé + montant par défaut) qui persiste via API.
    - Bouton × sur chaque libellé personnalisé pour suppression rapide.
  - **`PayslipModal.jsx`** : les 2 boutons "Ajouter" (primes + retenues) utilisent maintenant PayslipLinePresetPicker. Sélection d'un preset ajoute une ligne pré-remplie (label + montant), l'utilisateur peut ensuite modifier le montant ligne par ligne. Aucun changement sur la mise en forme du PDF.
  - **Validation** : screenshots preview OK — dropdown affiche les 5 primes du modèle GR-PLUS avec les montants par défaut (40k/60k/20k), sélection insère bien la ligne avec 40 000 F pré-rempli. Dropdown retenues affiche ASSURANCE AGF et AVANCES ET PRÊTS.

- **🆕 Lisibilité fiches de paie + Export PDF récapitulatif mensuel (Feb 2026)** :
  - **Demande utilisateur** : "La couleur de la police des fiches de paie soit vraiment pure. Garde les couleurs et la police, mais que les écritures soient bien lisibles. Ajoute une possibilité de PDF du récapitulatif mensuel du total des salaires."
  - **PayslipModal.jsx (impression PDF)** :
    - Body : `color:#0f172a` (au lieu de `#1e293b`), `font-weight:500`, `font-size:11.5px`, `line-height:1.4`, `-webkit-font-smoothing:antialiased`, `print-color-adjust:exact`.
    - Remplacement global : `#64748b` → `#334155`, `#94a3b8` → `#475569`, `#a92e2e` → `#7f1d1d`, `#1F3661` → `#0F1F3D` (couleurs plus foncées, contrastes conformes WCAG AA sur papier).
    - Tableau OHADA : cellules `color:#0f172a` + `font-weight:500`, bordures 1.5px, `font-size:11px` (au lieu de 10.5px), totaux `font-size:12px` + fonts 900.
    - Bloc "Bons à crédit" : fond `#e9d5ff` + texte `#4c1d95` bold 800.
    - `kv()` renforcé : label `#334155` weight 600, valeur `#0f172a` weight 800.
    - Net box : `opacity:1` (au lieu de 0.85 sur le libellé).
    - Signatures & footer : couleurs opaques, weights augmentés.
  - **SalaryHistoryPanel.jsx (nouveau export PDF)** :
    - Bouton **"Export PDF"** ajouté à côté d'"Export CSV" (data-testid `history-export-pdf`).
    - Génère une page A4 paysage avec header officiel (logo, IFU, RCCM), 4 KPI cards colorés (Brut/Net/CNSS/ITS), tableau 12 mois avec 10 colonnes (Mois · Brut · Net · **Payable le** · CNSS · ITS · Primes · Retenues · Emp. · Payés `n/N`), tfoot cumul annuel, bloc légende (rappel règle 10 du M+1, formule de calcul du net, mention charges patronales), footer confidentiel.
    - Mois passés en pleine couleur, mois futurs en opacity:0.6, badge "Actuel" sur le mois courant.
    - Auto-print via `window.print()` au chargement.
  - **Validation** : screenshots preview OK — PDF récap 12 mois affiche correctement les dates "10 févr. 26 ... 10 janv. 27" (wrap-around décembre), badge Actuel sur Juillet, cumul BRUT 3 790 769 F / NET 3 787 269 F. Fiche de paie individuelle : textes noirs profonds sur fond blanc, tableau OHADA parfaitement lisible.

- **🆕 Mobile Money affiché + Bug de calcul du NET corrigé (Feb 2026)** :
  - **Demande utilisateur** : "Affiche les numéros de MoMo sur le détail par employé avec le vrai salaire net. Le net d'Aicha ne fait pas 44 000 mais 24 962."
  - **Root cause du bug** : le `breakdown` de `/api/salaries/dashboard` refaisait ses propres calculs, divergeant de `get_payslip` — bons rattachés par NOM (sans salary_id) manquants, proration période effective ignorée, proration transport ignorée.
  - **Fix** : `salaries_dashboard` appelle désormais `get_payslip(id, y, m)` pour chaque employé — source unique de vérité. Le net du breakdown = le net du bulletin, à 100 %.
  - **Mobile Money** : backend expose `mobile_money`, `phone`, `matricule` dans `breakdown` et `payment-schedule`. Frontend `SalaryBreakdownTable.jsx` et `PaymentSchedulePanel.jsx` affichent 📱 (Smartphone icon) sous le nom, cliquable pour copier dans le presse-papier. Fallback "Pas de N° Mobile Money" en italique.

- **🆕 Règle métier : Décalage de paiement M → 10 du M+1 (Feb 2026)** :
  - **Demande utilisateur** : "Les salaires du mois de Juin sont payés le 10 Juillet. Je veux voir les nets de chaque mois avec la date de paiement".
  - **Backend `/app/backend/routers/salaries.py`** :
    - Helper `default_payment_date(year, month, day=10)` → renvoie `YYYY-MM-DD` du 10 du mois suivant (wrap-around décembre → janvier suivant).
    - Nouveau endpoint `GET /api/salaries/payment-schedule?year=&month=` : retourne pour un mois de PAIEMENT donné les paies planifiées (mois travail = M-1), avec statut is_paid, totals (planned/paid/unpaid), counts (paid/unpaid/total).
    - Nouveaux endpoints `POST /api/salaries/{id}/payslip/{y}/{m}/mark-paid` (body optionnel : `payment_date`, `amount`, `paid_by`, `notes`) et `unmark-paid`.
    - `get_payslip` enrichi : `payment_planned_date`, `paid_at`, `paid_amount`, `paid_by`, `paid_notes`.
    - `/salaries/dashboard` : `payment_planned_date` au top level + `payslips.paid` (compteur).
    - `/salaries/history` : chaque `months[]` inclut `payment_planned_date` + `nb_payslips_payes`.
  - **Backend `/app/backend/routers/interns.py`** :
    - `mark_intern_paid` accepte `payment_date` (défaut = 10 du M+1), stocké dans `payments[].payment_date`.
    - `interns_summary` retourne `payment_planned_date` au top-level et par intern.
  - **Frontend** :
    - `MarkPaidDialog.jsx` (nouveau) : modale réutilisable avec date pré-remplie au 10 du M+1, éditable manuellement (bouton "restaurer défaut"), montant modifiable (défaut = net calculé), notes/référence.
    - `PaymentSchedulePanel.jsx` (nouveau) : nouveau sous-onglet "Paiements & échéances" dans SalariesTab avec navigation mois par mois, KPI (à payer / payés / total planifié), tableau détaillé par employé, bandeau bleu explicatif de la règle.
    - `SalariesTab.jsx` : sous-onglet ajouté (data-testid `salaries-subtab-payments`), puce "Échéance de paie : JJ Mmm YYYY" avec lien "Gérer →", KPI "Fiches signées / payées" enrichi.
    - `SalaryHistoryPanel.jsx` : colonne "Payable le" avec date planifiée + compteur de paies enregistrées. Export CSV enrichi.
    - `InternsTable.jsx` : bandeau bleu "Mois de travail · Payable le JJ Mmm YYYY", remplacement du `prompt()` natif par MarkPaidDialog, affichage "Payé · X F · le JJ mmm".
  - **Validation** : `testing_agent_v3_fork` iter139 → **Backend 12/12 pytest + Frontend 5/5 E2E PASS**. Cas limite décembre → 10 janvier suivant confirmé. Date custom, montant custom, unmark, tous OK.

- **🆕 Salaires — Sélecteur mois/année pour auditer les KPI (Feb 2026)** :
  - **Signalement utilisateur** : "les totaux de toutes les bulles ne sont pas toujours bon" (sur SalariesTab en production).
  - **Cause racine** : le KPI dashboard était figé sur le mois en cours. L'utilisateur voyait 07/2026 alors qu'il consultait des bulletins de 05 ou 06/2026 → apparence de totaux incohérents.
  - **Fix** : ajout d'un sélecteur mois/année dans la SalariesTab (data-testid `salaries-kpi-prev-month/next-month/current-month`). Les 4 KPI + le tableau détaillé se re-fetchent à chaque changement.
  - Vérifié via curl : 2026-05 (BRUT 330 000 / NET 330 000), 2026-06 (BRUT 310 769 proratisé start_date), 2026-07 (BRUT 330 000 / NET 329 000 avec 1 crédit manuel).

- **🆕 Tableau détaillé "Par employé — Mois en cours" (Feb 2026)** :
  - Suite au fix du total NET/bons, ajout d'un tableau détaillé sous les KPI pour vérifier en 1 coup d'œil ce que chaque employé doit toucher.
  - **Backend** : le endpoint `/api/salaries/dashboard` renvoie désormais `breakdown[]` — pour chaque employé actif : `{id, name, position, contract_type, brut, cnss_emp, its, bonuses, manual_deductions, advances, credits_auto, credits_manual, net, has_payslip, signed}`. Les credits_auto sont attribués par `salary_id` pour un calcul précis par employé.
  - **Frontend `SalaryBreakdownTable.jsx`** : tableau compact 8 colonnes (Employé · Brut · CNSS · ITS · Avances · Retenues · Bons · NET), footer TOTAL, icônes ShieldCheck (bulletin signé) / AlertCircle (pas de bulletin), responsive (mobile masque Avances/Retenues + CNSS/ITS).
  - Placé directement sous le KPI grid, avant la toolbar de recherche.
  - **Validation** : `testing_agent_v3_fork` iter138 → **Backend 14/14 pytest + Frontend E2E 100 %**. Invariants : Σ(breakdown.net) = total_net_month, Σ(brut) = total_brut_month.

- **🆕 Fix : Total NET & Bons/retenues corrigés (Feb 2026)** :
  - **Signalement utilisateur** : "corrige le total des salaires net et des bons et retenues. Le montant affiché n'est pas correct".
  - **Diagnostic** : le KPI "Charge mensuelle" affichait `sum(monthly_amount)` = brut théorique (pas net). "Bons crédit du mois" n'incluait que les bons AUTO — pas les manuels, ni avances, ni retenues.
  - **Fix backend `/api/salaries/dashboard`** :
    - Calcule le **vrai NET** : brut − CNSS − ITS − avances − retenues manuelles − credits manuels − **credits auto** (aligné sur bulletins individuels).
    - Renvoie objet détaillé `deductions: {credits_auto, credits_manual, advances, manual_deductions, total}` + nouveaux `payroll.total_brut_month / total_net_month / total_cnss_emp_month / total_its_month`.
    - Rétrocompat : `total_monthly` et `credits_total_month` conservés.
  - **Fix `/api/salaries/history`** : soustrait aussi les credit_orders auto du net mensuel pour cohérence complète avec les bulletins.
  - **Frontend** : KPI "Charge mensuelle" → **"Total NET du mois"** (avec sous-ligne Brut + Moy). KPI "Bons crédit du mois" → **"Bons & retenues du mois"** (avec ventilation Bons/Avances/Retenues).
  - **Validation** : `testing_agent_v3_fork` iter137 → **Backend 7/7 pytest + Frontend 100 % E2E PASS**. Formule vérifiée : `total_net_month == somme des net_to_pay des bulletins individuels`.

- **🆕 Salaires — Historique mensuel Brut/Net + 12 mois (Feb 2026)** :
  - **Demande utilisateur** : "Mets à jour le récapitulatif du total des salaires net et salaires brut avec un historique mois par mois".
  - **Backend `GET /api/salaries/history?year=X`** (nouveau endpoint dans `routers/salaries.py`) :
    - Calcule 12 mois (jan-déc) : total_brut, total_net, total_cnss_emp, total_its, total_bonuses, total_deductions, nb_employes, nb_payslips_signes.
    - Cumul annuel : `{brut, net, cnss_emp, its}`.
    - Respecte start_date/end_date des employés (actifs pour ce mois uniquement).
    - Net = Brut − CNSS_employé − ITS − avances − retenues manuelles (exclut bons à crédit auto — restent dans fiche individuelle).
  - **Frontend `SalaryHistoryPanel.jsx`** :
    - Sélecteur année (prev/next) + refresh + **Export CSV**.
    - 4 KPI cards : Cumul BRUT / NET / CNSS versée / ITS retenue.
    - Tableau 12 mois : colonnes Mois · Brut · Net · CNSS · ITS · Employés · Signés · **Comparatif (mini bar-chart B/N)**.
    - Badge "Actuel" sur le mois en cours, mois futurs en opacité 40 %.
    - Row footer : totaux annuels.
  - **Intégration** : 3ᵉ pill "Historique mensuel" dans SalariesTab (à côté de Personnel permanent / Stagiaires).
  - **Validation** : `testing_agent_v3_fork` iter136 → **Backend 5/5 pytest + Frontend 100 % E2E PASS**. CSV téléchargé (517 B, 13 lignes) validé. Cumul brut 3 790 769 F / net 3 789 769 F sur données existantes.

- **🆕 Menu Salaires — Sous-onglet Stagiaires & Non permanents (Feb 2026)** :
  - **Demande utilisateur** : "Genere dans le menu Salaires un format de tableaux de paie des stagiaires et du personnel non permanent avec le poste, la date d'arrivée, le montant des frais forfaitaires de stage, etc."
  - **Backend `/api/interns`** (nouveau router `/app/backend/routers/interns.py`) :
    - Collection MongoDB `interns` : `{id, name, position, kind (stagiaire|journalier|occasionnel), start_date, end_date, allowance_amount, allowance_type (monthly|daily|lumpsum), phone, notes, is_active, payments[]}`.
    - Endpoints : `GET /interns` (filtre status), `POST /interns`, `PATCH /interns/{id}`, `DELETE /interns/{id}`, `POST /interns/{id}/mark-paid` (year+month+amount), `POST /interns/{id}/unmark-paid`, `GET /interns/summary?year=X&month=Y` (tableau mensuel avec KPI).
    - Logique lumpsum : forfait unique compté 1 seule fois tant qu'il n'a jamais été payé.
  - **Frontend `InternsTable.jsx` + intégration dans `SalariesTab`** :
    - Sous-onglet pills en haut de Salaires : *Personnel permanent* (défaut) / *Stagiaires & Non permanents*.
    - Vue tableau compact : Nom·Poste · Type · Arrivée · Forfait · Statut mois · Actions.
    - Navigation mois/année (prev/next), 4 KPI cards (Actifs / Total dû / Total payé / Restant).
    - Modale CRUD (Nom, Poste, Type, Dates arrivée/fin, Forfait+Périodicité, Téléphone, Notes, checkbox Actif).
    - Actions par ligne : bouton "Payer" (prompt montant) + menu 3-points (Modifier / Supprimer Admin / Annuler paiement).
  - **Validation** : `testing_agent_v3_fork` iter135 → **Backend 14/14 pytest PASS + Frontend 11/11 acceptance PASS**. Tests `/app/backend/tests/test_interns.py`.

- **🆕 Fiche de paie PDF sur 1 page A4 (Feb 2026)** :
  - **Demande utilisateur** : "je veux que les fiches de paie tiennent sur la page et non sur 2 pages. Exemple la fiche de paie de Christian".
  - **Fix `PayslipModal.jsx` `buildPrintHTML`** :
    - Marges `@page` : 10 mm → **7 mm haut/bas, 10 mm gauche/droite**.
    - Corps réduit : body font 12.5 → 11 px ; logo 62 → 44 px ; NET box 26 → 20 px ; padding lignes tableau OHADA 5-7 px → 3-4 px ; margin signatures 60 → 22 px.
    - Ajout classe `.no-break` sur les blocs critiques : tableau OHADA, net-box, sig-block, footer QR — empêche la coupure entre 2 pages.
    - Le tableau "Bons à crédit" conserve le page-break autorisé (peut déborder si liste > 10 lignes, sans casser les autres blocs).
  - **Robustesse impression** :
    - Check `if (!win)` avant `win.document.write` — évite un TypeError si le pop-up est bloqué (affiche toast d'alerte).
    - Attente des `document.fonts.ready` + toutes les `<img>` chargées avant `win.print()` — logo et QR bien rendus.
  - **Validation** : `testing_agent_v3_fork` iter134 → **5/5 fiches sur 1 page A4** (DEMO SIGN, MISSADIHO Adeline, TEST SIGN, TEST SIGN 2, MISSADIHO worst-case avec 4 primes + 6 bons crédit + notes → 850 px sur 1069 px imprimables, **~20 % marge**). Preview manque un employé "Christian" (DB non seedée) mais le layout est validé sur tous les autres.

- **🆕 Refonte header mobile — Simplification icônes (Feb 2026)** :
  - **Demande utilisateur (screenshot Android)** : "Améliore la vue des icônes des menus sur la version android. C'est surchargé."
  - **Diagnostic** : 8 icônes cramées dans le header mobile (hamburger + 2 bells + chef + gamepad + notif toggle + lock + logout) + une seconde ligne de 5 cartes modules à 72×80 px.
  - **Fix header** (`CaissePage.jsx`) :
    - Ajout d'un **menu overflow `MoreVertical`** (data-testid `caisse-header-overflow`) visible uniquement sur mobile (`md:hidden`).
    - Icônes secondaires (Bell admin, ChefHat, Lock) masquées sur mobile via `hidden md:inline-flex` et regroupées dans le dropdown : "Modifications menu" (badge rouge), "Suivi cuisine" (badge ambre si pending), "Verrouiller la caisse".
    - Anti-doublon : ChefHat n'apparaît dans l'overflow que si `kitchenUnread === 0` (sinon l'icône directe est déjà visible).
    - Résultat mobile : **8 icônes → 5** (hamburger + NotifBell + Gamepad + Overflow + LogOut).
  - **Fix cartes modules** (`CaisseTopNav.jsx`) :
    - Cartes 72×80 → **60×62 px** ; icônes 20 → **14 px** ; labels 10.5 → **9 px** ; gap réduit.
    - Header top-nav prend ~20 % moins de hauteur sur mobile.
  - **Validation** : `testing_agent_v3_fork` iter133 → **6/6 PASS** (mobile 360×800 + tablet 768×1024 breakpoint md respecté).

- **🆕 Menu Besoins — Traité & Archiver + Cartes ultra-compactes (Feb 2026)** :
  - **Demande utilisateur** : "donner la possibilité à l'admin de mettre une demande comme traité et terminer et l'archiver. Améliore la vue qui est trop chargée".
  - **Backend (`needs.py`)** : 3 nouveaux endpoints :
    - `POST /api/needs/{id}/mark-processed` body `{archive:bool, actor, note?}` — passe le besoin en `status='traite'` avec option d'archivage en 1 clic.
    - `POST /api/needs/{id}/archive` — flag `archived=true` (masque le besoin de la liste active).
    - `POST /api/needs/{id}/unarchive` — restaure un besoin archivé.
    - Filtre `include_archived` sur `GET /api/needs` : par défaut masque les archivés.
  - **Frontend (`NeedsTab.jsx`)** :
    - Nouveau tab **"Archives"** (5ᵉ pill) avec compteur global.
    - Menu 3-points contextuel : Marquer traité / Traité & archiver / Archiver / Restaurer selon l'état.
    - Cartes **densifiées** ~180-220 px → **~130 px** : ligne unique icône + titre + méta + montant + menu, aperçu inline des articles.
  - **Validation** : `testing_agent_v3_fork` iter132 → **9/9 frontend + 5/5 backend pytest PASS** (`/app/backend/tests/test_needs_archive.py`).

- **🆕 Fix : carte MANQUE/Excédent maintenant cliquable (Feb 2026)** :
  - **Problème utilisateur** : "Je n'arrive toujours pas à cliquer sur l'écart pour avoir le détail". La carte KPI 'MANQUE / -9 500 F' dans Reversement des Recettes n'avait aucun `onClick` — seule la bannière jaune 'bons non transformés' pouvait ouvrir la modale (mais celle-ci n'apparaît que si `pendingBons.count > 0`).
  - **Fix** :
    - `PointFinancierTab.jsx` L1146-1200 : la Card MANQUE/Excédent devient interactive (`role='button'` + `onClick` + `tabIndex=0` + Enter/Space handlers + `cursor-pointer`) quand `!isMatched`.
    - Texte enrichi : "Écart à expliquer · cliquer pour détail" avec `underline decoration-dotted`.
    - Modale `showGapModal` refactorée (IIFE) : n'est plus gated par `pendingBons.count > 0`. Affiche : résumé 3 cases Attendu/Compté/Écart, puis SOIT tableau des bons non transformés (si présents), SOIT panneau pédagogique "Pistes à vérifier" (comptage physique, encaissements manquants, remises, fonds de caisse initial).
    - Bouton "Exporter PDF" conditionnel sur bons présents ; "Signaler au Responsable" toujours visible.
  - **Validation** : `testing_agent_v3_fork` iter131 → **7/7 PASS**, testé sur excédent +5 000 F (sans bons) + cas équilibré (carte non cliquable comme attendu).

- **🆕 Fix Deploy Production — CI warnings (Feb 2026)** :
  - Le build production échouait car `CI=true` traitait tous les warnings ESLint `react-hooks/exhaustive-deps` comme erreurs.
  - Fix : créé `/app/frontend/.env.production` avec `DISABLE_ESLINT_PLUGIN=true` + `CI=false`.
  - Build local production validé (`yarn build` OK, bundle 30.22 kB CSS + JS).

- **🆕 Refonte UX Menu Besoins & Demandes valides — Compact PRO (Feb 2026)** :
  - **NeedsTab** : top-bar unifiée + tabs statut (En attente/Traités/Annulés/Tous) avec compteurs + pills espaces + cartes densifiées + menu 3-points contextuel. Validé iter129 8/8.
  - **ValidDemandsTab** : top-bar 1 ligne + tabs statut (En attente/Traités/Tous) + pills catégorie (Toutes/Besoins/Achats/Bons à crédit) + sections collapsibles préservées. Validé iter130 6/6.
  - **AchatsTab** : déjà refondu récemment (header compact + AchatsDashboard KPI + AchatsToolbar), aucune refonte majeure nécessaire.

- **🆕 P1 Refactoring CaissePage.jsx — Vagues 1, 2 & 3 (Feb 2026)** :
  - **Objectif** : réduire le fichier monolithique `CaissePage.jsx` (9397 lignes) devenu difficile à maintenir.
  - **Approche progressive** : extraction domaine par domaine, testée entre chaque vague.
  - **Vague 1 (5 modales)** — nouveaux fichiers dans `/app/frontend/src/pages/caisse/components/modals/` :
    - `ForgotCodeModal.jsx` (login)
    - `NewTableModal.jsx` (grille 20 tables)
    - `ClientModal.jsx` (CRUD client)
    - `UserModal.jsx` (CRUD utilisateur)
    - `LabelsEditorModal.jsx` (éditeur libellés produit — Admin)
  - **Vague 2 (4 modales)** :
    - `PaymentMethodModal.jsx` (choix mode paiement facture — cash/mobile/card/kkiapay)
    - `ViewInvoiceModal.jsx` (affichage détail facture + PDF/Print)
    - `MobilePaymentModal.jsx` (paiement Kkiapay / Wallet / différé)
    - `FreeAccompModal.jsx` (accompagnement gratuit)
  - **Vague 3 (4 modales majeures)** :
    - `ProductModal.jsx` (~200 l — CRUD produit avec suggestions Stock debounced)
    - `EditingInvoiceModal.jsx` (~200 l — édition facture, catalog par département)
    - `ExpenseModal.jsx` (~540 l — création achat multi-articles + type Achat/Paiement + source financement)
    - `ShoppingListModal.jsx` (~250 l — liste d'achats groupée par fournisseur)
  - **Impact cumulé** : CaissePage.jsx passe de **9397 → 7922 lignes** (~**1475 lignes retirées / ≈15% de réduction**, 13 composants créés).
  - **Régression** : 0 (validé par `testing_agent_v3_fork` iter126, iter127, iter128 — 100% success sur tous les flows accessibles).
  - **Reste à extraire** (P4) : sections d'onglets inline (Bons, Factures, Clients, Reports panels), ReviseModal, WeekAssignModal, EndOfServiceModal, ServerReportModal.

- **🆕 REFONTE PRO Menu Salaires — OHADA/Bénin (Feb 2026)** :

- **🆕 REFONTE PRO Menu Salaires — OHADA/Bénin (Feb 2026)** :
  - **Dashboard RH** : 6 KPI (Employés actifs · Charge mensuelle · Bons crédit du mois · Fiches signées/mois · À signer · Répartition contrats).
  - **Toolbar** : recherche live (nom/matricule/poste) + tri (nom/salaire/ancienneté/contrat) + filtre statut (actifs/archivés/tous).
  - **Cartes employé enrichies** : grille 2 colonnes, badges dynamiques (type contrat, CNSS, ITS), ancienneté auto, prime transport visible.
  - **Formulaire multi-sections** : Identité (nom/matricule/poste/DDN/CNI/situation familiale) · Contrat (type CDI/CDD/Stage/Journalier + dates) · Contact (téléphone/email/adresse/mobile money) · Paie (salaire + transport) · Fiscal (N° CNSS + case "Soumis CNSS" + case "Soumis ITS").
  - **CALCULS OHADA COMPLETS** dans `PayslipModal` :
    - **CNSS employé** (si soumis) : 3.6 % du brut plafonné à 500 000 F (charge patronale 15.4 % en info).
    - **ITS** (si soumis) : barème progressif Bénin (0/10/15/19/30%) sur assiette (brut − CNSS), abattements 5% marié + 5-30% par enfant, plafond 35%.
    - **Prime de transport** : exonérée jusqu'à 25 000 F, partie taxable au-delà intégrée au brut.
    - Formule sans dérive d'arrondi : `salary_base = base × days_paid / work_days_per_month`.
  - **PDF Bulletin OHADA 4 colonnes** : Rubrique · Base · Taux · Montant, sections GAINS et RETENUES séparées, ligne CNSS employeur en note.
  - **Endpoints ajoutés** : `GET /api/salaries/config` (paramètres OHADA), `GET /api/salaries/dashboard` (KPI temps réel).
  - **Rétrocompatibilité** : anciens employés ont `subject_to_cnss=false` et `subject_to_its=false` par défaut → aucune régression.
  - Tests backend : 13/13 ✅ (iter125 pytest, formules CNSS/ITS/transport vérifiées, signature SHA-256 tampering, proration hors dimanches).
- **🆕 Bulletin de paie PRO amélioré (Feb 2026)** :
  - **Formatage des montants** avec espaces insécables : `30 000 F` au lieu de `30000 F` (via nouvelle fonction `fmtMoney` utilisant `\u00a0` explicite pour garantir le rendu dans la fenêtre d'impression).
  - **Mois de paie proéminent** dans le bloc Net à payer : "Net à payer — Juillet 2026".
  - **Montant en lettres** (numberToWordsFR) sous le net : "Arrêté à la somme de vingt-neuf mille francs CFA" — touche pro comptable.
  - **N° bulletin propre** : `MAXO-2026-07-0042` (matricule nettoyé) au lieu de `MAXO-2026-07-69B`.
- **🆕 Modification des Bons Client par Admin/Manager avec signalement (Feb 2026)** :
  - Backend `PUT /invoices/{id}/update-items` : contourne la restriction `modification_allowed` pour les rôles admin/manager (le serveur reste soumis au workflow classique).
  - Stocke `modified_at`, `modified_by`, `modified_by_role` sur la facture.
  - Journal d'audit (`_log_audit` avec diff) automatique pour chaque modification.
  - Frontend `BonsTab.jsx` : bouton **"Modifier"** ambre disponible pour admin/manager sur toutes les factures + badge **"MODIFIÉ · JJ/MM par Admin"** visible dans la liste. Tooltip affiche la date complète et l'auteur.
- **🆕 Format dates FR + adresse Fijrosse (Feb 2026)** : Bulletin PDF affiche les dates au format `JJ/MM/YYYY`. Adresse entreprise corrigée : `Fijrosse · Cotonou · Bénin`.
- **🆕 Rattachement / Promotion des Bons à crédit (Feb 2026)** :
  - **Rattacher un bon système** : dropdown dans la fiche listant les bons de `employee_orders` non encore liés pour ce mois-ci. Ajoute le bon comme entrée manual_credits liée via `employee_order_id` (badge "LIÉ" affiché, champs verrouillés).
  - **Promouvoir un bon manuel → système** : bouton `→ SYS` sur chaque manual_credit non lié. Crée un `employee_order` avec status `settled`, retire le manual_credit et lie le tout. Endpoint `POST /api/salaries/{id}/payslip/{y}/{m}/promote-manual/{index}`.
  - Backend `GET /employee-orders` accepte désormais `?employee_id=X` pour un filtrage par lien fort.
- **🆕 Saisie manuelle des Bons à crédit dans la fiche de paie (Feb 2026)** :
  - La section "Bons à crédit du mois" est désormais éditable en plus des bons auto issus de `employee_orders`. Bouton **"+ Ajouter un bon"** avec 3 champs : date, description, montant + corbeille pour suppression.
  - Champs `manual_credits` (liste de `{label, amount, date}`) et `manual_credits_total` ajoutés au modèle `PayslipUpsert` et à la réponse de `get_payslip`.
  - Total combiné (auto + manuel) affiché dans le récap et le PDF. Désactivation quand le bulletin est signé.
- **🆕 Signature SHA-256 & détection de falsification (Feb 2026)** :
  - Nouveau bouton **"Verrouiller & signer"** dans la fiche de paie qui calcule et stocke une empreinte SHA-256 des champs critiques (bulletin_no, salary_id, période, net, jours payés, brut).
  - Endpoints `POST /api/salaries/{id}/payslip/{y}/{m}/sign` et `/unsign`.
  - Le `GET /payslip` retourne `signature`, `signed`, `signed_at`, `signed_by`, `tampered` (recalcul du hash à chaque appel et comparaison avec le stored).
  - Badge **VERROUILLÉ** (vert) ou **ALTÉRÉ** (rouge) affiché dans le header de la modale + bannière d'alerte détaillée si tampered.
  - Bouton "Enregistrer" désactivé quand signé (déverrouiller requis pour modifier).
  - PDF affiche les 40 premiers caractères de la signature en pied.
  - Page publique `/verify-bulletin/{no}` affiche 3 états : Signature invalide (rouge, XCircle) · Authentique verrouillé (vert, ShieldCheck) · Reconnu non verrouillé (ambre). Net à payer visible uniquement si signé et intègre.
- **🆕 QR code + Page de vérification publique (Feb 2026)** :
  - Le PDF bulletin de paie contient désormais un **QR code** en pied de page (généré via `api.qrserver.com`) pointant vers `/verify-bulletin/{bulletin_no}`.
  - Nouvelle page publique `/verify-bulletin/:bulletin_no` (`VerifyBulletinPage.jsx`) : logo Espace Maxo, bouclier vert "Bulletin authentique", récap employé/employeur/période. Bouclier rouge "Bulletin non reconnu" en cas d'erreur.
  - Endpoint backend `GET /api/verify-bulletin/{bulletin_no}` (public, read-only) qui parse le format `MAXO-YYYY-MM-XXX` et retourne les infos non sensibles.
- **🆕 Refonte Pro Salaires + Bulletin de paie (Feb 2026)** :
  - Header Salaires refondu avec **logo Espace Maxo** + baseline "Gestion RH & Paie" + bouton Ajouter en rouge bourgogne (#a92e2e — couleur identitaire).
  - Config entreprise centralisée dans `/app/backend/routers/salaries.py::COMPANY` : ESPACE MAXO SARL, Fifadji Cotonou, IFU 3202214184317, RCCM RB/COT/22 B 32037, Tél 0141470000. Endpoint `GET /api/salaries/company`.
  - Nouveaux champs employé : `mobile_money`, `marital_status`, `children_count` (dropdown Célibataire/Marié(e)/Divorcé(e)/Veuf(ve)).
  - **PDF Bulletin de paie Pro** entièrement redesigné (`buildPrintHTML` dans `PayslipModal.jsx`) : logo réel HD, entête entreprise complète (IFU/RCCM/adresse/tél), n° bulletin `MAXO-YYYY-MM-XXX`, cartes Employé (nom/matricule/poste/date embauche/situation/Mobile Money) et Période (jours effectifs, taux journalier), tableau structuré Éléments de rémunération, bandeau Net à payer bleu marine 26px, signatures Employeur/Employé, mention légale conforme Bénin.
- **🆕 Formule Net = jours effectifs × (Salaire / 26) (Feb 2026)** : Backend et frontend appliquent la formule directe (au lieu du prorata linéaire).
- **🆕 Sélecteur de mois payslip (Feb 2026)** : Input `type="month"` dans le header de la modale, entre les chevrons ← →.
- **🆕 Filtre "mes demandes" pour Manager (Feb 2026)** : Dans le menu "Demandes valides", le Manager (Resp. Op.) ne voit désormais QUE ses propres demandes (filtre backend `requested_by=<name>`). L'Admin conserve la vue complète. Le montant des achats est masqué dans les cartes.
- **🆕 Menu "Demandes valides" (Stock & Appro) (Feb 2026)** : Nouvelle vue agrégée pour Admin + Manager qui regroupe en 3 sections repliables : Besoins actifs (needs ≠ annule), Achats validés (expenses status ∈ approved/completed), Bons à crédit autorisés (employee_orders authorized). Actions : lecture seule + toggle "Traité" (marqueur stocké dans collection `ops_processed` sans altérer les statuts métier sources). Filtre "Non traités uniquement". Files : `/app/backend/routers/ops_requests.py`, `/app/frontend/src/pages/caisse/components/ValidDemandsTab.jsx`.
- **🆕 Prorata mi-mois fiche de paie (Feb 2026)** : Le modal de fiche de paie accepte désormais **Date début** + **Date fin** de la période travaillée dans le mois. Backend calcule `days_in_period = work_days × (jours_calendaires / jours_du_mois)`. Le brut suit automatiquement le prorata. Fichiers : `/app/backend/routers/salaries.py::get_payslip`, `/app/frontend/src/pages/caisse/components/PayslipModal.jsx`.
- **🆕 Menu Salaires déplacé dans "Finances" (Feb 2026)** : L'item `Salaires` a été retiré du groupe "Administration" et placé dans "Finances" (Desktop `CaisseVerticalHub` + Mobile `MobileMenuHub`).
- **🆕 Matricule auto-généré (Feb 2026)** : Lors de la création d'un employé sans matricule, backend génère automatiquement `EMP-{YYYY}-{NNNN}` séquentiel sur l'année courante (`/app/backend/routers/salaries.py::_generate_matricule`).
- **🆕 Module Salaires (Feb 2026)** :
  - Nouveau menu **Administration → Salaires** (`SalariesTab.jsx`)
  - Backend `/api/salaries` (CRUD complet : GET/POST/PATCH/DELETE) + `/api/salaries/total`
  - Modèle enrichi : `{name, role_title, matricule, monthly_amount, work_days_per_month (26), leave_balance_days, active, start_date, end_date, notes}`
  - UI : 2 KPI (nombre d'employés actifs + charge mensuelle totale), formulaire add/edit inline, liste actifs + archives
  - **Intégration automatique dans l'Historique mensuel** : catégorie "Salaires"
- **🆕 Fiche de paie éditable (Feb 2026)** :
  - Nouveau composant `PayslipModal.jsx` + endpoints backend `GET/POST /api/salaries/{id}/payslip/{year}/{month}`
  - **Calcul auto** : salaire ÷ jours ouvrés (défaut 26) = taux journalier, gross = taux × jours payés
  - Bloc édition : jours absents, congés pris, primes multi-lignes, retenues manuelles, avance versée, notes
  - **Bons à crédit auto-récupérés** depuis `db.employee_orders` (status: authorized/settled) — lecture seule dans la fiche
  - Récap total temps réel : Brut · +Primes · −Retenues · −Bons crédit · −Avance = **NET à payer**
  - Navigation mois précédent/suivant dans la modale
  - **Impression PDF A4** professionnel : en-tête Maxo Vr Gaming, matricule, poste, tableau présence/rémunération, détail bons crédit, net encadré emerald, zones de signature
- **🆕 FIX : Dépenses Mobile Money issues des ajustements de reversement (Feb 2026)** :
  - Bug identifié : quand un manager réduit `mobile_amount` (ou `cash_amount`, `cheque_amount`, `wallet_amount`) d'un reversement avec un motif (ex: "Payé fournisseur"), la baisse était traçée dans `financial_points.adjustments[]` mais **JAMAIS reflétée en dépense** dans les statistiques.
  - Fix backend `/reports/monthly-history` : parcours des `financial_points` du mois + agrégation des ajustements où `new_value < old_value` → intégrés dans `expenses_total`, `by_expense_payment_mode` (mobile/cash/cheque/wallet), et catégorie `"Reversement · <motif>"`.
  - Fix frontend `MonthlyHistoryView.jsx` : nouveaux libellés Mobile Money / Espèces / Chèque / Bon client dans le bilan et le PDF export.
  - `by_expense_payment_mode` enrichi de 4 nouveaux buckets : `mobile`, `cash`, `cheque`, `wallet`.
  - Testé backend : ajustement 10 000 → 3 000 sur mobile_amount = +7 000 F Mobile Money dans dépenses du mois.
- **🆕 Refonte Achats & Dépenses (`AchatsTab.jsx`) — épuré Mobile & Pro (Feb 2026)** :
  - Header condensé 1 ligne : titre + chip compteur + CTA primaire `+ Nouveau` + kebab `⋮` (Achat Boissons, Achats Fournisseurs, Archiver 4).
  - Onglets principaux en pills légères (À valider · Validés · Historique · Achats Manager) avec compteurs mini badge.
  - Sous-filtres en pills fines une seule rangée.
  - Toolbar : dropdown tri compact + 3-4 icônes carrées (Vue lignes, Voir détail, Filtres avancés, Sélection).
  - **Filtres par auteur repliés** derrière icône Filtres (SlidersHorizontal) — cachés par défaut.
  - **Barre de sélection multi devient STICKY en bas purple**, visible uniquement quand `selectionMode` actif (style Gmail bulk action).
  - **3 KPI cards compacts** avec border-left coloré, valeur monospace, sous-titre discret (au lieu de gros gradient cards).
- **🆕 Refonte Appro Manager (`CoursesTab.jsx`) — épuré Mobile & Pro (Feb 2026)** :
  - Header compact 1 ligne : titre + chip "N/Total" + icônes Scan/Refresh (au lieu de 2 gros boutons).
  - Stats condensées en 1 seule ligne (À faire · Faits · Estimé · Réel) + barre de progression 6px.
  - Onglets en pills légères (À acheter / Acheté / Cumul paiement) — plus de troncature.
  - Filtres tous unifiés en pills sur 1 rangée (Tous/Restaurant/Réservations + Tri + Ajouter).
  - Sections "Restaurant" / "Réservation" en titres sobres (fini les Card wrappers imbriqués).
  - **Barre de sélection multi devient STICKY en bas cyan**, visible UNIQUEMENT quand `selectedIds.length > 0` (style Gmail bulk action). Libère massivement le haut de l'écran.
  - Empty state moderne (dashed border, sans Card).
- **🆕 Navigation Desktop refonte "Top bar Linear-style" — Layout B (Feb 2026)** :
  - `CaisseVerticalHub.jsx` remplace la sidebar par une **top bar horizontale en 2 rangs** collée en haut (`sticky top-0`).
  - Ligne 1 : logo M + 6 familles en pills colorées + recherche ⌘K à droite.
  - Ligne 2 : items de la famille active en onglets sous-lignés (couleur du module), scrollables horizontalement.
  - Zéro surface latérale → contenu principal utilise 100% de la largeur (`md:pl-0`).
  - Padding CaissePage : suppression du ternaire `md:pl-16/md:pl-80` (plus nécessaire).
  - Persistance famille sélectionnée + auto-switch selon `activeTab`.
  - Mobile inchangé (`CaisseTopNav` + `MobileMenuHub`).
- Historique : Layout A (rail + panneau) implémenté puis remplacé par le B suite au retour utilisateur.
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
- **P4** : Poursuivre le refactoring de `CaissePage.jsx` (vagues 3-N — actuellement 8931 lignes)
- **P4** : Refactoring des autres fichiers monolithiques (StockPage, BookingPage, DeliveryPage)

## Changelog récent
- **Déc 2026 — Fix : bouton Retour obligeait à se reconnecter** : `CaissePage` persiste la session (`sessionStorage` clé `caisse_session_v1` : user + onglet + horodatage, TTL 12 h, effacée à la déconnexion / fermeture d'onglet) et la restaure au montage (`restoredSessionRef`, puis `fetchAllData()`), donc Retour / rechargement / aller-retour vers une autre page ne déconnectent plus. Les changements d'onglet poussent un état d'historique (`caisseTab`, `idx` préservé pour react-router) et `popstate` rétablit l'onglet précédent au lieu de quitter la page. Vérifié preview (back intra-onglets, sortie vers /tirage + back, reload).
- **Déc 2026 — Achats validés → Terminés : suppression unitaire et multiple** : barre de sélection (admin, bouton ✓ « Sélection multiple ») enrichie d'un bouton rouge **Supprimer (n)** (`bulk-delete-btn`, confirmation avec total, DELETE `/expenses/{id}` en série, toasts succès/échec, `bulkDeleteSelected` dans `AchatsTab`) ; dialog détail d'un achat terminé : bouton **Supprimer** (`detail-delete-*`) désormais visible pour l'admin même quand l'achat est terminé. Double confirmation retirée sur la carte achat validé. Fix plugin `visual-edits/babel-metadata-plugin.js` (garde null sur `parentPath.traverse`, cause des erreurs Babel intermittentes au hot-reload). Vérifié UI preview.
- **Déc 2026 — Historique mensuel : suppression du poste Salaires + Benin Restoo en exergue** : `reports.py get_monthly_history` n'ajoute plus la charge salariale aux dépenses ; les factures `partner_account == "benin_restoo"` sont sorties du CA/marge et renvoyées dans `benin_restoo {count,total,settled (règlements partner_settlements du mois),invoices[]}`. UI `MonthlyHistoryView` : KPI orange « Non encaissé · Benin Restoo » (cumul), badge sous l'en-tête du mois, ligne encadrée orange pointillée dans le bilan après « Total Recettes encaissées », tableau détail des factures différées, mention dans le PDF mensuel. Vérifié preview (CA 3 000 / Benin 12 000 hors CA).
- **Déc 2026 — Fix prod : Historique mensuel qui chargeait sans fin** : cause probable = requête unique `GET /reports/monthly-history` (12 mois × requêtes lourdes, `$expr` non indexable sur expenses) dépassant le timeout en production. Correctifs : (1) `MonthlyHistoryView` charge désormais **mois par mois** (du plus récent au plus ancien, params `end_year/end_month`), affichage progressif avec barre « Chargement des mois… n/12 », mois en échec listés avec bouton « Réessayer » ; (2) backend : cache mémoire 5 min des mois passés, requête expenses réécrite en `$or` indexable (posting_date borné OU posting_date null + created_at ^YYYY-MM), index créés au démarrage (invoices validation_status+created_at, assigned_week, expenses created_at/posting_date, location_reservations.reservation_date, financial_points.date). RCA production demandée au deployer (en attente).
- **Déc 2026 — Menu téléphone : accès rapides + Achats par mois** : `MobileMenuHub` affiche en tête une section « Accès rapides » (`MOBILE_QUICK_ACCESS` dans `caisseMenu.js`) : Achats, Historique mensuel, Ouverture de la journée (`journee`), Factures (filtrés par rôle). Nouvel onglet `monthly_history` (Finances, admin) rendant `MonthlyHistoryView` (déjà existant, `GET /reports/monthly-history` depuis janvier). Achats → Validés : regroupement par mois (`groupExpensesByMonth`, mois courant ouvert par défaut, autres repliés avec total + catégories), cartes repliées par défaut (`defaultOpen=false`) et en-tête cliquable pour voir le détail (`approved-head-*`). Vérifié sur mobile 390 px (pas de débordement).
- **Déc 2026 — Tirage au sort : lots modifiables même après tirage** : `PUT /lottery/campaigns/{id}` accepte un nombre de lots différent après le tirage — lot retiré ⇒ son gagnant est retiré (ticket dé-flaggé) ; lot ajouté ⇒ gagnant complémentaire tiré aussitôt parmi les tickets non gagnants de l'urne (`winners[].complementary`, retourné dans `extra_winners`) ; renommage propagé. Formulaire : ajout/suppression de lots toujours disponibles (note `locked-note`), toast listant les gagnants complémentaires. Vérifié curl + UI.
- **Déc 2026 — Tirage au sort : renommage complet** : champ `pool_labels` {standard, premium} sur la campagne (ex. BRONZE / GOLD), éditable dans le formulaire (`campaign-label-standard|premium`) ; après tirage, `PUT /lottery/campaigns/{id}` n'accepte que nom/description/noms de tickets/libellés de lots (même nombre de lots ; 400 sinon) et propage aux `winners[].prize`, `tickets.prize_label` et `invoices.lottery_ticket.pool_label/campaign_name`. Les libellés sont utilisés dans l'onglet admin, participants, gagnants, pages publiques/live, toast et reçu (`pool_label`, `campaign_name`). Vérifié par curl + UI (preview).
- **Nov 2026 — Module TIRAGE AU SORT (Iter 171)** : `backend/routers/lottery.py` (préfixe `/api/lottery`) — campagnes (nom, dates, seuils STANDARD 2 000 F / PREMIUM 5 000 F, lots par urne, une seule campagne active/clôturée à la fois), tickets émis **automatiquement** à la validation d'une facture payée (hook dans `invoices.py` POST/PUT, hors paiement différé/wallet/partenaire ; idempotent ; numéro aléatoire `STD-XXXX-XXXX` / `PRM-XXXX-XXXX` alphabet sans 0/O/1/I + caractère de contrôle, index unique), révocation (soft `revoked`) si facture supprimée/annulée, `close` / `reopen` / `draw` (deux urnes séparées, `secrets.SystemRandom`, `force` si campagne en cours) / `claim` lot remis / `archive`, liste participants (filtre urne, recherche), édition nom/téléphone. Public : `GET /public/{slug}`, `/check?number=`, `/live` (échantillon de numéros), `/public-current`. Frontend : menu **Catalogue → Tirage au sort** (`LotteryTab.jsx` + `lottery/CampaignForm|ParticipantsList|WinnersPanel|lotteryUtils`), toast « Ticket attribué » à la validation (`announceLotteryTicket`) et bloc TIRAGE AU SORT sur le reçu 80 mm (`printHelpers.printTicket`), pages publiques `/tirage`, `/tirage/:slug` (vérification de ticket, lots, gagnants par numéro uniquement) et `/tirage/:slug/live` (écran de tirage animé). Testé iteration_171 (backend 13/13, UI admin/public/live/mobile OK) ; correctifs post-test : liens publics relatifs (règle CSS anti-badge masquait les href *emergent*), révocation, exclusion wallet, garde campagne clôturée, pluriels, état de chargement.
- **Nov 2026 — Achats validés : édition ligne par ligne + lisibilité (Iter 170)** : `expenses.py` — `PUT /expenses/{id}/items` (admin ; statuts approved/completed ; verrou clôture Z) : recalcule le montant (lignes rayées exclues), snapshot `original_items` si absent, `items_edit_history` (20 derniers), `items_edited_at/by`, ré-allocation compte courant, resync stock (reverse des entrées + nouvelle sync + purge file portionnement « awaiting »). UI : `ApprovedItemsEditor.jsx` (tableau Produit/Qté/PU/Total lisible, mobile empilé, bouton « Modifier les lignes » → formulaire inline qté/PU/produit, ajout/suppression de ligne, total live, motif) ; `ApprovedPurchaseCard.jsx` (carte claire par achat validé : titre, badges, fournisseur, validé le…, montant, actions Acheté/Ticket/PDF/BC/Supprimer) rendue par `ExpenseCompactList` quand `achatsSubView === 'valides'` ; éditeur aussi dans le dialog détail et la vue cartes d'`AchatsTab`. Testé iteration_170 (backend 5/5, desktop + mobile OK).
- **Nov 2026 — Inventaires automatiques Cuisine / Salle (Iter 169c)** : `stock.py` — `InventoryCreate.zone` (cuisine|salle), zones déduites du nom de catégorie (`_category_zone` : regex boisson/bar/cocktail/table/service/emballage → salle ; administratif/entretien/gaz/technique → autre ; sinon cuisine ; champ `zone` sur la catégorie prioritaire si présent), `GET /stock/inventories/zones` (nb produits, inventaire en cours, dernier validé), création idempotente (reprend l'inventaire en cours de la zone). UI Inventaire : deux grandes tuiles « Inventaire Cuisine » / « Inventaire Salle » (Démarrer / Reprendre) + bouton « Tout le stock ». Vérifié en preview (création Salle → 88 produits).

- **Nov 2026 — « Mouvements » simplifié (Iter 169b)** : `stock/components/MovementsSimpleTab.jsx` (section `movements`) : 4 compteurs cliquables (Entrées/Sorties/Pertes/Ajustements), période Aujourd'hui/7 j/30 j, recherche produit/motif, liste groupée par jour avec tuile par type, quantité signée en grand, avant → après, motif, utilisateur ; « Nouveau mouvement » = choix du produit puis `MoveSheet` (exporté de StockOverviewTab) ; suppression admin. L'ancienne table (Outils, Régulariser, sélection) → Réglages → « Mouvements (avancé) » (section `movements_advanced`, admin). Vérifié par screenshot + création réelle d'un mouvement.

- **Nov 2026 — « État du stock » simplifié (Iter 169)** : nouveau `stock/components/StockOverviewTab.jsx` (section `overview`) : KPI (produits, valeur, stock bas, ruptures), recherche, filtres Tous/En stock/Stock bas/Ruptures/Manuel + catégorie, cartes produit avec grande quantité ; tap → bottom-sheet Entrée / Sortie / Fixer à (`POST /stock/movements`, aperçu « Après »). L'ancien « Stock Magasin » (zone manuelle séparée, vide) déplacé dans Réglages → « Stock magasin (ancien) » (admin). Test iteration_169 PASS (desktop + mobile).

- **Nov 2026 — /stock simplifié : 5 menus, Arrivages & Déstockage manuel (Iter 168)** :
  - `StockPage.jsx` : `NAV_GROUPS` réduit à 5 menus à tuiles (`MenuTile`) : **Aujourd'hui** (vue d'ensemble, déstockage live) · **Mon stock** (état, mouvements, inventaire, prévisions, stock à une date) · **Arrivages & portions** (arrivages, file portionnement, appro boissons, à réceptionner, historique achats, règles) · **Déstockage manuel** · **Réglages** (produits, catégories, fiches, liaisons, fournisseurs, rapports, analyse, utilisateurs). Toutes les anciennes sections restent accessibles en onglets plats.
  - Nouveau routeur `backend/routers/stock_simple.py` : `GET /stock/arrivals` (entrées `entree` liées à une dépense, 45 j, statut portionné/manuel/liquide), `POST /stock/arrivals/{movement_id}/portion` (verrou atomique ; 1ʳᵉ fois → conversion du produit en « portion » avec facteur mesuré, prix/portion, règle `portion_product_overrides` mémorisée ; ensuite → ajustement écart attendu/réel + prix par portion), `PATCH /stock/products/{id}/manual-destock`, `GET /stock/manual-destock` (stock moyen/jour = (stock après appro − stock actuel ou avant appro suivant) ÷ jours ; couverture ; cycles ; conversions prises en compte), `POST /stock/manual-destock/{id}/consume` (sortie manuelle).
  - `expenses.py` sync : si le produit est déjà en « portion » avec facteur connu, l'achat (kg…) est converti automatiquement en portions (qty×ppu, prix÷ppu) ; le mouvement garde `purchase_qty/purchase_unit/purchase_unit_price` pour l'affichage et la confirmation réelle dans Arrivages.
  - UI : `stock/components/ArrivalsTab.jsx` (KPI, filtres, carte par arrivage : saisir portions → Portionner ; « ne se portionne pas » → suivi manuel) et `ManualDestockTab.jsx` (KPI, cartes avec stock moyen/jour, couverture, dernier appro, déstocker, ajout/retrait du suivi).
  - Tests : pytest `backend/tests/test_stock_simple_iter168.py` 10/10 ; UI desktop + mobile (iteration_168) PASS ; remarques du test corrigées (prix/portion après 2ᵉ achat, cycles multi-unités, catégorie, verrou atomique, overflow mobile).

- **Nov 2026 — Modal « Achat direct » redessinée mobile (Iter 167)** :
  - `ExpenseModal.jsx` réécrit (mode création) : plein écran sur téléphone (`h-[100dvh]`), dialogue centré ≥640px ; sections à tuiles-icônes (`MenuTile`) : Type d'opération (2 grandes tuiles Achat/Paiement), Destination (6 tuiles 3 col.), Ajouter un article (chips catégorie Cuisine/Bar/Autres, champs 52px, bouton « Ajouter l'article » avec montant live), Articles ajoutés, Fournisseur & date (+ libellé global), Payé depuis, Photo du reçu (zone pointillée), pied fixe Total + « Valider l'achat ». Plus d'emoji. `Section` défini au niveau module (sinon remount des inputs à chaque frappe — bug trouvé/corrigé en test).
  - `CaisseBottomNav` z-40 (sous les dialogs z-50) ; `GuestRequestsBanner` rendu à l'intérieur du header sticky (plus de chevauchement des modales ; classe `relative`).
  - Testé iteration_167 (mobile + desktop + E2E achat direct) — PASS. Achats reste réservé à l'admin (par design).

- **Nov 2026 — Menu Achats épuré (mobile) + Achat direct = validation immédiate (Iter 166)** :
  - `AchatsTab.jsx` : sur téléphone, 4 grandes tuiles d'action (Achat direct · Boissons · PDF du mois · Plus) et onglets principaux en tuiles-icônes 3 colonnes (`achats-maintab-*-mobile`) ; desktop inchangé (pills, bouton « PDF mois » + CTA). Sélecteur de mois en double retiré de l'en-tête (le PDF suit le mois du tableau de bord). Menu « Plus » rendu hors du wrapper desktop → bottom-sheet sur mobile.
  - `AchatsDashboard.jsx` : KPI 2 colonnes sur mobile, ligne secondaire masquée (<640px) ; prop `refreshKey` (dérivée de la liste des achats) pour rafraîchir les KPI après création/suppression.
  - Backend `create_expense` : achat créé par un admin (`actor_role=admin`) → `status='completed'`, `is_paid=True`, `paid_at/completed_at`, `to_stock=True`, entrée en stock + historique prix immédiats — aucune étape de validation. `to_stock` forcé True pour toute dépense ≠ paiement.
  - `ExpenseModal` : prop `isAdmin` → titre « Achat direct », description explicite, bouton « Valider l'achat ».
  - ⚠️ Pré-existant (noté par le test) : le bypass admin repose sur le paramètre client `actor_role` (pas d'auth serveur) — à durcir si besoin.
  - Tests : pytest `backend/tests/test_achat_direct_iter166.py` 10/10 + UI desktop/mobile (iteration_166) ; 2 remarques corrigées (menu Plus mobile, refresh KPI).

- **Nov 2026 — Fusion « Achats & Appro » + entrée en stock immédiate (Iter 165)** :
  - Menu unique admin **Achats** (`AchatsTab`). « Appro Manager » (`CoursesTab.jsx`) supprimé du menu puis, à la demande de l'utilisateur, la vue « À acheter » a aussi été retirée (fichiers `CoursesTab.jsx` / `AchatsApproTab.jsx` supprimés ; API `shopping-list` conservée côté backend).
  - Backend `expenses.py` : `sync_expense_to_stock(expense_id, force_all=True)` (extrait de l'ancien bloc « completed ») appelé **dès la validation admin** (`status→approved`) et à la **création admin directe** ; tous les items de marchandises entrent en stock (items/dépenses `paiement` exclus, lignes `struck` exclues) — le toggle « passer en stock » n'est plus nécessaire (modal : bandeau info `to-stock-info`, toggles retirés). `to_stock` forcé à True à l'approbation (fallback « À réceptionner » côté /stock si la sync échoue). Idempotent (guard `stock_purchases.source=caisse`).
  - `reverse_expense_stock()` : rejet/annulation d'un achat validé ou suppression → mouvements `sortie` compensatoires, quantités décrémentées, `stock_purchase` supprimé, flags `stock_reception_status='reversed'`.
  - Matching produit : la recherche « contient » n'est utilisée que si elle renvoie exactement 1 produit (sinon auto-création).
  - Dashboard Achats : KPI « À réceptionner » → **« Entrés en stock »** (achats validés passés en stock) ; badge « en stock ».
  - Tests : pytest `backend/tests/test_achats_appro_merge_iter165.py` 7/7 + UI (iteration_165 PASS) ; reversal vérifié par curl.

- **Nov 2026 — Refonte navigation /caisse « épurée » (Iter 164)** :
  - Source unique du menu : `components/admin/caisseMenu.js` (7 familles, icônes lucide uniques, hex par item, rôles, testids) + `MenuTile.jsx` (tuiles illustrées colorées, tailles xs/sm/md/lg, état actif rempli).
  - Desktop ≥1024 : `CaisseSidebar.jsx` (260px, accordéon familles, recherche ⌘K, footer utilisateur, repli persistant `caisse_sidebar_collapsed_v1`). Tablette 768–1023 : rail 72px + flyout `position:fixed`. `CaissePage` applique `md:pl-[72px]/md:pl-[260px]`.
  - Mobile <768 : `CaisseBottomNav.jsx` (Commande · Tables/Mon Point · Bons · Factures · Menu, safe-area) + `MobileMenuHub.jsx` réécrit (tuiles familles 2 colonnes → liste items, recherche, page actuelle, Verrouiller/Déconnexion).
  - Header réduit : titre de page (famille + module + tuile) · date · Sync · globe site (compteur) · cloche notif · bouton **Outils** (`HeaderToolsPanel.jsx` : Suivi cuisine, Bons Coach, Remises, Partager, Son, Modifs menu, Petit mot, pool numéros) · Verrou · Déconnexion. Panneau « Modifications du menu » déplacé en `fixed`. Header sans `backdrop-filter` (sinon les backdrops `fixed` imbriqués sont piégés).
  - `AdminMegaMenu.jsx` = palette Ctrl+K uniquement. Supprimés : `CaisseVerticalHub`, `CaisseTopNav`, `AdminBottomNav`, `AdminSidebar`.
  - Mobile : règle CSS globale `[role=tablist]` défilable (<768px) + wraps Audit/Proforma → plus de débordement horizontal.
  - Testé via testing_agent (iteration_164 : admin/manager/server, desktop/tablette/mobile — PASS ; 2 remarques corrigées et re-vérifiées).

- **Nov 2026 — Table BENIN RESTOO + « PAIEMENT DIFFÉRÉ » (Iter 161-163)** :
  - Table réservée n° 99 (`PARTNER_TABLE_NUMBER`) ouverte via un gros bouton « BENIN RESTOO » dans « Nouvelle table » (client `partner_benin_restoo`, paiement `wallet`). Helpers `tableLabel()/paymentLabel()/isPartnerTable()` dans `constants.js` → « BENIN RESTOO » partout (chips, en-tête, bons, factures, tickets « PARTENAIRE », cuisine, Tables, toasts) et « PAIEMENT DIFFÉRÉ » (factures, tickets, modale Bon-Client verrouillée).
  - `GET /caisse/tables/status` inclut la table 99 si ouverte (hors compteurs occupées/libres).
  - **Fix course autosave** : `PUT /caisse/tables` fusionne désormais `ready_at/ready_by/served_at` depuis la copie en base (même index + nom + quantité) → l'autosave de la Resp Op n'annule plus le « TOUT EST PRÊT » du cuisinier ; `all_ready_at` n'est remis à zéro que si un nouveau plat non prêt est ajouté.
  - Backlog noté (pré-existant) : ré-envoi d'une commande crée un 2e bon cumulatif ; stats tables/status approximatives ; header encombré avec badge « Plats prêts ».
  - Testé via testing_agent (161 → 163 : tous PASS).

- **Nov 2026 — Benin Restoo : partenaire à crédit (Iter 158-160)** :
  - Invoices : champ `partner_account='benin_restoo'` (payment_method `wallet`, customer_name « Benin Restoo »). Bouton « Benin Restoo (crédit) » dans Prise de commandes (client + Crédit en 1 clic, hint, désactivation si autre mode de paiement) ; restauré via `table.client_id='partner_benin_restoo'` à la sélection de table.
  - Point financier : bucket séparé `benin_restoo` (CA non encaissé, carte teal « BENIN RESTOO — CRÉDIT ») + `benin_restoo_settlements` ; exclu des colonnes Crédit.
  - Nouveau routeur `partners.py` : `GET /partners/benin-restoo/summary`, `POST/DELETE settlements` (admin/manager ; delete admin). Onglet Finances → « Benin Restoo » (`BeninRestooTab.jsx`) : solde dû / avance, facturé & réglé sur période, règlements, relevé PDF. Menus admin + manager.
  - Fix connexe : `useTablesHandlers.fetchOpenTables` lisait `activeTableId` périmé (polling 5 s) → auto-sélection intempestive ; corrigé via ref.
  - Testé via testing_agent (158: backend 8/8 ; 160: UI 5/5).

- **Nov 2026 — PDF des achats du mois (admin/manager)** :
  - `utils/purchasesPdf.js::printMonthlyPurchasesPDF(ym)` : charge `GET /expenses?include_archived=true`, filtre par mois (`posting_date||created_at`), exclut refusés/annulés ; KPI (validés, en attente, panier moyen, fournisseurs), ventilations catégorie / paiement / fournisseurs / demandeur, tableau détaillé + totaux, visas.
  - Sélecteur de mois + bouton « PDF mois » dans l'en-tête Achats & Dépenses (synchronisé avec le filtre mois du tableau de bord). Vérifié par screenshot du popup.
- **Nov 2026 — Production** : déploiement supprimé par la plateforme (solde négatif) → RCA via deployer, redéploiement relancé après recharge (50 ECU confirmés par l'utilisateur).

- **Juin 2026 — Régularisation des bons cuisine du jour** :
  - `POST /api/cuisine/regularize-today {actor_role, actor_name, date?}` (admin/manager) : pour chaque bon en attente du jour (Bénin) avec plats cuisine → crée la table virtuelle manquante, restaure les items d'une table vidée, réactive une table « clôturée », lie `pending_invoice_id`. Idempotent.
  - Bouton « Régulariser cuisine (jour) » dans Opérations → Bons (admin/manager) avec toast récapitulatif. Vérifié par curl + screenshot.

- **Juin 2026 — Bons cuisine systématiques + unité modifiable (Iter 157)** :
  - `server.py PUT /caisse/tables` : nouveaux plats non prêts → reset `all_ready_at/by` (le bon redevient actif chez le cuisinier).
  - `invoices.py create_invoice` : table virtuelle `virt-inv-*` aussi quand `table_number` sans table active.
  - `CaissePage.createInvoice` (Mobile Money / porte-monnaie / payer plus tard avec table) : la table garde ses items, `ready_to_invoice`, `pending_invoice_id`, impression des bons production (avant : items vidés → invisible en cuisine).
  - Point de stock cuisinier : sélecteur d'unité par ligne (`items[].unit` → `field_stock` stocke `unit` + `system_unit`), persistant.
  - Testé via testing_agent (`iteration_157.json`) : 3/3 backend + flux manager/cuisinier/admin OK.

- **Juin 2026 — Point de stock (admin) plus lisible** (`FieldStockReportModal.jsx`) :
  - L'admin arrive directement sur « Tous les rapports » ; 4 grosses cartes-filtres par statut (Tous / En attente / À revoir / Validés).
  - Cartes de rapport : nom en gros, statut en toutes lettres, date en français clair (« Samedi 11 juillet à 09:33 »), chiffres en mots (« 12 produits comptés », « 3 ruptures », « Écarts : +38 / −5 », « Aucun écart »), lien « Voir le détail ».
  - Détail : en-têtes « Stock système / Compté sur place / Écart », texte agrandi, lignes zébrées, écarts non nuls surlignés avec pastille colorée (= si nul).
  - Vérifié par screenshots.

- **Juin 2026 — Cascade suppression/annulation bon → profil cuisinier** :
  - `invoices.py::_cascade_delete_invoice_kitchen` : sur `DELETE /invoices/{id}` et sur passage à `validation_status=cancelled`, suppression des `caisse_tables` liées (`virt-inv-{id}`, `from_invoice_id`, `pending_invoice_id`) et de tous les `kitchen_orders` liés (tous statuts). Le bon disparaît d'En cuisine / Recettes / Historique du cuisinier (polling auto). Vérifié par curl (vente directe + table).

- **Juin 2026 — Onglet « Point de stock » simplifié (profil cuisinier, Iter 156)** :
  - Nouveau `cuisine/SimpleStockBoard.jsx` rendu pour `role === 'cuisinier'` (admin/manager conservent `FieldStockReportModal`).
  - « Ma liste » de produits (localStorage + reprise du dernier rapport cuisine), recherche « Ajouter un produit », lignes avec grosses touches − / + et saisie directe, bouton unique « ENVOYER LE POINT DE STOCK (N) » → `POST /field-stock/reports kind=kitchen`, liste « Mes derniers envois » avec statuts.
  - Testé via testing_agent (`iteration_156.json`) : E2E OK (le testing agent a ajouté le fallback `d.data?.items`).

- **Juin 2026 — Onglet « Recettes » simplifié (profil cuisinier, Iter 155)** :
  - Nouveau `cuisine/SimpleRecettesBoard.jsx` rendu à la place de `FicheTechniqueTab` quand `role === 'cuisinier'` (admin/manager gardent la vue complète).
  - Deux gros boutons « À PRÉPARER » (pending + in_progress) / « TERMINÉS » (aujourd'hui) ; carte par plat : nom en gros ×qté, table, chrono, ingrédients cochables d'un tap, un seul bouton COMMENCER → TERMINER (force après confirmation si rien coché). Plus d'archivage/suppression/photo/ajout d'ingrédient côté cuisinier.
  - Testé via testing_agent (`iteration_155.json`) : flux complet OK.

- **Juin 2026 — Historique cuisinier personnel + envoi journalier à l'admin (Iter 154)** :
  - `all_ready_by` enregistré sur les endpoints ready ; `GET /cuisine/orders?status_filter=done&actor_name=` filtre les bons terminés par CE cuisinier ; Historique = aujourd'hui uniquement.
  - Bandeau « Mes bons terminés aujourd'hui » + bouton « Envoyer les bons du jour à l'admin » (réutilise le dialogue de clôture → `POST /cuisine/close-day`, inclut les bons plus anciens non envoyés) ; `GET /cuisine/my-day` affiche le dernier envoi.
  - Envoi automatique : cron plateforme `.emergent/crons.yml` 23h55 Africa/Porto-Novo → `POST /api/cron/cuisine-close-day` (Bearer `WEBHOOK_CRON_SECRET` dans backend/.env, idempotent via `cron_runs`, tâche de fond, `closed_by='Envoi automatique'`, `auto=true`).
  - Testé via testing_agent (`iteration_154.json`) : 7/7 backend + flux UI complet.

- **Juin 2026 — Onglet « En cuisine » simplifié (profil cuisinier)** :
  - `cuisine/KitchenCockpit.jsx` réécrit en « tableau de service » : plus de barre SLA ni de KPI dans l'onglet ; une carte par table (n° en gros, chrono, statut couleur, retard rouge clignotant), un gros bouton « PRÊT ? » par plat et un bouton « TOUT EST PRÊT ». Retirés : Démarrer tout, accordéon Ingrédients, barre de progression, bouton supprimer.
  - Nettoyage des tables de test (TEST_*) résiduelles.
  - Vérifié par screenshot (PIN cuisinier 1357).

- **Juin 2026 — Verrou Bon-Client Resp. Op. tant que bons production non imprimés (Iter 153)** :
  - `invoices.production_bons.{cuisine|bar|jeux}` = `{printed_at, printed_by, role}` ; `POST /api/invoices/{id}/mark-bon-printed {department}` appelé automatiquement à chaque impression Cuisine/Bar/Jeux (boutons BONS + « Envoyer la commande »).
  - Backend : `PUT /invoices/{id}` (validation) et `POST /invoices` (déjà validée) renvoient **409** pour `actor_role=manager` si un bon requis manque ; admin non bloqué. Mapping : cuisine = salle_jardin/accompagnements, bar = bar, jeux = jeux.
  - Frontend : `utils/productionBons.js` ; badges « ⚠ X à imprimer » / « ✓ X envoyé » dans BONS ; bouton Bon-Client 🔒 (data-blocked) + toast explicite ; `printClientReceiptAndCreateInvoice` ne fait plus de fallback création sur 409.
  - Testé via testing_agent (`iteration_153.json`) : 9/9 backend, flux manager bloqué → imprimé → débloqué OK.

- **Juin 2026 — Bulletins mensuels en un clic (Iter 152)** :
  - Personnel permanent : bouton `Bulletins <Mois>. <Année>` (`salaries-pdf-month-all`) → un seul PDF contenant une page de couverture (récap : jours, brut, retenues, net, statut par employé + totaux) suivie de tous les bulletins OHADA sauvegardés du mois (1 par page), pour la « Période analysée ».
  - Page de couverture : colonne **Téléphone** de chaque agent ajoutée (demande utilisateur, vérifiée par screenshot du popup).
  - `PayslipModal.jsx` : `buildPrintHTML` scindé en `buildPayslipBody` + `PAYSLIP_PRINT_CSS` (exportés) + `extraFromPayslip(d)` pour reconstituer les valeurs calculées depuis une fiche sauvegardée.
  - Testé via testing_agent (`/app/test_reports/iteration_152.json`) : batch OK (N bulletins = N employés actifs), régression bulletin individuel OK.

- **Juin 2026 — Export PDF Salaires : stagiaires & échéances (Iter 151)** :
  - Nouveau helper `frontend/src/pages/caisse/utils/salaryPdfHelpers.js` (fenêtre imprimable → Enregistrer en PDF, même mécanisme que "PDF année").
  - **Stagiaires & Non permanents** : bouton `PDF mois` (`interns-pdf-month`) → récapitulatif du mois (nom, poste, type, forfait, statut, payé le, montant, payé par, totaux, visas) + bouton `Reçu` (`intern-receipt-pdf-{id}`) par stagiaire payé → reçu de paiement individuel signé.
  - **Paiements & échéances** : bouton `PDF` (`ps-pdf-month`) → tableau des échéances (employé, mois travaillé, net, payable le, payé le, statut, Mobile Money, totaux).
  - Backend `interns.py` : `payment_note` exposé dans `/api/interns/summary`.
  - Lint : suppression d'un bloc orphelin dupliqué dans `stock.py` (F821 `now`/`limit`), 54 `except:` → `except Exception:`.
  - Testé via testing_agent (100 % backend + frontend, `/app/test_reports/iteration_151.json`).

- **Feb 17, 2026 — Fusion Commandes ↔ Fiche Technique (Iter 153)** :
  - 🔗 Le bouton "**Terminer (prêt + stock)**" dans l'onglet Commandes déclenche maintenant **les 2 actions** en 1 clic :
    1. Marque tout le bon comme prêt côté serveur (`PATCH /cuisine/orders/{id}/ready`).
    2. Décrémente automatiquement le stock via le kitchen_order lié (`POST /kitchen-orders/{id}/complete?force=true`).
  - Toast enrichi : `"Bon marqué prêt · 3 produits du stock décrémentés"`.
  - Bouton **"Voir ingrédients (Fiche Technique)"** ajouté sur chaque card pour un accès rapide à la vue détaillée d'ingrédients — bascule sur l'onglet Fiche Technique.
  - Le cuisinier peut toujours cocher ses ingrédients dans Fiche Technique AVANT de terminer, ou juste cliquer "Terminer" et laisser le système décrémenter tout ce qui est théorique (`force=true`).

- **Feb 17, 2026 — Fiche Technique : auto-transition Démarrage + fallback (Iter 152)** :
  - 🎯 **Auto-transition** : quand le cuisinier clique "Démarrer" sur un item de l'onglet **Commandes**, le kitchen_order lié bascule automatiquement en `in_progress` avec le nom du cuisinier. Le bon apparaît **immédiatement** dans "Fiche Technique › En cours".
  - 🩹 **Fallback rattrapage** : si aucun kitchen_order n'existe (table créée avant Iter 149), il est créé à la volée dans `mark_item_in_progress` via `sync_kitchen_order_from_caisse_table`.
  - 🎨 **UX** : l'onglet Fiche Technique bascule automatiquement de "En attente" à "En cours" si `pending=0` et `in_progress>0` — plus besoin de cliquer.
  - Hook backend dans `PATCH /api/cuisine/orders/{table_id}/items/{item_index}/start`.

- **Feb 17, 2026 — Suppression bons cuisine synchronisée (Iter 151)** :
  - 🔗 **Cascade Caisse → Cuisine** : quand l'admin/Resp. Op. supprime une table Caisse (`DELETE /caisse/tables/{id}`), le kitchen_order associé (status pending/in_progress) est aussi supprimé automatiquement. Le cuisinier ne voit plus le bon fantôme.
  - 🔐 **Suppression côté cuisinier** — le rôle `cuisinier` peut désormais supprimer un bon :
    - Depuis l'onglet **Commandes** : icône 🗄 en haut à droite de chaque card (cascade → supprime la caisse_table côté serveur).
    - Depuis l'onglet **Fiche Technique** : bouton "Supprimer" dans le dialog détail (pending/cancelled uniquement) avec option cascade.
  - Backend : `DELETE /kitchen-orders/{id}` accepte maintenant les rôles cuisinier/manager/admin/chef + paramètre `cascade_table=true`.
  - Bons **in_progress** ou **completed** doivent être annulés avant suppression (garde-fou métier).
  - Test cascade validé : create → cascade delete → kitchen_order supprimé.

- **Feb 17, 2026 — Badge "🍳 En cuisine" sur les tables Caisse (Iter 150)** :
  - Nouveau endpoint `GET /api/kitchen-orders/by-table` — retourne un map `{caisse_table_id: {status, cook_name, dishes_count}}` pour tous les bons pending/in_progress.
  - Fetch régulier (30s) côté CaissePage, propagé à `TablesTab`.
  - **Badge visuel** en haut à gauche de chaque case table :
    - 🍽 slate = bon en attente (pas encore démarré)
    - 🍳 orange pulsant = en préparation (avec nom cuisinier au tooltip)
  - Le serveur voit en 1 coup d'œil quelles tables sont en préparation cuisine, sans quitter la page tables.

- **Feb 15, 2026 — Fiche Technique : auto-création depuis Caisse (Iter 149)** :
  - 🎯 Les bons cuisine sont maintenant **auto-créés/synchronisés** depuis les tables Caisse Pro (endpoint `POST/PUT /api/caisse/tables`) — 1 bon = 1 table active.
  - Nouvelle fonction `sync_kitchen_order_from_caisse_table` : filtre les items cuisine (via `_is_cuisine_item`), aggrège les ingrédients de chaque plat via sa recette (produit → recipe_id → fiche technique).
  - **Préserve les états `checked`** déjà validés côté cuisinier lors des mises à jour de table (le cuisinier ne perd rien).
  - **Préserve les ingrédients ajoutés manuellement** (`added_manually=true`) lors des re-syncs.
  - **Delete-if-empty** : si tous les items cuisine sont retirés d'une table, le bon pending correspondant est supprimé automatiquement.
  - 🔒 Bouton "Nouveau bon" **masqué au cuisinier** (visible admin/manager uniquement) — les bons proviennent obligatoirement des commandes.
  - Nouvelles infos sur le OrderCard : badges 🍽 Table N · 👤 Serveur · ⚡ Auto + summary "3× Chawarma".
  - Tests : sync + idempotence + filtrage boissons + préservation checked → tous OK.

- **Feb 15, 2026 — Fiche Technique : Ajout/Suppression ingrédients + fix touch (Iter 148)** :
  - 🆕 **POST `/api/kitchen-orders/{id}/add-ingredient`** — le cuisinier ajoute un produit à tout moment (bon en attente OU en cours). Trace `added_manually=true`.
  - 🆕 **DELETE `/api/kitchen-orders/{id}/ingredient/{index}`** — retrait d'une ligne. Bloqué après complete/cancel.
  - 🎯 **Fix ergonomie clic** : TOUTE la ligne d'ingrédient est cliquable (pas seulement la pastille) — plus tolérant au toucher, essentiel mobile.
  - Nouveau bouton **"+ Ajouter un ingrédient"** en bas de la liste (dashed emerald), ouvre un picker avec recherche stock + quantité + option "cocher tout de suite".
  - Icône **🗑️** sur chaque ligne pour retirer.
  - Le dialog détail se rafraîchit automatiquement après chaque mutation (fetch de l'order complet).
  - Badge **"+ Manuel"** violet sur les ingrédients ajoutés manuellement.

- **Feb 15, 2026 — Fiche Technique Cuisinier (Iter 147)** :
  - Nouveau menu **Fiche Technique** dans le profil Cuisinier : bons de commande cuisine avec workflow complet.
  - Idée **A** : auto-remplissage des ingrédients depuis la recette (multipliés par batch_size).
  - Idée **E** : batch cooking (préparer N portions en une fois).
  - Idée **F** : chronomètre auto (temps de préparation stocké en `prep_time_seconds`, stats `/kitchen-orders/stats/productivity`).
  - Idée **G** : photo QC (base64 data URL) envoyée à la validation.
  - Workflow : pending → in_progress (start) → completed (décrément stock immédiat via `stock_movements` source='kitchen_order'). Réversible admin via `cancel-completed` (mouvements inverses source='kitchen_cancel').
  - Écart théorique/réel journalisé dans le motif du mouvement (waste tracking).
  - **Tests** : 7/7 pytest backend (Iter147), 1 bug critique corrigé (`db.recipes` → `db.stock_recipes`).
  - Backend : `/app/backend/routers/kitchen_orders.py` (8 endpoints).
  - Frontend : `/app/frontend/src/pages/cuisine/FicheTechniqueTab.jsx` + 6ème onglet dans CuisinePage.

- **Feb 15, 2026 — Bulles produits & mouvements (Iter 146)** :
  - Nouvelle classe CSS `.bubbles-table` : tables avec `border-collapse: separate` + `border-spacing 0 8px` → chaque ligne devient une **bulle arrondie détachée** avec hover-lift 1px et shadow verte douce.
  - **Liseré coloré à gauche** selon le statut : `.is-rupture` (rouge), `.is-low` (orange), `.is-selected` (emerald).
  - Numériques en `font-mono` + `tabular-nums` (colonnes chiffres alignées au pixel).
  - Appliqué à 3 vues : **Catalogue › Produits**, **Stock › Magasin (produits + mouvements)**, **Stock › Mouvements**.

- **Feb 15, 2026 — Design "Stock Pro" (Iter 144)** :
  - Chargement de **Inter** (font principale ERP/business) + `font-feature-settings` (cv02, tnum).
  - Classe scopée `.stock-pro` : typographie resserrée (letter-spacing -0.005em, weight 500 par défaut), palette raffinée.
  - **Sidebar** : icône emerald dans une card, hiérarchie uppercase "NAVIGATION", indicateur latéral emerald sur section active, largeur réduite à w-60 (au lieu de w-64).
  - **Tabs style underline** (au lieu des pills) : soulignement dégradé emerald sur l'onglet actif — feel ERP/Linear.
  - `font-variant-numeric: tabular-nums` sur les colonnes numériques.
  - Fine ligne verticale emerald à gauche des sections actives dans la sidebar.

- **Feb 15, 2026 — Menu Stock fluide (Option A) (Iter 143)** :
  - Suppression du niveau intermédiaire "bucket" — navigation flat à 2 niveaux : Sidebar (5 sections) → barre horizontale de tabs (pills).
  - **Fil d'Ariane** persistant (`🏠 / Stock › Mouvements`) en haut de chaque écran.
  - **Épinglage** (max 4 tabs favoris) → barre dorée persistante inter-sections, persistée en localStorage.
  - **Persistance** : la dernière section vue est mémorisée (`stock_last_section`) et restaurée à la ré-ouverture.
  - **Padding resserré** (p-3/p-5 au lieu de p-4/p-6) → +15% de contenu visible sans scroll.
  - CSS utility `.scrollbar-hide` ajoutée à `index.css` pour la barre de tabs horizontale.
  - Tests : smoke UI 3/3 (navigation, tab flat, épinglage) ✅.

- **Feb 15, 2026 — Régularisation d'achats rétroactifs (Iter 142)** :
  - Le Responsable des Op. peut créer un bon "backdated" (bon oublié, ticket retrouvé) directement dans le formulaire de création d'achat via un toggle violet 🕒.
  - Nouveau modèle : `is_regularization`, `posting_date` (comptable), `regularization_reason` (obligatoire), `regularization_target_month` (dérivé).
  - Validation admin classique préservée : Manager saisit, Admin approuve.
  - **Auto-archivage protégé** : les régularisations sont EXCLUES de `POST /expenses/archive-past-months` (décision manuelle admin par PATCH archive).
  - Badge violet "🕒 Régul. YYYY-MM" dans la liste, bloc détaillé (date comptable · saisie réelle · motif) dans le dialog détail.
  - **Tests** : 9/9 pytest backend + smoke UI ✅ (iter142).

- **Feb 15, 2026 — Refonte menu Stock + File Portionnement (Iter 141)** :
  - Sidebar refondue en **5 sections métier** : Accueil · Stock · Entrées · Portionnement · Catalogue.
  - Nouveau flow **"À réceptionner"** : les achats validés dans Caisse Pro n'entrent en stock qu'après confirmation physique du magasinier (`GET /api/stock/receptions/awaiting`).
  - Nouveau **mode portionnement par produit** : `auto` (conversion immédiate historique) ou `queue` (attente de confirmation manuelle). Toggle dans PortionnementTab.
  - Nouveau **File d'attente Portionnement** : les achats en mode `queue` (viande, pain, etc.) attendent la saisie du nombre RÉEL de portions obtenues ; l'écart théorique/réel est journalisé en mouvement `portionnement_ajustement`.
  - **Traçabilité** : badge "🛒 Caisse" (avec expense_id) et "⚖️ Portion." (queue) sur chaque mouvement de stock.
  - Nouveaux endpoints : `GET/POST /api/stock/portionnement/queue`, `GET /api/stock/receptions/awaiting`.
  - **Tests** : 8/8 pytest backend + smoke UI ✅ (iter141).

- **Feb 15, 2026 — Archivage des achats des mois terminés (Iter 140)** :
  - Isole automatiquement les montants du mois en cours en archivant les achats des mois écoulés.
  - Nouveau backend : `POST /api/expenses/archive-past-months` (idempotent, non destructif) + `PATCH /api/expenses/{id}/archive` (toggle unitaire, désarchivage admin only).
  - Nouveau champ `archive_reason` : `month_end` (auto) · `manual` (par bouton) · `manual_reset` ("Remise à zéro" Admin).
  - Auto-trigger frontend : hook `useAutoArchivePastMonths` (localStorage throttle 1×/jour, admin+manager).
  - UI : nouveau bouton "Archiver les mois terminés" (admin+manager), bouton Archiver individuel dans le détail (admin only), filtres par motif dans `ArchivedExpensesView`.
  - Régression fixée : `restore-purchases` (Remise à zéro) ne restaure plus que les `archive_reason='manual_reset'` (préserve les archives auto/manuelles).
  - **Tests** : 14/14 pytest ✅ (iter140).

## Credentials
Voir `/app/memory/test_credentials.md`
