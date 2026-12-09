export const CHARACTERS = [
  {
    id: 'neo',
    name: 'NEO RUNNER',
    desc: 'Coureur cyber urbain équilibré.',
    price: 0,
    primary: 0x00f0ff,
    accent: 0x0066ff,
    cssColor: 'linear-gradient(90deg, #00f0ff, #0066ff)'
  },
  {
    id: 'valkyrie',
    name: 'CYBER VALKYRIE',
    desc: 'Armure néon magenta haute visibilité.',
    price: 250,
    primary: 0xff2a6d,
    accent: 0xff9e00,
    cssColor: 'linear-gradient(90deg, #ff2a6d, #ff9e00)'
  },
  {
    id: 'solaris',
    name: 'SOLARIS PRIME',
    desc: 'Exosquelette doré anti-interférences.',
    price: 500,
    primary: 0xffbe0b,
    accent: 0xffffff,
    cssColor: 'linear-gradient(90deg, #ffbe0b, #ffffff)'
  },
  {
    id: 'phantom',
    name: 'PHANTOM X-9',
    desc: 'Furtivité émeraude d’élite.',
    price: 900,
    primary: 0x10b981,
    accent: 0x064e3b,
    cssColor: 'linear-gradient(90deg, #10b981, #064e3b)'
  }
];

export const UPGRADES = [
  {
    id: 'shield',
    name: 'Bouclier Anti-Pièce / Choc',
    desc: 'Absorbe 1 collision ou 1 pièce touchée au départ.',
    maxLevel: 3,
    basePrice: 200
  },
  {
    id: 'multiplier',
    name: 'Multiplicateur de Score',
    desc: '+25% de score gagné par niveau.',
    maxLevel: 4,
    basePrice: 180
  },
  {
    id: 'coinSlow',
    name: 'Répulseur de Pièces',
    desc: 'Réduit le nombre de pièces pièges sur la piste.',
    maxLevel: 3,
    basePrice: 220
  }
];