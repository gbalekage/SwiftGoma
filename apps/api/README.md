# API

Le serveur central de SwiftGoma. Toutes les applications (mobiles et web) passent par lui.

## Ce qu'elle gère

- Les comptes, la connexion et la double authentification de tous les utilisateurs.
- Les boutiques, les produits, les catégories et le stock.
- Les paniers et les commandes, de la validation jusqu'à la remise (code QR et code de secours).
- Les paiements MbiyoPay : réception des webhooks, suivi des paiements, versements aux livreurs et remboursements.
- Les abonnements des vendeurs (plans, essai gratuit, impayés, limites).
- L'inscription et la vérification KYC des vendeurs, et le lien entre vendeurs et livreurs.
- Les notifications (push, emails, SMS).
- Le support et SwiftGoma Bot.

## Règles importantes

- SwiftGoma ne détient jamais l'argent : les paiements vont directement sur le compte marchand MbiyoPay du vendeur.
- Un webhook MbiyoPay doit être vérifié avant de changer le statut d'une commande.
- Les clés MbiyoPay des vendeurs sont stockées chiffrées et ne sont jamais renvoyées en clair.
- Les actions sensibles (versements, remboursements) sont confirmées par code SMS.

## Mot de passe

Méthode de connexion facultative, pour tous les rôles et tous les clients. La connexion par code e-mail reste toujours disponible, et la 2FA s'applique après un mot de passe comme après un code.

- Routes (`/api/v1/auth`) : `POST /password/sign-in`, `POST /password/reset/request`, `POST /password/reset/confirm`, `POST /password/reauth`, puis `GET`, `POST` (définir), `PATCH` (changer) et `DELETE` (supprimer) sur `/password`.
- Verrous : 10 échecs de connexion en 15 min sur un e-mail bloquent la connexion par mot de passe de cet e-mail pendant 15 min (même pour un e-mail inconnu). 5 mauvais mots de passe actuels (changement ou réauth) bloquent la vérification pendant 15 min.
- La réinitialisation ne connecte pas : elle déconnecte toutes les sessions et efface les verrous.
- Le mot de passe sert à la réauthentification, jamais à confirmer un versement ou un remboursement.
- Liste des mots de passe courants : `src/features/auth/data/common-passwords.txt` (à ajouter à la main).

## Sessions, appareils et approbation d'appareil

Le téléphone n'est plus une condition de compte : tous les rôles se connectent par e-mail. Le numéro devient une étape KYC des vendeurs et livreurs.

- Sessions (`/api/v1/auth`, tous les clients) : `GET /sessions`, `POST /sessions/revoke-others`, `POST /sessions/revoke-all` (efface aussi le cookie web), `DELETE /sessions/:id`. Une session révoquée est refusée tout de suite et son socket est coupé.
- Appareils (tous les clients) : `GET /devices`, `PATCH /devices/:id` (renommer, 1 à 50 caractères), `DELETE /devices/:id` (réauth de moins de 15 min ; ferme ses sessions). Le dernier appareil de confiance d'un compte en approbation d'appareil ne peut pas être retiré.
- Un id qui n'appartient pas à l'utilisateur donne 404.
- Approbation d'appareil (app mobile, acheteurs et livreurs) : `POST /two-factor/device-approval/enable`. Les livreurs doivent choisir le TOTP ou l'approbation ; elle est facultative pour les acheteurs. Sur un appareil de confiance, la connexion est directe. Sur un nouvel appareil, la réponse `two_factor_required` contient `approval { requestId, matchCode, expiresInSeconds }` (5 min). Un téléphone de confiance approuve avec ce code à 2 chiffres (`POST /device-approvals/:id/approve`, `{ matchCode }`) ou refuse (`/deny`). Le nouvel appareil récupère sa session avec `POST /two-factor/device-approval/status` (`{ pendingToken }`, 30 requêtes par IP sur 5 min). Un mauvais code refuse la demande. Le code de secours reste possible.
- Temps réel (Socket.IO, adaptateur Redis) : connexion avec `auth.token` (mobile) ou le cookie de session et l'origine (web), ou `auth.pendingToken` pour un appareil en attente. Événements : `device_approval:requested` (appareils de confiance, sans le code), `device_approval:resolved` `{ id, status }` (tous les appareils de l'utilisateur), `device_approval:decided` `{ status }` (appareil en attente). Le socket ne fait que prévenir : les décisions passent par HTTP, et le jeton de session n'est jamais émis.

## Compte : suppression, e-mail, historique

- Suppression : `DELETE /auth/account` (réauth récente, corps facultatif `{ reason }`, 500 caractères au plus). Le compte est supprimé 30 jours plus tard (`ACCOUNT_DELETION_GRACE_DAYS`). Toutes les sessions sont fermées, y compris celle en cours. Un admin (`ADMIN_CANNOT_SELF_DELETE`) ou un propriétaire de boutique (`SHOP_OWNER_CANNOT_DELETE`) ne peut pas supprimer son compte.
- Pendant les 30 jours, la connexion reste possible avec toutes les méthodes, mais toute route renvoie `403 ACCOUNT_PENDING_DELETION`, sauf `GET /auth/session` (qui renvoie `deletionScheduledAt`), `GET /users/me`, `POST /auth/sign-out`, la configuration de la 2FA et `POST /auth/account/restore`, qui annule la suppression tout de suite.
- Suppression définitive : la tâche `account-purge` de la file `system` tourne tous les jours à 02:00 UTC dans le worker (job scheduler BullMQ, déclaré au démarrage du worker, sans doublon). Elle anonymise les comptes arrivés à échéance : l'e-mail devient `deleted+{id}@deleted.invalid`, les moyens de connexion sont effacés et les appareils révoqués ; la ligne `users` et les `auth_events` restent. Les adresses et la photo sont supprimées, les préférences vidées, et les données personnelles des profils vendeur et livreur effacées. Un compte qui possède une boutique est sauté. Lancement manuel, worker démarré : `npm run accounts:purge`.
- Changement d'e-mail : `POST /auth/email/change/request` (réauth récente, `{ newEmail }`) puis `POST /auth/email/change/confirm` (`{ code }`, reçu sur la nouvelle adresse). Une adresse déjà prise reçoit la même réponse et rien n'est envoyé. À la confirmation, les autres sessions sont fermées et l'ancienne adresse est prévenue. Les comptes Google et Apple liés ne changent pas.
- Historique : `GET /auth/security-events?cursor=&limit=` (20 par défaut, 50 au plus), réponse `{ items, nextCursor }`.
- Admin (`/api/v1/admin`) : `GET /users` (`q`, `role`, `status`, `createdFrom`, `createdTo`, `phoneVerified`, `cursor`, `limit` ; dates `AAAA-MM-JJ`, journées entières en heure de Goma), `GET /users/:id`, et les actions `POST /users/:id/suspend`, `/reactivate`, `/sessions/revoke`, `/two-factor/reset`, `DELETE /users/:id/avatar` (retrait de la photo, avec un e-mail sans le motif) et `DELETE /users/:id` (suppression immédiate). Toutes demandent `{ reason }` (10 à 500 caractères) et écrivent une ligne dans `admin_audit_logs`. La suppression et la réinitialisation de la 2FA demandent une réauth récente de l'admin. Un admin ne peut agir ni sur lui-même ni sur un autre admin.

## Utilisateurs : profil, photo, préférences, adresses

Routes sous `/api/v1/users`, pour l'utilisateur connecté.

- Profil : `GET /me` et `PATCH /me` (`{ name?, locale? }`, seule la langue `fr` est acceptée en v1). `sellerProfile` et `riderProfile` ne sont remplis que pour le rôle concerné.
- Préférences de notifications : `GET` et `PATCH /me/notification-preferences`. Les catégories et canaux dépendent du rôle ; les promotions sont désactivées par défaut. Les e-mails et SMS de sécurité sont toujours envoyés. Les admins n'y ont pas accès.
- Adresses, acheteurs seulement : `GET` et `POST /me/addresses`, `PATCH` et `DELETE /me/addresses/:id`, `POST /me/addresses/:id/default`. 10 adresses au plus, dont une par défaut.
- Zone de Goma : une adresse hors de `GOMA_DELIVERY_ZONE` (`src/features/users/config/users-policy.ts`) donne `422 ADDRESS_OUTSIDE_ZONE`. Ce rectangle est approximatif : ses valeurs sont à contrôler sur une carte, et un polygone le remplacera plus tard.

### Photo de profil

- Envoi : `PUT /me/avatar` avec l'image en corps binaire et son `Content-Type` (`image/jpeg`, `image/png` ou `image/webp`). Pas de formulaire `multipart`. L'application convertit le HEIC en JPEG avant l'envoi. Retrait : `DELETE /me/avatar`.
- Limites : 5 Mo, 128 × 128 pixels au moins, 40 millions de pixels au plus, 10 envois par heure.
- L'API enregistre un WebP de 512 × 512 sans métadonnées : la position GPS de la photo disparaît.

### Stockage Cloudflare R2

Les photos sont dans un bucket R2 public, servi par un domaine relié au bucket (par exemple `https://cdn.swiftgoma.com`). N'y mets jamais de document privé, comme une pièce KYC.

- `R2_ACCOUNT_ID` : identifiant du compte Cloudflare.
- `R2_ACCESS_KEY_ID` et `R2_SECRET_ACCESS_KEY` : jeton d'API R2 limité à la lecture et à l'écriture des objets de ce bucket.
- `R2_BUCKET` : nom du bucket.
- `R2_PUBLIC_BASE_URL` : domaine public du bucket.

L'API et le worker ont besoin de ces variables (le worker supprime les photos des comptes purgés). S'il en manque une, l'envoi répond `503 STORAGE_NOT_CONFIGURED` et un avertissement est logué au démarrage de l'API en production.

Les photos sont mises en cache un an. Une photo supprimée de R2 peut donc rester visible à son ancienne adresse : pour la retirer tout de suite, vide le cache de cette URL dans Cloudflare.

## Rotation de la clé de chiffrement

`AUTH_ENCRYPTION_KEY` chiffre les secrets TOTP et les jetons Apple. Pour la changer sans rendre illisibles ceux déjà en base :

1. Générer une nouvelle clé de 32 octets en base64url : `node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"`.
2. Mettre l'ancienne clé dans `AUTH_ENCRYPTION_PREVIOUS_KEYS` avec sa version (par exemple `1:ancienne`), la nouvelle dans `AUTH_ENCRYPTION_KEY`, et `AUTH_ENCRYPTION_KEY_VERSION=2`.
3. Redémarrer l'API et le worker.
4. Lancer `npm run auth:reencrypt`. Il peut être relancé sans risque.
5. Quand il n'y a plus aucun échec, retirer l'ancienne clé de `AUTH_ENCRYPTION_PREVIOUS_KEYS` et redémarrer l'API et le worker.

## Turnstile et proxy

- `TURNSTILE_SECRET_KEY` : clé secrète Cloudflare Turnstile. Vide, la vérification est désactivée (avertissement au démarrage en production).
- Les clients web (vendeur et admin) envoient le jeton du widget dans l'en-tête `cf-turnstile-response` sur `POST /auth/sign-up`, `/auth/sign-up/resend`, `/auth/sign-in/email-otp`, `/auth/password/sign-in` et `/auth/password/reset/request`. Le mobile n'en envoie pas.
- Erreurs : `400 TURNSTILE_REQUIRED`, `403 TURNSTILE_FAILED`, `503 TURNSTILE_UNAVAILABLE` (Cloudflare injoignable : la requête est refusée).
- `TRUST_PROXY` : nombre de proxys devant l'API, pour que `req.ip` soit l'adresse du client (limiteurs, journaux, Turnstile). `0` en local, `1` derrière un seul proxy (Nginx ou Cloudflare seul), `2` derrière Cloudflare puis Nginx. Avec `0` en production, un avertissement est logué au démarrage. Mets toujours un nombre, jamais `true` : `true` fait confiance à n'importe quel en-tête `X-Forwarded-For` envoyé par le client.
