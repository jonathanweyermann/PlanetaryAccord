# Planetary Accord — Development Log

## 2026-11-26 — Nightly run #1 (blocked: no browser access)

### What happened
- The scheduled run couldn't open the game. Starting `serve.py` through the browser pane was declined, and opening the offline build (`Planetary Accord.html`) over `file://` was also refused.
- Because the run was unattended, I didn't work around either refusal. That means there was no playtest, no screenshots and no visual inspection this run.
- The task rules forbid claiming untested improvements, so I made **no gameplay changes**. Unverified blind edits would have broken that rule.

### What was verified
- `node --test`: 53/53 tests pass (world + diplomacy).
- `python tools/build-offline.py` rebuilds `Planetary Accord.html` reproducibly (no diff against the committed file).

### Baseline scores
No baseline scores yet. Scoring graphics, UI, animation, pathfinding feel, combat feedback, atmosphere and performance needs a real playtest, and these will be filled in on the first run that can launch the game.

### Code-review observations (to check in play next run)
- Diplomacy AI (`diplomacy-ai.mjs`) handles border incidents, demands, tribute, ceasefire and peace offers well, with six personalities.
- AI factions don't seem to trade or form friendships on their own initiative outside a conflict. `STANCE.FRIENDLY`/`ALLIED` exist, but `advanceDiplomaticAI` only acts on incidents and wars. This is the leading candidate for a high-impact non-combat improvement ("combat should not be the only meaningful mechanic").

### To unblock the next run
- Allow the browser pane to run `python serve.py --port 8000` (a `.claude/launch.json` entry), or allow `file://` access to the project folder, so the game can be played and screenshotted.

## 2026-11-26 — Run #1, continued (user allowed the dev server)

The game was played in the browser pane at `http://localhost:8000/?seed=2220413130` (the `?seed=` parameter makes reloads reproducible). `.claude/launch.json` is committed so future runs can start the server.

### Baseline (observed in ~10 min of play; only scored where I saw evidence)
| Category | Score | Evidence |
|---|---|---|
| Graphics & environment | 7 | Strong stylised look: dense forest, readable command centre, clean labels. |
| Visual consistency | 7 | HUD, labels and minimap share one coherent palette. |
| UI & usability | 5 | Polished panels, but the first tutorial step could stall (bug 1). Hotkeys 1–6 are build shortcuts, which is easy to hit by accident. |
| Resource gathering & economy | 4 → 6 | Harvesting stalled (bug 1). Food drained to 0 silently with no consequence (bug 2). Both are fixed. |
| Combat, AI factions, diplomacy, performance, replayability | not scored | Not reached in play yet. |

### Fixes (both verified in the browser)
1. **Harvest click became an assist order.** After one rover parked on the Iron Deposit, right-clicking the deposit picked that rover and gave "Rovers assigned to assist", so metal never rose and the tutorial stayed at 0/10. Harvest now takes priority when a resource is under the cursor, and rovers never assist a rover in their own selection. Before the fix, metal stayed at 65 for 4+ minutes. After it, the game said "3 rovers harvesting metal", metal rose 65 → 124 and the tutorial step completed.
2. **Food warning and famine.** The game now warns at <20 food, with the time left ("Food reserves are running low (112s left)…"). While stores are empty, one colonist leaves every 30s, down to a minimum of max(4, unit count). Observed in-game: departures at 5:18 and 5:48, population 10 → 8. A unit test was added. 54/54 tests pass.

### Remaining weaknesses / next candidates
- Number keys 1–6 start building placement; a player expecting speed or control-group keys gets surprised.
- AI factions don't trade or build friendships on their own outside a conflict (see code-review note above). This is the top non-combat candidate.
- Mid-game combat, AI expansion and diplomacy haven't been playtested yet.

## 2026-11-26 — Iterations 2–3 (same session)

### Peacetime trade diplomacy (verified in browser + headless)
- **Problem.** Diplomacy only offered ceasefires during incidents or wars; at peace the dialog's only button was "Declare War…". AI colonies also never met each other: on seed 2220413130 there was zero contact in 25 game minutes, because AI scouts only patrolled 22 units from home while factions start 100+ apart.
- **Change.** Factions at peace can now trade. The AI judges offers by how scarce each resource is to it and won't drain its own reserves. Every ~75s an AI faction may propose a trade that covers its biggest shortage, paid from its largest surplus. Ignored proposals expire after 60s. AI scouts range steadily farther after 90s.
- **Headless evidence.** On the same seed, AI factions made contact and completed about a dozen trades in 25 min, and Forge and Drift became Friendly through trade.
- **Browser evidence.** I sent a scout and made contact with Drift. Diplomacy then offered "Propose Trade", and the live estimate said "Likely to accept. A generous exchange." I sent 30 metal for 30 energy and got "Trade completed": metal 65 → 35, energy 74 → 104, their opinion 0 → +3.
- **Not verified in the browser.** I didn't see an incoming AI → player trade proposal; the AI correctly didn't ask, because I had nothing spare. It reuses the existing incoming-offer panel, with new wording.
- **Regression found and fixed.** Trades were counted as treaty "agreements", and those permanently block AI aggression, so trading partners could never fight again. Trades now have their own counter with a capped de-escalation effect. A test was added.

### Audio settings persist
- The Music and Sound effects toggles reset to on after every reload. They are now saved in localStorage, which I verified across a reload.

### Tests
60/60 pass.

### Remaining weaknesses
- **AI aggression is very low.** No AI faction comes near the intrusion threshold of 37 in 40 minutes; the most aggressive pairing, Drift → Meridian, peaks at about +15. This was true before the trade work. AI wars are effectively absent, so the "potential warfare" half of the faction simulation needs tuning, ideally with playtesting over long games.
- Number keys 1–6 start building placement.
- AI → player trade proposals only show up as a badge on the Diplomacy button; a toast might make them easier to notice.

## 2026-11-26 — Iteration 4: AI faction aggression

### Diagnosis (headless 40-minute runs; the score is intrusionScore, where 37 triggers an incursion)
- **The AI cast never changed.** Personalities were fixed per faction, so every seed had balanced, commercial, defensive and expansionist rivals, and militaristic and opportunistic never appeared. That hurt both replayability and conflict.
- **The land motive was dead.** territorialValue only counted rival deposits within about 70 units of the faction's own home; colonies are 120+ apart, so it was always 0.
- **Army size didn't matter.** Only the strength *ratio* mattered, so Drift growing from 340 to 1,542 strength barely changed its intent.

### Changes
- Personalities are drawn per seed from thematic pools. A separate random stream keeps terrain identical, which I checked: same homes and same maps for the known seeds. Across 60 seeds the distribution matched the intended weights.
- Rival deposits are valued relative to the distance between colonies.
- A large standing army makes aggressive leaders "restless".
- Repeated deliberate withdrawals deter further probing but harden resolve, so a determined aggressor eventually escalates.
- A collapsing faction (command centre below 60%) sues for peace every 25s instead of every 120s, with a larger tribute.
- Settlement grace: no deliberate incursions in the first 8 minutes. In a browser playtest *before* this change, Drift probed my colony at 3:07, while I was still on tutorial step 1.
- Wars, ceasefires and defeats between other factions now reach anyone who knows either side, as "News:" lines in the field log.

### Evidence
- **Seed 2220413130:** 3 incidents at 11, 17 and 25 min, each resolved by a compensated ceasefire, plus 20 trades. Third parties received the News lines.
- **Seed 3921109754:** militaristic Forge probes Drift at 21 min, withdraws, probes again at 23 min, and goes to war. Before the withdrawal rule, it probed and withdrew 11 times in a row.
- **Seed 12345:** a peaceful mix, with no incidents.
- 64/64 tests pass. In the browser, the game loads with no console errors after the changes.
- I didn't see a News line in the browser. The browser run happened before the broadcast existed, and the pane was hidden (a throttled background tab: only 5:22 of game time in about 3 real minutes at 4×). News is covered by a unit test and the headless runs.

### Remaining weaknesses
- **Wars are decisive and abrupt.** On seed 3921109754, Drift's command centre went from healthy to destroyed in about 1 second, and the faction was eliminated 53s after war was declared. Peace bids come too late. Defence, command-centre durability and attack pacing need a closer look with a visible browser pane.
- Effective game speed in a hidden browser pane is far below the selected speed. Performance in a visible pane is unmeasured.
- Number keys 1–6 start building placement.

## 2026-11-26 — Iteration 5: survivable wars, AI defenses, AI economy fixes

### Diagnosis
- **Wars were massacres.** A forced war on seed 3921109754 eliminated Drift 53s after the declaration. The command centre had 260 HP and no weapon. Infantry deal about 13 DPS each, so a 16-unit army destroyed a 720 HP command centre in about 4s.
- **AI armies were unbounded.** Recruitment's fallback was "train another infantry". After 40 min, Meridian had 84 units, Aurora 94 and Drift 99.
- **The AI never upgraded or built defenses.** Command stayed Tier I forever, so Defense Towers were never available, and the AI only repaired a command centre that was already at 0 HP.
- **An AI economy deadlock.** Meridian on seed 3921109754 lost all its rovers to wildlife at a deposit. It had no metal income and 23 metal (a rover costs 25), so it stayed stuck for the rest of the game. Its unfinished mine blueprint also blocked it from ever ordering another mine.

### Changes
- Command health doubled on every tier (520/720/1000), and it now has a defensive battery: 10 damage, range 10, one shot per second.
- Structures take 35% damage from small arms; shell-firing units (tanks, artillery) still do full damage.
- AI colonies upgrade to Tier II when threatened or after 15 min, then build 1–3 Defense Towers on the side facing their nearest rival.
- AI rovers repair any structure below 70%, command centre first.
- AI standing armies are capped by temperament: about 10 (commercial) to 18 (militaristic), plus 6 when threatened. The restless-army baseline was lowered from 300 to 150 so aggression still works with capped armies.
- A colony with no rovers always trains a replacement first, and its command centre salvages 0.25 metal/s until it has one.
- The AI resumes blueprints whose crew died.
- AI soldiers clear hostile wildlife within 45 units of home.

### Evidence
- **Headless 40-min runs:** each faction ends with 14–25 units, Tier II and 0–2 towers. Seed 2220413130 had one incident resolved by ceasefire, seed 3921109754 had two incidents (one ceasefire), and seed 12345 was peaceful.
- **Meridian on seed 3921109754:** the mine is now finished by 3 min and metal grows steadily. Before, it was stuck at 23 metal with 2 units for the whole game.
- **Forced war, Forge (militaristic) vs Drift, 10 min:** Drift's command centre held at about 550/720 HP, and towers plus the battery cut Forge's assault force from 15 to 1–4 units. Before these changes, Drift was eliminated in 53s.
- 65/65 tests pass, including a new test for the rover deadlock.
- In the browser, the game loads with no console errors. I didn't watch a war in the browser.

### Remaining weaknesses (next session)
- **Army tactics.** The defender's army charges out about 100 units to meet attackers, arrives strung out and is destroyed piecemeal (16 → 1 while the attacker lost 2). Defenders should hold near home and their towers, and attackers should gather before advancing.
- **Peace evaluation.** Forge kept rejecting peace with only 1–4 units left, because its strength estimate counts towers and buildings, which can't project force. The attacker's offensive strength should drive that decision.
- AI populations keep growing through endless habitats (pop 90+), and metal stockpiles reach 1,000+ unused. The AI needs better resource sinks.
- Number keys 1–6 start building placement.

## 2026-11-26 — Iteration 6: rolling wheels, dust, AI economy, war behaviour

### Visuals (verified in the browser)
- **Rolling wheels.** Wheels were baked into each Blender hull, so vehicles slid with frozen wheels. Spinning overlays now match the wheel positions in `tools/model-units.py`: treaded tyres on rovers and skirmishers, and spoked road wheels on vanguard and siege tracks. An amber lug makes the rotation readable, and wheels roll by the distance the unit actually travels. In a close-up render, a skirmisher's lug moved from top to bottom after 0.55 units of travel, and in-game the rovers' wheel travel accumulated while driving.
- **Dust trails.** Moving vehicles leave pale dust puffs that drift up and fade over 1.4s. Two rendering pitfalls are documented in the commit: the camera is orthographic, and the puffs must draw after the translucent terrain overlays.

### Input fix
- Right-clicking the visible rocks of an Iron Deposit often landed 2.4 units from its centre, outside the 2.15 pick radius, and became a silent move order. This is why the first tutorial step looked broken. The pick radius is now 3. The same click now reports "3 rovers harvesting metal" and metal rises 65 → 124.

### AI economy
- **Before:** after 40 min, factions held 1,000–2,500 metal with endless habitats and all-infantry armies.
- **Spending:**
  - Habitats stop at a population target (30/40/50 by command tier).
  - A development planner spends surplus on Tier II/III, a Combat Factory, extractors, Hydroponics, research, a Heavy Foundry and Bastions.
  - Advanced units get their own army slots, so armies improve in quality rather than size.
  - Colonies without a biomass grove build a Reclaimer to turn food into biomass.
- **Deadlocks fixed:**
  - Rovers tried to hand-harvest the deposit under an unpaid mine blueprint, leaving metal frozen at 10.
  - Metal is now reserved for the first mine, and the AI's command centre salvages a trickle while it has no working mine.
  - Unreachable blueprints are abandoned and remembered, and sites must be a straight drive from a rover.
- **Result:** 40-min runs on 3 seeds. Every faction survives, and 11 of 12 reach Tier III with a factory, foundry, extractors, all research and mixed armies (sentinels, skirmishers, vanguards, siege).

### War behaviour
- Peace offers are judged on field armies, not towers at home.
- Armies only march out with a field advantage scaled by aggression: militaristic factions attack at roughly even odds, balanced ones need about 1.2×.
- War weariness builds pressure to negotiate on both sides.
- **Forced war, seed 3921109754:** Forge, with vanguards and siege guns, beat Drift's all-infantry army and took its colony in about 2 min. That's a genuine tech gap rather than a broken defence, and no faction was eliminated in the unforced runs. A tuning step in between produced a 10-minute standoff with no fighting, and the war-weariness and aggression thresholds were added to resolve that.

### Remaining weaknesses
- Shell-firing units ignore building armour, so a tech lead still flattens a command centre fast. Command health should probably scale further against siege, or defenders should build towers earlier.
- Stockpiles are lower but still large late in the game (about 1,000–2,000 metal); late-game sinks such as more units, the uplink or more trade could help.
- Forge on seed 12345 stays at Tier II because its terrain has few straight-line build sites.
- Number keys 1–6 start building placement.

## 2026-11-27 — Iteration 7: control groups

### Change
- RTS control groups: Ctrl+digit (or Alt+digit, since browsers reserve Ctrl+1–8 in a normal tab) stores the selection; the digit recalls it, Shift+digit adds it to the selection, and a double-tap centres the camera on the group. Dead members drop out automatically.
- An unassigned digit still starts building placement, so the existing 1–6 shortcuts keep working until a group is bound to that digit.
- The controls footer lists the new shortcut.

### Evidence
- All tests pass and `node --check main.mjs` is clean.
- **Not verified in the browser:** starting the local preview server was declined in this automated run, so the key handling has not been played or seen yet.

### Remaining weaknesses
- Verify control groups in the browser, and check whether Ctrl+digit reaches the page in the app's pane.
- The alien hives from commit 0e8071b have no log entry or playtest notes.
- The weaknesses listed under Iteration 6 still stand.

## 2026-11-29 — Iteration 8: armies regroup before advancing

### Change
- AI armies that decide to advance on an enemy, with no intruders to repel and no fight already under way, now gather at their centre of mass before marching. Stragglers more than 7 units from the centre get a muster move order that holds for up to 20s, and the colony status reads "Regrouping the army before advancing". Previously, units set off from scattered patrol posts and arrived one by one.

### Evidence (headless sim: two AI factions forced into war after 25 min, one given a conquest target)
- **Seed 3921109754, before:** the attacker went from 26 units to 5 within a minute and the defender lost about 1 unit.
- **Seed 3921109754, after:** the first assault traded evenly, attacker 26 → 15 and defender 24 → 10. A second wave took the attacker to 7 and the defender to 12.
- **Seed 12345:** identical before and after, because the muster condition never triggered there.
- 76/76 tests pass.
- **Not verified in the browser:** this was an AI-only change, so it wasn't watched in-game.

### Notes
- Uncommitted citadel work from another session (`citadel.mjs` plus edits across several files) was left untouched. Only the muster hunk of `world.mjs` was committed.

### Remaining weaknesses
- Defenders still sortie up to 22 units out rather than holding near their towers.
- On seed 12345 the attacker still loses about 18 units for 7 kills, so a tower-defended colony is very hard to crack.
- Control groups (Iteration 7) are still unverified in the browser.

## 2026-12-22 — Graphics and gameplay round, measured against other RTS games

The gaps compared with other RTS games were: no attack-move or stances, no veterancy, flat lighting, no win screen, no saves, nothing to fight over in the middle of the map, and rivals that often stood still.

### Graphics
- Cast shadows, drifting cloud shade, faction colours on units, and a slow colour-only day cycle (15 minutes of game time).
- Pooled battle effects (`fx.mjs`): muzzle flashes, shells, explosions, smoke, scorch marks. Turret recoil, walking motion, smoothed movement and turning.
- New water: wave slopes with sun glitter, rolling surf, visible seabed, wet sand.

### Gameplay
- Attack-move (F or Ctrl+right-click), patrol (Z), hold (G), stop (X), select army (Q), jump to alert (J), idle worker (.), formations, smarter targeting, splash damage.
- Veterancy, five combat upgrades, conquest and accord victories, match report, Relaxed/Standard/Hard.
- Save and load (`save.mjs`): F8 saves, F9 loads, autosave every three minutes, stored in IndexedDB. A save holds only the differences from a fresh game with the same seed, about 0.5 MB, so changing world generation makes older saves unloadable (they are refused with a message).
- Frontier Relays pay 0.45 metal and 0.45 energy per second. Rivals claim them, and enemy troops can knock them out in a war.

### AI and pathfinding
- The route search stopped at 7,500 tiles and reported "no way" for routes that existed, even on the default seed. The limit is now 24,000, with an early exit when water separates the two points.
- Failed searches back off, and AI colonies drop goals they cannot reach. Before, one rover retried the same deposit 204 times in 5.5 minutes.
- AI armies check a front once for the whole army, march around neutral countries, fall back when beaten and finish wars they have clearly won. AI colonies can build shipyards and send fleets.
- Simulating 5.5 minutes of seed 3921109754 took 36.0 s before these changes and 7.2 s after the first of them.

### Verified
- `node --test`: all suites pass, including the new `combat.test.mjs` and `save.test.mjs`. A restored 11-minute game plays on identically to the original on three seeds.
- Seen in the browser: shadows, faction colours, battle effects, water, day cycle, F8/F9, control groups, combat hotkeys apart from J, relay income, both victory dialogs.

### Known limits
- Command usually stands too far inland for ship guns, so an island rival's fleet can only hit coastal structures. There are no transports.
- Not checked in play: turret recoil, walking motion and smoothed turning (the pane was hidden and drew about one frame a second), sounds, the J key, an AI fleet in a full match, and frame rate on a visible screen.

## 2026-12-22 — Bigger, varied maps, orchestral music, and Shipyard selection

### Maps (`coast.mjs`)
- The map is 672 units a side, up from 480 (about twice the area). Sectors are 224 units.
- The three vertical channels are gone. Each seed picks one of seven coast styles (continents, archipelago, lakes, inland sea, great island, gulf, fjords) and a target of 25-75% water. Sea level is then set so the map hits that target. `world.coastStyle` and `world.waterShare` record the result.
- Land bridges join all colonies and the brood hive, because ships cannot carry troops. They follow the driest route, and ridges are kept off them. Passive nests may sit on islands of their own.
- Shore distance is now a stored grid with smooth interpolation instead of a sum of sine waves.
- `SAVE_VERSION` is 2. Older saves are refused with a message.

### Pathfinding
- The coast guide counted diagonal steps as straight ones, so long winding routes ran into the search limit: 21 of 600 colony pairs failed, now 1 of 900. The limit is 48,000 to match the larger map.
- A long search checks whether its goal is sealed inside a small clearing, and stops if so. Idle troops picking such spots caused half the pathfinding time on seed 2220413130.
- Routes keep 0.32 units clear of the waterline. A scout had been replanning forever because its route clipped a sliver of water.
- Five minutes of play costs about the same CPU time as on the old map.

### Selection
- Clicking any part of a Shipyard selects it. Clicks only counted within 17 pixels of the centre, which is the open water between its hulls. Other buildings can now be clicked anywhere on their model too.
- A drag box with no units in it selects the finished factories, foundries and Shipyards inside. A mixed selection shows every unit they can train. Right-clicking water rallies the Shipyards and right-clicking land rallies the rest.

### Music (`music.mjs`)
- A 32-bar theme in D major for strings, horn, brass, choir, flute, harp and timpani, synthesised live. It takes 9-15% of one core on the audio thread, never clips, and builds to a climax in bars 17-24.

### Known limits
- About 1 colony pair in 900 has a land route the pathfinder does not find in one search.
- The music was measured, not heard. Frame rate on a visible screen was not checked.

## 2026-12-24 — AI self-play: rival behaviour, unit balance, and forest trails

Five AI colonies, including one in the player's seat, played whole matches in a headless script. Before the changes, four 50-minute matches had two wars, two structures razed and nobody defeated. Every colony ran one mine until it was exhausted, upgraded at exactly 10:36, left its rovers idle up to 98% of the time and piled up thousands of unspent energy.

### Forest trails (`trails.mjs`)
- Dense forest is impassable to vehicles, and the larger maps walled off 77 of 491 deposits and relays on eight test seeds, for the player as well. Now 1 of 1,506 is cut off.
- Winding trails join each landing zone to its sector's deposits, its relay and the neighbouring landing zones. Trees thin out within 24 units of a landing zone, which leaves room to build.
- `SAVE_VERSION` is 3, so older saves are refused.

### AI economy
- Colonies open more mines and Biomass Yards over time, up to four or five mines. Command upgrades follow a schedule set by temperament and difficulty: Tier 2 at about 6 minutes, Tier 3 at about 15.
- Research runs alongside construction. Surplus pays for a Matter Synthesizer, a second foundry, extra bastions and a larger army.
- Relays up to 269 units away are claimed. The old 130 limit dated from the smaller map.
- Crews give up on taps they cannot reach instead of waiting there for good.

### AI war and diplomacy
- Ambition rises with time at peace, temperament and idle wealth. Old agreements delay a war but no longer rule it out for good. Leaders set on war stop paying compensation, and hold back for the first 8 minutes after the settling-in period.
- Detachments follow a real land route to the border. They used to head for a point on a straight line, often in open water, and give up at once.
- Attacking troops fight whoever is in the way, and go after the rovers once Command is nearly down. A Command shot down again within 45 seconds counts once; one match had counted 2,651.
- Scouts tour the other landing zones until every rival has been met. Colonies train Sentinels against enemy tanks and can assault a hive that raids them.

### Unit balance
- In equal-cost fights the Vanguard beat everything and the Skirmisher lost to everything. Weapons now have match-ups (`versus`): Skirmishers beat Infantry and Siege Crawlers, Sentinels beat Vanguards, Vanguards beat Infantry, Skirmishers and Siege Crawlers. Siege Crawlers do 60% damage to units and full damage to structures.
- Skirmisher: 140 health, 15 damage. Sentinel: 175 health. Two Sentinels now bring down a Vanguard; a test used to require the opposite.

### Result
- Eight matches on seven seeds: before the opening caution was added, the first war came at 9 to 25 minutes and two colonies were eliminated in four 50-minute matches. With it, three of four 30-minute matches had a first war at 15 to 22 minutes, one stayed peaceful, and nobody was eliminated.

### Known limits
- Cautious neighbours can stay at peace for a whole match and pile up metal. AI colonies do not build Frontier Citadels.
- Matches were simulated at 0.1-second steps on Standard. Relaxed and Hard were not compared, and no human has played against the new rivals.

## 2026-12-24 — Troop transports

- New ship at the Shipyard: the Troop Transport (74 metal, 40 energy, 290 HP, unarmed). Its hold has 12 berths: one each for foot troops and scouts, two for a Rover or Skirmisher, three for a Vanguard or Siege Crawler.
- Controls: select troops and right-click a transport to load them. Right-click land with a loaded transport to put them ashore there, or press U to unload at the nearest beach. Troops walk on to the clicked point, and attack-move if it lies in enemy land. Shift queues these orders as usual.
- `findLanding` picks the nearest beach that the ship can lie at and the troops can walk from. Loading and unloading both use it.
- Units aboard leave `state.units` and ride in `ship.cargo`. They cannot be seen, targeted or selected, still count as crew, army strength and surviving Rovers, and are saved with the ship. If the ship sinks, they are lost.
- Transports are unarmed, so they may cross foreign waters without causing a border incident. Troops they land count as intruders, and a ceasefire keeps them out. Troops caught behind a closed border can still be picked up.
- Rivals: colonies with a Shipyard build a transport, and a second one during a war. When they are strong enough, they send part of the army to land near the rival's Command. If peace comes first, the convoy turns back, and ships collect troops left on foreign shores.
- The model comes from `assets/models/transport.forma`, built with `tools/model-ships.mjs`.

### Known limits
- Only colonies with a Shipyard use transports, which mostly means warlike ones. They do not start wars by sea, escort their transports, or aim for lightly defended beaches.
- AI Gunboats and Frigates still seldom reach their targets. That problem is older than this change.

## 2026-12-25 — Rivals fight at sea

In five AI matches the old fleets fired no shots at ships at all. They were handled like the army: sent after single soldiers hundreds of units away, refused passage through neutral waters, and often built on ponds with no way out. Usually only one colony owned any warships.

- Warships have their own planner (`planNavy`): meet raiders in home waters, escort convoys, and sail as one squadron at one speed against enemy ships, Shipyards and coastal structures. They break off when outgunned and wait for each other when a stronger squadron is outside.
- Shipyards of AI colonies go on the widest sea within reach of home (`harborSite`), and colonies answer a neighbour's warships with their own.
- Landings: rivals want to be about level at sea first (bold leaders accept worse odds), pick a structure away from towers, send escorts ahead of the transports and turn back when the way is lost.
- With no road to a rival, a colony can open a border dispute with warships off its coast.
- Colonies do not sue for peace in the first seven minutes of a war while their own ships are still on the way.
- Rule change for everyone: warships may pass through foreign waters on the way to somewhere else. Stopping there is still a border incident, and a border closed by a ceasefire stays closed.
- The army plans without counting ships, and an enemy ship offshore no longer pins it down.

Measured on eight maps with a forced war at minute 17 and seven minutes of fighting: 0–205 shots at ships per map, battles in seven of eight, 33 troops landed on three maps, 38 lost with their ships. Armies at minute 17 are about 4% smaller than before.

Known limits: escorts do not turn back for a transport that falls behind, damaged ships only repair with the field repair research, and squadrons rarely shell the coast because few structures stand near water.

## 2026-12-25 — Air layer: aircraft, Airfields and flak

Modelled on Supreme Commander and Warcraft II rather than Warcraft III: aircraft are fast and hit hard, but they are fragile, and most ground units simply cannot shoot at them.

### What is new
- **Airfield** (tier 2, B then I) trains four aircraft and repairs damaged ones that wait beside it.
  - **Survey Drone** (60 HP): unarmed scout. It moved here from the Heavy Foundry and now really flies.
  - **Interceptor** (75 HP): fixed forward guns, hits aircraft only.
  - **Gunship** (125 HP): hovers over workers, siege guns and tanks. Barely scratches structures.
  - **Strike Bomber** (95 HP): bombing runs against structures and ships.
- **Flak Turret** (tier 2, B then K) hits aircraft only, at range 14.
- **Who can hit aircraft:** Flak Turret, Interceptor, Sentinel (strong), Infantry (weak), Patrol Gunboat, Command Center. Skirmishers, Vanguards, Siege Crawlers, Frigates, Defense Towers and Bastions cannot. Alien hives spit acid at aircraft that come close.
- Aircraft ignore terrain, water, walls and ground units. Interceptors and bombers have a turning circle and sweep over their target; Gunships and drones hover. They may cross a closed border on the way somewhere else.
- Rivals build Airfields, scramble Interceptors, send strikes at what is left without air defense, call strikes off when flak turns up, bring damaged planes home, and build flak once a neighbour has combat aircraft.
- Four Forma models with spinning rotors, banking, shadows, take-off, falling bombs, flak bursts and crashes.

### Balance (simulated)
| Raid on a Combat Factory | no flak | 1 flak | 2 flak | 3 flak |
|---|---|---|---|---|
| 3 bombers | razed, 0 lost | razed, 1 lost | holds, all lost | holds, all lost |
| 5 bombers | razed, 0 lost | razed, 1 lost | razed, 2 lost | holds, all lost |

Two Gunships beat two Vanguards, Skirmishers or Siege Crawlers without a loss, and lose to two Sentinels at less than half their cost.

### Verified
- 12 new tests in `air.test.mjs`; the full suite passes.
- Eight simulated matches with a forced war at minute 11: 28 air strikes in 7 of them. Six matches against the previous code: army sizes stayed similar.
- In the browser: building, training, selecting, attacking, flak fire and crashes, without console messages.
