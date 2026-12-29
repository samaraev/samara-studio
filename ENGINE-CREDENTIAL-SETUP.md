# Engine credential: setup, rotation and security audit

Audit date: 29 December 2026. Scope: the Engine Credential Management implementation added for the
local Samara engine (`ENGINE_TOKEN` / `ENGINE_ID`). Method: every file read, the full test suite run,
the production build run. No production credential was generated or activated during this audit, and
the worker, queue, projects and payments were not touched.

Screen: **Credentials** (`/engine-credentials`, linked from **Engine** and the operator navigation).

> **The one hard limit.** Base44 secrets are write-only and cannot be written by app code. The app can
> generate a token, show it once, record a hint, compare a candidate in constant time, and report
> whether a secret exists. It cannot read `ENGINE_TOKEN` back, cannot set it, and cannot clear it. Every
> step that touches the actual secret is a deliberate manual action in the dashboard.

---

## 1. One-time token recovery

What actually happens, verified in the code rather than assumed:

| Situation | Behaviour | Recovery |
|---|---|---|
| Closes the tab before copying | The page registers a `beforeunload` guard while the value is on screen, so the browser asks first. If the close is confirmed, the value is gone | Rotate |
| Refreshes (F5) | Same guard. The token lives in component state only: no `localStorage`, no `sessionStorage`, no cookie, no URL parameter, so a reload cannot restore it | Rotate |
| Session expires | Credential actions return 401; the page reloads into the login screen and the in-memory value is lost | Rotate |
| Clicks an in-app navigation link | The setup panel unmounts and the value is gone **without** a prompt, because `beforeunload` does not fire for client-side navigation. Known gap, documented below | Rotate |
| Loses it after ticking "saved" | Gone. There is no recovery path by design | Rotate |

Recovery is always secure rotation, and it is safe because generating a token never invalidates the
credential that works: a new record is created as `pending` and only a *previous pending* record is
superseded. The active credential and Base44's secret stay exactly as they are until you activate the
replacement.

There is no redisplay path anywhere in the system: `credentialView()` has no token field, the entity
schema has no token field, and `generateEngineCredential` is the only action that returns a value, once,
to the administrator who asked for it.

Verified by tests: the page and the setup panel contain no `localStorage`/`sessionStorage`/cookie use,
and the page registers `beforeunload` while a token is held.

**Known gap:** in-app navigation away from the setup screen loses the value silently. It is
recoverable (rotate) but not preventable without blocking the whole app shell. The setup screen now
states this in plain words: losing the value breaks nothing, the credential in use keeps working.

---

## 2. Revocation accuracy (corrected in this audit)

**Finding before the audit.** Revocation recorded intent correctly, but the interface could mislead:

- A revoked credential whose `ENGINE_TOKEN` was still configured was reported as *"Configured outside
  this workflow"* (state `unmanaged`). Nothing on the screen said "revocation is not complete".
- There was no `revoked` state at all, and no state for a rotation in flight.
- History rows read a flat "revoked" even while the old token still authenticated.

**What the screen reports now.** Seven explicit states, derived only from facts the backend can prove
(does the secret exist, and which records exist):

| State | Condition | Meaning |
|---|---|---|
| Not configured | No secret, no live credential | Nothing can authenticate |
| Awaiting activation | A pending record, no active one, secret configured | A token exists but is not active yet |
| Active | Secret configured + active record | The engine can authenticate |
| Rotation pending | Pending record while an active one still works | A replacement waits; the current one is untouched |
| **Revocation pending** | Revoked record + secret still configured | **Revocation is recorded but the token may still work** |
| **Revoked** | Revoked record + no secret configured | **The only state that says revoked: the token is dead** |
| Configuration mismatch | Secret configured with no active credential; active record but no secret; pinned `ENGINE_ID` differs from the active record's machine | The configuration cannot be trusted as stated |

The rule is enforced in one function and covered by tests: **the word "revoked" is only shown when
`configured === false`.** While a secret remains, the screen says "Revocation pending" and the history
row reads "revoked, secret still set".

Tests: `revocation is only complete once the Base44 secret is gone`,
`every state the screen can show is reachable`, `configuration mismatch covers a secret with nothing
behind it`.

**Still true and still manual:** revoking records the intent; it cannot remove the secret. To block the
engine you must delete or replace `ENGINE_TOKEN` in Base44 Secrets. The screen says so in the red
banner and in the revoke confirmation.

---

## 3. Local Windows storage

The engine must never hardcode the token, commit it, log it, keep it in plaintext config, or print it
in diagnostics. Windows Credential Manager is the right store: it is per-user, encrypted by DPAPI, and
not readable by other accounts on the machine.

### 3.1 Create the entry without exposing the value

Recommended, no secret on a command line:

```powershell
# Generic credential, no /pass: Windows prompts for the password interactively.
cmdkey /generic:SamaraStudio/engine_token /user:engine
```

Never do this: `cmdkey /generic:... /pass:<token>`. The value lands in the console, the PowerShell
history file and any screen recording or transcript.

Alternative when you prefer a scripted prompt:

```powershell
$secret = Read-Host -AsSecureString "Engine token"
# Store with the CredentialManager module (Install-Module CredentialManager):
New-StoredCredential -Target "SamaraStudio/engine_token" -UserName "engine" -SecurePassword $secret -Persist LocalMachine
```

### 3.2 Read it in the Rust engine

```toml
# Cargo.toml
keyring = { version = "3", features = ["windows-native"] }
```

```rust
use keyring::Entry;

/// The only place the credential enters the process.
fn engine_token() -> Result<String, Box<dyn std::error::Error>> {
    Ok(Entry::new("SamaraStudio", "engine_token")?.get_password()?)
}
```

Load it once at startup into a redacting wrapper, never into a plain `String` that can be printed:

```rust
pub struct Secret(String);

impl Secret {
    pub fn expose(&self) -> &str { &self.0 }          // used only to build the header
}

impl std::fmt::Debug for Secret {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Secret(***)")                    // any log or panic message is safe
    }
}

impl std::fmt::Display for Secret {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("Secret(***)")
    }
}
```

Resolution order at startup: `ENGINE_TOKEN` environment variable (service override, development) →
Credential Manager entry → **fail closed** with an error that names the missing entry and never the
value.

### 3.3 Service account caveat

Credential Manager is scoped to the Windows user. A service running as `LocalSystem` reads
`LocalSystem`'s store, so an entry created while logged in as yourself is invisible to it. Pick one:

1. **Dedicated service account (recommended).** Run the engine service as `.\svc-samara`, log in as that
   account once, create the entry there.
2. **Keep `LocalSystem`.** Use machine-scope DPAPI instead: `CryptProtectData` with
   `CRYPTPROTECT_LOCAL_MACHINE`, storing only the encrypted blob in `%ProgramData%\SamaraStudio\`.
   The blob is useless on another machine and readable only by that machine's services.
3. **Development only.** A machine-level environment variable, set with
   `[Environment]::SetEnvironmentVariable("ENGINE_TOKEN", $value, "Machine")`.

### 3.4 Prohibited in the engine

- No `println!`, `tracing`, `log`, `dbg!`, panic message or error string containing the value.
- No `--print-token`, `--show-config` or diagnostic output that echoes it. Diagnostics may report
  *whether* a token was loaded and its hint, never the value.
- No plaintext in `config.json`, `.env`, a `.toml` or the repository. If a config file has a
  `engine_token` field, remove it.
- No token in a URL or query string. Send it in the `x-engine-token` header.
- Disable HTTP client header logging (`reqwest`'s `debug` middleware prints headers) or redact the
  header before it is written.
- The token belongs in process memory only while the request is being made.

`WORKER_TOKEN` is a separate credential for the job lifecycle and is unchanged by any of this.

---

## 4. Secret verification

Audited against `verifyEngineCredential` and `secureCompare`.

| Claim | Evidence |
|---|---|
| Never returns the submitted token | The handler returns only `configured`, `matches`, `activated`, `reason`, `pinned`, `engineId` and `credential` (a `credentialView` with no token field). Test asserts exactly one `data.token` reference and no `token` key in any returned object |
| Never logs it | No `console.*` in the credential server functions or the secrets module. Tests assert this |
| Constant-time comparison | `secureCompare` compares every character of the longer string and has no `return false` inside the loop. Test asserts the loop body contains no early return |
| Administrator only | `requireUser` middleware on all four actions, then `assertAdmin(context.user)` before any read; the `EngineCredential` entity is admin-only for read, create, update and delete. A customer gets 403 before anything is read |
| No prefix or hint oracle | The whole string is compared once; there is no hint or prefix branch, and a candidate shorter than 20 characters is rejected by the validator before comparison. A wrong token produces one identical response wherever it differs |
| Secret missing | Returns `configured: false`, never a different error shape that would reveal a partial secret |

**Residual observations, stated honestly:**

- Length is compared first, so a request with a much shorter candidate returns marginally faster. The
  token is fixed length and the validator clamps input to 200 characters, so this reveals nothing
  usable.
- A successful or failed check is not written to the audit trail. The check is stateless. If you want
  a record of verification attempts, an audit row is the natural next addition.
- The endpoint proves that Base44 holds the value you pasted. It does not prove the engine is using
  it; only a live engine request does that (200 from the engine route, 401 for a wrong token, 503 while
  the secret is missing).

---

## 5. Rotation sequence

Preconditions: the current credential works, and you have its value or accept a short outage.

1. **Generate.** A `pending` record is created. The active credential and Base44's secret are
   untouched. The screen shows **Rotation pending**.
2. **Save the new value** and finish the setup screen.
3. **Stage it on the machine:** store it as `SamaraStudio/engine_token_next` in Credential Manager.
   The engine keeps using the current entry.
4. **Replace `ENGINE_TOKEN`** in Base44 Secrets with the new value. From this moment the engine is
   refused, which is expected.
5. **Switch the engine** to the staged entry (rename or repoint the lookup) and restart the service.
   Do steps 4 and 5 back to back: exactly one secret exists, so a mismatch window is unavoidable.
6. **Verify:** check the new token on the Credentials screen, then confirm a real engine request
   returns 200 from `/api/public-routes/engine`.
7. **Activate.** The new record becomes active, the previous one is marked superseded, and the state
   returns to **Active**.
8. **Clean up:** delete the staging entry. Keep the old token only until step 6 passes.

**Rollback:** if step 6 fails, put the previous value back into `ENGINE_TOKEN` and restart the engine.
Because you had not activated yet, the old credential is still `active` and the system returns to a
consistent state.

**Anti-patterns that cause divergence:**

- Setting Base44 to a value you have not saved anywhere.
- Activating before the engine is proven to work.
- Overwriting the only copy of the old token before the new one is verified.
- Deleting a credential record to "clean up": there is no delete action, by design. History is the
  record of what existed.
- Leaving a revoked credential while the secret remains. The screen now reports this as **Revocation
  pending**, not as done.

---

## 6. Manual setup steps (exact)

1. **Generate:** Credentials → optionally Machine ID (`samara-win-01`) and a note → **Generate token**.
2. **Save:** copy, store in your password manager, tick saved, **Finish setup**.
3. **Base44 secret:** Dashboard → **Secrets** → **Add Secret** → name `ENGINE_TOKEN`, value = the token.
   Optionally add `ENGINE_ID` = the machine identifier to pin one machine.
4. **Windows:** create the Credential Manager entry (section 3.1) and make the engine read it
   (section 3.2). Restart the engine service.
5. **Verify:** Credentials → paste the token → **Check token** → then **Activate**.
6. **Confirm from the engine side:** a request to `/api/public-routes/engine` with the header returns
   200; a wrong token returns 401; a missing secret returns 503.

## 7. Verification status

- **Implemented:** token generation (256-bit, platform RNG), one-time display, hint recording,
  constant-time verification, activation with supersession, revocation, history, the seven-state model,
  admin-only access at both the server-function and database level, Windows storage documentation.
- **Tested:** 233 tests, 233 passing (credential suite: 24). Covers token shape and entropy, weak-buffer
  refusal, uniqueness, hint safety, constant-time behaviour, the admin guard, every credential state,
  the revoked-while-configured rule, rotation and revocation plans, no secret in any returned view, no
  token field in the schema, admin-only RLS, no logging, and unchanged engine and worker routes.
- **Build:** clean.
- **Manual by design:** writing `ENGINE_TOKEN`, storing it on the machine, restarting the service.
- **Not done:** no production credential generated or activated; no audit-trail row for verification
  attempts; no automated secret rotation (impossible: the app cannot write its own secrets).

## 8. Production safety for this audit

The worker `samara-win-01` remained paused, job `6b32cb36072ae96e4784e085` remained queued at attempts
0, no project, media, payment or retention action ran, and the credential entity holds no records.
Only the credential state model, its copy, its page and its tests changed.
