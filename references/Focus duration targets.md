# Definition of focus duration

Focus Duration is a time value that represents the point on the athlete unique power‑duration curve corresponding to the “effective” intensity of the work the athlete did.

More concretely, Xert first determines a single “Focus Power” that reflects the mix of intensities in an activity or workout (including intervals and recoveries). That Focus Power is then mapped onto the athlete's unique power‑duration curve and expressed as the duration for which they could hold that power to exhaustion; this time is the Focus Duration. For example, if the 6‑minute power is 300 W and the ride’s strain profile matches what riding at 300 W for 6 minutes would produce, the Focus Duration is 6 minutes (Rouleur)

# calculating focus duration.

Here's how to calculates **Focus Duration** — it's a multi-step process that maps the ratio of accumulated strain across three energy systems back to a point on your power-duration curve.

***

## Step 1: Compute Per-Second Energy System Contributions

For every second of power data where $P > CP$, Xert splits the power into three contributions using the 3-parameter CP model:

$$
P_{CP} = CP
$$

$$
P_{Pmax} = frac{(P - CP)^2}{P_{max} - CP}
$$

$$
P_{W'} = P - CP - P_{Pmax}
$$

For $P < CP$, 100% is attributed to the aerobic/CP system ($P_{CP} = P$, others = 0).

## Step 2: Compute System-Specific Strain Rates

Each system's strain rate uses the same fatigue-weighted $k_{strain}$ but applied to its own power contribution:

$$
SR_{CP} = k_{strain} \cdot P_{CP}, \quad SR_{W'} = k_{strain} \cdot P_{W'}, \quad SR_{Pmax} = k_{strain} \cdot P_{Pmax}
$$

## Step 3: Accumulate System-Specific XSS

Sum each system's strain rate over the entire activity and normalize identically to total XSS:

- **XLSS** (low) = $\sum SR_{CP} \cdot \frac{P_{max}}{CP^2} \cdot \frac{100}{3600}$
- **XHSS** (high) = $\sum SR_{W'} \cdot \frac{P_{max}}{CP^2} \cdot \frac{100}{3600}$
- **XPSS** (peak) = $\sum SR_{Pmax} \cdot \frac{P_{max}}{CP^2} \cdot \frac{100}{3600}$

This gives you the ratio **XLSS : XHSS : XPSS** for the activity.

## Step 4: Match the Ratio to the Power Curve

This is the key step. Xert knows what the theoretical XLSS:XHSS:XPSS ratio would be for any **constant, steady-state power held to exhaustion** on your power curve. For example, your 5‑minute power has a specific Low:High:Peak ratio determined by equations (8)–(10) above.

The algorithm asks: **"What constant power on my power curve produces the same Low:High:Peak strain ratio as this activity?"**

Concretely, for a candidate Focus Power $P_f$:

$$
\text{ratio}_{Pmax}(P_f) = \frac{(P_f - CP)^2}{(P_{max} - CP) \cdot P_f}, \quad \text{ratio}_{W'}(P_f) = \frac{P_f - CP - P_{Pmax}(P_f)}{P_f}, \quad \text{ratio}_{CP}(P_f) = \frac{CP}{P_f}
$$

Xert searches for the $P_f$ where these theoretical ratios best match the observed XLSS:XHSS:XPSS ratios from the activity. Once that Focus Power is found, it's converted to a **duration** using the power-duration curve (equation 6 from the paper), giving you **Focus Duration**.

## Step 5: Specificity Rating

Focus Duration tells you *where* on the curve the strain landed on average. But it doesn't tell you *how* it got there. Specificity Rating answers that:

- **Pure (>75%)**: Most strain accumulated near the Focus Power itself (e.g. structured 5‑min intervals → 5‑min Focus, Pure)
- **Mixed (25–75%)**: A blend of intensities that average out to the Focus
- **Polar (<25%)**: Hard sprints + long easy riding that happen to average to the same Focus ratio (e.g. 10‑sec sprints + Z2 → might average to "Rouleur" Focus, but Polar specificity)


## Intuitive Summary

| What you ride | XLSS:XHSS:XPSS ratio | Focus Duration |
| :-- | :-- | :-- |
| All sub-TP endurance | ~100:0:0 | >1 hour (Endurance) |
| Sweetspot / tempo | ~95:4:1 | ~20–60 min |
| 5‑min VO2 intervals + recovery | ~70:26:4 | ~5 min (Breakaway Specialist) |
| 30‑sec sprints + recovery | ~50:20:30 | ~30 sec (Sprinter) |

The whole system is elegant because **rest intervals contribute zero strain** — only the work seconds matter. So 5×5‑min at your 5‑min power with 10‑min rests still gives a ~5‑min Focus, not some diluted endurance value. That's a fundamental advantage over zone-time-based approaches.

### What is universal vs. athlete‑specific

- The **method** is universal:
    - Take Focus Duration → get Focus Power from *your* power curve.
    - Compute Low/High/Peak contributions at that power using the work‑allocation formulas.
    - Normalize to get ratios that sum to 100%.
- The **actual ratios** depend on the fitness signature (TP, HIE/W′, PP) and therefore on the athlete.
    - A rider with huge PP and small HIE will see more Peak contribution at short focuses.
    - A diesel with low PP and big HIE will show relatively more High vs Peak at the same nominal Focus Duration.

# Could you derive target low, high and peak xss from focus. For example what it would 5min would lead to xss components

You can derive target XLSS, XHSS, and XPSS directly from a Focus Duration using the work allocation ratios from the power curve. Here's the derivation.

## The Formula

Given a Focus Duration, you first find the **Focus Power** from the athlete's power-duration curve:

$$
P_f = \frac{W' \cdot P_{max} + t_f \cdot (P_{max} - CP) \cdot CP}{W' + t_f \cdot (P_{max} - CP)}
$$

where $t_f$ is the Focus Duration in seconds. Then compute the **work allocation ratios** at that power:

$$
r_{low} = \frac{CP}{P_f}, \quad r_{peak} = \frac{(P_f - CP)^2}{(P_{max} - CP) \cdot P_f}, \quad r_{high} = 1 - r_{low} - r_{peak}
$$

Finally, multiply by your target total XSS:

$$
XLSS = r_{low} \cdot XSS, \quad XHSS = r_{high} \cdot XSS, \quad XPSS = r_{peak} \cdot XSS
$$

## Example: 5-Minute Focus

Using a signature of TP=250W, HIE=25kJ, PP=1000W:

- Focus Power at 5 min = **325 W** (the power you could hold for exactly 5 min to exhaustion)
- Ratios: **76.9 / 20.8 / 2.3** (Low / High / Peak)

| Target XSS | XLSS (Low) | XHSS (High) | XPSS (Peak) |
| :--: | :--: | :--: | :--: |
| 50 | 38.5 | 10.4 | 1.2 |
| 75 | 57.7 | 15.6 | 1.7 |
| 100 | 76.9 | 20.8 | 2.3 |
| 125 | 96.2 | 26.0 | 2.9 |
| 150 | 115.4 | 31.2 | 3.5 |

## How Ratios Shift With Focus Duration

For 100 total XSS, the component split changes dramatically depending on Focus:


| Focus | Power | XLSS | XHSS | XPSS |
| :--: | :--: | :--: | :--: | :--: |
| 30s | 645 W | 38.8 | 29.0 | 32.2 |
| 1 min | 518 W | 48.3 | 33.3 | 18.5 |
| 2 min | 413 W | 60.5 | 30.9 | 8.6 |
| 5 min | 325 W | 76.9 | 20.8 | 2.3 |
| 8 min | 299 W | 83.7 | 15.2 | 1.1 |
| 20 min | 270 W | 92.5 | 7.3 | 0.2 |

The shorter the Focus, the more strain shifts from Low into High and Peak. At 5‑min Focus, roughly 77% of the strain still comes from the aerobic system — the High and Peak fractions are significant but not dominant. This is exactly why Xert's training advisor prescribes workouts that mix longer recovery intervals with hard work: the recovery riding contributes Low XSS while the intervals drive the High/Peak buckets to hit the target ratios.
