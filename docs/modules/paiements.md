# Module paiements

Branche : `feature/paiements`

Ce module enregistre les encaissements du cabinet en dirhams entiers.

## Fichiers principaux

- `src/pages/PaymentsPage.tsx`
- `electron/services/payment.service.ts`
- `electron/services/billing.ts`
- `src/lib/ledger.ts`
- `src/lib/receipt.ts`
- `prisma/migrations/20261210180000_payment_history/migration.sql`

## Actions

- Encaisser en espèces, carte, virement ou autre
- Suivre le total, le montant payé et le reste
- Rembourser ou supprimer un paiement
- Afficher l’historique
