# nosyRide — Spécification de Sécurité Firestore (Phase 0)

## 1. Invariants de données
1. **Master Gate & Relations**: Tout message dans `/chatRooms/{roomId}/messages/{messageId}` exige l'existence du parent `/chatRooms/{roomId}` via `exists()`.
2. **Isolation PII (Split Collection)**: `email` et `phone` sont stockés uniquement dans `/users/{uid}/private/info`, lisible uniquement par le propriétaire ou un administrateur.
3. **Anti-escalade RBAC**: Un utilisateur ne peut jamais s'inscrire avec `role: 'admin'`, ni modifier son propre `role`, `status` ou `commissionPct`.
4. **Verrouillage d'état terminal**: Une course (`completed` ou `cancelled`) et un litige (`resolved`) ne peuvent plus être modifiés que par un administrateur.
5. **Intégrité temporelle & IDs**: Les dates `createdAt`/`updatedAt` exigent `request.time`. Tous les identifiants respectent `^[a-zA-Z0-9_-]+$` et `<= 128` caractères.
6. **Requêtes list sécurisées**: Aucun `allow list: if isSignedIn()` sans filtre sur `resource.data`.

## 2. Les 12 charges utiles hostiles ("Dirty Dozen")
1. Création `/users/u1` avec `role: "admin"` -> **PERMISSION_DENIED**
2. Mise à jour `/users/u1` ajoutant `isVerified: true` (Shadow Field) -> **PERMISSION_DENIED**
3. Lecture `/users/other/private/info` par un autre passager (PII leak) -> **PERMISSION_DENIED**
4. Usurpation d'admin avec `email: "fiandriananat.arson@gmail.com"` mais `email_verified: false` -> **PERMISSION_DENIED**
5. Création `/rides/bad$id!` (ID Poisoning) -> **PERMISSION_DENIED**
6. Création `/rides/r1` avec `ownerId: "victim-uid"` (Identity Spoofing) -> **PERMISSION_DENIED**
7. Création `/rides/r1` avec `createdAt` antidaté côté client -> **PERMISSION_DENIED**
8. Modification `/rides/r1` après `status: "completed"` par un chauffeur -> **PERMISSION_DENIED**
9. Modification `/rides/r1` modifiant `fareAr: 0` par un passager -> **PERMISSION_DENIED**
10. Création `/chatRooms/missing/messages/m1` sans salon parent -> **PERMISSION_DENIED**
11. Création `/config/platform` par un non-administrateur -> **PERMISSION_DENIED**
12. `list` sur `/users` ou `/disputes` par un utilisateur non-admin sans filtre propriétaire -> **PERMISSION_DENIED**

## 3. Suite de tests attendue
Voir `firestore.rules.test.ts` (exécutable avec l'émulateur Firestore et `@firebase/rules-unit-testing`).
