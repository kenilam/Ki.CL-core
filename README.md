# Ki.CL-core

The GraphQL subgraph behind ki-cl.com for everything that hasn't moved into a service of its own yet: contact, mentorship, portfolio access, and the experiments still waiting to move. Accounts and sessions are [Ki.CL-identity](https://github.com/kenilam/Ki.CL-identity)'s, languages are [Ki.CL-i18n](https://github.com/kenilam/Ki.CL-i18n)'s and notifications are [Ki.CL-notifications](https://github.com/kenilam/Ki.CL-notifications)'. The gateway, [Ki.CL-api](https://github.com/kenilam/Ki.CL-api), composes it with the other services into the one graph the site calls at `/api`.

`make run` starts it locally, and `make registry.local` writes its record, with the schema it publishes, to `~/.kicl/registry/services/core.json` for a local gateway. `cloudbuild.yaml` checks that schema against the other services before every deploy.

## Release

A merge into `develop` runs `cloudbuild.yaml` on the `ki-cl-core-develop` trigger, which deploys `ki-cl-core-dev`. The Release workflow fast-forwards `main` to `develop`, and `ki-cl-core-main` deploys `ki-cl-core`. Each build checks the schema against the other services in the registry (`Check`), stops if the service lets anyone invoke it (`Private`), sends its English (`Words`), deploys, then publishes its record and schema to the registry (`Publish`).

The `Words` step runs `scripts/words.mjs`, which sends `Server/locales` to Ki.CL-i18n before the deploy. Dev's Ki.CL-i18n translates what's new at once, and production's copies dev's translations, so a change reaches dev first. A failed send doesn't stop the deploy, and the nightly run fills in what's missing. Locally, `make words` sends the same files to `I18N_URL` in `.env`, and `make words.prune` removes keys a release after the code stops reading them.
