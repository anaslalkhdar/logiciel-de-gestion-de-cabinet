# Cabinet Médical

Application Windows pour gérer un cabinet : patients, séances, rendez-vous, paiements, rapports et sauvegarde. Les données restent dans une base SQLite locale.

Le dépôt GitHub est organisé en 7 branches. Le détail est dans [BRANCHES.md](BRANCHES.md).

## Stack

Electron, React, TypeScript, Vite, Tailwind CSS, shadcn/ui, Prisma 6, SQLite, Zod, React Hook Form et Recharts.

Le renderer ne parle jamais directement à SQLite. Les écrans appellent `window.cabinet`, exposé par le preload. Le processus principal valide les données, puis Prisma écrit dans `data/cabinet.db`.

La fenêtre Electron utilise `contextIsolation: true`, `nodeIntegration: false` et `sandbox: true`.

## Démarrage

```powershell
npm install
npx prisma migrate dev
npm run dev
```

L’application s’ouvre directement. Aucun compte n’est demandé.

Les montants sont des dirhams entiers (DH / MAD).

## Modules

- Tableau de bord : activité du jour, revenus du mois, impayés et graphiques
- Patients : ajout, modification, suppression, recherche et dossier
- Séances : programme et suivi dans le dossier du patient
- Paiements : espèces, carte, virement ou autre ; total, payé et reste
- Rendez-vous : calendrier mensuel
- Rapports : revenus, patients et séances sur une période
- Paramètres : thème, sauvegarde et restauration

L’export PDF et Excel est prévu, les boutons sont présents mais inactifs.

## Sauvegarde

Dans Paramètres :

- **Créer une sauvegarde** copie la base SQLite
- **Exporter toutes les données** enregistre une copie complète, par exemple `Export_Cabinet_2026-11-10.db`
- **Restaurer une sauvegarde** remplace la base, après avoir conservé une copie `database.db.before-restore` à côté de la base actuelle

## Application Windows

Ces commandes sont réservées à la personne qui prépare le logiciel. L’utilisateur final lance seulement le fichier `.exe`.

```powershell
npm run package
npm run package:portable
```

Les fichiers sont créés dans `dist/` :

- `CabinetManager-Setup.exe` installe le logiciel pour l’utilisateur Windows, sans droits administrateur. Les données restent dans `AppData\Roaming\CabinetManager\database.db`.
- `CabinetManager-Portable.exe` se copie sur une clé USB. Les données sont créées dans un dossier `data` à côté de ce fichier.

La signature de code Windows est désactivée pour une génération locale.

## Hébergement

L’application Windows reste sur SQLite, sans écran de connexion. Le fichier `cabinet-production.zip` contient la même application pour un serveur Debian ou Ubuntu : PostgreSQL, connexion administrateur, nginx et un service qui redémarre tout seul.

Sur le serveur, après avoir décompressé l’archive :

```bash
sudo bash install.sh
```

Le bloc de configuration est en haut de `install.sh`. Laissez `CHANGE_ME` pour que l’installateur génère les mots de passe. Ils sont affichés une fois et copiés dans `/root/cabinet-medical-secrets.txt`. Le site n’écoute que sur la machine, derrière nginx. Une sauvegarde PostgreSQL est lancée chaque nuit.

## Contrôles

```powershell
npm run typecheck
npm run lint
npm run db:studio
```
