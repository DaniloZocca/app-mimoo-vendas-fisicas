// Dados de exemplo da tela /design. As cores são cores de filamento (dados do catálogo), não tokens de UI.
export interface SampleProduct {
  id: string;
  name: string;
  priceLabel: string;
  colors: readonly string[];
  colorLabel: string;
  stock: number;
  cartQty: number;
}

export const SAMPLE_PRODUCTS: readonly SampleProduct[] = [
  {
    id: 'estrela',
    name: 'Estrela articulada',
    priceLabel: 'R$ 35,00',
    colors: ['#f59e0b', '#ec4899', '#8b5cf6'],
    colorLabel: 'Silk Tricolor',
    stock: 8,
    cartQty: 2,
  },
  {
    id: 'polvo',
    name: 'Polvo fidget',
    priceLabel: 'R$ 25,00',
    colors: ['#22d3ee'],
    colorLabel: 'PLA Matte Azul',
    stock: 2,
    cartQty: 0,
  },
  {
    id: 'cobrinha',
    name: 'Cobrinha articulada grande com nome comprido',
    priceLabel: 'R$ 45,00',
    colors: ['#16a34a', '#facc15'],
    colorLabel: 'Silk Duo Verde/Amarelo',
    stock: 1,
    cartQty: 1,
  },
  {
    id: 'flor',
    name: 'Flor',
    priceLabel: 'R$ 15,00',
    colors: ['#f472b6'],
    colorLabel: 'PLA Rosa',
    stock: 0,
    cartQty: 0,
  },
];
