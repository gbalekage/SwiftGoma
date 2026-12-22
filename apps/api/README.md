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
