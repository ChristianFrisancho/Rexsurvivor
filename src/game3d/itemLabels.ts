import type { CarriedItem } from '../types/gameTypes';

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
    case 'MAGMA_CHILI':
      return 'Chile de Magma';
    case 'SUN_TACO_RELIC':
      return 'Taco Dorado Ancestral';
    case 'CRYO_CRYSTAL':
      return 'Cristal Criogénico';
    case 'CRYO_S3_CUBE':
      return 'Bucket Glacial AWS S3';
    case 'MAGMA_EMBER':
      return 'Brasa de Magma';
    case 'EXTINGUISHER':
      return 'Extintor';
  }
}
