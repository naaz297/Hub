import type { Product } from './types';

export const photos = (p: Pick<Product, 'images' | 'seller' | 'name'>): string[] => {
  if (p.images && p.images.length > 0) return p.images;
  if (p.seller === 'Demo data') {
    const slug = p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    return [`/products/${slug}.jpg`];
  }
  return [];
};

export const categoryPhoto = (category: string): string => {
  const slug = category.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  return `/categories/${slug}.jpg`;
};
