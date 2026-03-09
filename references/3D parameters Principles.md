# 3D parameters PmaxA and XSS Calculation Formulas

## Overview

Xert uses a modified 3-parameter critical power (CP) model to calculate Maximum Power Available (MPA) and Xert Strain Score (XSS) at each timestamp. While Xert has not publicly disclosed all exact formulas (stating the "mathematical formula for strain is not being disclosed at this time" [^17]), the underlying principles and several key equations have been published in academic papers and documented in Xert's resources.

## PmaxA Calculation Formulas

### Core PmaxA Equation

Based on a 2024 academic paper by Kontro, Mastracci, Cheung, and MacInnis from the University of Calgary and Baron Biosystems, the PmaxA calculation uses a modified 3-parameter critical power model [^38]:

**Standard 3-parameter model:**
\[
PmaxA = P_{max} - (P_{max} - CP) \cdot \frac{W'_{exp}}{W'}
\]

**Modified 3-parameter model (used by Xert):**
\[
MPA = P_{max} - (P_{max} - CP) \cdot \left(\frac{W'_{exp}}{W'}\right)^2
\]

Where:
- \(MPA\) = Maximum Power Available at the current moment (Watts)
- \(P_{max}\) = Peak Power (PP in Xert terminology)
- \(CP\) = Critical Power (equivalent to Threshold Power/TP in Xert)
- \(W'\) = Total energy capacity above CP (equivalent to High Intensity Energy/HIE in Xert, measured in Joules)
- \(W'_{exp}\) = Amount of W' currently expended (Joules)

### Key PmaxA Principles

PmaxA is calculated second-by-second based on these rules [^7][^15][^22]:

1. **Starting point**: When fresh, PmaxA equals Peak Power (PP)
2. **PmaxA floor**: PmaxA can never drop below Threshold Power (TP)
3. **Depletion**: When power exceeds TP, PmaxA decreasesâ€”the higher above TP, the faster it declines
4. **Recovery**: When power drops below TP, PmaxA increasesâ€”the further below TP, the faster recovery
5. **Point of failure**: When power output equals PmaxA, the athlete has reached exhaustion at that intensity

### W' Balance (HIE Depletion/Reconstitution)

The underlying W' balance dynamics follow the differential model from Skiba et al. research [^44][^30]:

**When power > TP (depletion is linear):**
\[
W'_{bal} = W' - (P - TP) \times t
\]

**When power < TP (recovery is exponential):**
\[
W'_{bal} = W' - W'_{exp} \times e^{-\frac{D_{TP} \cdot t}{\tau_{W'}}}
\]

**Time constant for reconstitution:**
\[
\tau_{W'} = 546 \times e^{(-0.01 \times D_{TP})} + 316
\]

Where:
- \(W'_{bal}\) = Current W' balance (Joules)
- \(P\) = Current power output (Watts)
- \(TP\) = Threshold Power (Watts)
- \(t\) = Time (seconds)
- \(D_{TP}\) = Difference between TP and recovery power (Watts)
- \(\tau_{W'}\) = Time constant for W' reconstitution (seconds)

### Critical Difference: Xert vs Traditional CP Model

A fundamental distinction exists between Xert's model and the traditional 2-parameter CP/W' model [^22][^35]:

- **Traditional CP model**: W' is only *capacity-limited*â€”mathematically, you could sprint at W'/1 second (e.g., 25,000W for 1s if W'=25kJ)
- **Xert's model**: HIE is both *capacity-limited* AND *rate-limited* by MPAâ€”Peak Power acts as a ceiling that limits how fast you can deplete HIE

This rate-limiting by MPA is why Xert's power-duration curve remains physiologically realistic at short durations.

## Power-Duration Relationship

The time to exhaustion at a constant power P above TP can be derived from the 3-parameter model [^25][^50]:

\[
t = \frac{W'}{P - CP} - \frac{W'}{P_{max} - CP}
\]

This means:
- Duration at any power = time for MPA to decline from PP until it equals the target power
- At that point, the power can no longer be sustained (point of failure)

## XSS (Xert Strain Score) Calculation

### Strain Principles

XSS quantifies training strain based on these principles [^1][^3][^5][^42]:

1. **Proximity to MPA**: Strain at each second is calculated as a function of power output and its proximity to MPAâ€”the closer power is to MPA, the higher the strain
2. **Normalization**: Total strain is normalized with the fitness signature so that **100 XSS = 1 hour at Threshold Power, unfatigued, for every athlete**
3. **Fatigue acceleration**: When MPA is pulled down (fatigued state), the same power produces more strain than when fresh

As described by Xert [^1]:
> "Your fitness signature is used to determine MPA second-by-second in your activities and strain is then calculated as a function of power and its proximity to MPA - the closer it is, the higher the strain."

### Conceptual Strain Formula

While the exact formula is proprietary, the principle can be expressed conceptually as:

\[
Strain_t \propto f(P_t, MPA_t) \text{ where } \frac{\partial Strain}{\partial (MPA - P)} < 0
\]

Meaning strain increases as the gap between MPA and power decreases.

## Low, High, and Peak XSS Calculation

### Work Allocation Ratios

XSS is split into three components based on work allocation ratios [^3][^39][^13]:

| XSS Component | Energy System | Determined By |
|---------------|---------------|---------------|
| Low XSS | Aerobic/Threshold | Threshold Power (TP) |
| High XSS | High-Intensity | High Intensity Energy (HIE) |
| Peak XSS | Sprint/Neuromuscular | Peak Power (PP) |

### Allocation Principles

The work allocation ratios follow these rules [^13]:

1. **Below TP**: 100% attributed to Low (only TP contributes)â€”power below threshold is neither influenced by HIE nor PP by definition of the model
2. **Above TP**: All three parameters contribute in varying ratios depending on power level and individual fitness signature
3. **Higher power = more High/Peak**: As power increases, PP contributes a greater proportion; as power decreases, PP's influence decreases

### Example Work Allocation

For a given athlete at 4-minute power (~240 seconds), the work allocation might be [^13]:
- Low: 70%
- High: 26%
- Peak: 4%

This means training at this intensity stresses all three systems, but primarily the aerobic system.

### Important Note on System Training

Unlike traditional zone-based models, you cannot train only High or Peak systems without also stressing the Low system [^3]. Hard VOâ‚‚max efforts above threshold will accumulate Low, High, AND Peak XSS togetherâ€”the strain is distributed across systems based on the work allocation ratios.

## Practical Implications

### XSS Accumulation Patterns

Different workouts with the same total XSS can have very different distributions [^3]:

| Workout Type | Total XSS | Low | High | Peak |
|--------------|-----------|-----|------|------|
| Endurance ride | 98 | 98 | 0.0 | 0.0 |
| Hard micro-intervals | 103 | 94 | 7.9 | 0.8 |
| Sprint/pursuit intervals | 103 | 79 | 10.4 | 13.7 |

### XPMC (Xert Performance Management Chart)

Xert uses different decay rates for Low, High, and Peak XSS in its Training Load calculations rather than a single decay rate like traditional PMC [^6]:
- Each component (Low TL, High TL, Peak TL) is calculated separately
- These are then summed to give overall Training Load
- This enables more nuanced fatigue/fitness modeling for different energy systems

## Summary of Key Formulas

| Metric | Formula/Principle |
|--------|-------------------|
| MPA (Modified 3P) | \(MPA = PP - (PP - TP) \cdot (W'_{exp}/W')^2\) |
| MPA range | \(TP \leq MPA \leq PP\) |
| W' depletion | Linear: \(W'_{bal} = W' - (P - TP) \times t\) |
| W' reconstitution | Exponential with \(\tau\) dependent on \(D_{TP}\) |
| XSS normalization | 100 XSS = 1 hour at TP unfatigued |
| Strain | Proportional to proximity of power to MPA |
| Work allocation | Below TP: 100% Low; Above TP: ratio based on fitness signature |

## Limitations and Caveats

1. **Exact strain formula undisclosed**: The precise mathematical formula for calculating strain is proprietary [^17]
2. **No long-term decay in MPA**: Current model assumes MPA fully recovers to PP with sufficient rest below TP, which may oversimplify fatigue over multi-hour efforts [^22]
3. **Individual variability**: The reconstitution time constant (\(\tau\)) varies considerably between individuals and may need personalization for trained athletes [^44]
4. **Model assumptions**: Like all CP models, assumes constant efficiency, unlimited aerobic supply at sub-TP, and full W' depletion at exhaustion [^44]

---

## References

1. [XSS - Support](https://forum.xertonline.com/t/xss/6793) - The XSS calculation uses your fitness signature in two ways: Your fitness signature is used to deter...

3. [Understanding Xert Strain Score (XSS)](https://www.baronbiosys.com/beginners-hub/discover/xss-strain-score/) - XSS (Xert Strain Score) is Xert's way of measuring the total strain you accumulate during any ride: ...

5. [XSS - Xert](https://www.baronbiosys.com/glossary/xss/) - XSS is tracked across each of your 3 energy systems: Low, High, & Peak. The ratio of Low:High:Peak i...

6. [Understanding Status - General - Xert Community Forum](https://forum.xertonline.com/t/understanding-status/32894) - Based on your Threshold Power, High Intensity Energy and Peak Power, XSS is proportioned to each of ...

7. [Toolbox: Xert 'Maximal Power Available' Modelling - PezCycling News](https://pezcyclingnews.com/toolbox/toolbox-xert-maximal-power-available-modelling/) - What is done in Xert is that, on a second-by-second basis, your MPA is calculated based on an algori...

13. [Xert's Work Allocation Ratios](https://www.baronbiosys.com/xerts-work-allocation-ratios-specificity-all-the-way/) - Work attributable to Threshold Power (TP) = Low Intensity Work. Thus, for a given activity, we can d...

15. [Maximal Power Available - Xert](https://www.baronbiosys.com/glossary/maximal-power-available/) - By definition, the highest value for your MPA is equal to your Peak Power. Conversely, the lowest va...

17. [Hi Guys - can someone explain to me what Strain is? - Xert Forum](https://forum.xertonline.com/t/hi-guys-can-someone-explain-to-me-what-strain-is/8277) - The mathematical formula for strain is not being disclosed at this time. ... The main difference is ...

22. [MPA calculations - Support](https://forum.xertonline.com/t/mpa-calculations/33885) - Instead, HIE serves as a capacity and is rate-limited by MPA, meaning it can never be fully depleted...

25. [Power Curve - Xert](https://www.baronbiosys.com/glossary/power-curve/) - In Xert, your power-duration relationship is determined by applying a special use-case of MPA. The d...

30. [Prediction of Critical Power and Wâ€² in Hypoxia: Application to Work ...](https://pmc.ncbi.nlm.nih.gov/articles/PMC5362642/) - A differential equation form of the W BAL â€² has also been proposed (Skiba et al., 2015). As per the ...

35. [HIE understanding - Support - Xert Community Forum](https://forum.xertonline.com/t/hie-understanding/34401) - (PP-TP=HIE) But sprinters are known to have high PP, but fade out quickly and in contrast to climber...

38. [[PDF] Maximum Power Available - Science & Cycling](https://science-cycling.org/wp-content/uploads/2024/06/Kontro-Hilkka-final.pdf) - showed that calculating load with the MPA-. 127 derived method (Xert Strain Score, XSS). 128 aligned...

39. [Work Allocation Ratio - Xert](https://www.baronbiosys.com/glossary/work-allocation-ratio/) - Low Work / Strain / Training Load / Recovery Load / XSS is determined by Threshold Power Â· High Work...

42. [Power and Load modelling - looking past TSS - Training - TrainerRoad](https://www.trainerroad.com/forum/t/power-and-load-modelling-looking-past-tss/68252/13) - The rate at which the overall Strain is accrued is dependent on two factors - the power and how far ...

44. [The Application of Critical Power, the Work Capacity above ... - PMC](https://pmc.ncbi.nlm.nih.gov/articles/PMC7552657/) - ... Wâ€² balance (Equation (5)). (5). where Wâ€²bal = balance of Wâ€² at time t (J); Wâ€² = initial known Wâ€²...

50. [A 3-parameter critical power model](https://blog.performancelab16.com/optothoa/2023/05/00140139608964484.pdf) - The 3-parameter CP model does however need more selective choice of power settings and more sophisti...
