/**
 * Responsive images: the browser downloads the smallest file that still looks sharp on the screen.
 *
 * Each image in static/assets/img/ can have smaller copies named `<name>-<width>.webp`. `full` is
 * the pixel width of the original file, `copies` are the widths that exist next to it.
 * An image that is not listed here still works; it is just served in its original size.
 */
const variants: Record<string, { full: number; copies: number[] }> = {
	profile: { full: 511, copies: [240, 360, 480, 640] },
	about: { full: 640, copies: [320, 480] },
	Introduction_to_Bitcoin: { full: 1393, copies: [448, 672, 900, 1100] },
	Introduction_to_cybersecurity: { full: 1393, copies: [448, 672, 900, 1100] },
	image_reconstruction: { full: 1000, copies: [448, 672] },
	learn_and_play_for_kids: { full: 1000, copies: [448, 672] },
	rfid125khz: { full: 1500, copies: [448, 672, 900, 1100] },
	triviaquizgamedemo: { full: 927, copies: [320, 480, 640] },
	triviaquizgamelive: { full: 1920, copies: [400, 640, 960, 1200] },
	'thumb-RFIDsecurity': { full: 1200, copies: [400, 600, 800, 1000] },
	'thumb-TikTokGame': { full: 1200, copies: [400, 600, 800, 1000] },
	'thumb-bitcoin': { full: 1200, copies: [400, 600, 800, 1000] },
	'thumb-cybersecurity': { full: 1200, copies: [400, 600, 800, 1000] },
	'thumb-image_reconstruction': { full: 1200, copies: [400, 600, 800, 1000] },
	'thumb-learn_and_play_for_kids': { full: 1200, copies: [400, 600, 800, 1000] }
};

// Phones with very dense (3x) screens: ask for about 2.2 pixels per point instead of 3. The eye
// cannot tell the difference at that size, and the download is roughly half.
const densePhone = '(max-width: 46rem) and (min-resolution: 2.5dppx)';

/** How wide each kind of image is shown. Must match the CSS, or the browser picks a wrong size. */
export const sizes = {
	portrait:
		'(min-width: 60rem) min(22rem, 60vh), (min-width: 34rem) and (orientation: landscape) and (max-height: 32rem) min(22rem, 60vh), min(15rem, 62vw, 24vh)',
	about: `${densePhone} 68vw, (min-width: 29rem) 26rem, 92vw`,
	card: `${densePhone} 68vw, (min-width: 67rem) 22rem, (min-width: 46rem) 46vw, 92vw`,
	detail: `${densePhone} 68vw, (min-width: 31rem) 28rem, 92vw`,
	figurePortrait: `${densePhone} 13rem, (min-width: 22rem) 20rem, 92vw`,
	figureWide: `${densePhone} 68vw, (min-width: 39rem) 36rem, 92vw`
} as const;

/** `srcset` for an image path such as "/assets/img/about.webp"; undefined if it has no copies. */
export function srcset(src: string): string | undefined {
	const base = src.replace(/\.webp$/, '');
	const image = variants[base.slice(base.lastIndexOf('/') + 1)];
	if (!image) return undefined;
	return [
		...image.copies.map((width) => ({ url: `${base}-${width}.webp`, width })),
		{ url: src, width: image.full }
	]
		.sort((a, b) => a.width - b.width)
		.map(({ url, width }) => `${url} ${width}w`)
		.join(', ');
}
