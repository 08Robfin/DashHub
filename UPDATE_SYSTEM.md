# DashHub update system

## Packaging and lifecycle

DashHub stays a Tauri 2 desktop shell with its existing PyInstaller onedir server and Preact editor. Windows x64 distribution uses **Velopack 1.3.39-g8d2844f** for both the per-user Setup EXE and MSI. This exact upstream prerelease is pinned because stable 1.2.161 could lose the previous app directory if the final replacement failed. The pinned release attempts to restore the previous directory and retains the backup if that restoration fails. Re-evaluate the pin when a stable version with this fix is available. Signing, names and installer identity are intentionally independent of the chosen user release channel.

Tauri Updater can authenticate NSIS/MSI updates but distributes whole installers. Electron's updater can use NSIS blockmaps, but assumes Electron's filesystem and lifecycle. Velopack supplies native per-file deltas, per-user EXE/MSI, a Windows install engine, process-exit waiting, relaunch and shortcut management without replacing Tauri. Windows native integration is in the desktop shell; release discovery, download, policy and verification live with the server and can be reused with a different platform adapter.

The installed application checks at startup and every four hours by default. Change the channel, opt out of scheduled checks or automatic downloads, check manually, download, or restart from **Settings → Updates**. Updating does not grant IPC to the webview: the editor uses loopback-only, origin-checked admin routes, and only the managed child can ask the desktop to invoke the updater. A ready update appears in DashHub notifications and the tray. Closing the window still means close-to-tray. **Quit** can apply a downloaded update without reopening if both automatic preferences are enabled. **Restart and install** explicitly applies it and reopens the app. Before exiting, the shell shuts down its managed server, which stops integrations, casts and pending hook handlers. Unrelated applications and agents are not stopped.

The install identifier is `com.dashhub.desktop`. The binaries go under Velopack's app directory; user data, extensions, preferences, credentials and widgets remain under the existing `%APPDATA%\com.dashhub.desktop` (or the explicitly overridden DashHub data path). Files written by already-installed AI-agent hooks are outside the install directory. No machine-wide or administrator operation is required for an ordinary supported Windows update.

## Trust model

- The source repository can remain private. Serve **only** the installers and signed update artifacts from a separate public GitHub Releases repository. The client sends no GitHub token. The artifact repository should not contain source or secrets. Protect publication credentials and enable immutable releases if available.
- At build time, the packaged server gets the public repo and one or more Ed25519 verification keys. It accepts only HTTPS requests to GitHub's release hosts, checks release channel, SemVer ordering, app ID, version, architecture and a detached Ed25519 signature over the exact manifest bytes before downloading. It rejects older/equal versions even after a channel change. Beta follows eligible stable and beta versions; Stable does not accept a beta. Switching off Beta does not downgrade an installed beta.
- The signed manifest authenticates the exact bytes/size of every full/delta payload and the reconstructed archive's complete logical file index. The index covers path, uncompressed length and SHA-256 of every file. Compression and entry order are allowed to change. Unsafe, conflicting, symlink and encrypted ZIP entries are rejected. A download is not staged until authenticated; the entire staged archive is checked again before the native installer is called.
- The Windows patch engine applies a signed Velopack delta in private staging. It never uses the SDK's default automatic cache application or replaces the updater before the reconstructed archive is verified. Windows Authenticode is separate: an unsigned test installer can still authenticate updates, but will not carry a trusted Windows publisher. Trust in a fresh unsigned bootstrap still depends on obtaining the initial installer from a trusted source.

### Keys and configuration

Generate the Ed25519 pair on a trusted local machine after installing `cryptography`. In a secured terminal run the following, store the first line as a protected secret immediately, and never paste it into chat, issue comments, Git history or CI output:

```sh
python -c "import base64; from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey as K; k=K.generate(); print(base64.b64encode(k.private_bytes_raw()).decode()); print(base64.b64encode(k.public_key().public_bytes_raw()).decode())"
```

The first line is the raw 32-byte seed encoded in base64. Set it as `DASHHUB_UPDATE_PRIVATE_KEY`. The second is the matching raw public key; set it as `DASHHUB_UPDATE_PUBLIC_KEYS` (not a secret). Store an offline backup of the private key in a password vault or other protected store. Do not copy a production private key into an installer or client config. CI generates an ephemeral Ed25519 key for test fixtures, not the production key.

To rotate, first release a bridge build signed with the old key and containing both old and new public keys (comma-separated). During overlap, continue serving the bridge to old clients. Do not switch a global latest manifest to new-key-only if old-key-only clients still need updates; keep the old key available for a separate migration feed or bootstrap until those clients are migrated. Republish through strictly newer versions; do not overwrite immutable releases. Suspected compromise requires a new trusted bootstrap or a previously deployed uncompromised trust root that can reach clients. This branch does not implement threshold signatures or online revocation.

## Release procedure

1. Set identical `MAJOR.MINOR.PATCH[-beta.N]` versions in `desktop/src-tauri/tauri.conf.json`, `Cargo.toml`, and the DashHub package entry in `Cargo.lock`. For example, tagged versions are `v1.2.0` and `v1.3.0-beta.1`. Run the usual tests and the Windows updater verification workflow before publishing.
2. Protect the GitHub Actions environments `windows-signing` and `windows-publishing`. Require reviewers and allow only trusted version tags. Configure:
   - **Variables:** `DASHHUB_UPDATE_REPOSITORY` (public binary repository `owner/name`, available to both environments) and `DASHHUB_UPDATE_PUBLIC_KEYS` (public keys, signing job).
   - **Secrets:** `DASHHUB_UPDATE_PRIVATE_KEY` (signing environment only) and `DASHHUB_DIST_TOKEN` (publishing environment only). Restrict the latter to the binary repo and Contents write/release access. The workflow accepts a fine-grained token; if you use a GitHub App, mint its installation token in the protected publishing job. Neither credential ships to clients.
   - **Optional trusted Windows signing:** set `DASHHUB_AUTHENTICODE_MODE` to `azure`, `certificate`, or `custom`. For Azure set `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, and `DASHHUB_AZURE_SIGNING_METADATA` (provider JSON); configure the federated identity and grant signing permission on the relevant account/profile. For a certificate-backed runner set `DASHHUB_CERTIFICATE_THUMBPRINT` and `DASHHUB_TIMESTAMP_URL`. For an approved provider command set `DASHHUB_SIGN_TEMPLATE`; the template must use Velopack's file placeholder and must not contain credentials. Provision certificate/token-backed access separately in protected runner setup.
3. Choose Windows signing mode. Unsigned Windows builds are useful in development; update signature verification is mandatory even then. For production enable a trusted signer and keep its failure fatal.
4. Push a release tag from the trusted branch. The release workflow checks tag/version, runs tests, builds the full app, signs when enabled, downloads prior compatible signed full packages, generates and checks deltas, signs the manifest, verifies artifacts, and uploads to a **draft**. Only publish after all expected assets are uploaded and verified; never point clients at build artifacts or a draft.

### Authenticode options

- **Azure Artifact Signing**: use the Velopack Azure signing integration and an appropriately authorized account/profile with Azure OIDC (no client secret when configured that way). Microsoft limits eligibility by applicant type and country; verify eligibility before depending on it. [Microsoft setup](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart)
- **CA-issued trusted certificate**: use Velopack's SignTool integration and a Windows runner with a certificate provider-backed key, thumbprint and provider RFC 3161 timestamp URL. Token/HSM-backed certificate providers are typically paid.
- **SignPath**: use a custom authorized signer or provider-supported workflow compatible with the files Velopack signs. SignPath Foundation is not an entitlement; it requires qualifying public open source. A private source repository does not qualify as-is. [SignPath Foundation terms](https://signpath.org/terms)
- **Unsigned developer build**: no commercial service or certificate is needed. It won't gain a trusted publisher via the Ed25519 update key. Do not bypass Defender or SmartScreen. Even trusted signing does not guarantee SmartScreen reputation.

Velopack runs signing for applicable payload binaries and generated helpers before building its full package, then signs final EXE/MSI. Trusted builds require SHA-256 with RFC 3161 timestamping and verify Windows trust and timestamp presence in CI. Custom provider modes must honor the same digest, timestamp and validation requirements. Velopack signing flags and settings are described in [its signing guide](https://docs.velopack.io/packaging/signing).

## Deltas and bandwidth

The setup EXE seeds a full package alongside the installation. For supported prior releases, CI generates direct Velopack deltas to the new release, including a direct path for someone who skips versions. The signed manifest binds each delta to the precise authenticated base tree. The client uses the smallest applicable delta that is strictly smaller than the full package. When no verified base is available, a patch fails, or the tree differs from the signed target, it downloads and verifies the full package. Very old clients can use an authenticated full update rather than downloading a sequence of outdated versions.

The MSI does not necessarily cache the initial base package. A fresh MSI user's first update may be full; subsequent updates can delta once the app has a verified cache. Old cache entries and installed-user data are separate. Interrupted private staging directories are removed on a later update attempt. A separate **bandwidth savings** line in CI compares the actual byte sizes of each generated usable delta and its full release; if a delta has to fall back, the failed transfer can use additional bandwidth. Synthetic fixtures do not establish production savings.

## Migration and recovery

The old Tauri NSIS and WiX installers do not contain the new updater and cannot fetch or migrate themselves. Before installing the first Velopack build on a PC with a legacy installation, quit DashHub, back up `%APPDATA%\com.dashhub.desktop`, uninstall the old app without deleting that data, then install **one** new Velopack entry (Setup EXE **or** MSI). Confirm the same data appears and toggle launch-at-login off/on to repair any stale legacy path. Do not install the new package side by side with a legacy copy. The previous `v0.1.0` GitHub record was a draft when inspected, not a compatible update base.

A bad download or malformed manifest does not replace the running app. Retry from Settings after restoring network or disk space. If an unhealthy release was already published, stop serving it where supported and ship a strictly newer corrective release; never use a downgrade to recover the fleet. If Windows blocks replacement, Velopack attempts rollback. For an unrecoverable Windows install error, consult the updater log/backup and restore from a trusted installer, keeping the data directory intact. The UI cannot promise unattended recovery from OS locks, power loss or a damaged disk.

## Testing

From the repository:
```sh
cd server
python -m unittest -v test_updates
python test_i18n.py
cd ../web
pnpm install --frozen-lockfile
pnpm build
```

On an isolated Windows x64 VM or Windows CI, generate a throwaway key and at least three versions with the same package identity, install the Setup EXE, and test adjacent and skipped delta, local state preservation, full fallback, corrupt/unsigned data, interruption, low disk space, real tray quit/restart, and stable/beta switching. Test the MSI separately for per-user install location and duplicate/uninstall behavior. Use a disposable public GitHub Releases repo with disposable keys for end-to-end discovery/HTTPS testing, or the Windows fixture workflow for no-publication native tests. Don't use a production data path or signing key in tests.

### Measurements on synthetic fixtures

The pinned `vpk` ran on Linux with three synthetic signed packages, not installed Windows builds. It generated and reapplied every delta, and the reconstructed archive matched the signed file index in every case:

| Versions | Delta | Full | Saved |
| --- | ---: | ---: | ---: |
| 0.1.1 → 0.1.2 | 2,356 B | 3,169,965 B | 99.93% |
| 0.1.1 → 0.1.3 | 3,385 B | 3,170,989 B | 99.89% |
| 0.1.2 → 0.1.3 | 2,357 B | 3,170,989 B | 99.93% |

These fixtures intentionally keep most bytes unchanged. Use Windows CI to measure actual packaged builds and to test the installed helper. Neither fixture verification nor Rust cross-target checking proves that a production Windows installation works.

Planned future adapters: macOS signed manifests and explicit system-compatible distribution, without imposing Apple Developer membership on Windows or Linux; review Gatekeeper and notarization separately before public macOS auto-install. Linux AppImage can use its own artifact/install adapter. Apt, RPM, Flatpak and other managed installs should defer to their package manager. Windows ARM64 is represented in the client metadata but not a published/tested target in this change.
