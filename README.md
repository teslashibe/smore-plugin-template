# S’more sidebar template

Start a sidebar from this GitHub template or generate one from a local checkout. Camp loads `gui/plugin.toml` and `gui/init.ts` directly. Only the development tools need dependencies.

## Try the sample

Use Bun 1.4.4, Git and Python 3.12. The desktop callback uses Camp’s `openwork-python` command. Dictation uses the desktop microphone and local voice plugin.

```sh
bun install --no-save
bun run verify
sh install.sh
```

Open a local session in Desktop, review the plugin permissions, then use `/smore-sample` or `Alt+Shift+S`. Choose **Review locally** to create and edit drafts without an account. The sample reads the list of agents after sign-in and refuses every send. `sh install.sh --uninstall` removes just the link to this checkout.

## Create a channel

```sh
bun run scaffold -- --id smore-lake --name "S’more Lake" --role "Community review" --command smore-lake --out ../smore-lake
cd ../smore-lake
bun install --no-save
bun run verify
```

The destination must be a new folder. The generator updates the package, manifest, command, shortcut, starter adapter and README. It copies the core and tests without Git history or dependencies.

- Set the identity, minimum scopes, required tools and optional settings in `gui/blueprint.ts`. A teammate descriptor can include a static geometric `faceSvg`, jobs and a panel address of the form `smore-lake:main`. Only that descriptor, a registration handle and badge counts cross `camp.teammates`.
- Implement `discover`, `validate`, `preview`, `dispatch`, `receipt` and `draft` in `gui/adapter.ts`. Discover stable canonical IDs, show the full destination and body in the preview, and use the provided idempotency key in the tool arguments and `api.call`. Return a validation message to block a send, or `{ notice }` to include relevant rules in the confirmation. Only dispatch after approval. Receipts are read-only and must include a matching receipt ID before a delivery counts as sent. Add fixtures in `test/adapter.test.ts`.
- A channel may provide `setup` to ask before changing watched lists in the cloud. An adapter that supports `withdraw` can mark an invitation with `fields.withdraw = "true"` for a separate, confirmed withdrawal after delivery. Use `fields.learn = "false"` to exclude a category from learning.
- Use `idempotencyKey(item)` when a destination may receive at most one action across sessions. Derive the key from the canonical destination ID. For setup and drafting errors, put fixed, actionable messages in `blueprint.notices` and throw the corresponding error code. Raw server errors stay out of the panel.
- From a generated checkout, update the vendored core with `bun run sync-core -- --from ../smore-plugin-template`. Inspect the diff and run `bun run verify` before committing.
- From a committed plugin checkout, `bun run sync-camp -- ../smores-camp` copies `gui/` to `packages/desktop/plugins/<id>`, checks byte parity and records the source revision and license in the desktop notices. Run the Camp guardrails and plugin typecheck before submitting the bundle.

## Shared design and sign-in

`gui/core/tokens.ts` defines the Field Guide palette, type sizes and spacing. Use `FieldGuide(ui, Tokens(view.dark))` from `gui/core/fieldGuide.ts` for headings, cards, counted tabs, avatars and search. Desktop supplies the fonts and native controls. Use the panel’s measured width to choose a layout. The split view starts at 704 points and reserves 272 points for the list.

For a channel with its own runtime, run `bun run sync-shared -- --target ../smore-linkedin --check` from this template to compare `tokens.ts`, `fieldGuide.ts`, `grant.ts` and `transport.ts`. Omit `--check` to copy those four files. Review the diff and verify both checkouts. Use `sync-core` only for generated channels that use the entire template runtime.

Declare every permission in `scopes`. List the ones a reader can omit in `optionalScopes`. If the remaining scopes all end in `:read`, the sidebar offers **Full sign-in** and **Read-only sign-in** when those choices differ. The sample requests only `agents:read` and cannot send.

If your channel has a read tool that returns the approved workspace, set `workspaceDiscovery` in its blueprint. Supply the `tool`, required `scope`, any `arguments` and an `identify(result, base)` function. Validate the response and any URL against the expected origin and channel before returning a workspace UUID. The shared grant checks the workspace with `tools/list` before saving it. A channel that already has `admin:read` and permits `smore_get_workspace_settings` can use the built-in settings lookup.

## Review and privacy

Each plugin signs in separately. Approve one workspace in the browser. If the browser cannot finish the loopback redirect, paste the complete return address in the sidebar. Camp supplies the current profile and workspace. Standalone plugins can discover the approved workspace through their channel. If the sample asks for a **Workspace ID**, copy it from **Settings → General** in the approved workspace and paste it in the sidebar. Switching workspaces starts another sign-in.

Only the plugin’s OS keychain entry, `smore.oauth.<id>`, stores the access and refresh tokens. Sign-out clears the local grant. When the issuer has no automatic revocation endpoint, open **Settings → Connections** in the approved workspace. Under **MCP and API**, find the plugin on this device and choose **Remove** to finish revoking access.

The default origin is `https://app.makesmores.com`. A development blueprint may explicitly set `developmentOrigin` to an HTTP loopback origin with a port. Use a separate development plugin ID. No workspace file can choose the server.

Reviews, watched lists, preferences and confirmed examples are local plaintext in `.opencode/<id>-queue.json`, `.opencode/<id>-lists.json` and `.opencode/<id>-voice.json`. Keep these files private and out of version control. The files separate sessions and workspaces. Auto-checks and learning start off. **Tick now** fetches items without sending. **Review before sending** asks for exact confirmation, saves a lock and makes one submission. If delivery is uncertain, use **Check receipt**. Never repeat a submission to check its outcome.

If a lookup returns `charge_pending`, the sidebar switches to manual checks and saves that setting. Verify the charge in S’more before checking again or restoring the schedule.

`Mod+Alt+M` starts or stops dictation in Compose. Learning requires a verified sent message and an explicit choice to use it. After the configured threshold (100 by default), the sidebar uses up to ten recent confirmed examples to rank suggestions locally by length, punctuation and line breaks. Disabling learning stops their use. If a writing request returns a draft ID, **Check suggestion** reads that request again. Review the text and facts before choosing whether to use the suggestion.

## Verification

`bun run verify` runs strict typechecking, the TypeScript scanner, manifest schema validation and fixture tests. It checks comment trivia, agent instructions, prohibited directories and vendor wording. The tests use fake services, temporary workspaces and a loopback callback. They require no account or live send.

Do not add or retain code comments.
