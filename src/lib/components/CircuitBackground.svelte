<script lang="ts">
	import { onMount } from 'svelte';
	import { winter } from '$lib/winter';

	/**
	 * Decorative, interactive "circuit board" background for the hero.
	 * - Traces are routed like a real board: parallel runs on a grid, 45-degree bends, and an
	 *   occupancy grid that keeps them apart, so nothing crosses or overlaps. They go around the
	 *   portrait and fade softly behind the text.
	 * - On load the wiring "powers on" outwards from the portrait, once.
	 * - Faint traces light up around the pointer; small signals travel along the longer traces
	 *   and make the pad they reach blink.
	 * - Around Christmas the pads become small coloured lights (dates in $lib/winter.ts).
	 * - No dependencies. Pauses when off-screen, and is drawn once without motion when the
	 *   visitor prefers reduced motion. It is purely decorative (aria-hidden).
	 */

	let canvas: HTMLCanvasElement | undefined = $state();

	type Point = { x: number; y: number };
	type Trace = { pts: Point[]; cum: number[]; total: number; startPad: boolean; endPad: boolean };
	type Pulse = { trace: number; dist: number; speed: number };
	type Flash = { x: number; y: number; age: number; color: string };

	onMount(() => {
		const element = canvas;
		const ctx = element?.getContext('2d');
		const host = element?.parentElement;
		if (!element || !ctx || !host) return;

		const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

		const TRACE = '11, 206, 175'; // accent-bright, as r, g, b
		// Christmas lights, as r, g, b: warm gold, red, green, ice blue. Empty for the rest of the year.
		const LIGHTS = winter().christmas
			? ['255, 196, 84', '255, 92, 92', '92, 224, 130', '150, 210, 255']
			: [];
		const SPOT = 190; // radius of the light around the pointer, in CSS px
		const DIM = 0.14; // trace opacity at rest
		const BRIGHT = 0.7; // trace opacity under the pointer
		const INTRO = 1400; // power-on duration, ms
		const IDLE_FRAME = 1000 / 30 - 2; // frame interval when nothing but the signals moves, ms

		// Routing
		const G = 14; // grid step, also the distance between parallel traces
		const CELL = 4; // occupancy cell
		const MARK_R = 3; // a placed trace occupies this radius...
		const GAP = 18; // ...and a new one must keep this far from anything placed
		const DIRS: [number, number][] = [
			[1, 0],
			[1, 1],
			[0, 1],
			[-1, 1],
			[-1, 0],
			[-1, -1],
			[0, -1],
			[1, -1]
		];

		let width = 0;
		let height = 0;
		let dpr = 1;
		let traces: Trace[] = [];
		let longTraces: number[] = [];
		let pulses: Pulse[] = [];
		let flashes: Flash[] = [];
		let photo: Point = { x: 0, y: 0 };
		let copy = { left: 0, top: 0, right: 0, bottom: 0 };
		const dim = document.createElement('canvas');
		const bright = document.createElement('canvas');
		const scratch = document.createElement('canvas');
		const reveal = document.createElement('canvas');

		let frame = 0;
		let running = false;
		let last = 0;
		let introStart: number | null = reducedMotion ? null : -1; // -1 not started, null done

		// Pointer state (CSS px, relative to the hero), eased so the glow glides.
		let targetX = 0;
		let targetY = 0;
		let x = 0;
		let y = 0;
		let active = false;
		let energy = 0;

		// Small seeded random generator: the layout is stable between renders.
		function random(seed: number) {
			let a = seed;
			return () => {
				a = (a + 0x6d2b79f5) | 0;
				let t = Math.imul(a ^ (a >>> 15), 1 | a);
				t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
				return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
			};
		}

		function withLengths(pts: Point[], startPad: boolean, endPad: boolean): Trace {
			const cum = [0];
			for (let k = 1; k < pts.length; k++) {
				cum.push(cum[k - 1] + Math.hypot(pts[k].x - pts[k - 1].x, pts[k].y - pts[k - 1].y));
			}
			return { pts, cum, total: cum[cum.length - 1], startPad, endPad };
		}

		// Offset a polyline sideways by d, with mitred corners, so bundles stay parallel through bends.
		function offsetPolyline(pts: Point[], d: number): Point[] {
			if (d === 0) return pts.map((p) => ({ ...p }));
			const normals: Point[] = [];
			for (let k = 1; k < pts.length; k++) {
				const dx = pts[k].x - pts[k - 1].x;
				const dy = pts[k].y - pts[k - 1].y;
				const len = Math.hypot(dx, dy) || 1;
				normals.push({ x: -dy / len, y: dx / len });
			}
			return pts.map((p, k) => {
				let n: Point;
				if (k === 0) n = normals[0];
				else if (k === pts.length - 1) n = normals[normals.length - 1];
				else {
					const a = normals[k - 1];
					const b = normals[k];
					const dot = 1 + a.x * b.x + a.y * b.y;
					n = { x: (a.x + b.x) / dot, y: (a.y + b.y) / dot };
				}
				return { x: p.x + n.x * d, y: p.y + n.y * d };
			});
		}

		// Cut `amount` px off the end of a polyline.
		function trimEnd(pts: Point[], amount: number): Point[] {
			const out = pts.map((p) => ({ ...p }));
			let left = amount;
			while (left > 0 && out.length > 1) {
				const a = out[out.length - 2];
				const b = out[out.length - 1];
				const len = Math.hypot(b.x - a.x, b.y - a.y);
				if (len > left) {
					const t = (len - left) / len;
					out[out.length - 1] = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
					break;
				}
				left -= len;
				out.pop();
			}
			return out;
		}

		function buildTraces(): Trace[] {
			const rand = random(20261118);
			const rint = (n: number) => Math.floor(rand() * n);
			const snap = (v: number) => Math.round(v / G) * G;
			const gw = Math.ceil(width / CELL) + 1;
			const gh = Math.ceil(height / CELL) + 1;
			const occ = new Uint8Array(gw * gh);
			const result: Trace[] = [];

			// Write (or test) a disc in the occupancy grid.
			function disc(px: number, py: number, r: number, write: boolean) {
				const x0 = Math.max(0, Math.floor((px - r) / CELL));
				const x1 = Math.min(gw - 1, Math.floor((px + r) / CELL));
				const y0 = Math.max(0, Math.floor((py - r) / CELL));
				const y1 = Math.min(gh - 1, Math.floor((py + r) / CELL));
				for (let cy = y0; cy <= y1; cy++) {
					for (let cx = x0; cx <= x1; cx++) {
						const dx = cx * CELL + CELL / 2 - px;
						const dy = cy * CELL + CELL / 2 - py;
						if (dx * dx + dy * dy > r * r) continue;
						if (write) occ[cy * gw + cx] = 1;
						else if (occ[cy * gw + cx]) return true;
					}
				}
				return false;
			}
			function lineFree(a: Point, b: Point, skip: number) {
				const len = Math.hypot(b.x - a.x, b.y - a.y);
				for (let s = skip; s <= len; s += 3) {
					if (disc(a.x + ((b.x - a.x) * s) / len, a.y + ((b.y - a.y) * s) / len, GAP, false)) {
						return false;
					}
				}
				return true;
			}
			function markPolyline(pts: Point[]) {
				for (let k = 1; k < pts.length; k++) {
					const a = pts[k - 1];
					const b = pts[k];
					const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
					for (let s = 0; s <= len; s += 2) {
						disc(a.x + ((b.x - a.x) * s) / len, a.y + ((b.y - a.y) * s) / len, MARK_R, true);
					}
				}
			}

			// The portrait is an obstacle: traces route around it.
			const hostRect = host!.getBoundingClientRect();
			const img = host!.querySelector('.hero__photo img');
			if (img) {
				const r = img.getBoundingClientRect();
				disc(
					r.left - hostRect.left + r.width / 2,
					r.top - hostRect.top + r.height / 2,
					r.width / 2 + 18,
					true
				);
			}

			// A bus of k parallel traces, offset to the left of its heading.
			function segFree(a: Point, dir: number, len: number, k: number) {
				const [dx, dy] = DIRS[dir];
				const m = Math.hypot(dx, dy);
				const nx = -dy / m;
				const ny = dx / m;
				for (let j = 0; j < k; j++) {
					const s = { x: a.x + nx * j * G, y: a.y + ny * j * G };
					if (!lineFree(s, { x: s.x + dx * len, y: s.y + dy * len }, 6)) return false;
				}
				return true;
			}
			const outside = (p: Point) => p.x < -24 || p.y < -24 || p.x > width + 24 || p.y > height + 24;
			const rel = (d: number, d0: number) => ((d - d0 + 12) % 8) - 4; // signed 45-degree steps

			function route(start: Point, dir0: number, k: number, maxLen: number) {
				const pts: Point[] = [{ ...start }];
				let dir = dir0;
				let total = 0;
				let exited = false;
				const minSeg = Math.max(2, Math.ceil((k * G * 0.45) / G) + 1);
				while (total < maxLen) {
					const diag = dir % 2 === 1;
					let n = diag ? minSeg + rint(3) : minSeg + 3 + rint(14);
					let ok = false;
					while (n >= minSeg) {
						if (segFree(pts[pts.length - 1], dir, n * G, k)) {
							ok = true;
							break;
						}
						n = n > minSeg + 2 ? Math.floor(n * 0.6) : n - 1;
					}
					if (!ok) break;
					const lastPt = pts[pts.length - 1];
					const [dx, dy] = DIRS[dir];
					const p = { x: lastPt.x + dx * n * G, y: lastPt.y + dy * n * G };
					pts.push(p);
					total += n * G * (diag ? Math.SQRT2 : 1);
					if (outside(p)) {
						exited = true;
						break;
					}
					// Turn 45 degrees; never head back the way the bus came from.
					const opts = [(dir + 1) % 8, (dir + 7) % 8].filter((d) => Math.abs(rel(d, dir0)) <= 2);
					if (diag) {
						// Leaving a diagonal: usually straighten back to the main heading (a lane change).
						opts.sort((a, b) => Math.abs(rel(a, dir0)) - Math.abs(rel(b, dir0)));
						dir = rand() < 0.68 || opts.length === 1 ? opts[0] : opts[1];
					} else {
						dir = opts[rint(opts.length)];
					}
				}
				// Do not end on a short diagonal.
				if (!exited && pts.length > 2) {
					const a = pts[pts.length - 2];
					const b = pts[pts.length - 1];
					if (a.x !== b.x && a.y !== b.y) {
						pts.pop();
						total -= Math.hypot(b.x - a.x, b.y - a.y);
					}
				}
				return { pts, total, exited };
			}

			function commit(bus: { pts: Point[]; exited: boolean }, k: number, startPad: boolean) {
				const order = rand() < 0.5;
				const made: Trace[] = [];
				for (let j = 0; j < k; j++) {
					let p = offsetPolyline(bus.pts, j * G);
					if (!bus.exited) {
						// Staggered ends, like a real fan-out.
						const step = order ? j : k - 1 - j;
						p = trimEnd(p, step * G * (1 + rint(2)));
					}
					const t = withLengths(p, startPad, !bus.exited);
					if (t.pts.length >= 2 && t.total >= 3 * G) made.push(t);
				}
				for (const t of made) {
					markPolyline(t.pts);
					result.push(t);
				}
				return made.length > 0;
			}

			// 1) Buses coming in from the edges of the hero.
			const target = Math.round((width * height) / 42000);
			let made = 0;
			for (let tries = 0; tries < 600 && made < target * 0.8; tries++) {
				const edge = rint(4);
				const k = 1 + rint(3);
				let start: Point;
				let dir: number;
				if (edge === 0) {
					start = { x: -16, y: snap(rand() * height) };
					dir = 0;
				} else if (edge === 1) {
					start = { x: snap(width + 16), y: snap(rand() * height) };
					dir = 4;
				} else if (edge === 2) {
					start = { x: snap(rand() * width), y: -16 };
					dir = 2;
				} else {
					start = { x: snap(rand() * width), y: snap(height + 16) };
					dir = 6;
				}
				const bus = route(start, dir, k, 160 + rand() * 600);
				if (bus.total < 10 * G) continue;
				if (commit(bus, k, false)) made++;
			}

			// 2) Local buses that start and end on pads, filling the gaps.
			for (let tries = 0; tries < 500 && made < target * 2.4; tries++) {
				const start = { x: snap(rand() * width), y: snap(rand() * height) };
				if (disc(start.x, start.y, GAP + 6, false)) continue;
				const k = 1 + rint(3);
				const bus = route(start, rint(4) * 2, k, 80 + rand() * 260);
				if (bus.total < 11 * G) continue;
				if (commit(bus, k, true)) made++;
			}

			return result;
		}

		// Colour of the light on a trace's end pad, or the normal accent outside the Christmas period.
		// Pads behind the text keep the accent too, so the lights never compete with it.
		function lightOf(trace: number) {
			const pts = traces[trace].pts;
			const e = pts[pts.length - 1];
			const behindCopy =
				e.x > copy.left - 8 && e.x < copy.right + 8 && e.y > copy.top - 8 && e.y < copy.bottom + 8;
			return LIGHTS.length && !behindCopy ? LIGHTS[trace % LIGHTS.length] : TRACE;
		}

		function drawLights(c: CanvasRenderingContext2D) {
			traces.forEach((trace, i) => {
				if (!trace.endPad || lightOf(i) === TRACE) return;
				const e = trace.pts[trace.pts.length - 1];
				const glow = c.createRadialGradient(e.x, e.y, 0, e.x, e.y, 13);
				glow.addColorStop(0, `rgba(${lightOf(i)}, 0.5)`);
				glow.addColorStop(0.35, `rgba(${lightOf(i)}, 0.16)`);
				glow.addColorStop(1, `rgba(${lightOf(i)}, 0)`);
				c.fillStyle = glow;
				c.fillRect(e.x - 13, e.y - 13, 26, 26);
				c.fillStyle = `rgb(${lightOf(i)})`;
				c.beginPath();
				c.arc(e.x, e.y, 2.6, 0, Math.PI * 2);
				c.fill();
			});
		}

		// Soft oval "hole" behind the text so the wiring never competes with it.
		function calmBehindCopy(c: CanvasRenderingContext2D, strength: number) {
			const copy = host!.querySelector('.hero__copy');
			if (!copy) return;
			const hr = host!.getBoundingClientRect();
			const r = copy.getBoundingClientRect();
			c.save();
			c.globalCompositeOperation = 'destination-out';
			c.translate(r.left - hr.left + r.width / 2, r.top - hr.top + r.height / 2);
			c.scale(r.width * 0.68, r.height * 0.75);
			const g = c.createRadialGradient(0, 0, 0, 0, 0, 1);
			g.addColorStop(0, `rgba(0,0,0,${strength})`);
			g.addColorStop(0.6, `rgba(0,0,0,${strength * 0.8})`);
			g.addColorStop(1, 'rgba(0,0,0,0)');
			c.fillStyle = g;
			c.fillRect(-1, -1, 2, 2);
			c.restore();
		}

		function drawLayer(target: HTMLCanvasElement, alpha: number, glow: boolean) {
			target.width = Math.round(width * dpr);
			target.height = Math.round(height * dpr);
			const c = target.getContext('2d');
			if (!c) return;
			c.scale(dpr, dpr);
			c.lineJoin = 'miter';
			c.lineCap = 'round';
			c.strokeStyle = `rgba(${TRACE}, ${alpha})`;
			c.fillStyle = `rgba(${TRACE}, ${alpha})`;
			c.lineWidth = glow ? 2 : 1.5;
			if (glow) {
				c.shadowColor = `rgba(${TRACE}, 0.9)`;
				c.shadowBlur = 6 * dpr; // shadowBlur ignores the transform
			}

			for (const trace of traces) {
				c.beginPath();
				trace.pts.forEach((p, i) => (i === 0 ? c.moveTo(p.x, p.y) : c.lineTo(p.x, p.y)));
				c.stroke();
			}
			// Pads: a ring where a trace starts, a dot where it ends.
			for (const trace of traces) {
				if (trace.startPad) {
					const a = trace.pts[0];
					c.beginPath();
					c.arc(a.x, a.y, 4, 0, Math.PI * 2);
					c.stroke();
				}
				if (trace.endPad) {
					const e = trace.pts[trace.pts.length - 1];
					c.beginPath();
					c.arc(e.x, e.y, 2.5, 0, Math.PI * 2);
					c.fill();
				}
			}
			c.shadowBlur = 0;
			if (LIGHTS.length) drawLights(c);
			calmBehindCopy(c, glow ? 0.35 : 0.55);
		}

		function resize() {
			const rect = host!.getBoundingClientRect();
			width = Math.max(1, rect.width);
			height = Math.max(1, rect.height);
			dpr = Math.min(window.devicePixelRatio || 1, 2);
			element!.width = Math.round(width * dpr);
			element!.height = Math.round(height * dpr);

			const img = host!.querySelector('.hero__photo img');
			if (img) {
				const r = img.getBoundingClientRect();
				photo = { x: r.left - rect.left + r.width / 2, y: r.top - rect.top + r.height / 2 };
			}

			const text = host!.querySelector('.hero__copy')?.getBoundingClientRect();
			if (text) {
				copy = {
					left: text.left - rect.left,
					top: text.top - rect.top,
					right: text.right - rect.left,
					bottom: text.bottom - rect.top
				};
			}

			traces = buildTraces();
			drawLayer(dim, DIM, false);
			drawLayer(bright, BRIGHT, true);

			const size = Math.round(SPOT * 2 * dpr);
			scratch.width = size;
			scratch.height = size;

			// Signals only on the longer traces, starting at staggered times.
			const rand = random(7);
			longTraces = traces.map((t, i) => (t.total > 140 ? i : -1)).filter((i) => i >= 0);
			pulses = longTraces
				.filter((_, i) => i % 3 === 0)
				.map((i) => ({ trace: i, dist: -rand() * 600, speed: 80 + rand() * 60 }));
			flashes = [];

			draw(0);
		}

		function pointAt(trace: Trace, dist: number): Point {
			let i = 1;
			while (i < trace.cum.length - 1 && trace.cum[i] < dist) i++;
			const span = trace.cum[i] - trace.cum[i - 1] || 1;
			const t = (dist - trace.cum[i - 1]) / span;
			const a = trace.pts[i - 1];
			const b = trace.pts[i];
			return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
		}

		// Power-on: a soft wave lights the wiring outwards from the portrait, then settles.
		function drawIntro(progress: number) {
			const eased = 1 - Math.pow(1 - progress, 3);
			const far = Math.hypot(
				Math.max(photo.x, width - photo.x),
				Math.max(photo.y, height - photo.y)
			);
			const r = eased * (far + 160) * dpr;
			const cx = photo.x * dpr;
			const cy = photo.y * dpr;
			if (reveal.width !== element!.width || reveal.height !== element!.height) {
				reveal.width = element!.width;
				reveal.height = element!.height;
			}
			const s = reveal.getContext('2d')!;
			s.globalCompositeOperation = 'source-over';
			s.clearRect(0, 0, reveal.width, reveal.height);
			s.drawImage(bright, 0, 0);
			s.globalCompositeOperation = 'destination-in';
			const g = s.createRadialGradient(cx, cy, Math.max(0, r - 160 * dpr), cx, cy, r);
			g.addColorStop(0, 'rgba(0,0,0,0)');
			g.addColorStop(0.7, 'rgba(0,0,0,0.9)');
			g.addColorStop(1, 'rgba(0,0,0,0)');
			s.fillStyle = g;
			s.fillRect(0, 0, reveal.width, reveal.height);
			// Wiring the wave has passed stays at its normal, faint level.
			s.globalCompositeOperation = 'destination-over';
			s.save();
			s.beginPath();
			s.arc(cx, cy, Math.max(0, r - 80 * dpr), 0, Math.PI * 2);
			s.clip();
			s.drawImage(dim, 0, 0);
			s.restore();
			ctx!.drawImage(reveal, 0, 0);
		}

		function draw(dt: number) {
			ctx!.setTransform(1, 0, 0, 1, 0, 0);
			ctx!.clearRect(0, 0, element!.width, element!.height);

			// Power-on not started yet (the hero has not been on screen while running): draw nothing,
			// so the full wiring does not flash for a frame before the intro wave hides it again.
			if (introStart !== null && introStart < 0 && !running) return;

			let intro = 1;
			if (introStart !== null && running) {
				if (introStart < 0) introStart = performance.now();
				intro = Math.min(1, (performance.now() - introStart) / INTRO);
				if (intro >= 1) introStart = null;
			}
			if (intro < 1) drawIntro(intro);
			else ctx!.drawImage(dim, 0, 0);
			if (reducedMotion) return;

			// Ease the glow towards the pointer.
			x += (targetX - x) * Math.min(1, dt * 12);
			y += (targetY - y) * Math.min(1, dt * 12);
			energy += ((active ? 1 : 0) - energy) * Math.min(1, dt * 5);

			if (energy > 0.01) {
				const r = SPOT * dpr;
				const cx = x * dpr;
				const cy = y * dpr;
				const x0 = Math.max(0, Math.floor(cx - r));
				const y0 = Math.max(0, Math.floor(cy - r));
				const sw = Math.min(element!.width, Math.ceil(cx + r)) - x0;
				const sh = Math.min(element!.height, Math.ceil(cy + r)) - y0;

				if (sw > 0 && sh > 0) {
					const s = scratch.getContext('2d')!;
					s.globalCompositeOperation = 'source-over';
					s.clearRect(0, 0, scratch.width, scratch.height);
					s.drawImage(bright, x0, y0, sw, sh, 0, 0, sw, sh);
					s.globalCompositeOperation = 'destination-in';
					const g = s.createRadialGradient(cx - x0, cy - y0, 0, cx - x0, cy - y0, r);
					g.addColorStop(0, 'rgba(0,0,0,1)');
					g.addColorStop(1, 'rgba(0,0,0,0)');
					s.fillStyle = g;
					s.fillRect(0, 0, sw, sh);
					ctx!.globalAlpha = energy;
					ctx!.drawImage(scratch, 0, 0, sw, sh, x0, y0, sw, sh);
					ctx!.globalAlpha = 1;
				}
			}

			ctx!.save();
			ctx!.scale(dpr, dpr);

			// Signals travelling along the traces, with a short fading tail.
			if (intro >= 1) {
				for (const pulse of pulses) {
					const trace = traces[pulse.trace];
					if (!trace) continue;
					pulse.dist += pulse.speed * dt;
					if (pulse.dist < 0) continue;
					if (pulse.dist > trace.total) {
						if (trace.endPad) {
							const e = trace.pts[trace.pts.length - 1];
							flashes.push({ x: e.x, y: e.y, age: 0, color: lightOf(pulse.trace) });
						}
						pulse.trace = longTraces[Math.floor(Math.random() * longTraces.length)];
						pulse.dist = -Math.random() * 400; // a short rest before the next signal
						continue;
					}
					ctx!.lineCap = 'round';
					ctx!.lineWidth = 2;
					for (let i = 0; i < 8; i++) {
						const d0 = pulse.dist - i * 5;
						if (d0 <= 0) break;
						const a = pointAt(trace, d0);
						const b = pointAt(trace, Math.max(0, d0 - 5));
						ctx!.strokeStyle = `rgba(${TRACE}, ${0.55 * (1 - i / 8)})`;
						ctx!.beginPath();
						ctx!.moveTo(a.x, a.y);
						ctx!.lineTo(b.x, b.y);
						ctx!.stroke();
					}
					const p = pointAt(trace, pulse.dist);
					ctx!.fillStyle = `rgba(${TRACE}, 0.22)`;
					ctx!.beginPath();
					ctx!.arc(p.x, p.y, 7, 0, Math.PI * 2);
					ctx!.fill();
					ctx!.fillStyle = 'rgba(200, 255, 247, 0.95)';
					ctx!.beginPath();
					ctx!.arc(p.x, p.y, 2, 0, Math.PI * 2);
					ctx!.fill();
				}
			}

			// A signal reaching a pad makes it blink once.
			for (const f of flashes) {
				f.age += dt;
				const k = f.age / 0.7;
				if (k >= 1) continue;
				ctx!.strokeStyle = `rgba(${f.color}, ${0.6 * (1 - k)})`;
				ctx!.lineWidth = 1.5;
				ctx!.beginPath();
				ctx!.arc(f.x, f.y, 3 + k * 9, 0, Math.PI * 2);
				ctx!.stroke();
				ctx!.fillStyle = `rgba(200, 255, 247, ${0.9 * (1 - k)})`;
				ctx!.beginPath();
				ctx!.arc(f.x, f.y, 2.5, 0, Math.PI * 2);
				ctx!.fill();
			}
			flashes = flashes.filter((f) => f.age < 0.7);

			ctx!.restore();
		}

		function loop(now: number) {
			frame = requestAnimationFrame(loop);
			// With no pointer glow and the intro done, only the small signals move: 30 fps is enough.
			const idle = introStart === null && !active && energy < 0.01;
			if (idle && now - last < IDLE_FRAME) return;
			const dt = Math.min(0.05, (now - last) / 1000);
			last = now;
			draw(dt);
		}

		function start() {
			if (running || reducedMotion) return;
			running = true;
			last = performance.now();
			frame = requestAnimationFrame(loop);
		}

		function stop() {
			running = false;
			cancelAnimationFrame(frame);
		}

		function onMove(event: PointerEvent) {
			const rect = host!.getBoundingClientRect();
			targetX = event.clientX - rect.left;
			targetY = event.clientY - rect.top;
			if (!active) {
				x = targetX;
				y = targetY;
			}
			active = true;
		}

		function onLeave() {
			active = false;
		}

		const resizeObserver = new ResizeObserver(resize);
		resizeObserver.observe(host);
		// The text block can shift once the web font loads; re-measure then.
		document.fonts?.ready.then(() => {
			if (width > 0) resize();
		});

		const visibility = new IntersectionObserver((entries) => {
			if (entries[0]?.isIntersecting) start();
			else stop();
		});
		visibility.observe(host);

		if (!reducedMotion) {
			host.addEventListener('pointermove', onMove);
			host.addEventListener('pointerleave', onLeave);
		}

		return () => {
			stop();
			resizeObserver.disconnect();
			visibility.disconnect();
			host.removeEventListener('pointermove', onMove);
			host.removeEventListener('pointerleave', onLeave);
		};
	});
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
	canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
</style>
