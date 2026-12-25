/**
 * Draws the snow that has settled on things, as small SVG images.
 * Every shape is generated for the exact size of the thing it sits on, so it stays sharp and no
 * two look the same. The browser rasterises each one once, so it costs nothing while scrolling.
 */

export type Shape = { url: string; x: number; y: number; width: number; height: number };
type Point = [x: number, y: number];

const PAD = 6; // room around the snow for its soft shadow

export function random(seed: number) {
	let a = seed | 0;
	return () => {
		a = (a + 0x6d2b79f5) | 0;
		let t = Math.imul(a ^ (a >>> 15), 1 | a);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

/** Smooth 1D noise, 0 to 1, with bumps about `size` px wide. */
function noise(rand: () => number, size: number) {
	const values = Array.from({ length: 64 }, rand);
	return (x: number) => {
		const p = Math.abs(x / size);
		const i = Math.floor(p);
		const t = p - i;
		const s = t * t * (3 - 2 * t);
		return values[i % 64] * (1 - s) + values[(i + 1) % 64] * s;
	};
}

/** Rounded profile across a ledge: 0 at both ends, 1 in the middle, over `edge` px. */
function shoulder(distance: number, edge: number) {
	const t = Math.min(1, Math.max(0, distance / edge));
	return Math.sqrt(1 - (1 - t) * (1 - t));
}

const f = (n: number) => n.toFixed(1);

/** A closed, smooth path along the top edge and back along the bottom edge. */
function closedPath(top: Point[], bottom: Point[]) {
	const pts = [...top, ...bottom.slice().reverse()];
	let d = '';
	for (let i = 0; i < pts.length; i++) {
		const a = pts[i];
		const b = pts[(i + 1) % pts.length];
		const mid = `${f((a[0] + b[0]) / 2)} ${f((a[1] + b[1]) / 2)}`;
		d += i === 0 ? `M${mid}` : `Q${f(a[0])} ${f(a[1])} ${mid}`;
	}
	return d + 'Z';
}

function openPath(pts: Point[]) {
	return 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L');
}

function toShape(
	paths: string[],
	under: string,
	rim: string,
	x: number,
	y: number,
	w: number,
	h: number,
	fine = false,
	shade = 4
): Shape {
	const d = paths.join('');
	const blur = fine ? 0.8 : 1.6;
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="${f(w)}" height="${f(h)}" viewBox="${f(x)} ${f(y)} ${f(w)} ${f(h)}">` +
		`<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="${f(y + PAD)}" y2="${f(y + h - PAD)}">` +
		`<stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#f7fbff"/><stop offset="1" stop-color="#cfe0ee"/></linearGradient>` +
		`<filter id="b" x="-5%" y="-50%" width="110%" height="200%"><feGaussianBlur stdDeviation="${blur}"/></filter>` +
		`<clipPath id="c"><path d="${d}"/></clipPath></defs>` +
		// Soft shadow on the thing below, the snow itself, then a cool shade along its underside.
		`<path d="${d}" transform="translate(0 ${fine ? 1 : 2})" fill="#17324a" opacity=".34" filter="url(#b)"/>` +
		`<path d="${d}" fill="url(#g)"/>` +
		`<g clip-path="url(#c)" fill="none"><path d="${under}" stroke="#86abc8" stroke-width="${f(shade)}" opacity=".7" filter="url(#b)"/>` +
		// A thin rim, so white snow still has an edge against a pale page.
		(rim && `<path d="${rim}" stroke="#a9c5da" stroke-width="1.6" opacity=".8"/>`) +
		`</g></svg>`;
	return { url: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`, x, y, width: w, height: h };
}

/**
 * Snow on the top edge of a box. Follows rounded corners (a circle is a box with a radius of half
 * its width) and thins out where the edge gets too steep to hold any. `full` is for things as wide as
 * the page: the snow then runs from edge to edge, without rounded ends. `lip` is the least it hangs
 * over the edge.
 */
export function capShape(
	width: number,
	radius: number,
	depth: number,
	seed: number,
	full = false,
	lip = 1
): Shape {
	const rand = random(seed);
	const big = noise(rand, 34 + depth * 2);
	const small = noise(rand, 13);
	const drip = noise(rand, 17);
	const r = Math.min(radius, width / 2);
	const inset = r * 0.2; // the arc is steeper than about 53 degrees before this
	const start = inset;
	const end = width - inset;
	const edge = Math.min(depth * 1.8 + r * 0.35, (end - start) / 2);

	const surface = (x: number) => {
		const c = Math.min(x, width - x);
		return c >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - c) * (r - c)));
	};

	const top: Point[] = [];
	const bottom: Point[] = [];
	const steps = Math.max(8, Math.round((end - start) / 4));
	let minY = 0;
	let maxY = 0;
	for (let i = 0; i <= steps; i++) {
		const x = start + ((end - start) * i) / steps;
		const s = full ? 1 : shoulder(Math.min(x - start, end - x), edge);
		const y = surface(x);
		const up = depth * s * (0.4 + 0.65 * big(x) + 0.1 * small(x));
		const over = s * (lip + depth * 0.42 * drip(x) ** 2);
		top.push([x, y - up]);
		bottom.push([x, y + over]);
		minY = Math.min(minY, y - up);
		maxY = Math.max(maxY, y + over);
	}
	return toShape(
		[closedPath(top, bottom)],
		openPath(bottom),
		openPath(top),
		full ? 0 : -PAD,
		minY - PAD,
		full ? width : width + PAD * 2,
		maxY - minY + PAD * 2,
		false,
		Math.min(5, depth * 0.36)
	);
}

/** Rolling drift that fills the bottom of a section; `color` is what the section below looks like. */
export function driftShape(width: number, height: number, color: string, seed: number): Shape {
	const rand = random(seed);
	const layer = (size: number, low: number, high: number) => {
		const wide = noise(rand, size);
		const fine = noise(rand, size / 4);
		const top: Point[] = [];
		const steps = Math.ceil(width / 12);
		for (let i = -1; i <= steps + 1; i++) {
			const x = (width * i) / steps;
			const k = 0.85 * wide(x + size) + 0.15 * fine(x + size);
			top.push([x, height * (1 - low - (high - low) * k)]);
		}
		return closedPath(top, [
			[-40, height + 20],
			[width + 40, height + 20]
		]);
	};
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="${f(width)}" height="${f(height)}">` +
		`<defs><linearGradient id="a" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#9fbdd3"/><stop offset="1" stop-color="#c9dcea"/></linearGradient>` +
		`<linearGradient id="b" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".85" stop-color="${color}"/></linearGradient></defs>` +
		`<path d="${layer(300, 0.3, 1)}" fill="url(#a)"/><path d="${layer(420, 0.08, 0.72)}" fill="url(#b)"/></svg>`;
	return {
		url: `url("data:image/svg+xml,${encodeURIComponent(svg)}")`,
		x: 0,
		y: 0,
		width,
		height
	};
}

/**
 * Snow on the letters of a heading. The text is drawn once off-screen to find the real top of every
 * letter, so the snow lies on the bars of an E and in the foot of an L, like it would outside.
 */
export function letterShape(heading: HTMLElement, depth: number, seed: number): Shape | null {
	const text = heading.firstChild;
	if (!(text instanceof Text)) return null;
	const box = heading.getBoundingClientRect();
	const style = getComputedStyle(heading);
	const margin = Math.ceil(depth + PAD);
	const w = Math.ceil(box.width) + margin * 2;
	const h = Math.ceil(box.height) + margin * 2;
	const scale = 2;
	const canvas = document.createElement('canvas');
	const cell = Math.ceil(parseFloat(style.fontSize) * 1.6);
	canvas.width = canvas.height = cell * scale;
	const ctx = canvas.getContext('2d', { willReadFrequently: true });
	if (!ctx) return null;

	const rand = random(seed);
	const lumps = noise(rand, 11);
	const paths: string[] = [];
	const under: string[] = [];
	ctx.scale(scale, scale);
	ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
	const metrics = ctx.measureText('H');
	const range = document.createRange();

	for (let i = 0; i < text.length; i++) {
		let char = text.data[i];
		if (!char.trim()) continue;
		if (style.textTransform === 'uppercase') char = char.toUpperCase();
		range.setStart(text, i);
		range.setEnd(text, i + 1);
		const rect = range.getBoundingClientRect();
		if (!rect.width) continue;
		const left = rect.left - box.left + margin;

		// One letter at a time, so neighbours never hide each other's edges.
		ctx.clearRect(0, 0, cell, cell);
		ctx.fillText(char, 2, metrics.fontBoundingBoxAscent);
		const x0 = (left - 2) * scale;
		const y0 = (rect.top - box.top + margin) * scale;
		const cols = Math.min(canvas.width, Math.ceil((rect.width + 4) * scale));
		const rows = Math.min(canvas.height, Math.ceil(rect.height * scale));
		if (cols <= 0 || rows <= 0) continue;
		const data = ctx.getImageData(0, 0, cols, rows).data;
		const tops: number[] = [];
		for (let cx = 0; cx < cols; cx++) {
			let cy = 0;
			while (cy < rows && data[(cy * cols + cx) * 4 + 3] < 128) cy++;
			tops.push(cy < rows ? (cy + y0) / scale : -1);
		}

		// Split into ledges wherever the edge jumps or is too steep to hold snow.
		let from = 0;
		while (from < cols) {
			if (tops[from] < 0) {
				from++;
				continue;
			}
			let to = from;
			while (to + 1 < cols && tops[to + 1] >= 0 && Math.abs(tops[to + 1] - tops[to]) <= 0.85) to++;
			const length = (to - from) / scale;
			if (length >= 3) {
				const most = Math.min(depth, length * 0.42);
				const top: Point[] = [];
				const bottom: Point[] = [];
				const steps = Math.max(5, Math.round(length / 1.5));
				for (let k = 0; k <= steps; k++) {
					const at = Math.round(from + ((to - from) * k) / steps);
					// Hang slightly over the ends of the ledge.
					const x = (at + x0) / scale + (k === 0 ? -0.8 : k === steps ? 0.8 : 0);
					const s = shoulder(Math.min(k, steps - k) / steps, 0.4);
					const y = tops[at];
					top.push([x, y - most * s * (0.65 + 0.5 * lumps(x))]);
					bottom.push([x, y + s * (0.8 + most * 0.35 * lumps(x + 200))]);
				}
				paths.push(closedPath(top, bottom));
				under.push(openPath(bottom));
			}
			from = to + 1;
		}
	}
	if (!paths.length) return null;
	const shape = toShape(paths, under.join(''), '', 0, 0, w, h, true, 1.4);
	return { ...shape, x: -margin, y: -margin };
}
