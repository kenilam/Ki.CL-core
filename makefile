build:
	@echo ⌛ building...
	yarn run build
	@echo done

codegen:
	@echo ⌛ generating...
	yarn run codegen
	@echo done

install:
	@echo ⌛ installing...
	yarn
	@echo done

lint:
	@echo ⌛ linting...
	yarn run lint
	@echo done

run:
	@echo ⌛ running development...
	yarn run development

run.production:
	@echo ⌛ running production...
	yarn run production

start:
	@echo ⌛ starting...
	yarn install && yarn run start
	@echo ✅ done

# A new Ed25519 key for JWT_SIGNING_KEY, printed as PKCS#8 PEM. Pipe it into
# Secret Manager rather than the terminal: make jwt.key | gcloud secrets versions add jwt-signing-key --data-file=-
jwt.key:
	@node -e "process.stdout.write(require('node:crypto').generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }))"

# Portfolio access: make portfolio.grant PIECE=moonshot EMAIL=someone@example.com
# MONGODB_DATABASE=production picks the production database.
portfolio.grant:
	@npx tsx Server/scripts/portfolio-access.ts grant "$(PIECE)" "$(EMAIL)"

portfolio.revoke:
	@npx tsx Server/scripts/portfolio-access.ts revoke "$(PIECE)" "$(EMAIL)"

portfolio.list:
	@npx tsx Server/scripts/portfolio-access.ts list "$(PIECE)"

# Kinetic Light songs: make kinetic-light.migrate brings every song to the
# current shape, then make kinetic-light.examples IDS="<id> <id>" makes songs
# examples every visitor can play. MONGODB_DATABASE picks the database.
kinetic-light.migrate:
	@npx tsx Server/scripts/kinetic-light.ts migrate

kinetic-light.examples:
	@npx tsx Server/scripts/kinetic-light.ts examples $(IDS)

# Contact form: make contact.forget EMAIL=someone@example.com
# Deletes every message kept under that address, for a deletion request.
contact.forget:
	@npx tsx Server/scripts/contact-messages.ts forget "$(EMAIL)"

# This service's record for a local gateway, in the registry folder outside every repo that the gateway reads.
REGISTRY ?= $(HOME)/.kicl/registry

registry.local:
	@mkdir -p $(REGISTRY)/services
	@npx tsx Server/scripts/registry.ts record http://localhost:3110/api > $(REGISTRY)/services/core.json
	@echo "wrote $(REGISTRY)/services/core.json"

# This repo's English, sent to I18N_URL in .env the way each deploy's Words step sends it. A release later, words.prune also removes the keys the files no longer have.
words:
	@node --env-file-if-exists=.env scripts/words.mjs Server/locales

words.prune:
	@node --env-file-if-exists=.env scripts/words.mjs Server/locales prune
