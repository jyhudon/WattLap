# Research in depth how to calculate DS, the difficulty score

Difficulty Score (DS) is built on XSS Rate (XSSR) with an exponential smoothing; the exact constants are proprietary, but the structure is clear.

## 1. XSSR: the input to DS

- XSS Rate (XSSR) is “the work rate (power/intensity) that is equivalent to generating a given amount of XSS in one hour.”
- Practically, XSSR is a per‑second strain rate expressed as an equivalent **XSS per hour**; high XSSR means you’re accumulating strain very quickly.

Think of XSSR as “instantaneous XSS/hr,” already incorporating MPA and the strain model.

## 2. DS = EWMA(XSSR)

Xert defines Difficulty Score as an **exponentially weighted moving average** (EWMA) of XSSR, independent of ride duration.

In discrete form, per second $t$:

$$
DS_t = DS_{t-1} + \alpha \cdot (XSSR_t - DS_{t-1})
$$

or equivalently:

$$
DS_t = (1-\alpha)\,DS_{t-1} + \alpha\,XSSR_t
$$

- $XSSR_t$: current XSS Rate at second $t$.
- $\alpha$: smoothing factor (0 < $\alpha$ < 1); Xert hasn’t published its value, so any exact time constant is speculative, but the behavior is explicitly described as EWMA.
- Initial value typically starts near 0 at the beginning of an activity.

This EWMA design is why:

- Repeated or sustained hard efforts push DS up and keep it high.
- Long easy periods let DS decay, but not instantly.


## 3. How DS behaves in practice

From Xert’s glossary and FAQs:

- DS rises quickly with:
    - High XSSR (hard efforts), especially when **MPA is low** (high fatigue).
    - Repetition: each work segment starts from an already elevated DS.
- DS is **not influenced by total ride duration** directly; a 20‑minute and a 3‑hour ride can reach the same DS if their hardest segments have similar XSSR.
- The **maximum DS** reached in an activity is used to derive the Difficulty Rating (diamonds).


## 4. Mapping DS to Difficulty Rating

Xert’s Difficulty Rating table:


| Diamonds | Label | DS range |
| :-- | :-- | :-- |
| 1 | Easy | < 45 |
| 1.5 | Easy | 45–50 |
| 2 | Moderate | 50–62 |
| 2.5 | Moderate | 62–75 |
| 3 | Difficult | 75–90 |
| 3.5 | Difficult | 90–110 |
| 4 | Tough | 110–130 |
| 4.5 | Tough | 130–150 |
| 5 | Hard | > 150 |

Xert caps DS at 200 on the MPA chart.

## 5. How you could implement a DS-like metric

If you want a practical implementation consistent with Xert’s description (but not claiming to be exact Xert DS):

1. Compute XSSR each second from your strain model, normalized to “equivalent XSS/hr.”
2. Choose an EWMA time constant, e.g. $\tau$ seconds, and set
$\alpha = 1 - e^{-1/\tau}$.
    - Smaller $\tau$ → DS responds faster; larger $\tau$ → DS smoother.
3. Update DS every second with
$DS_t = (1-\alpha)\,DS_{t-1} + \alpha\,XSSR_t$.
4. Track **max DS** over the ride for a Difficulty Rating using the table above.

That reproduces the essential behavior Xert describes: DS as a smoothed, fatigue‑aware measure of how hard the *hard parts* of the ride were, independent of how long you rode. 

# > How you could implement a DS-like metric

Make tau dynamic, a function of the duration of a sector. Per example, a total duration of 90 min divided into 4 sectors would be 22.5 min, I could set tau for a 10min memory. If total duration is 60min, I would set it for 7min

Yes, you can absolutely make $\tau$ dynamic like that; mathematically it’s still a valid EWMA, you’re just choosing the **memory** as a function of the ride (or sector) duration.

### 1. How to make $\tau$ sector‑dependent

Say you split a ride into $N$ sectors of total duration $T$ (seconds). Sector length is $T/N$. You pick a desired **memory fraction** $k$ of that sector (e.g. last 40–50%) and define:

$$
\tau_{\text{sector}} = k \cdot \frac{T}{N}
$$

Then convert $\tau$ to the smoothing factor $\alpha$ for 1‑s samples:

$$
\alpha = 1 - e^{-1/\tau_{\text{sector}}}
$$

and use

$$
DS_t = (1-\alpha)\,DS_{t-1} + \alpha\,XSSR_t
$$

within that ride/sector.

Your examples fit this:

- 90‑min ride, 4 sectors → sector = 22.5 min ≈ 1350 s.
If you want ~10‑min memory: $k \approx 10/22.5 \approx 0.44$.
- 60‑min ride, same $k$ → sector = 15 min, $\tau \approx 0.44 \cdot 15 \approx 6.6$ min (your “7‑min memory”).

So you could define a simple rule like “$\tau$ = 0.4 × sector duration” and get automatic scaling.

### 2. What this buys you (and the trade‑off)

Pros:

- On **shorter rides/sectors**, DS becomes more responsive (shorter memory) and better highlights brief hard blocks.
- On **longer rides/sectors**, DS smooths more (longer memory) and better reflects “sustained grind” blocks rather than every little surge.

Trade‑offs:

- DS values won’t be strictly comparable across rides with very different $\tau$. A DS 120 with $\tau=5$ min is not the same “shape” as DS 120 with $\tau=15$ min.
- If you plan to use DS for global difficulty landmarks (like Xert’s diamonds), you’d either:
    - Fix $\tau$ globally and keep DS comparable, or
    - Allow dynamic $\tau$ but then interpret DS **relative to that sector** (i.e. “within this 20‑min sector, DS peaked at 130”).


### 3. A practical scheme you could implement

For a DS‑like metric that adapts to ride length but stays predictable:

1. Decide a **target fraction** $k$ of the sector as effective memory, e.g. $k = 0.4$.
2. For each ride (or each sector, if you want per‑sector DS), compute:

$$
\tau = k \cdot \frac{T}{N}
$$

$$
\alpha = 1 - e^{-1/\tau}
$$

3. Run the EWMA with that $\alpha$ over the whole ride (or per sector).
4. Track peak DS and possibly normalize or label it with the $\tau$ used (e.g. “DS$_{10m}$ = 130”).

That gives you an **adaptive difficulty** metric that scales its “memory” with the time scale of what you’re trying to judge, without changing the basic math.
