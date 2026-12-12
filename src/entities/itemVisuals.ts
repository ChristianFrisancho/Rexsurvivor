import type { CarriedItem, DinoClass } from '../types/gameTypes';

export function getItemTextureKey(item: CarriedItem | null): string | null {
  if (!item) {
    return null;
  }
  switch (item.type) {
    case 'TORTILLA':
      return 'item_tortilla';
    case 'MEAT':
      if (item.state === 'CHOPPED') return 'item_meat_chopped';
      if (item.state === 'COOKED') return 'item_meat_cooked';
      if (item.state === 'BURNED') return 'item_meat_burned';
      return 'item_meat_raw';
    case 'CHILI':
      return item.state === 'CHOPPED' ? 'item_chili_chopped' : 'item_chili_raw';
    case 'TACO_CLASSIC':
      return 'item_taco_classic';
    case 'TACO_SPICY':
      return 'item_taco_spicy';
    case 'GOLDEN_CHILI':
      return 'item_golden_chili';
    case 'EXTINGUISHER':
      return 'item_extinguisher';
  }
}

export function getItemSpanishLabel(item: CarriedItem | null): string {
  if (!item) {
    return 'Manos vacías';
  }
  switch (item.type) {
    case 'TORTILLA':
      return 'Tortilla';
    case 'MEAT':
      if (item.state === 'CHOPPED') return 'Carne Picada';
      if (item.state === 'COOKED') return 'Carne Cocida';
      if (item.state === 'BURNED') return 'Carne Quemada';
      return 'Carne Cruda';
    case 'CHILI':
      return item.state === 'CHOPPED' ? 'Chile Picado' : 'Chile Crudo';
    case 'TACO_CLASSIC':
      return 'Taco Clásico';
    case 'TACO_SPICY':
      return 'Taco Súper Picante';
    case 'GOLDEN_CHILI':
      return 'Chile Dorado';
    case 'EXTINGUISHER':
      return 'Extintor';
  }
}

export function getDinoIdleTextureKey(dinoClass: DinoClass): string {
  switch (dinoClass) {
    case 'VELOCIRAPTOR':
      return 'dino_velociraptor_0';
    case 'TRICERATOPS':
      return 'dino_triceratops_0';
    case 'PYRORAPTOR':
      return 'dino_pyroraptor_0';
  }
}

export function getDinoWalkAnimKey(dinoClass: DinoClass): string {
  switch (dinoClass) {
    case 'VELOCIRAPTOR':
      return 'walk_velociraptor';
    case 'TRICERATOPS':
      return 'walk_triceratops';
    case 'PYRORAPTOR':
      return 'walk_pyroraptor';
  }
}
