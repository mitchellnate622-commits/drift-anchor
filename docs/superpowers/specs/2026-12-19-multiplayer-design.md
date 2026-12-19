# Drift Anchor: online co-op (design)

## Intent and the why

The player wants **co-op with friends using a simple code**. One player creates a game and gets a code; friends type the code in to join, "like most multiplayers". **The more players, the harder.** They chose the **zero-setup** connection: phones connect directly, introduced by a free public service, with no server for them to run. A dedicated relay can come later if cellular play proves unreliable.

## Goals

- **Lobby.**
  - A **Multiplayer** button in the hub opens **Create** or **Join**.
  - Create shows a 4-character code (letters and digits without look-alikes, for example `K7QX`) and the list of players who have joined.
  - Join takes a code.
  - Up to **4 players**.
  - Everyone stands on the hub island, and only the host can **Enter the rift**.
- **One shared run.**
  - All players are in the same room.
  - When anyone walks through an open door, the whole team moves to the next room, arriving at the opposite door.
- **Harder for each player.** Each extra player adds **+1 enemy per combat room** (the caps rise by the same amount) and **+50% enemy and boss health**. Two players means 1.5×, four means 2.5×.
- **Downed and revive.**
  - In co-op, a player at 0 health is **downed**: lying on the ground, unable to act, with a ring around them.
  - A living teammate who stands within 1.5 m for **2 seconds** revives them at 30% health.
  - When **everyone** is down, the run ends as a loss.
  - Solo play is unchanged.
- **Each player's own economy.**
  - **Motes:** a kill's drop goes to the killer, and the room-clear bonus and the Mote cache go to everyone.
  - Each player has their own **shop**. A purchase is a request to the host, which checks the price and applies it.
  - Each player has their own **Rift Boons**, picked in their own hub before joining.
  - **Rift Tokens** go to everyone at the end, from the shared result.
- **Leaving.**
  - If a guest disconnects, their hero leaves the run.
  - If the host disconnects, every guest sees "The host left" and returns to the hub, banking tokens as a loss.
  - No one can join in the middle of a run.

## Non-goals

- PvP, matchmaking with strangers, voice or text chat, joining mid-run, saving a co-op run partway.

## Anti-goals

- **Unfair deaths from lag.** A guest's own hero must respond to their stick at once (predicted locally), and damage to a guest is decided by the host only.
- **The host's phone grinding.** Budgets hold with 4 players on an iPhone XR (≤150 draw calls, no per-frame allocation).
- **Solo play getting worse.** With no lobby, everything behaves exactly as it does today.

## Constraints

- The game is a static site on GitHub Pages. Connection uses **PeerJS** from the jsDelivr CDN, its free public signaling server (`0.peerjs.com`), and public STUN.
  - There is no TURN server, so some mobile networks (strict NAT) can't connect. The lobby must say so plainly: "Couldn't connect. Try Wi-Fi."
- The host's code is a PeerJS id `drift-anchor-` followed by the code. If the id is taken, the host gets a new code.
- **The host is the authority.** The host runs the existing simulation (rooms, enemies, projectiles, damage, Motes). Guests send inputs and render what the host sends.

## Approaches considered

1. **Host-authoritative, with guests predicting their own movement (chosen).**
   - The host simulates everything.
   - Each guest sends its input about 20 times a second (stick, held and pressed buttons, camera yaw, shop requests). It moves its own hero locally at once and corrects toward the host's position.
   - The host sends snapshots about 15 times a second (heroes, enemies with pose, projectiles, room, doors) plus events (hits, kills, effects, sounds). Guests interpolate remote things about 100 ms behind.
   - This reuses all of today's game code on the host and keeps cheating and desync out of the guests' hands.
2. **Lockstep (every phone runs the same simulation from shared inputs).** Bandwidth is low, but one slow phone stalls everyone, and any floating-point or ordering difference desyncs the run. Fragile on phones. Rejected.
3. **Each phone owns its own hero and the enemies it fights.** Simple at first, but enemy state conflicts between players and damage disagreements would make co-op feel broken. Rejected.

## The how (decided)

- **Transport layer.** One small interface, `createLink()`, with `host(code)`, `join(code)`, `send(peer, msg)`, `broadcast(msg)` and `on(event)`.
  - The game uses a PeerJS implementation.
  - Tests use a **BroadcastChannel** implementation (two pages on the same origin talk directly), so e2e can run two players in one browser without the internet.
- **Multi-hero game code.** The game stops assuming one hero:
  - Enemies target the nearest living hero, and projectiles and slams hit any hero.
  - Doors trigger for any hero.
  - Remote heroes draw in the hero scene with a cheaper merged model, so 4 heroes stay inside the draw-call budget.
- **Messages** are small JSON objects with short keys, sent on unreliable/unordered channels where PeerJS allows (inputs, snapshots) and reliable ones for events and requests.

## Left to the builder

- Exact snapshot fields and rates, within the limits above.
- Interpolation and correction details.
- The look of the lobby screen, the downed ring and revive progress, and the remote heroes (a tint per player).

## Open for later

- Moving to a relay server if cellular players often can't connect.
