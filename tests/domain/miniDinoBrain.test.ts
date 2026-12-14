import { expect, it } from 'vitest';
import { chooseHelperJob } from '../../src/domain/miniDinoBrain';
import { createEmptyAssemblySlots, createEmptyGrillState, instantCookGrill, startGrillCooking } from '../../src/domain/recipeLogic';
import type { StationType } from '../../src/types/gameTypes';

const helper = { wx: 0, wz: 0, carriedItem: null };
function station(id: string, type: StationType, wx = 5) {
  return { id, type, wx, wz: 0, boardItem: null, grill: createEmptyGrillState(), assembly: createEmptyAssemblySlots() };
}

function comal(id: string, elapsed: number) {
  const s = station(id, 'COMAL');
  s.grill = instantCookGrill(startGrillCooking({ type: 'MEAT', state: 'RAW' })!);
  s.grill.burnGraceElapsed = elapsed;
  return s;
}

it('saves the most urgent reachable batch and accounts for boosted cooking', () => {
  const stations = [comal('fresh', 0.5), comal('urgent', 3.65)];
  expect(chooseHelperJob(stations, helper, new Set(), 1)?.target.id).toBe('urgent');
  expect(chooseHelperJob(stations, helper, new Set(), 1.25)?.target.id).toBe('fresh');
});

it('prepositions before cooking finishes and keeps two helpers off the same grill', () => {
  const second = station('next', 'COMAL');
  second.grill = startGrillCooking({ type: 'MEAT', state: 'RAW' })!;
  const stations = [comal('now', 1), second];
  const claims = new Set<string>();
  expect(chooseHelperJob(stations, helper, claims, 1)?.action).toBe('RESCUE');
  expect(chooseHelperJob(stations, helper, claims, 1)?.action).toBe('WATCH');
  expect(chooseHelperJob(stations, helper, claims, 1)).toBeNull();
});

it('completes a prepared table first and redirects if a player fills the slot', () => {
  const ready = station('ready', 'ASSEMBLY', 12);
  ready.assembly.hasTortilla = true;
  ready.assembly.choppedChilies = 1;
  const other = station('empty', 'ASSEMBLY', 2);
  const stations = [other, ready];
  const loaded = { ...helper, carriedItem: { type: 'MEAT', state: 'COOKED' } as const };
  const claims = new Set<string>();
  expect(chooseHelperJob(stations, loaded, claims, 1)?.target).toBe(ready);
  expect(chooseHelperJob(stations, loaded, claims, 1)?.target).toBe(other);
  ready.assembly.hasCookedMeat = true;
  expect(chooseHelperJob(stations, loaded, new Set(), 1)?.target).toBe(other);
  other.assembly.hasCookedMeat = true;
  expect(chooseHelperJob(stations, loaded, new Set(), 1)).toBeNull();
});

it('brings only as many tortillas as there are open slots', () => {
  const stations = [station('crate', 'CRATE_TORTILLA'), station('table', 'ASSEMBLY')];
  const claims = new Set<string>();
  expect(chooseHelperJob(stations, helper, claims, 1)?.action).toBe('TORTILLA');
  expect(chooseHelperJob(stations, helper, claims, 1)).toBeNull();
  stations[1].assembly.hasTortilla = true;
  expect(chooseHelperJob(stations, helper, new Set(), 1)).toBeNull();
});
