# Branches

Le dépôt `logiciel-de-gestion-de-cabinet` utilise 7 branches.

| Branche | Rôle |
| --- | --- |
| `main` | Version complète de l’application |
| `develop` | Intégration des modules avant publication sur `main` |
| `feature/patients` | Patients, recherche et dossier |
| `feature/seances` | Séances, constantes, consultations et certificats |
| `feature/rendez-vous` | Calendrier mensuel et appel du patient suivant |
| `feature/paiements` | Encaissements, restes à payer et historique |
| `feature/rapports` | Tableau de bord, rapports de période et exports CSV |

`main` contient le logiciel entier : application Windows, base SQLite, et hébergement web (`server/`, `install.sh`).

Les bases `data/*.db` et les fichiers `.exe` restent hors Git. Elles contiennent des données locales ou dépassent la taille autorisée par GitHub.
