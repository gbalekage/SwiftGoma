# Espace administrateur

L'application web de l'administrateur de SwiftGoma, sur `admin.swiftgoma.com`.

## Ce que l'administrateur peut faire

- Vérifier les dossiers KYC et valider ou refuser les vendeurs.
- Gérer les catégories de produits.
- Suivre les commandes et traiter les litiges.
- Gérer les plans et les abonnements des vendeurs.
- Consulter les rapports.

La double authentification est obligatoire pour accéder à cet espace.

## Prérequis

- Node.js 24 (version indiquée dans `.nvmrc`, à la racine du dépôt).
- L'API de `apps/api`, lancée sur `http://localhost:4000`.

## Installation

Depuis `apps/webs/admin` :

```powershell
npm install
Copy-Item .env.example .env.local
npm run dev
```

L'application s'ouvre sur [http://localhost:3002](http://localhost:3002).

## Variables d'environnement

| Variable                         | Obligatoire | Rôle                                                                   |
| -------------------------------- | ----------- | ---------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`            | Oui         | Adresse de cette application, par exemple `http://localhost:3002`.     |
| `NEXT_PUBLIC_API_URL`            | Oui         | Adresse de l'API, sans `/` final, par exemple `http://localhost:4000`. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Non         | Clé publique de Cloudflare Turnstile.                                  |

Ces variables sont visibles dans le navigateur : n'y mets jamais de secret. Leur valeur est fixée au moment du build. Après un changement, relance `npm run dev` ou `npm run build`.

## Réglages de l'API

L'API reconnaît l'administrateur par l'origine de la requête. Dans `apps/api/.env`, `http://localhost:3002` doit figurer dans ces deux lignes :

```dotenv
CORS_ORIGINS=http://localhost:3002
WEB_ADMIN_ORIGINS=http://localhost:3002
```

Si `CORS_ORIGINS` contient déjà d'autres origines, garde-les et sépare-les par des virgules. Redémarre ensuite l'API.

## Scripts

| Commande               | Rôle                                               |
| ---------------------- | -------------------------------------------------- |
| `npm run dev`          | Lance l'application en développement, port 3002.   |
| `npm run build`        | Construit la version de production.                |
| `npm run start`        | Lance la version construite, port 3002.            |
| `npm run lint`         | Vérifie le code avec ESLint.                       |
| `npm run lint:fix`     | Corrige ce qu'ESLint peut corriger seul.           |
| `npm run format`       | Met le code en forme avec Prettier.                |
| `npm run format:check` | Vérifie la mise en forme sans rien modifier.       |
| `npm run typecheck`    | Génère les types de Next.js et vérifie TypeScript. |
