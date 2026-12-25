<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import { capShape, driftShape, letterShape, random, type Shape } from '$lib/snow-shapes';

	/**
	 * Winter theme: falling snow, snow settled on things and an icy page background.
	 * - The layout loads this file only in winter (see $lib/winter.ts), so it costs nothing otherwise.
	 * - The falling snow is one canvas between the page backgrounds and the content, so it never
	 *   covers text. It pauses in background tabs and thins itself out on slow devices.
	 * - Settled snow is a static image in a ::before of the element (or of a wrapper), described by
	 *   CSS variables. No elements are added to the page.
	 * - With prefers-reduced-motion nothing falls; the settled snow stays.
	 */

	let canvas: HTMLCanvasElement | undefined = $state();
	let settle: (() => void) | undefined;

	/**
	 * What gathers snow: the element, the wrapper that carries the ::before, how deep it gets, and how
	 * far outside the element its visible edge is (the ring around the portrait).
	 */
	const LEDGES: {
		target: string;
		host?: string;
		depth: number;
		ring?: number;
		full?: boolean;
	}[] = [
		{ target: '.hero__photo img', host: '.hero__photo', depth: 24, ring: 8 },
		{ target: 'main .btn', depth: 8 },
		{ target: '#about .grid img', host: '.grid', depth: 16 },
		{ target: 'main li > .card', host: 'li', depth: 13 },
		{ target: '#service li.card', depth: 11 },
		{ target: '#contact .field input, #contact .field textarea', host: '.field', depth: 8 },
		{ target: 'main .accordion details', depth: 7 },
		{ target: 'main article.page > img', host: '.page', depth: 14 },
		{ target: '.site-footer', depth: 24, full: true }
	];

	function apply(host: HTMLElement, shape: Shape, dx = 0, dy = 0) {
		host.style.setProperty('--snow', shape.url);
		host.style.setProperty('--snow-x', `${(shape.x + dx).toFixed(1)}px`);
		host.style.setProperty('--snow-y', `${(shape.y + dy).toFixed(1)}px`);
		host.style.setProperty('--snow-w', `${shape.width.toFixed(1)}px`);
		host.style.setProperty('--snow-h', `${shape.height.toFixed(1)}px`);
		host.dataset.snow = '';
	}

	function clear(host: HTMLElement) {
		delete host.dataset.snow;
		for (const name of ['', '-x', '-y', '-w', '-h']) host.style.removeProperty(`--snow${name}`);
	}

	// Settled snow
	onMount(() => {
		const root = document.documentElement;
		root.classList.add('winter');
		const drawn = new Map<HTMLElement, () => void>();
		const hosts = new Set<HTMLElement>();
		const changes: (() => void)[] = [];

		const observer = new ResizeObserver((entries) => {
			// Measure everything first, then change the page, so the layout is computed only once.
			for (const entry of entries) drawn.get(entry.target as HTMLElement)?.();
			for (const change of changes.splice(0)) change();
		});
		function watch(element: HTMLElement, draw: () => void) {
			drawn.set(element, draw);
			observer.observe(element);
		}

		settle = () => {
			observer.disconnect();
			drawn.clear();
			// Elements of the previous page are gone; the footer stays and is simply drawn again.
			hosts.clear();
			let seed = 11;

			for (const { target, host: wrapper, depth, ring = 0, full } of LEDGES) {
				for (const element of document.querySelectorAll<HTMLElement>(target)) {
					const host = wrapper ? element.closest<HTMLElement>(wrapper) : element;
					if (!host) continue;
					const id = (seed += 97);
					hosts.add(host);
					watch(element, () => {
						const width = element.offsetWidth;
						if (!width) return;
						const style = getComputedStyle(element);
						const radius = style.borderTopLeftRadius;
						const r = radius.endsWith('%')
							? (parseFloat(radius) / 100) * width
							: Math.min(parseFloat(radius) || 0, element.offsetHeight / 2);
						// Phones get slightly thinner snow, in proportion.
						const scaled = depth * Math.min(1, 0.72 + width / 1300);
						const shape = capShape(
							width + ring * 2,
							r + ring,
							scaled,
							id,
							full,
							ring ? ring + 3 : 1
						);
						let dx = -host.clientLeft - ring;
						let dy = -host.clientTop - ring;
						if (host !== element) {
							const a = element.getBoundingClientRect();
							const b = host.getBoundingClientRect();
							dx += a.left - b.left;
							dy += a.top - b.top;
						}
						changes.push(() => apply(host, shape, dx, dy));
					});
				}
			}

			const title = document.querySelector<HTMLElement>('.hero h1');
			if (title) {
				hosts.add(title);
				watch(title, () => {
					const depth = Math.min(9, parseFloat(getComputedStyle(title).fontSize) * 0.13);
					const shape = letterShape(title, depth, 5);
					if (shape) changes.push(() => apply(title, shape));
				});
			}

			const hero = document.querySelector<HTMLElement>('section.hero');
			if (hero) {
				hosts.add(hero);
				watch(hero, () => {
					// Never higher than the space left under the buttons.
					const text = hero.querySelector('.hero__copy')?.getBoundingClientRect();
					const room = text ? hero.getBoundingClientRect().bottom - text.bottom - 6 : 84;
					const height = Math.max(12, Math.min(84, hero.offsetHeight * 0.085, room));
					const color = getComputedStyle(document.body).backgroundColor;
					const shape = driftShape(hero.offsetWidth, height, color, 3);
					const top = hero.offsetHeight - height + 1;
					changes.push(() => apply(hero, shape, 0, top));
				});
			}
		};
		// The letters can only be measured once the web font is in.
		document.fonts.ready.then(() => settle?.());

		return () => {
			settle = undefined;
			observer.disconnect();
			hosts.forEach(clear);
			root.classList.remove('winter');
		};
	});

	afterNavigate(() => {
		tick().then(() => settle?.());
	});

	// Falling snow
	onMount(() => {
		const element = canvas;
		const ctx = element?.getContext('2d');
		if (!element || !ctx) return;
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

		type Flake = {
			x: number;
			y: number;
			z: number; // 0 far, 1 near
			size: number;
			speed: number;
			sway: number;
			rate: number;
			phase: number;
			spin: number;
			alpha: number;
			sprite: number;
		};

		const SPRITE = 64;
		const MIN_FRAME = 1000 / 60 - 3; // no need for more than 60 fps on fast screens
		const rand = random((Math.random() * 1e9) | 0);
		let width = 0;
		let height = 0;
		let flakes: Flake[] = [];
		let density = 1;
		let frame = 0;
		let last = 0;
		let time = 0;
		let slow = 0;
		let lastScroll = window.scrollY;

		/** Pre-drawn flakes: soft round ones for the distance, six-armed crystals for the front. */
		function sprites(color: string) {
			return [0, 1, 2, 3].map((kind) => {
				const image = document.createElement('canvas');
				image.width = image.height = SPRITE;
				const c = image.getContext('2d')!;
				const m = SPRITE / 2;
				c.translate(m, m);
				const glow = c.createRadialGradient(0, 0, 0, 0, 0, m);
				const core = kind === 0 ? 0.9 : kind === 1 ? 0.75 : 0.22;
				glow.addColorStop(0, `rgba(${color}, ${core})`);
				glow.addColorStop(kind === 0 ? 0.45 : 0.3, `rgba(${color}, ${core * 0.75})`);
				glow.addColorStop(1, `rgba(${color}, 0)`);
				c.fillStyle = glow;
				c.fillRect(-m, -m, SPRITE, SPRITE);
				if (kind < 2) return image;
				c.strokeStyle = `rgba(${color}, 0.95)`;
				c.lineCap = 'round';
				for (let arm = 0; arm < 6; arm++) {
					c.lineWidth = 3;
					c.beginPath();
					c.moveTo(0, 0);
					c.lineTo(0, -26);
					c.stroke();
					c.lineWidth = 2.2;
					for (const [at, reach] of kind === 2
						? [
								[11, 6],
								[18, 7]
							]
						: [[15, 9]]) {
						c.beginPath();
						c.moveTo(-reach, -at - reach * 0.8);
						c.lineTo(0, -at);
						c.lineTo(reach, -at - reach * 0.8);
						c.stroke();
					}
					c.rotate(Math.PI / 3);
				}
				return image;
			});
		}
		const onDark = sprites('255, 255, 255');
		const onLight = sprites('126, 163, 194');

		function make(): Flake {
			const z = rand() ** 1.8; // mostly far away
			const blurred = rand() < 0.04; // right in front of the lens
			const crystal = !blurred && z > 0.5 && rand() < 0.5;
			return {
				x: rand() * width,
				y: rand() * height,
				z,
				size: blurred ? 22 + rand() * 14 : crystal ? 7 + z * 13 : 3.5 + z * 10,
				speed: 22 + z * 62 + rand() * 12,
				sway: 5 + z * 16,
				rate: 0.35 + rand() * 0.6,
				phase: rand() * Math.PI * 2,
				spin: (rand() - 0.5) * 0.9,
				alpha: blurred ? 0.22 : 0.5 + z * 0.45,
				sprite: crystal ? 2 + Math.floor(rand() * 2) : z < 0.4 && !blurred ? 0 : 1
			};
		}

		function resize() {
			const w = element!.clientWidth;
			const h = element!.clientHeight;
			if (!w || !h || (w === width && h === height)) return;
			for (const flake of flakes) {
				flake.x *= w / (width || w);
				flake.y *= h / (height || h);
			}
			width = w;
			height = h;
			const dpr = Math.min(window.devicePixelRatio || 1, 2);
			element!.width = Math.round(w * dpr);
			element!.height = Math.round(h * dpr);
			ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
			fill();
		}

		function fill() {
			const count = Math.round(Math.min(230, Math.max(55, (width * height) / 6000)) * density);
			while (flakes.length < count) flakes.push(make());
			flakes.length = count;
		}

		// Dark parts of the page, in page coordinates: white flakes there, icy blue ones elsewhere.
		let dark: [number, number][] = [];
		function measure() {
			dark = [...document.querySelectorAll('section.hero, .site-footer')].map((part) => {
				const rect = part.getBoundingClientRect();
				return [rect.top + window.scrollY - 40, rect.bottom + window.scrollY];
			});
		}

		function loop(now: number) {
			frame = requestAnimationFrame(loop);
			const elapsed = now - last;
			if (elapsed < MIN_FRAME) return;
			last = now;
			const dt = Math.min(0.05, elapsed / 1000);
			time += dt;

			// Struggling for a while (under about 40 fps): keep the motion smooth with fewer flakes.
			slow = elapsed < 500 ? slow * 0.97 + (elapsed > 25 ? 0.03 : 0) : slow;
			if (slow > 0.6 && density > 0.35) {
				density *= 0.7;
				slow = 0;
				fill();
			}

			const scroll = window.scrollY;
			const moved = scroll - lastScroll;
			lastScroll = scroll;
			// Slow, uneven wind.
			const wind = Math.sin(time * 0.13) * 14 + Math.sin(time * 0.37 + 1) * 7;

			ctx!.clearRect(0, 0, width, height);
			for (const flake of flakes) {
				flake.y += flake.speed * dt - moved * (0.25 + flake.z * 0.5);
				flake.x +=
					(wind * (0.4 + flake.z) + Math.cos(time * flake.rate + flake.phase) * flake.sway) * dt;
				const edge = flake.size;
				const spanY = height + edge * 2;
				const spanX = width + edge * 2;
				if (flake.y > height + edge || flake.y < -edge) {
					flake.y = ((((flake.y + edge) % spanY) + spanY) % spanY) - edge;
					flake.x = rand() * width;
				}
				if (flake.x > width + edge) flake.x -= spanX;
				else if (flake.x < -edge) flake.x += spanX;

				const pageY = flake.y + scroll;
				const night = dark.some(([from, to]) => pageY > from && pageY < to);
				const image = (night ? onDark : onLight)[flake.sprite];
				ctx!.globalAlpha = night ? flake.alpha : flake.alpha * 0.8;
				const s = flake.size;
				if (flake.sprite < 2) {
					ctx!.drawImage(image, flake.x - s / 2, flake.y - s / 2, s, s);
				} else {
					ctx!.save();
					ctx!.translate(flake.x, flake.y);
					ctx!.rotate(flake.phase + time * flake.spin);
					ctx!.drawImage(image, -s / 2, -s / 2, s, s);
					ctx!.restore();
				}
			}
			ctx!.globalAlpha = 1;
		}

		const sizes = new ResizeObserver(() => {
			resize();
			measure();
		});
		sizes.observe(element);
		sizes.observe(document.body);
		resize();
		measure();
		last = performance.now();
		frame = requestAnimationFrame(loop);

		return () => {
			cancelAnimationFrame(frame);
			sizes.disconnect();
		};
	});
</script>

<canvas class="snowfall no-print" bind:this={canvas} aria-hidden="true"></canvas>

<style>
	.snowfall {
		position: fixed;
		top: 0;
		left: 0;
		z-index: 0;
		width: 100%;
		height: 100vh;
		height: 100lvh;
		pointer-events: none;
		animation: snow-in 1.5s ease both;
	}

	/* Icy page: cards and fields stay white, so they stand out against it. */
	:global(html.winter) {
		--bg-soft: #e8f0f8;
	}
	:global(html.winter body) {
		background: #f3f8fc;
	}
	/* Content sits above the falling snow, section backgrounds below it. */
	:global(html.winter .container) {
		position: relative;
		z-index: 1;
	}

	/* Settled snow */
	:global([data-snow]) {
		position: relative;
	}
	:global([data-snow]::before) {
		content: '';
		position: absolute;
		z-index: 1;
		left: var(--snow-x);
		top: var(--snow-y);
		width: var(--snow-w);
		height: var(--snow-h);
		background: var(--snow) 0 0 / 100% 100% no-repeat;
		pointer-events: none;
		transition: transform 0.25s ease;
	}
	/* Project cards lift on hover; their snow goes with them. */
	:global(li[data-snow]:has(> .card:hover)::before),
	:global(li[data-snow]:has(> .card:focus-within)::before) {
		transform: translateY(-4px);
	}
	/* The drift at the foot of the hero covers the wiring but stays behind the text and buttons. */
	:global(section.hero[data-snow]::before) {
		content: none;
	}
	:global(section.hero[data-snow]::after) {
		content: '';
		position: absolute;
		left: 0;
		top: var(--snow-y);
		width: 100%;
		height: var(--snow-h);
		background: var(--snow) 0 0 / 100% 100% no-repeat;
		pointer-events: none;
	}
	/* Slightly frosted letters, so the white snow on them stands out. */
	:global(html.winter .hero h1) {
		color: #c3dbea;
	}

	@media (prefers-reduced-motion: no-preference) {
		:global([data-snow]::before),
		:global(section.hero[data-snow]::after) {
			animation: snow-settle 1.8s ease-out both;
		}
	}
	@keyframes snow-in {
		from {
			opacity: 0;
		}
	}
	@keyframes -global-snow-settle {
		from {
			opacity: 0;
		}
	}
	@media print {
		:global([data-snow]::before),
		:global(section.hero[data-snow]::after) {
			display: none;
		}
	}
</style>
