/** The first ordered front image from the first visible colour with a front image. */
export function showroomItem(product) {
  for (const colour of product.colours || []) {
    if (colour.isActive === false) continue;
    const front = [...(colour.images || [])]
      .filter((image) => image.type === 'front' && image.url)
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))[0];
    if (front) return { _id: product._id, name: product.name, slug: product.slug, image: front.url, imageAlt: front.alt || product.name, price: product.effectivePrice ?? 0, colourHex: colour.hex || null };
  }
  return null;
}
