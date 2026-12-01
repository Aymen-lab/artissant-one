# Manuel — Test de fumée (Smoke Test)

Parcours minimal à valider avant chaque déploiement. Durée ~5 min.
Se connecter avec un compte rattaché à une entreprise (`company_id` non nul).

## Pré-requis

- [ ] `.env` configuré (voir `.env.example`)
- [ ] Migrations appliquées (`supabase db push`)
- [ ] `npm run build` passe sans erreur

## Parcours principal

| #   | Étape                                                               | Résultat attendu                                                                                         |
| --- | ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| 1   | **Créer un client** (`/customers` → Nouveau client)                 | Client visible dans la liste, ouvrable sur `/customers/:id`                                              |
| 2   | **Créer un devis** (`/quotes/new`) pour ce client, ajouter ≥1 ligne | Numéro `DEV-...` généré, total calculé, redirige vers le devis                                           |
| 3   | **Modifier le devis** (statut brouillon)                            | Lignes modifiables, total recalculé, sauvegarde OK                                                       |
| 4   | **Dupliquer le devis**                                              | Nouveau devis `quote_type=duplicate`, lignes copiées, original inchangé                                  |
| 5   | **Créer un avenant** depuis le devis initial                        | Nouveau devis `quote_type=amendment`, lié au parent, 1 ligne par défaut, note "Avenant lié au devis ..." |
| 6   | **Marquer accepté** puis **Convertir en facture**                   | Numéro `FAC-...` généré, redirige vers `/invoices/:id`, devis verrouillé en édition                      |
| 7   | **Paiement partiel** (ex. 50 %)                                     | `paid` augmente, `balance` diminue, statut `partial`, total payé ≤ total                                 |
| 8   | **Paiement final** (solde restant)                                  | `balance = 0`, statut `paid`, bouton paiement masqué/désactivé                                           |
| 9   | **Créer une relance** sur la facture/le client                      | Relance enregistrée et visible dans l'historique                                                         |

## Vérifications transverses

- [ ] **Garde-fou paiement** : impossible de payer plus que le reste à payer (message FR clair)
- [ ] **Pas de doublon de facture** : un devis déjà facturé masque "Convertir en facture" et affiche "Voir la facture"
- [ ] **Numérotation** : devis et factures ont des numéros uniques et séquentiels
- [ ] **Google OAuth** : « Continuer avec Google » → retour sur `/dashboard` avec session active (pas de rebond vers `/login`)
- [ ] **Inscription email** : si confirmation requise, message « Vérifiez votre email » (pas de redirection vers `/dashboard`)
- [ ] **Multi-tenant** : un utilisateur ne voit que les données de son `company_id`

## Contraintes DB à ne pas violer (régressions possibles)

- `payments.amount > 0`
- `invoices.paid <= total`, `balance >= 0`
- `quote_lines.quantity > 0`
- montants `>= 0` sur devis/factures
- unicité `(company_id, quote_number)` et `(company_id, invoice_number)`
