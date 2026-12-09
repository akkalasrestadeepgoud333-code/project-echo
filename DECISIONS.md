# ECHO decision log

Each entry gives the decision, the alternatives considered, and why. Newest last.

## v8 (4 Dec 2026): from a multi-domain demo to a slope decision layer

1. **Focus on slope and landslide decisions; keep solar and campus as "Other uses".**
   *Alternatives:* keep all three domains as equals; switch to community-level warnings.
   *Why:* detecting slope movement is well served (radar, wireless tiltmeters, IIT Mandi sensors, GSI bulletins). Turning a warning into an order is not. Solar calculators are crowded. Campus is a single-site demo.

2. **Replay real, openly published failures instead of quoting our simulator's numbers.**
   *Alternatives:* keep the synthetic "15.7 h warning" claim.
   *Why:* a skeptical engineer can check published data. Two real cases were found: Chambon (2015, ground survey) and Achoma (2020, satellite). Both come with sources and licences.

3. **Forecaster = 12 inverse-velocity fits + forecast-bias futures (0.5×–1.5×), not one Fukuzono line.**
   *Alternatives:* a single inverse-velocity line (textbook); Voight's generalised method with free exponent.
   *Why:* in our backtest the single line was late in 10 of the last 12 Chambon readings. Voight with a free exponent was poorly constrained on both cases. The literature reports errors in both directions, so bias is treated as uncertainty.

4. **Levels set the minimum response (TARP logic); within that, pick the cheapest plan safe in all scenarios.**
   *Alternatives:* pure cost optimisation.
   *Why:* pure optimisation recommended "carry on" while the level said "prepare", and "clear now" on noisy data while the level said "watch". Those are confusing and unsafe signals.

5. **When the data is noisier than the movement, stay at Watch and say so.**
   *Alternatives:* tune thresholds until Achoma triggers an evacuation.
   *Why:* that would overfit two cases. Saying "install a ground sensor" is the honest and useful answer.

6. **AI agents: rules by default, optional on-device WebLLM (free), optional user's own Claude key (paid, off).**
   *Alternatives:* require a paid API key.
   *Why:* the ₹0 constraint, privacy, and a demo that must work offline. Numbers never come from a language model, and AI text with unknown numbers is flagged.

7. **Live data now feeds the forecaster and plans.** In v7 it was display-only, while the hardware page claimed otherwise. The false claim was removed.

8. **MQTT via a free public test broker, labelled demo-only.**
   *Alternatives:* run our own broker (costs money or a server).
   *Why:* ₹0. Real sites need their own broker.

9. **CAP alerts are pasted, not fetched live.**
   *Why:* the SACHET RSS feed is not readable from a browser page (CORS). A free serverless proxy is the next step.

10. **Firmware checked by compiling against Arduino API stand-ins.**
    *Why:* the Arduino and ESP32 toolchain servers were unreachable from the build environment. A real board test, or a free Wokwi run, is still needed.

## v9 (4 Dec 2026): from a tool to an agent

11. **ECHO becomes an agent that watches, opens cases, asks a human and acts.**
    *Why:* in v8 nothing happened unless a person pressed play. At an agentic hackathon, the agent has to perceive, decide and act by itself, with a human approving anything that matters.

12. **The story is Wayanad, July 2024, told from public reports.**
    *Alternatives:* Shimla 2023, Joshimath 2023, a generic mine.
    *Why:* judges remember it. The rain totals, alert times and landslide times are published, and the gap between the local gauges and the coarse global model is itself a lesson.

13. **Hourly rain is reconstructed:** published 24-hour gauge totals spread over each hour using ERA5's pattern, and labelled as such everywhere.
    *Why:* real hourly gauge data is not public. Inventing a shape would be worse than borrowing the reanalysis shape.

14. **Respect over drama.** The rehearsal never claims lives would have been saved and does not judge the people who decided that night. It shows when rules would have asked for a decision.

15. **Phone alerts through a free Telegram bot.**
    *Alternatives:* SMS gateways (paid), WhatsApp API (paid, business verification).
    *Why:* ₹0, no card, works straight from a browser page.

16. **The campus case study is now electricity management only.** Its flood content was removed. Flood work, if added later, gets its own researched case, not the university.

## v10 (8 Dec 2026): a trend filter for noisy data

17. **On noisy records, fit the displacement curve instead of differencing readings.**
    *Alternatives:* moving-average smoothing before inverse velocity (Carlà et al. 2017 style); a Kalman filter; loosening the thresholds.
    *Why:* v9 already estimated velocity with straight-line fits over 3–8 readings, which is a form of smoothing, and on Achoma it was still dominated by noise. Smoothing and Kalman filtering were not tried separately. Fitting d = c − k·ln(tf − t) uses every reading and needs no differencing. The switch is decided by the record's own scatter (each reading against the line joining its neighbours) compared with its typical step, so clean sensors like Chambon's keep the v9 method unchanged.

18. **The noise level is measured from the data, not taken from the published uncertainty.**
    *Why:* the published ±0.5–1 m is a conservative bound. With it, acceleration was detectable only 6 days before Achoma failed. The record's own scatter (about 0.2 m) is the honest noise for this series.

19. **A window counts only if the acceleration survives dropping any single reading.**
    *Why:* without this check, one bad image (day 899) produced a fake "failure in hours" forecast.

20. **In trend mode: no act-by deadline, and the level stops at Prepare.**
    *Why:* the filter's failure times on Achoma were 2–5 days when the truth was 30–40 days. That is safe-side but useless, and it would have ordered a clearance five weeks early. This follows entry 5: noisy data alone never orders an evacuation.

    *Result:* Chambon unchanged (17 of 17 act-by deadlines before the rupture). Achoma: Prepare from 47 days before failure, held at every reading until the failure; no Prepare more than 60 days out. *Caveat:* thresholds (Δχ² 6 and 4; windows 16/24/32) were chosen while looking at these cases. This is a development result, not an independent test.

21. **Woxsen campus: solar first, no flood.** The flood scenario stays out (as in entry 16); the campus page now leads with a **Solar day** planner, and the DISCOM load-cut rehearsal stays as the second tab.
    *Why:* the team is working on how the campus can use solar energy effectively: when to run on solar, on batteries, or on mains.
    *How:* hour by hour over one day, solar is used first; spare solar charges the batteries; batteries serve the 6–10 am and 6–10 pm peak; optionally they recharge from mains at the night rate when that pays; mains covers the rest. The day repeats until the battery cycle settles. Loads, rooftop solar (260 kW) and batteries (670 kWh) are v2's illustrative zone assumptions. Tariffs (₹8.5/kWh, +₹1 at peak, −₹1.5 at night) are assumptions to be checked against the TSERC tariff order, and can be edited on the page. Every result is labelled Simulated.
    *Finding (simulated):* with these assumptions the campus uses every unit of its solar during class hours, so solar alone never fills the batteries. Rooftop solar could grow several times before there is spare midday power to store.

22. **Woxsen sits next to the hill sites in the 3D rehearsal as a link, not a fourth slope.**
    *Why:* the 3D rehearsal is a slope-stability model; the campus is flat, so simulating it there would be meaningless. The button opens the campus twin.

## v11 (8 Dec 2026): a cleaner site

23. **Only the slope tool and the campus stay.** v11 keeps Decide, 3D (with the Woxsen campus button beside the hill sites), Sensor and Method. The Wayanad agent, the energy page and the thanks page are removed here and remain in v10. The campus page was first dropped by mistake and then restored, restyled to the v11 black theme.
    *Why:* the site had too many features and too much explanation; judges should see one clear idea in a minute.
    *Also hidden in Decide:* MQTT, sensor pole and precision sliders, people and cost sliders, the CAP paste box, the Why tab and the on-device language model button. The code is untouched, so these can come back.

24. **New look: black, glass, motion.** Inter Tight in heavy weights; a gradient (orange to pink to purple) used only for highlights; translucent glass cards that light up under the cursor; a custom cursor on the content pages (the tools keep the normal cursor so clicks stay precise); headings that unblur word by word. All motion is switched off when the system asks for reduced motion.

25. **Chart height fix (also applied to v10).** On high-density screens the Decide charts grew taller on every redraw. Each canvas now keeps its original height.

26. **A Response node: ECHO acts, not only warns.** The team's kit (ESP32, MPU6050, 4-channel relay, SG90 servo, OLED, buzzer) became an ECHO Response Node.
    *How:* the ESP32 sets a level from the tilt change (demo thresholds 10°, 20°, 35°, chosen so a hand tilt shows every level; vibration alone can raise Watch). Level 1 lights amber and beeps once; Level 2 closes a servo road barrier, switches on a drain pump relay and beeps every 3 s; Level 3 lights red with a continuous siren and stays on until someone resets it, because an all-clear after an evacuation must be a human decision. Levels rise at once and fall only after 10 quiet seconds. The Sensor page mirrors the same rules live, from the board over USB or from the phone or simulated demo.
    *Status:* compiled on ESP32 core 3.3.13 and run on the board with the MPU6050 and the OLED on 8 Dec 2026 (tilt drives the level on the screen). Buzzer, servo and relays not yet wired or tested. The Arduino UNO is not needed.

    *Update (v0.2, 9 Dec 2026):* the level now follows two rules, like a real TARP, and the higher wins: tilt amount since start (10°, 20°, 35°) and tilt speed over about the last second (10, 25, 50 °/s), so a sudden movement raises the alarm before the angle is large. The screen and the serial data say which rule fired. The Sensor page draws both as live graphs with the limit lines, and a response demo replays a slow tilt, a quick flick and a big tip when no board is connected. Uploaded and running on the board.

27. **Two sites, not three, in the 3D rehearsal.** The tailings dam case was dropped: it behaved like the other two (rain, rising water, creep), so it added length to the demo without adding a new idea. The 3D page keeps the mine wall (with blasting) and the hill road (with traffic).

## Open items
- More real replay cases, especially Indian mine and hill-road records, and more noisy (satellite or radar) series to test the trend filter on data it was not tuned on.
- A live SACHET proxy (Netlify Function, free tier).
- Test on a real ESP32 board and a real phone.
- Field pilot in shadow mode.
