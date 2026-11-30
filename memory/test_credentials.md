# Test Credentials — Caisse Pro

## Caisse Pro (backend `/api/caisse/login`)
- **Admin (master, mot de passe)** : `Nikeland2026` (par défaut, tant que non changé via UI)
  - Second bootstrap : `Esp@ceM@xo2026`
  - 🆕 Fév 2026 : l'admin peut désormais changer ce mot de passe via l'onglet Utilisateurs → bouton "Mot de passe admin". Après changement, seul le nouveau fonctionne.
- **Server (PIN)** : PIN à 4-6 chiffres — voir DB `caisse_users`. Exemples visibles :
  - Chris_Maxo : PIN 1111 (role=server)
  - marie : PIN 1234 (role=server)
  - gerante : PIN 2468 (role=manager)
  - cuisinier : PIN 1357 (role=cuisinier)
  - coach : PIN 9876 (role=coach_jeux)
  - marcel : PIN 1000 (role=admin)

## Espace Maxo (Booking admin) — séparé de Caisse Pro
- Voir `/app/backend/routers/stock.py` pour les users stock (bcrypt).

## Bootstrap fallback (Fév 2026)
Si `caisse_settings.admin_auth.admin_password_hash` existe en DB, les mots de passe hardcodés ci-dessus sont désactivés — seul le hash custom fonctionne.
Pour restaurer le bootstrap en développement :
```python
await db.caisse_settings.delete_many({"key": "admin_auth"})
```

## Stock (/stock)
- admin / Admin2026 (administrateur) · gerante / Gerante2026 · magasinier / Magasin2026 · consultation / Consult2026
