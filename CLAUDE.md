# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

How code is written follows "Code" in `Ki.CL/CLAUDE.md`.

## Commands

This is a Yarn 4 (Berry) workspace repo with two workspaces: `Server` and `Codegen`. Node >=24 required.

```bash
yarn install                # install all workspaces
yarn codegen                # regenerate Server/types/graphql.ts from the schema.graphql files
yarn development            # codegen + start Server (tsx watch, NODE_ENV=development)
yarn production              # codegen + bundle Server and start it with node (NODE_ENV=production)
yarn build                   # codegen + tsc --noEmit (typecheck only, no test suite exists)
yarn lint                    # oxlint
make words            # this repo's English to Ki.CL-i18n at KICL_I18N_URL; words.prune a release later
```

There is no test runner configured - verification is `yarn build` (typecheck) and `yarn lint`.

Codegen must be re-run (`yarn codegen`) after editing any `Server/modules/**/*.graphql` schema file - it regenerates the server resolver types (`Server/types/graphql.ts`). Scalar JS↔GraphQL mappings live in `Codegen/codegen.ts` and `Codegen/scalars.ts`.

## Architecture

### Workspaces

- **Server** - Apollo Server 5 + Express 5 GraphQL API (TypeScript, ESM, run with `tsx` in development). The image bundles it with esbuild (`yarn build:server`, into `Server/dist/index.js`) and starts it with `node` alone, so no yarn or tsx process runs beside it. Server scripts run from the repo root, and the server opens its files by paths from there, because inside the bundle every module's `import.meta.url` is the bundle's own.
- **Codegen** - GraphQL Code Generator config; reads all `Server/modules/**/*.graphql` schemas and emits typed resolvers.

### Federation

Core is a subgraph. [Ki.CL-api](https://github.com/kenilam/Ki.CL-api) is the api: it composes core with the other services into the graph the site calls at `/api`, and it owns the browser-facing client. The api reads each service's schema from the service itself, through Apollo Federation's `_service` field, so core's schema has `_service` and no `_entities`, since it has no entities.

`Server/type-defs.ts` is the merged SDL; `Server/schema.ts` adds the resolvers to it and Apollo Federation's `_service` field from `Server/federation.ts`. `{ _service { sdl } }` on `/api` answers core's SDL under federation's `@link` header, behind the client key, and the api composes core from it at `KICL_CORE_URL`.

The api refuses every root field without a session unless the service marks it `@public`, declared in `Server/modules/auth.graphql` and carried through composition by `@composeDirective`. Every session has passed a Turnstile check, so no field needs more than a session. If one ever does, the token gets the standard `scope` claim and the field federation's `@requiresScopes`. The mark is the only place a field's access is decided; core itself checks nothing.

New services prefix their root fields with their name (`colourFieldPick`), so none clashes in the api's graph. Every type a new service returns also has an `id`, so any consumer's Apollo cache normalizes it with no config. Core's fields and types predate both rules and stay as they are; they leave core with their modules, renamed on the way out.

### Module-per-feature schema

Each GraphQL feature lives under `Server/modules/<name>/` with a co-located `schema.graphql` + `resolver.ts` (and often `validation.ts`). `Server/type-defs.ts` globs every `modules/**/*.graphql` and merges them with `@graphql-tools/merge`, and `Server/schema.ts` imports each module's resolvers and builds the schema with `makeExecutableSchema`. To add a GraphQL feature, add a new `modules/<name>/` folder. A new module adds its resolver to `Server/schema.ts`, and the server won't start while a root field has no resolver. Resolvers aren't found by a glob at runtime, because the bundle holds only the modules that are imported.

Current modules: `contact`, `asset`, `tree-of-life`, `taxon-visual`, `taxon-search`, `portfolio`, `image-agent`, `kinetic-light`, `mentorship`. Accounts and sessions are [Ki.CL-identity](https://github.com/kenilam/Ki.CL-identity)'s.

### Path aliases (hard rule, enforced by `.cursor/rules/ts-path-aliases.mdc`)

Never use `../`-style relative imports inside `Server/`. Use the `@/*` alias, which maps to the repo root (`@/Server/...`, `@/Codegen/...`), for anything that would otherwise climb directories. Same-folder `./` imports are fine. Keep the `.js` extension on local ESM imports (this is ESM/NodeNext-style resolution even though `moduleResolution` is `bundler`). Codegen-emitted files are the one exception - they follow the scalar maps in `Codegen/codegen.ts` and should keep using `@/Codegen/...` / `@/Server/...` so regeneration stays consistent.

### Auth model

The api ([Ki.CL-api](https://github.com/kenilam/Ki.CL-api)) does every check: Turnstile, the session, the access token (verified with [Ki.CL-identity](https://github.com/kenilam/Ki.CL-identity)'s JWKS), the `@public` marks, the `@sessionless` marks on root fields that run without a session, and the `kicl_` operation-name prefix. Core checks one thing before anything else: every request, and every WebSocket upgrade, must carry `x-client-key` matching `KICL_CLIENT_KEY` (`Server/client-key.ts`), which the api forwards from the host. Cloud Run lets anyone reach it, so the key is what keeps it closed, and it takes the headers as the api forwards them. `createContext` reads `sub` from the `access_token` cookie without verifying it (`Server/helpers/access-tokens.ts`), since the api already has, and that `userGUID` is the visitor everywhere in core, as `context.tokenPayload`. Each resolver applies its own logic and throws its own errors.

Accounts, sessions and the signing key are Ki.CL-identity's. Core never reads `users` or `sessions`, never writes a cookie and never changes a session. Whether a visitor is signed in doesn't matter to core: an anonymous session's `userGUID` simply owns nothing that needs an account, such as portfolio access.

### Account deletion

When an account is deleted, Ki.CL-identity publishes `{ userGUID, email, at }` with the attribute `event: account-deleted` on its `ACCOUNTS_TOPIC` Pub/Sub topic, and a push subscription delivers it to `POST /internal/accounts/deleted` (`Server/data-sources/accounts/deleted.ts`). Pub/Sub can't send the client key, so that route also takes a push token signed as `PUSH_SERVICE_ACCOUNT` for core's own address (`Server/data-sources/google/push.ts`). Locally identity posts the same JSON there directly, with the key. Core deletes that person's portfolio access, contact messages (by `userGUID` or the lower-cased email), Image Agent threads and pictures (`forgetOwner`) and Kinetic Light readings, in `mongodb/forget-account.ts`. Each delete can run again with nothing left to remove, since Pub/Sub may deliver an event twice. An event that can't be read is acknowledged, so Pub/Sub doesn't retry it forever; a failed delete answers 500, so it does.

### Portfolio access

`portfolios` lists the pieces the caller may open, by the token's `sub`. Access is granted by hand with `make portfolio.grant PIECE=moonshot USER_GUID=<userGUID>` (`portfolio.revoke`, `portfolio.list`), and the userGUID comes from `make user.guid EMAIL=someone@example.com` in Ki.CL-identity, since core doesn't read accounts.

`/api`, `/graphql` and `/` share one Express app and one Apollo Server instance; `/graphql` and `/` serve the Apollo Playground and introspection in development.

WebSocket subscriptions are handled manually (not via the `ws`+`path` option, which breaks with two paths on one server) - `Server/index.ts` listens on `httpServer`'s `upgrade` event and routes to one of two `WebSocketServer({ noServer: true })` instances (`/graphql` vs `/api`) itself.

### Data layer

A module's folder holds only what that module uses. Code two modules or a script share goes in a shared place, and modules never import from each other: `Server/data-sources/ai` (the text, image and vision providers and their failover), `Server/data-sources/open-tree-of-life` (the OTOL API), and next to the collection it works on (`mongodb/tree-of-life/persist.ts`, `CreatedAsset` in `mongodb/assets/model.ts`). Collection folders never import each other either: code that works on several collections sits in `mongodb/` itself (`forget-account.ts`, `forget-image-agent-owner.ts`, `portfolio-relations.ts`, `image-agent-score.ts`), and what two AI providers share sits in `ai/` (`types.ts`). `Server/index.ts` importing each module's background task is the one exception, as the place the app is put together.

MongoDB via Mongoose (`Server/data-sources/mongodb/`), one folder per collection (`portfolios`, `portfolio-access`, `contact-messages`, `tree-of-life`, `assets` and others), each with a `model.ts`. Per-request DataLoaders (`TreeOfLife`, `Asset`) are created fresh per GraphQL context in `Server/context/index.ts::createLoaders` to avoid cross-request cache leaks.

Collections are snake_case plurals (`contact_messages`, `kinetic_light_readings`), named in each `model.ts`. Every field is camelCase, in Mongo and in GraphQL, root fields and arguments included. The exception is `accept-language`, which keeps the header's spelling.

Static assets (TaxonVisual images) live in Google Cloud Storage; `Server/data-sources/google/storage/` streams them through the server (at the path in `GOOGLE_STORAGE_PROXY`) rather than exposing the bucket directly, since the bucket is private and anonymous access 403s.

### TaxonVisual pipeline

`Server/modules/taxon-visual/pipeline.ts` is the most involved module: a fixed (non-agentic) pipeline - resolve OTOL lineage → resolve a representative living specimen → generate an image prompt → generate image → vision-score the result → tighten prompt and retry once if it fails → persist best candidate to GCS. Text and image generation each go through a provider failover chain (`Server/data-sources/ai/failover.ts`): providers are tried in order, each gets its own bounded retries, and a provider that reports a non-retryable quota/budget error (`ProviderLimitError`) is put in a 30-minute cooldown (in-process, `exhaustedUntilMs` map) so later requests skip straight to the next provider. A per-minute limit isn't a budget error, even though Gemini words it like one: the provider is retried once, then skipped only for the wait it reports. Every provider call has a timeout (text 30s, vision 45s, image 90s, Kinetic Light chords 2 minutes, a Kinetic Light arrangement 1 minute); a timeout moves to the next provider without retrying. Provider order is quality-first, with paid providers last: text `OpenAI → Groq → Gemini (cascade)`; images `OpenAI → Cloudflare Workers AI → Pollinations → Gemini`.

### ImageAgent

`Server/modules/image-agent/` is a conversation with a prompt-to-image agent (ported from the Python creative-brief agent, minus the copywriting tools). `imageAgentSend` records the person's message and returns at once; everything the agent does afterwards - a refusal, one clarifying question, progress while drawing, the picture - arrives as messages on `imageAgentThreadUpdated`, which pushes the whole thread on every change. Threads live in `image_agent_threads`, one drawing per record in `image_agent_jobs`, both owned by the token's `userGUID` (anonymous sessions included).

Each turn tells its owner how it's going through a notification (see Notifications).

The agent's turn is `respond.ts`: free local rules (`govern/rules.ts`) → OpenAI's free moderation endpoint → a small text-chain classifier that reads the earlier turns and decides whether the message is about a picture at all → a clarifier (`agent/clarify.ts`) that asks about one missing thing at a time (subject, style, setting, then mood or light), with tappable `choices` and a "Just draw it" skip on every question, up to three per picture, then draws. Drawing is the fixed loop in `agent/run.ts`, like TaxonVisual: refine the prompt → generate through the shared image failover chain → vision-score → retry once with the reviewer's notes → persist the best to GCS under `agent/`. It uses the same providers, from `Server/data-sources/ai`.

Quotas (`govern/quota.ts`) are counted from Mongo so a restart does not reset them: drawings per caller and overall per day, messages per caller and overall per day, different people per rolling hour (10; someone already counted carries on), a pause between messages, and one thread busy at a time. Refusals throw `TOO_MANY_REQUESTS` and are not recorded.

`imageAgentRetry` goes back to one of the person's messages (`rewind.ts`): later messages get `removedAt` and drop out of the conversation, the message is added again as a new one, and the brief, style and question count return to what they were then. Hidden messages stay in the document because the quotas count them; `visible()` in `types.ts` is what every reader of the conversation goes through.

The agent's turn is a background run (see Background runs), so it doesn't depend on the process that took the message. `recover.ts` closes a turn that has been quiet too long (THINKING 2 minutes, DRAWING 8) for the caller's session with a FAILURE message and sets the thread back to IDLE. It runs when a thread is read or a message is sent, not at start-up, because another instance may still be working on the turn.

A caller is the session token's owner (`userGUID`), and nothing else: the service does not read or store visitor addresses. Clearing cookies or changing device starts a new session with its own allowance; that is accepted, and the api's Turnstile check on every new session is what stops it being scripted. Every request needs a session, including reads, except the root fields their service marks `@sessionless`.

### Notifications

Work that carries on after its page is left tells its owner through [Ki.CL-notifications](https://github.com/kenilam/Ki.CL-notifications), a service of its own that owns the notifications and the bell. Core never reads or writes them. `Server/data-sources/notifications/notify.ts` publishes each step to the `NOTIFICATIONS_TOPIC` Pub/Sub topic, which pushes it to that service. Locally, with no topic, it posts the same request to `NOTIFICATIONS_URL`, a local notifications service.

A notice describes itself, so nothing on the site needs a list of kinds of work: its `source` (`<collection>/<documentId>`), the page `path` it links to, its `level`, whether it is still `running`, and its title and message as keys in the host's `common` namespace, or `api:` keys in core's own. `notify.ts` holds the paths by collection and the look by message key. Each notice carries the time its step happened, and the notifications service ignores one older than what it has, so a late or repeated delivery never goes backwards.

- `notify(owner, collection, documentId, words)` is one visitor's notification for a record. Kinetic Light (`kinetic-light/notify.ts`) and Image Agent (`image-agent/notify.ts`) write their owner's at each step.
- `notifyWatchers(collection, documentId, words)` reaches everyone already waiting on a record without core knowing who they are. A Tree of Life plate (`mongodb/tree-of-life/plates.ts`) settles this way; a visitor who joins a plate after it settled is told at once.

A deleted account's notifications are removed by the notifications service itself, from Ki.CL-identity's account-deleted event.

### KineticLight

`Server/modules/kinetic-light/` keeps the songs behind the host's Kinetic Light links, in `kinetic_light_readings`. A TTL index removes each one at its `expiresAt`: 30 days after it was made, or 99 years for an example. Examples have no owner, so they count against no one's quota, and `kineticLightExamples` lists them for every visitor; `make kinetic-light.examples IDS="<id> <id>"` turns songs into examples, and `make kinetic-light.migrate` brought older songs to this shape. A song keeps only its title, not the file's name: a sheet starts with the name without its extension, which the vision model replaces when it finds a title, and a saved file sends the title the browser read. A song is a sheet the API read (`source` SHEET) or a MIDI or MusicXML file the browser read and sent with `kineticLightSave` (FILE, stored as base64 MIDI or MusicXML text, at most 50 a day). Anyone with a link can open it through `kineticLightReading(id)`.

`kineticLightRead` takes the file as base64 (up to 8 MB, which is why the GraphQL routes accept 12 MB bodies), stores a record in `kinetic_light_readings` with status READING, and answers at once. The read itself is a background run (`run.ts`, `task.ts`). A task carries at most 1 MB and the whole read needs the sheet, so with a queue the sheet is kept under `private/` in the pipeline bucket while it's read and deleted when the read ends. A lifecycle rule deletes anything left under `private/` after a day, and the `/assets` proxy never serves that prefix. Without a queue the sheet stays in memory.

- The notes come from the sheet reader in `Omr/`, a separate Python service around homr (AGPL-3.0, so it stays its own program), at `KINETIC_LIGHT_OMR_URL`. A PDF made by notation software (Sibelius, Finale, Dorico, MuseScore) is read from its drawing (`drawing.py`, music-font glyphs and shapes); other files go to homr, which reads lead sheets and piano music. `omr.ts` calls it with the client key. It also says how many bars each line of music has and how many notes it found.
- The chords, title and tempo come from the vision chain, with `gemini-3.5-flash` first (`MODELS` in `read.ts`). The sheet reader runs first so the model can be told each line's bar count, and `read.ts` numbers the bars from the start of each line, so a bar the model leaves out only moves chords on its own line. The Gemini call streams (`onText` on the vision options), and `read.ts` reads the title and each finished line out of the partial reply.
- The repeats and octave lines printed on the sheet come from a second question to the same chain (`marks.ts`), asked beside the chords and only when the sheet reader found notes. It asks for nothing else, because the model placed the marks less reliably when asked for them together with the chords. It gives each as a first and last bar, and an octave line with how many octaves it moves the notes. If it fails, the song is READY without them. The record keeps them as `repeats` and `octaveShifts`, on the sheet's own bar numbers, and `musicxml` stays as the sheet reader wrote it. The host applies them when it opens the song. The sheet reader doesn't read words such as "8va until [E]", and marks only some repeat signs.
- `kineticLightReadingUpdated` pushes the record at each step: stage NOTES, then CHORDS with the bar and note counts, then the title and chords as the model writes them, then READY with the MusicXML, or FAILED with a translated `failure`. `kineticLightReadings` lists the caller's sheets still being read, so a page load picks up whatever the subscription missed. Each step also writes the owner's notification (see Notifications). Updates reach every instance through the change stream.
- Either reader can fail on its own: the reading is then READY without `musicxml`, or without chords, title and tempo. Both failing is FAILED `unavailable`, and nothing found is FAILED `no_music`.
- `kineticLightArrange` asks the text chain to arrange a song, once (`arrange.ts`). The browser sends an outline: the title, tempo, beats per bar, and for each bar where notes start on a grid of eighths, triplets or sixteenths, with `b` for a note below middle C. The API adds a sheet's chords. The model chooses the sound (the grand piano, the 16′ house piano, an upright piano, a Wurlitzer or an FM synth), the drums (none, the acoustic kit, the same kit recorded lo-fi, hand percussion, the LinnDrum or the TR-808 drum machine) and the scene's zoom, colour and glow, and writes the drums in sections of bars, each with a one-bar pattern, an optional fill on its last bar and a crash. The reply is checked and clamped and kept on the record as `arrangement`, and a song that already has one comes back as it is. Only the owner can ask: the host asks the first time `mine` is true and `arrangement` is null, which is when the owner first opens the song.
- Sheet quotas (`quota.ts`) follow the image agent's and are counted from the SHEET records: one read at a time per caller, a pause between reads (30 seconds), reads per caller and overall per rolling day, and different people per hour. One at a time is also a unique index on `ownerGUID` over READING records, so two instances can't both start one. `recover.ts` fails a READING record after 10 minutes, when the caller's readings are read or a new one starts, since a restart ends the read halfway.

### Background runs

Work that carries on after the request that asked for it (an image agent turn, a sheet read, a Tree of Life plate) is started with `runLater` from `Server/data-sources/google/tasks/`. With `API_RUNS_QUEUE` and `API_RUNS_URL` set, it becomes a Cloud Task: the queue calls `POST /internal/runs/<run>` on this service with the client key as a header, and the work runs before the response is sent. Cloud Run gives a CPU only while a request is in flight, so work left running after a response stalled. The queue makes one attempt (a retry would pay for the work again), the task's deadline is 15 minutes, and the service's request timeout has to be at least that. The task carries the request's languages, and `withAcceptLanguages` restores them. Without the variables, as in local development, the work runs in-process.

- Each module's `task.ts` holds its handler, and `Server/index.ts` maps the run names to them, as the place the app is put together.
- A Tree of Life plate is claimed before its run is queued (`mongodb/tree-of-life/claim.ts`, `visualRunUntil`), so only one run holds it across every instance. A run lets go when it ends, and a claim that outlives its run lapses after 16 minutes, so a PENDING plate whose run died is drawn again on the next view.

Events reach subscribers on every instance through one change stream per process (`mongodb/changes.ts`) over `image_agent_threads`, `kinetic_light_readings` and `tree_of_life`. A module registers with `onChange` how its records become events, and while the stream is open it doesn't publish its own writes. If the stream can't open, writes are published in-process again until it does. Atlas Flex may allow only a few change streams per cluster, shared by `dev`, production and local servers, so each process opens one and the API's `maxScale` stays low. Every subscription is answered first with what's true now (`helpers/starting-with.ts`), then with each update. A phone drops the WebSocket whenever its browser leaves the foreground, and an update sent while it's down is lost; the client re-subscribes when it reconnects, so the catch-up brings it level. A thread and a plate send their record, and readings send the caller's in progress or changed in the last 30 minutes.

### User-facing text

No sentence a person reads is written in the code. Error messages, validation messages, the image agent's fixed lines and the emails are in `Server/locales/en-US/api.json` and `Server/locales/en-US/email.json`, and reach [Ki.CL-i18n](https://github.com/kenilam/Ki.CL-i18n), which owns the `translations` collection, when core deploys: the `Words` step in `cloudbuild.yaml` sends `Server/locales` with `scripts/words.mjs` before the new code goes live. Locally, `make words` sends it to the Ki.CL-i18n service at `KICL_I18N_URL`.

`translate(namespace, key, values?)` in `Server/helpers/translate.ts` reads a string. It is synchronous: it answers from a copy kept in memory (`Server/data-sources/i18n/words.ts`), which asks `Ki.CL-i18n`'s `/internal/translations` for the translations of exactly the English in the JSON files, before the server listens and again every 60 seconds, and from the JSON file for English or a key `Ki.CL-i18n` doesn't have yet. So a new key works before it is translated. It follows i18next for what the files use: `{{name}}` values, `context` (`key_<context>`), plural forms picked with `Intl.PluralRules` for the language (`key_one`, `key_few`, `key_other`, and `key_zero` for 0 when it exists) and `$t(other_key)` within the namespace.

### Languages

The request's `Accept-Language` header picks the language, and nothing else does: no argument, no custom header. `Server/middleware/accept-language.ts` sends it to `Ki.CL-i18n`'s `/internal/accept-language`, which answers with the complete languages it matches, highest `q` first, `en-US` last, and runs the request inside an `AsyncLocalStorage` with that list (`Server/helpers/accept-language.ts`). Each answer is kept for a minute (`Server/data-sources/i18n/index.ts`), and one that fails gives `en-US`. `translate()` answers in the first language of the list. The site's words, the list of languages and its live updates are `Ki.CL-i18n`'s fields, not core's. Work a request starts, such as the image agent's turn, keeps the request's languages. Outside a request the language is `en-US`.

- The languages, the strings and the translate runs belong to `Ki.CL-i18n`: it keeps the `locales`, `translations` and `translation_runs` collections, translates on dev and copies to production, and has the commands that change them (`make locales.add`, `make translations.translate` and the rest). Core never reads them; it asks `Ki.CL-i18n` at `KICL_I18N_URL`.
- `en-US` is `SOURCE` (`Server/helpers/language.ts`), the language the files are written in.
- Names follow the standard they come from: the field is `accept-language` in Mongo, and `acceptLanguage` only where a hyphen can't be written (TS, GraphQL).

To add a string:

- Add a key to the JSON file, keeping the keys sorted. Keys are lower case with underscores, flat, grouped by their first words (`error_*`, `validation_*`, `image_agent_*`; in `email.json`, the email's name). Values from elsewhere go in as `{{name}}`, never by joining strings. A key ends in `_one`, `_other` or `_zero` only when it is a plural form.
- Read it where the message is produced, on each call, not into a module-level constant: `throw NotFound(translate('api', 'error_otol_subtree_not_found'))`. The error factories in `Server/errors` take the finished message, and their defaults are translated already (`Unauthenticated()`). The `extensions.code` values are what clients depend on and do not change.
- In a valibot schema use `message('validation_email')` from `Server/helpers/validation/message.ts`. It hands valibot a function, so the schema stays at module level and the text is read when a check fails.
- In an email, the templates call `t('key')` and the `.ts` beside each one builds the subject and the plain-text body from the same keys. `layout.pug` takes `language`.
- A deploy sends the English, and `Ki.CL-i18n` translates it. To remove strings, run `make words.prune` a release after the one that stops reading them.

Not copy, and left in the code: prompts sent to models, log lines, script output, errors thrown for developers, GraphQL descriptions, and machine-readable bodies such as `{ "error": "Unauthorized" }`.

### Environment

Every value that differs between machines or deployments comes from the environment: `.env` locally, the service's variables on Cloud Run. `.env.template` lists the names and nothing else. `Server/environment.ts` is the only place the server and its scripts read them, and it stops at startup with `<NAME> is not set in .env` when one it needs is missing. No value has a default in code. Limits, quotas and model names are the same everywhere, so they stay in code next to what they limit.

- `NODE_ENV`: `development` or `production`. `make run` and `make run.production` set it, and so does the Dockerfile. Development lets every origin through CORS.
- `PORT`: the port core listens on. Cloud Run sets it.
- `MONGODB_ATLAS_URI` and `MONGODB_DATABASE`: the cluster and the database in it.
- `GRAPHQL_INTROSPECTION` and `APOLLO_PLAYGROUND`: optional. `true` turns on introspection, and the playground with its GET routes; empty leaves them off.
- `GOOGLE_STORAGE_BUCKET_ID` and `GOOGLE_STORAGE_STATIC_BUCKET_ID`: the buckets behind `taxon-visual` and `static` under the asset path.
- `GOOGLE_STORAGE_PROXY`: the path the buckets are served under.
- `GOOGLE_STORAGE_SERVICE_ACCOUNT`: optional. A service-account key as one line of JSON, for a machine with no Google identity. Empty uses Application Default Credentials: the service's own account on Cloud Run, and `gcloud auth application-default login` locally.
- `API_RUNS_QUEUE` and `API_RUNS_URL`: optional. The Cloud Tasks queue, and this service's own URL that the queue calls (see Background runs). Empty runs the work in-process.
- `ADPLIST_MENTOR_SLUG`: optional. The ADPList profile the mentorship query reads, as in `adplist.org/mentors/<slug>`. Empty answers null.
- `KINETIC_LIGHT_OMR_URL`: the sheet reader in Ki.CL-api's `Omr/`.
- `MAILER_SERVICE`, `MAILER_USER` and `MAILER_PASSWORD`: optional. The Gmail account the emails are sent from, with an app password rather than the account's own. Without all three, development prints the emails to the console and production refuses to send.
- `MAILER_FROM`: optional. An address the account may send as, such as a no-reply alias. Empty sends as `MAILER_USER`.
- `MAILER_CONTACT`: the monitored address contact-form messages go to.
- `KICL_CLIENT_KEY`: the key every request must carry in `x-client-key`, and the one core sends to i18n, Omr and its own Cloud Tasks. Each environment has its own; locally it's the same value as the services and hosts on this machine. The deploy's `Words` step reads it from the secret named in the `_CLIENT_KEY_SECRET` substitution.
- `PUSH_SERVICE_ACCOUNT`: optional. The account Pub/Sub signs its pushes as. Empty, as locally, a push needs the client key like any other request.
- `OPENAI_API_KEY`, `CLOUDFLARE_ACCOUNT_ID` with `CLOUDFLARE_API_TOKEN`, `POLLINATIONS_API_KEY`, `GROQ_API_KEY` with `GROQ_TEXT_MODEL`, and `GEMINI_API_KEY`: optional. A provider without its key is skipped, except Pollinations, which works without one at lower limits. Groq has no default model, because it retires them.
- `NOTIFICATIONS_TOPIC` and `NOTIFICATIONS_URL`: optional. The notifications topic in a deployment, or locally a notifications service to post to instead. With neither, no notification is sent.
- `KICL_I18N_URL`: optional. Ki.CL-i18n's root, dev's by default: core asks it for its words and the visitor's languages, and `make words` sends this repo's English there. Empty answers everything in English. The deploy's `Words` step takes it from the `_I18N_URL` substitution.

## Writing

Comments, commit messages and docs are read by people. Keep them plain: say what and why in normal sentences, no flourishes, no rhythm tricks, no narrating what the code already shows. If it would sound odd said out loud to a teammate, rewrite it.

Text a person reads in `api.json` or `email.json` links what it names, as "Writing" in Ki.CL's CLAUDE.md says: a page on the site by its path, and a source, spec, tool or web feature by its own page.
