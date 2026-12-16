// Archetype plans: the gameplay of a meta deck written down card by card (from guides, top players, the logs of the
// group), on top of the general bot. A deck with a plan plays its own way where the plan says something; everywhere
// else, and for every deck without a plan, the general bot decides. One archetype at a time, checked by playing against it.
import { ZOROARK } from './zoroark.js';
import { DRAGAPULT } from './dragapult.js';

export const PLANS = [ZOROARK, DRAGAPULT];
// the plan of a deck from the names of its cards (a Set)
export const planFor = names => PLANS.find(pl => pl.match(names)) || null;
