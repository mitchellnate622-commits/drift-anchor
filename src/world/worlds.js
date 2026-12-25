import { MEDIEVAL } from "./medieval.js";
import { CAVES } from "./caves.js";
import { RUIN } from "./ruin.js";
import { NEON } from "./neon.js";
import { APOCALYPSE } from "./apocalypse.js";

// Every world a run chains through, by id, in the order a run visits them (new worlds go at the end).
export const WORLDS = { medieval: MEDIEVAL, caves: CAVES, ruin: RUIN, neon: NEON, apocalypse: APOCALYPSE };
export const WORLD_IDS = Object.keys(WORLDS);
