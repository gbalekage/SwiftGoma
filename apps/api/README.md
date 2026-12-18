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
