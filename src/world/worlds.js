import { MEDIEVAL } from "./medieval.js";

// Every world a run can chain through, by id (the run shuffles WORLD_IDS from its seed).
export const WORLDS = { medieval: MEDIEVAL };
export const WORLD_IDS = Object.keys(WORLDS);
