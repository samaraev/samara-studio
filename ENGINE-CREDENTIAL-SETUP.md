# Engine credential setup

Administrator-only procedure for the machine credential the local Samara engine uses to report
telemetry to Base44.

Screen: **Credentials** (`/engine-credentials`, linked from **Engine** and the operator navigation).

> **What Base44 can and cannot do.** The app generates a token, shows it once, records metadata and
> compares a candidate against its own secret in constant time. It **cannot write its own secrets**:
> `ENGINE_TOKEN` is set by you in the dashboard. There is no API, no server function and no workflow in
> this app that can create, read back or rotate a Base44 secret on your behalf. Any product that claims
> otherwise is either storing the token in its own database or exposing it in its UI.

---

## 1. How the credential works

| Property | Value |
|---|---|
| Format | `smr_eng_` + 43 base64url characters |
| Entropy | 32 random bytes = 256 bits |
| Generator | `crypto.getRandomValues` on the server (platform secure RNG) |
| Stored by Base44 | A hint only, e.g. `smr_eng_a1b2…9z8y` (8 of 43 characters) |
| Stored as a secret | The full value, in the write-only `ENGINE_TOKEN` secret |
| Compared | Constant time, in the engine route and in the verification action |
| Sent by the engine | `x-engine-token` header (or `Authorization: Bearer`) |

Never stored: the token itself in any entity, in any log, in telemetry, in a URL, in browser storage,
or in the application source. The only copy Base44 keeps is the secret you paste into the dashboard,
and the only copy the app shows is the one on the setup screen, once.

What *is* recorded, in the admin-only `EngineCredential` entity: hint, status (`pending`, `active`,
`superseded`, `revoked`), machine id, who created it, and the created / activated / superseded /
revoked timestamps. No secret-derived value at all, not even a hash.

---

## 2. Generate a credential

1. Open **Credentials** as an administrator.
2. Optionally fill **Machine ID** (`samara-win-01`) and a note. The machine id is for your reference;
   enforcement of a machine identity is `ENGINE_ID`, described in section 4.
3. **Generate token** → confirm.

A token is created on the server. Nothing is activated yet: the record is `pending`, so a working
credential is never invalidated by generating a new one.

## 3. Save it once

The setup screen is the only place the value is ever visible.

1. **Copy** the token, or select it and copy manually if the clipboard is blocked.
2. Store it in your password manager. Treat it exactly like a password.
3. Tick **I have securely saved this token**.
4. **Finish setup** → confirm. The value is cleared from the page.

Leaving the page or reloading while it is on screen asks for confirmation first, because a reload
destroys the only copy. If you lose it before saving, generate a new one: nothing else breaks.

## 4. Configure Base44

1. Dashboard → **Secrets** → **Add Secret**.
2. Name: `ENGINE_TOKEN`. Value: the token you just saved. Save.
3. Optional pinning: add `ENGINE_ID` with the machine identifier (for example `samara-win-01`). When it
   is set, every engine request must carry a matching `engine_id`, otherwise it is refused with `403`.
   Use the same value as `WORKER_ID` unless the engine runs on a different machine from the worker.

The secret reaches the running backend within seconds. No republish is needed for a secret change.

## 5. Configure the Windows machine

In `C:\SamaraStudio-v1`:

```json
{
  "base44_url": "https://samara-edit-flow.base44.app",
  "engine_token": "<the same value>",
  "engine_id": "samara-win-01"
}
```

Restart the engine service after changing it (`worker/install_service.ps1` installs it as a service).
Base44 and the engine must hold **identical** values, byte for byte: no trailing spaces, no quotes,
no line break.

## 6. Verify

On the **Credentials** screen, paste the token into **Token to check** and press **Check token**.

| Result | Meaning |
|---|---|
| Green: matches | Base44 holds exactly this value |
| Red: does not match | Base44 holds something else. Re-paste the secret in the dashboard |
| Amber: not configured | `ENGINE_TOKEN` does not exist yet |

The check returns one boolean. It never returns, echoes or logs the configured secret.

A successful check offers **Activate**, which marks the record `active` and the previous one
`superseded`. Activation is metadata only: it changes no secret and no engine setting.

Endpoint-level verification, without exposing anything:

```bash
# wrong or missing credential -> 401 {"error":"unauthorized"}
# secret not configured      -> 503 {"error":"engine_token_not_configured"}
# correct credential         -> 200 with the contract descriptor
curl -s -X POST https://samara-edit-flow.base44.app/api/public-routes/engine \
  -H "content-type: application/json" \
  -H "x-engine-token: $ENGINE_TOKEN" \
  -d '{"action":"contract"}'
```

The engine route itself was not modified by this workflow.

## 7. Rotation

1. **Generate token** → save the new value, finish the screen.
2. Replace `ENGINE_TOKEN` in Base44 Secrets.
3. Replace `engine_token` in the engine config and restart the service.
4. Verify the new token, then **Activate**.

Between steps 2 and 3 the engine is briefly refused. That window is unavoidable: one secret exists per
app, and both sides must hold it. To avoid downtime, do step 2 and 3 back to back.

The old credential is marked `superseded` when the new one activates. History is kept; nothing is
deleted, so you can always see when each credential existed.

## 8. Revocation

Press **Revoke** on the active or pending record.

**This records the revocation; it does not remove the secret.** The app cannot change Base44 secrets,
so the token keeps working until you do one of these:

- Delete `ENGINE_TOKEN` in Base44 Secrets → the engine route answers `503`, engine reporting stops.
- Or replace it with a new token (section 7).

The screen shows a red warning whenever a revoked credential exists while `ENGINE_TOKEN` is still
configured, so this cannot be forgotten quietly.

## 9. Recovery after losing a credential

| Situation | What to do |
|---|---|
| Lost before saving, secret not set | Generate a new one. Nothing was ever active |
| Lost, secret already set and engine works | The engine keeps working. If you still need the value, rotate: generate, set both sides, activate |
| Lost, secret set but engine refused | The values differ. Rotate both sides |
| Machine reinstalled | Rotate, then set the new value on the machine |
| Token leaked | Revoke, then immediately replace or delete `ENGINE_TOKEN`, then rotate |

There is no recovery of the old value. That is the intended property of a write-only secret.

## 10. Security properties

- Every credential action requires a signed-in **administrator**; the entity is admin-only at the
  database level, so a customer cannot read credential records even for their own account.
- A non-admin caller gets `403` from the server function, before any read.
- The token is returned by exactly one action (`generate`), to the admin who asked, once.
- No credential action writes to logs, telemetry, analytics or the audit trail with a value in it.
- Revoking cannot resurrect a token; activating refuses a revoked or superseded record.
- The engine credential is separate from `WORKER_TOKEN`, so telemetry access can be revoked without
  touching the job lifecycle.
- Worker API v5, its authentication, claim logic and lifecycle state machine are untouched.

## 11. Verification status

- Implemented: generation, one-time display, hint recording, verification, activation, supersession,
  revocation, history, admin-only access, state derivation.
- Tests: `tests/engine-credentials.test.js` (18 tests) — token shape and entropy, refusal of a short
  random buffer, uniqueness over 500 generations, hint safety, constant-time comparison, the admin
  guard, every credential state, rotation and revocation rules, no secret in the public view, no token
  field in the schema, admin-only RLS, and unchanged engine and worker routes.
- Full suite: 227 tests, 227 passing.
- Manual, by design: creating `ENGINE_TOKEN` in the dashboard, pasting it into the engine config, and
  restarting the engine service. No credential was generated or activated in production by this work.

## 12. Production safety for this change

The worker `samara-win-01` stayed paused, the queued job `6b32cb36072ae96e4784e085` was not claimed or
modified, no media was uploaded or deleted, no payment or retention action ran, and no engine
credential was created or activated. Only the credential management code, its page, its entity and its
tests were added.
