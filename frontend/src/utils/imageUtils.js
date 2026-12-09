/**
 * Appends ImageKit edge transformations (width, quality, WebP/AVIF format)
 * to ImageKit CDN URLs so cards, sliders, and galleries load 5-10x faster.
 */
export const optimizeImageUrl = (url, { width, quality = 78 } = {}) => {
    if (!url || typeof url !== 'string') return url;
    if (!url.includes('ik.imagekit.io/')) return url;
    if (url.includes('tr=') || url.includes('/tr:')) return url;

    const transforms = [];
    if (width) transforms.push(`w-${width}`);
    if (quality) transforms.push(`q-${quality}`);
    transforms.push('f-auto');

    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}tr=${transforms.join(',')}`;
};
