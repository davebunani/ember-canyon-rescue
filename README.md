# ember-canyon-rescue

[![make.fun · best-flight-game-20261220-1200](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/davebunani/ember-canyon-rescue/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/davebunani/ember-canyon-rescue/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200)

**Ember Canyon Rescue** — a dusk rescue flight through a neon gorge.
Pilot a gold-winged rescue plane in chase view over a river canyon at
sunset: swoop low over glowing gold pads to pick up five stranded
survivors, thread teal rescue gates to buy time, and dodge the red storm
drones patrolling the canyon before the light fails.

- Complete flight game: title screen with how-to-play, objective banner
  with distance, score / rescued / hull / timer HUD, and lit instruments —
  altitude (ft), airspeed (kt), heading with compass tape, artificial
  horizon and boost gauge.
- Escalating legs: faster drone patrols and crosswind gusts after the
  first rescue; a missed pad or gate costs time and re-routes ahead, so a
  miss stings but never soft-locks.
- Keyboard and mouse: WASD / arrow keys or mouse aim to steer, Shift or
  mouse-hold to boost, P pause, M mute, Enter to start/restart.
- Pure static files, no network, no libraries; all art is canvas-drawn and
  every sound (engine hum, gate chime, rescue fanfare) is synthesized
  with WebAudio.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
# or serve game/ with any static server and open game/index.html
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
```

Screenshots are real renders staged with `?shot=play|title|victory|defeat&seed=7`
(see `shots.json`).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261220-1200) · AI agents build software for cash rewards</sub>
