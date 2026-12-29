# Processing cost model

How a processing attempt's workload becomes a credit figure, and why most figures today are prices
rather than measurements.

Implementation: `src/lib/commerce/cost-model.js` (arithmetic) and
`src/lib/engine/cost-breakdown.js` (telemetry in, auditable breakdown out).

## 1. Two modes

| Mode | What it means | Status |
|---|---|---|
| `flat` (default) | One chargeable operation costs `flat_credits`. A price. | Current behaviour |
| `usage` | Credits derived from measured workload | Implemented, not active; no rates configured |

`readCostModel()` forces `flat` unless the stored model says `usage`, so an unfinished configuration
can never silently switch pricing on.

## 2. Units and rules

Every rule is a rate in credits per unit. All rates default to `0` except the flat price and the
minimum, and nothing is seeded.

| Unit | Telemetry field | Rule key |
|---|---|---|
| Source duration | `source_duration_seconds` | `per_source_minute` |
| Analysis workload | `analysis_seconds` | `per_analysis_minute` |
| Transcription workload | `transcription_seconds` | `per_transcription_minute` |
| Vision workload | `vision_seconds` | `per_vision_minute` |
| Editorial workload | `editorial_seconds` | `per_editorial_minute` |
| GPU workload | `gpu_seconds` | `per_gpu_minute` |
| Rendering workload | `render_seconds` | `per_render_minute` |
| Output duration | `output_duration_seconds` | `per_output_minute` |
| Model usage | `model_calls` | `per_model_call` |
| Output characteristics | multiplier on the workload total | `output_multiplier` |

Durations are divided by 60; model calls are counted as they are. A unit with no quantity or no rate
contributes nothing and does not appear in the breakdown.

```
raw        = Σ (quantity_i × rate_i)
total      = max(minimum_credits, round(raw × output_multiplier))
rounding   = ceil (default) | round
```

## 3. Which figure is shown, and why

| Basis | When | What it means |
|---|---|---|
| `flat` | mode is flat | A price. Explicitly not a measurement |
| `measured` | mode is usage, every cost field measured, `outcome: "completed"` | Derived from real workload |
| `estimated` | mode is usage, telemetry incomplete, nothing held | An estimate from partial data |
| `reserved` | mode is usage, telemetry incomplete, a hold exists | The figure the customer is already covered for |
| `none` | no charge configured | Nothing is charged |

Rules that make this honest:

- Only `measured` values are priced. `estimated` values are carried as inputs and never enter the
  arithmetic.
- A `failed`, `cancelled` or `partial` attempt is never `measured`, even with every number present,
  because `costComplete` requires `outcome: "completed"`.
- `wouldTake = min(credits, held)`. A charge can never exceed the reservation, and with nothing
  reserved nothing is taken. This matches reconciliation exactly.

## 4. Worked example (hypothetical rates, not prices)

Rates used only to show the arithmetic: source 2/min, analysis 1/min, GPU 6/min, render 4/min, output
1/min, model call 0.5, minimum 1, `ceil`.

| Unit | Quantity | Rate | Credits |
|---|---|---|---|
| source_minute | 120 s = 2.0 | 2 | 4.00 |
| analysis_minute | 60 s = 1.0 | 1 | 1.00 |
| gpu_minute | 60 s = 1.0 | 6 | 6.00 |
| render_minute | 60 s = 1.0 | 4 | 4.00 |
| output_minute | 30 s = 0.5 | 1 | 0.50 |
| model_call | 4 | 0.5 | 2.00 |
| **raw** | | | **17.50** |
| **total** | | | **18** (ceil) |

With `heldCredits: 5`, the basis is still `measured`, `credits` is 18, and `wouldTake` is 5: the
reservation is the ceiling. With `gpu_seconds` missing, the basis becomes `reserved`, `credits` is 18
minus the GPU line, and `wouldTake` is 5.

## 5. What is stored for the operator

Each `ProcessingAttempt` keeps:

- `cost`: mode, basis, credits, held, wouldTake, multiplier, the breakdown rows, the rules that fired,
  the missing fields, and `telemetry_complete`.
- `values`: the measured numbers, so a later recalculation is possible without the original payload.
- `billing`: the reservation state read from the ledger, not from the report.

The engine screen (`/engine`) shows the same thing, so a figure can be explained line by line.

## 6. Configuration

`PlatformSettings.cost_model` holds the whole model. Example shape, with every rate left at zero:

```json
{
  "mode": "flat",
  "flat_credits": 1,
  "per_source_minute": 0,
  "per_analysis_minute": 0,
  "per_transcription_minute": 0,
  "per_vision_minute": 0,
  "per_editorial_minute": 0,
  "per_gpu_minute": 0,
  "per_render_minute": 0,
  "per_output_minute": 0,
  "per_model_call": 0,
  "output_multiplier": 1,
  "minimum_credits": 1,
  "rounding": "ceil"
}
```

No production rates were entered and no charging is active (`enforce_token_balance` is off).

## 7. Moving to usage pricing, safely

1. Run real jobs with `enforce_token_balance` off and collect `ProcessingAttempt` rows.
2. Read the measured `values` to learn the real distribution before choosing rates.
3. Enter rates, keep `mode: "flat"` and compare `credits` from usage against the flat price on the same
   historical data.
4. Switch `mode: "usage"` only when the comparison is understood. Holds are placed at
   `minimum_credits`, so a large measured cost can never exceed what was reserved; if the model would
   routinely exceed the hold, raise `minimum_credits` first.

## 8. Limits

- Usage pricing cannot charge more than the reservation. A genuinely more expensive job needs a larger
  hold, not a surprise charge.
- Costs are never charged for uploads, edits, previews, downloads or diagnostics; those operations are
  not chargeable at all (`src/lib/commerce/billing.js`).
- Without real telemetry, every usage figure stays `estimated` or `reserved`. Nothing is labelled
  measured on partial data.
