# SwiftGoma

**SwiftGoma** est une marketplace en ligne pour la ville de Goma. Les acheteurs commandent des produits auprès de vendeurs locaux, les livreurs livrent les commandes, et le paiement se fait en ligne par mobile money via **MbiyoPay**.

> Le document de référence du projet est **« Présentation de SwiftGoma »** (Google Docs). En cas de différence, c'est lui qui fait foi.

---

## Sommaire

- [Utilisateurs](#utilisateurs)
- [Fonctionnalités principales](#fonctionnalités-principales)
- [Applications](#applications)
- [Déroulement d'une commande](#déroulement-dune-commande)
- [Modèle de fonctionnement](#modèle-de-fonctionnement)
- [Plans et abonnements](#plans-et-abonnements)
- [Stack technique](#stack-technique)
- [Prérequis](#prérequis)
- [Variables d'environnement](#variables-denvironnement)
- [Sécurité](#sécurité)
- [Statut du projet](#statut-du-projet)

---

## Utilisateurs

| Utilisateur | Description |
|---|---|
| **Acheteur** | Achète des produits via l'application mobile. |
| **Vendeur** | Vend des produits sur SwiftGoma, après vérification KYC et validation par l'administrateur. |
| **Livreur** | Lié à un vendeur, qui l'invite. Livre les commandes de ce vendeur. |
| **Administrateur** | Gère les vendeurs, les catégories, les commandes, les litiges et les abonnements. |

Un compte n'a qu'**un seul rôle**.

## Fonctionnalités principales

1. **Acheter** : rechercher des produits, panier, commande, suivi, annulation, évaluations.
2. **Vendre** : publier des produits, gérer le stock, traiter les commandes, inviter des livreurs.
3. **Livrer** : récupérer les commandes chez le vendeur et les remettre à l'acheteur, avec un code QR.
4. **Payer en ligne** : par mobile money via MbiyoPay. Pas de paiement en espèces.

## Applications

| Application | Utilisateurs | Plateforme |
|---|---|---|
| App mobile | Acheteurs, livreurs | Android / iOS |
| `sell.swiftgoma.com` | Vendeurs | Web |
| `admin.swiftgoma.com` | Administrateur | Web |
| API | Toutes les applications | Serveur |

Langue de la première version : **français uniquement**.

## Déroulement d'une commande

1. L'**acheteur** valide son panier. Un panier avec plusieurs vendeurs donne une commande par vendeur.
2. L'**acheteur** choisit la livraison ou le retrait chez le vendeur.
3. L'**acheteur** paie via MbiyoPay, directement sur le compte marchand du vendeur.
4. Le **vendeur** accepte ou refuse la commande.
5. Le **vendeur** marque la commande comme prête.
6. Le **livreur** (en cas de livraison) récupère la commande et l'apporte à l'acheteur.
7. Le livreur (livraison) ou le vendeur (retrait) **scanne le code QR** sur le téléphone de l'acheteur. Un code de secours à 6 chiffres existe si le QR est illisible.
8. La commande est marquée **terminée**.
9. En cas de livraison, SwiftGoma envoie au livreur le montant de la livraison **par mobile money**, depuis le compte MbiyoPay du vendeur.

**Cas particuliers :** annulation avant acceptation (remboursement total), refus ou absence de réponse du vendeur (remboursement total), acheteur absent (retour chez le vendeur et traitement par le support), remboursements confirmés par code SMS.

## Modèle de fonctionnement

- **Circuit de l'argent :** SwiftGoma **ne détient jamais** l'argent des vendeurs ni des livreurs. L'acheteur paie sur le compte marchand MbiyoPay du vendeur. SwiftGoma suit les paiements grâce aux **webhooks** MbiyoPay.
- **Compte marchand :** chaque vendeur ouvre son propre compte marchand MbiyoPay, transmet ses clés API à SwiftGoma et configure l'URL de webhook SwiftGoma.
- **Livreurs :** pas de compte marchand. Ils sont payés sur leur numéro mobile money.
- **Devises :** CDF en priorité, et USD.
- **Frais de livraison :** fixés par le vendeur, payés par l'acheteur.
- **Zone couverte :** toute la ville de Goma.
- **Adresses :** position GPS et adresse de référence.

## Plans et abonnements

SwiftGoma ne prend **pas de commission** sur les commandes. Les vendeurs paient un abonnement.

| | Starter | Business | Entreprise |
|---|---|---|---|
| Prix par mois | 10 USD | 25 USD | 50 USD |
| Prix pour 1 an (2 mois offerts) | 100 USD | 250 USD | 500 USD |
| Prix pour 2 ans (4 mois offerts) | 200 USD | 500 USD | 1 000 USD |
| Produits publiés | 50 | 500 | Illimité |
| Livreurs liés | 2 | 10 | Illimité |
| Comptes équipe | 1 | 3 | 10 |
| Photos par produit | 3 | 6 | 10 |
| Mise en avant | Non | 2 produits / mois | 10 produits / mois et boutique en vedette |
| Statistiques | Basiques | Détaillées | Détaillées et export |
| Promotions et codes promo | Non | Oui | Oui |
| Support | Bot WhatsApp | Bot et humain | Humain prioritaire |

- **Essai gratuit :** 30 jours du plan Business pour chaque nouveau vendeur.
- **Impayé :** 7 jours de grâce, puis la boutique est masquée. Rien n'est supprimé.
- **Changement de plan :** à tout moment. Au-delà des limites, les éléments en trop sont désactivés, pas supprimés.
- **Commandes :** illimitées sur tous les plans.

## Stack technique

| Couche | Technologie |
|---|---|
| Application mobile (acheteurs, livreurs) | React Native + Expo |
| Applications web (vendeurs, administrateur) | Next.js |
| API backend | Node.js, Express et TypeScript |
| Base de données | PostgreSQL |
| Cache et files d'attente | Redis |
| Authentification | Better Auth |
| Images des produits | Cloudflare R2 + CDN |
| Protection anti-robots | Cloudflare Turnstile |
| Paiements | MbiyoPay |
| Notifications push | OneSignal |
| SMS | Infobip |
| Emails | Nodemailer + SMTP Hostinger |
| Assistant IA (SwiftGoma Bot) | Gemini |
| Suivi des erreurs | Sentry |
| Hébergement | VPS Hostinger |

### Authentification

- Email + code OTP
- Email + mot de passe
- Passkeys
- Google et Apple
- Double authentification (2FA) : application d'authentification, ou approbation de l'appareil pour les acheteurs et les livreurs. **Obligatoire** pour l'administrateur, les vendeurs et les livreurs ; facultative pour les acheteurs.
- Sessions multi-appareils : **jetons Bearer** pour les apps mobiles, **cookies** uniquement pour les apps web.
- Numéro de téléphone : facultatif pour les acheteurs, **obligatoire** pour les vendeurs et les livreurs. Il reçoit les codes SMS des actions sensibles (versements, remboursements).

### Notifications et support

- Push (OneSignal), emails (Nodemailer), SMS OTP (Infobip).
- Support : **SwiftGoma Bot** (Gemini) sur la communauté WhatsApp, et passage à un humain sur WhatsApp.

## Prérequis

- Node.js (version LTS)
- PostgreSQL
- Redis
- Un compte marchand MbiyoPay de test
- Comptes de service : Cloudflare (R2, Turnstile), OneSignal, Infobip, Sentry, Google AI (Gemini)
- Expo (pour l'application mobile)

> Les commandes d'installation et de lancement seront ajoutées une fois la structure du code en place.

## Variables d'environnement

Liste indicative, à compléter avec le code. Ne jamais committer de fichier `.env`.

```env
# Base de données et cache
DATABASE_URL=
REDIS_URL=

# Authentification
BETTER_AUTH_SECRET=
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
APPLE_CLIENT_ID=
APPLE_CLIENT_SECRET=

# Chiffrement des clés MbiyoPay des vendeurs
MBIYOPAY_KEYS_ENCRYPTION_KEY=

# Cloudflare
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=
TURNSTILE_SECRET_KEY=

# Notifications
ONESIGNAL_APP_ID=
ONESIGNAL_API_KEY=
INFOBIP_BASE_URL=
INFOBIP_API_KEY=
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASSWORD=

# Assistant IA
GEMINI_API_KEY=

# Suivi des erreurs
SENTRY_DSN=
```

## Sécurité

- Les clés MbiyoPay des vendeurs sont **stockées chiffrées** et ne sont jamais affichées en clair.
- Les webhooks MbiyoPay doivent être **vérifiés** avant de changer le statut d'une commande.
- Les actions sensibles (versements, remboursements) sont confirmées par **code SMS**.
- La 2FA est obligatoire pour l'administrateur, les vendeurs et les livreurs.
- Les formulaires publics sont protégés par **Cloudflare Turnstile**.

## Statut du projet

🚧 **En conception** : première version (V1) en préparation.

---

© SwiftGoma — Goma, RDC.