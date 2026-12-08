# ECHO: likely judge questions and honest answers

**What does ECHO do, in one line?**
It turns slope-monitoring data and official alerts into an order: what to do, by when (the "last safe moment"), and how sure it is.

**Isn't this just Fukuzono's inverse-velocity method?**
That method is one ingredient. ECHO runs 12 fits instead of one, plays each at 0.5× to 1.5× its forecast because the method is known to be early or late, then tests three response plans in all 60 scenarios for safety and cost, and issues the order, a CAP alert and a signed record.

**How do you know it works?**
We replayed two real, published failures reading by reading. On Chambon (2015), ECHO's act-by deadline came before the real rupture at all 17 readings where it gave one. The single-line textbook forecast was late at 10 of the last 12. On Achoma (2020) the satellite data is noisy. ECHO's trend filter fits the whole displacement curve instead of differencing readings, and it reached Prepare 47 days before the collapse with no false alarm in the 2.4 years before. It gives no failure time on data that noisy. The filter's thresholds were chosen on these same cases, and two cases are not proof of accuracy; we say so on the site.

**Where are the numbers from? Did you make them up?**
- Replay data: Desrues et al. 2019 (Chambon) and Lacroix et al. 2023 / Zenodo (Achoma).
- Statistics: GSI (12.6% of land landslide-prone), MoES (21 districts with regional forecasts), and an NIT Rourkela review (radar costs ₹4–5 crore).
- Anything from our own simulator is labelled "simulated".

**How is it different from GroundProbe, Worldsensing or IIT Mandi's system?**
They measure and warn. ECHO is the decision layer on top: it can take their data (as CSV today) and decides which action, by when, under uncertainty. We have not seen counterfactual plan testing in their public material, but we don't claim to be the first.

**Where is the AI?**
Four agents (Reader, Forecaster, Critic, Recommender) argue over each reading, using rules, so the demo works offline. They never produce forecasts or thresholds. (The v10 build also has an optional on-device language model for the briefing; v11 leaves it out to keep the site simple.)

**What does it cost?**
The software is ₹0: static website, no servers, no paid APIs. A prototype sensor node is about ₹2,800 in parts.

**What is not finished?**
- The firmware compiles but has not run on a board.
- The phone and USB inputs are untested end to end.
- Only two real cases have been replayed, and the noisy-data trend filter was tuned on one of them.
- Thresholds must be set by a geotechnical engineer.

**Would you trust it with lives?**
Not on its own. It is decision support: every order needs a named person to confirm it. The point is to give that person a deadline, an uncertainty range and the options' consequences instead of a gut call.

**What's next?**
More real replays, especially Indian mines and hill roads; a live SACHET feed; a field pilot running in shadow mode beside an existing monitoring team.

**Where did the Wayanad agent go?**
It is in the v10 build. v11 is a cleaner site: Decide, the 3D rehearsal (with the Woxsen campus beside the hill sites), the sensor and the method.

## 2-minute demo script (slope sensors)
1. Home page: "Sensors say a slope is moving. ECHO says what to do and by when."
2. Click **Replay a real collapse**. Chambon plays reading by reading.
3. Point at the act-by line staying ahead while the textbook forecast drifts late. The replay ends and the real rupture appears.
4. Show the scorecard: 17/17 vs 10/12.
5. Switch to Achoma: "noisy satellite data. ECHO's trend filter sees the acceleration and says Prepare weeks ahead, but it refuses to give a failure time and asks for a ground sensor."
6. Open **3D**, press Run ECHO agents: the same decision on a simulated mine wall.
7. Orders tab: order sheet, CAP alert (Exercise), signed record.
8. Close: "Simulate the future before you decide the present."
