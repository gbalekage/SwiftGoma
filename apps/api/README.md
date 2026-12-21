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
