@AGENTS.md

# Working on this game
- Finished work goes straight to `main`, no pull request: build on a branch, run the checks, merge fast-forward only, push, then look at the live page (https://mitchellnate622-commits.github.io/drift-anchor/).
- When a request is clear, build it without a round of questions; list the design calls you made at the end. No subagents unless asked for.
- Claude builds, Codex reviews the diff before it ships, and Claude checks each finding against the code before acting on it. Codex can also hear sound files and judge short clips of new moves (it sees sampled frames).
- Our own art, names and creatures, even when a game or show is the inspiration.
- Settled: the bosses are strong enough as they are; health is hearts (`src/core/hearts.js`).

# The Unity port (started)
The Unity version is the one to be released, once it is finished; PC first, then full mobile support and speed. The browser game stays live and is the reference for how everything should behave. The Unity project has a repository of its own (on the laptop: `drift-anchor-unity` in the home folder, beside this one, Unity 6.7 LTS): this one is served as a web page from its root.

`node tools/unity/export.mjs <unity project>` hands it the numbers, the models and recorded answers. Change a number or a model here and export again, never there.

What carries over:
- `src/core/`: the rules, without any Three.js. Port to plain C# first, together with their tests in `tests/`: same numbers, same results.
- `tools/blender/`: every hero, enemy and world piece is modelled by script. Unity reads the same `assets/*.bin`; keep the joint names (`src/core/heroPose.js` JOINTS).
- `SOUNDS.md`: where each sound and track comes from.

What is written anew: rendering (toon shading, ink outlines, the drawn effects), input, UI, co-op and saves.

Order, each step playable before the next:
1. Done: the rules in C#, tests passing.
2. Done: one castle room, the Wanderer, knights: move, dash, jump, attack, win, lose, restart.
3. The look: toon shader, outlines, effects. Compare with the browser game side by side.
4. Done: the whole Keep with its boss, the shop, perks and hearts (all enemies and bosses are in the rules already, tested against recorded fights).
5. The other heroes, then the other worlds, one at a time.
6. Saves and menus, then co-op last.
