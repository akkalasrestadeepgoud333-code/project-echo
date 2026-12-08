# ECHO v11: know when to move people

A cleaner, black-themed build of ECHO that keeps the slope tool and the Woxsen campus. The Wayanad agent and the energy page are still in `../../v10-filter/echo-site/`.

Open `index.html` by double-clicking it (internet on for fonts and 3D), or deploy the whole folder on Netlify (free).

- `index.html`: home.
- `slope.html`: **Decide**. Replay real failures, go live, upload a CSV (examples in `samples/`).
- `ground.html`: **3D** rehearsal (simulated data). Its **Woxsen campus** button opens `campus/index.html`: when to use solar, batteries or mains, and grid load-cut requests (simulated).
- `hardware.html` and `firmware/echo_node.ino`: **Sensor**, the ECHO Node.
- `firmware/echo_response.ino`: the **Response** node (Sensor page, "Sense. Then act."): the same ESP32 drives warning lamps, a buzzer siren, a servo road barrier and a relay drain pump from the alert level.
- `method.html`: **Method**: how it works, backtest, status of every part, sources.
- `assets/ui.css`, `assets/ui.js`: the v11 design (black glass, cursor, text reveals).
- `DECISIONS.md`: why things were built this way. `JUDGE_QA.md`: likely questions and a 2-minute demo script.

Backtest: `node tools/backtest.js`.

Real replay data: Desrues et al. 2019 (Chambon), Lacroix et al. 2023 (Achoma), via the Univ. Grenoble Alpes TelRiskNat practical (CC BY-NC-SA 4.0).
