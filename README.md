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

`gui/core/tokens.ts` defines the Field Guide palette, type sizes and spacing. It is generated from the pinned token snapshot in `scripts/tokens.source.css`, so change the source and run `bun run sync-tokens` rather than editing the file by hand. Every colour in the snapshot appears under its CSS name, such as `line2`, `sel` or `waitBg`, and the names channel plugins already read (`lineStrong`, `selected` and the `good`, `wait`, `warn` and `bad` pairs) keep their values, so `sync-shared` never renames a colour under a channel. Use `FieldGuide(ui, Tokens(view.dark))` from `gui/core/fieldGuide.ts` for headings, cards, counted tabs, avatars and search. Desktop supplies the fonts and native controls. Use the panel’s measured width to choose a layout. The split view starts at 704 points and reserves 272 points for the list.

For a channel with its own runtime, run `bun run sync-shared -- --target ../smore-linkedin --check` from this template. It compares `tokens.ts`, `fieldGuide.ts`, `grant.ts`, `transport.ts`, `signInWeb.ts`, `signInApp.ts`, the font and Tailwind licenses and `gui/icons/smore-flame.svg`. Omit `--check` to copy the shared files. Review the diff and verify both checkouts. Use `sync-core` only for generated channels that use the entire template runtime.

Create `SignInWeb(ctx, ui, current, redraw)` for the session. Pass its `render` function to `FieldGuide(ui, Tokens(view.dark), props, open, signIn.render).signInStart` and call `signIn.close()` when the panel closes or the session changes. The `embeds` capability lets Desktop display the S’more app’s sign-in page offline. If the engine is unavailable, the panel uses native controls. The page shows which app is asking for access. Email, verification codes and workspace approval stay in the browser.

**Sign in** requests every permission in `scopes`. List permissions the workspace can omit in `optionalScopes`. The plugin checks what the workspace granted before enabling each tool. The sample requests only `agents:read` and cannot send.

To refresh the page, set `SMORE_APP` to a local app checkout (the default is `../smore-agents`). Update the pinned revision in `scripts/sign-in.mjs`, then run `bun run sync-sign-in` and `bun run sync-sign-in --check`. The script uses React, React DOM, TypeScript and PostCSS to render the app’s components, styles and fonts into `gui/core/signInApp.ts`. Generated channels ship this file and the licenses for Geist, Funnel Display and Tailwind. They don’t need the app checkout or React at runtime.

If your channel has a read tool that returns the approved workspace, set `workspaceDiscovery` in its blueprint. Supply the `tool`, required `scope`, any `arguments` and an `identify(result, base)` function. Validate the response and any URL against the expected origin and channel before returning a workspace UUID. The shared grant checks the workspace with `tools/list` before saving it. A channel that already has `admin:read` and permits `smore_get_workspace_settings` can use the built-in settings lookup.

## Design references

Every channel plugin draws from one set of references. `smore-linkedin/core/fieldGuide.ts` is the component reference implementation: headings, cards, counted tabs, avatars and search all come from it, so build a new panel from those pieces rather than inventing new ones. The token reference is `smore-agents/frontend/theme/tokens.css`, with the component measurements in `theme/fieldguide.css` beside it. The template keeps a pinned copy of the token file at `scripts/tokens.source.css` and generates `gui/core/tokens.ts` from it, so a channel never carries its own idea of a colour or a size.

These are the measurements a channel plugin must match:

- Display headings are 30px on a 36px line (`type.heading`) and section headings are 20px on a 24px line (`type.subhead`). Names are 16px on a 24px line.
- Body text is 14px on a 20px line (`type.body`). Rows and messages share that size. Captions are 12px on a 16px line, and the small step is 13px for compact tabs and footnotes.
- Corner radii are 4, 6, 10 and 14 points, from `radius.xs` to `radius.l`. Cards and the search field use 14, buttons and inline boxes use 10, and count badges use 4.
- The panel is 460 points wide. The split view is 864 points wide and starts at 704, with 272 points reserved for the list and 264 for the search field.
- The primary button fills with flame and uses flame-ink text (`button.accent: "primary"`). Secondary buttons are outlined on the paper colour (`button.normal: "outline"`). Both use the small size, a 36 point minimum height, a one point press offset and the shared easing.

Three checks fail when a channel drifts from these references. `bun run sync-tokens -- --check` regenerates `gui/core/tokens.ts` from the token source and fails on any value that differs, naming the lines that changed. With `SMORE_APP` set, or a `../smore-agents` checkout beside this one, it reads the live `theme/tokens.css`; otherwise it reads the pinned snapshot, so it works the same in a multi-repo checkout and in CI. `bun run check-rules` fails on a colour literal anywhere in `gui/` except `tokens.ts` and `signInApp.ts`, and `bun run verify` runs the typecheck, the rules check, the manifest check and the tests together. To move to a newer token snapshot, update `scripts/tokens.source.css`, run `bun run sync-tokens` and review the diff before committing.

## Lessons from Camp staging (31 December 2026)

These rules come from a day of fixing the LinkedIn panel inside S’more Camp. The shared files in this template already follow them. Keep them when a channel keeps its own runtime.

- **Camp supplies the sign-in.** When Desktop starts a plugin with the option `campSharedLogin: true`, the channel account from `camp.smore.mcp` carries `sidebarRequest` and `result`. The grant sends every S’more request through that account and never starts a browser approval. The panel shows the same **Sign in to S’more** page; its button opens the Camp account page through `openAccount()`. There is no `standalone` flag any more, and the rules check fails on one.
- **Read the account again on every request.** Camp replaces the account object when the workspace name or sign-in generation changes. A handle kept from an earlier read stops answering, and the panel shows “Sign in to S’more to continue” while Camp is signed in. `grant.ts` re-reads `account()` in `rebind()` and inside `post()`; do the same in any code that calls a contract function.
- **Return the account as it came.** `account()` in `runtime.ts` returns the channel’s account object unchanged, so its transport functions survive. Copying only `profile` and `workspaceId` drops them. When Camp says the sign-in is shared and the account has no transport functions, treat the channel as signed out instead of starting a browser approval.
- **Hide the duplicate sidebar row.** When Camp provides the teammate, the `sidebar.section` slot returns `null`. Without that guard the sidebar shows a second row above the Camp leader. The rules check fails on a `sidebar.section` slot without it.
- **Hold the unread count for 15 seconds.** When the chat link rebuilds, the count stays visible for `rebindGrace` seconds instead of dropping to zero and coming back.
- **Keep colours in `tokens.ts`.** The rules check fails on a colour literal outside `tokens.ts` and `signInApp.ts`, so `fieldGuide.ts` and `signInWeb.ts` read borders, backgrounds and hover shades from the palette.
- **Relay entries are replaced, never trusted.** Camp owns the relay registration on the local server. The server can report a dead relay as “connected”, so Camp replaces a leftover `smore` entry before it registers a live one and waits longer between failed attempts. A channel that adds its own relay registration should do the same: a status of “connected” does not prove the address answers.
- **A busy secret store is not a sign-out.** Camp reports a busy or locked secret store as unavailable, so the panel waits instead of clearing its session.
- **Test with Codex Computer Use on the staging build.** Use the Codex CLI bundled with the ChatGPT app (`/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex`) with `-c 'mcp_servers={}'`. The Homebrew `codex` hangs Computer Use for 300 seconds when `~/.codex/config.toml` lists many MCP servers.
- **One staging app.** Build into `dist/camp-staging` inside the Camp checkout only and keep that one copy of `S'more Camp Staging.app`. Copies elsewhere made macOS launch older builds.
- **Commit before syncing.** `sync-camp` refuses to run while the bundled plugin folder has uncommitted changes. Commit the previous sync first.

## Review and privacy

Each plugin signs in separately. Approve one workspace in the browser. If the browser cannot finish the loopback redirect, paste the complete return address in the sidebar. Camp supplies the current profile and workspace. Standalone plugins can discover the approved workspace through their channel. If the sample asks for a **Workspace ID**, copy it from **Settings → General** in the approved workspace and paste it in the sidebar. Switching workspaces starts another sign-in.

Only the plugin’s OS keychain entry, `smore.oauth.<id>`, stores the access and refresh tokens. Sign-out clears the local grant. When the issuer has no automatic revocation endpoint, open **Settings → Connections** in the approved workspace. Under **MCP and API**, find the plugin on this device and choose **Remove** to finish revoking access.

The default origin is `https://app.makesmores.com`. A development blueprint may explicitly set `developmentOrigin` to an HTTP loopback origin with a port. Use a separate development plugin ID. No workspace file can choose the server.

Reviews, watched lists, preferences and confirmed examples are local plaintext in `.opencode/<id>-queue.json`, `.opencode/<id>-lists.json` and `.opencode/<id>-voice.json`. Keep these files private and out of version control. The files separate sessions and workspaces. Auto-checks and learning start off. **Tick now** fetches items without sending. **Review before sending** asks for exact confirmation, saves a lock and makes one submission. If delivery is uncertain, use **Check receipt**. Never repeat a submission to check its outcome.

If a lookup returns `charge_pending`, the sidebar switches to manual checks and saves that setting. Verify the charge in S’more before checking again or restoring the schedule.

`Mod+Alt+M` starts or stops dictation in Compose. Learning requires a verified sent message and an explicit choice to use it. After the configured threshold (100 by default), the sidebar uses up to ten recent confirmed examples to rank suggestions locally by length, punctuation and line breaks. Disabling learning stops their use. If a writing request returns a draft ID, **Check suggestion** reads that request again. Review the text and facts before choosing whether to use the suggestion.

## Verification

`bun run verify` runs strict typechecking, the TypeScript scanner, manifest schema validation and fixture tests. It checks comment trivia, agent instructions, prohibited directories and vendor wording. The tests also run `bun run sync-tokens -- --check` against the pinned token snapshot and prove that a changed colour or size in the source CSS fails the check. The tests use fake services, temporary workspaces and a loopback callback. They require no account or live send.

Do not add or retain code comments.
