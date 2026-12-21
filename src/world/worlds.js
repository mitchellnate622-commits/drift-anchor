import { MEDIEVAL } from "./medieval.js";
import { CAVES } from "./caves.js";
import { RUIN } from "./ruin.js";

// Every world a run can chain through, by id (the run shuffles WORLD_IDS from its seed).
export const WORLDS = { medieval: MEDIEVAL, caves: CAVES, ruin: RUIN };
export const WORLD_IDS = Object.keys(WORLDS);
