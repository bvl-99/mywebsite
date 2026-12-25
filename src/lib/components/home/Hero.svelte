<script lang="ts">
	import TypedText from '$lib/components/TypedText.svelte';
	import CircuitBackground from '$lib/components/CircuitBackground.svelte';
	import { sizes, srcset } from '$lib/images';
	import { site } from '$lib/site';
</script>

<section class="hero on-dark" id="home" aria-labelledby="hero-title">
	<CircuitBackground />
	<div class="container hero__grid">
		<div class="hero__photo">
			<img
				src="/assets/img/profile.webp"
				srcset={srcset('/assets/img/profile.webp')}
				sizes={sizes.portrait}
				width="511"
				height="512"
				alt="Portrait of {site.name}"
				fetchpriority="high"
				draggable="false"
			/>
		</div>

		<div class="hero__copy">
			<p class="hero__kicker">Hi, I'm</p>
			<h1 id="hero-title">{site.name}</h1>
			<p class="hero__role">
				<TypedText words={['Software Developer', 'Cybersecurity Specialist']} />
			</p>
			<p class="hero__lead">
				I build web applications that are fast and user-friendly, and secure under the hood — with a
				background in computer science and cybersecurity.
			</p>
			<div class="hero__actions">
				<a class="btn btn--accent" href="#contact" data-umami-event="hero-get-in-touch"
					>Get in touch</a
				>
				<a class="btn btn--ghost" href="#portfolio" data-umami-event="hero-view-work"
					>View my work</a
				>
			</div>
		</div>
	</div>
</section>

<style>
	.hero {
		position: relative;
		overflow: hidden;
		display: flex;
		align-items: center;
		min-height: 100vh;
		min-height: 100svh;
		/* Everything in the hero scales with the screen height too, so it fits on one screen. */
		padding-block: clamp(1rem, 3.5svh, var(--space-8));
		color: #fff;
		background:
			radial-gradient(48rem 28rem at 88% -8%, rgb(11 206 175 / 14%), transparent 65%), var(--ink);
	}
	.hero__grid {
		position: relative;
		z-index: 1;
		display: grid;
		gap: clamp(0.75rem, 2.5svh, var(--space-7)) var(--space-7);
		align-items: center;
	}
	.hero__photo img {
		width: min(15rem, 62vw, 24svh);
		height: auto;
		aspect-ratio: 1;
		margin-inline: auto;
		object-fit: cover;
		border-radius: 50%;
		box-shadow:
			0 0 0 6px var(--ink),
			0 0 0 8px var(--accent-bright),
			0 20px 50px rgb(0 0 0 / 45%);
	}
	.hero__copy {
		text-align: center;
	}
	.hero__kicker {
		margin: 0 0 clamp(0.25rem, 1svh, var(--space-2));
		font-size: var(--text-xl);
		color: rgb(255 255 255 / 80%);
	}
	h1 {
		margin: 0 0 clamp(0.25rem, 1.5svh, var(--space-3));
		font-size: min(var(--text-hero), 7svh, 9vw);
		font-weight: 800;
		letter-spacing: -0.02em;
		line-height: 1.05;
		text-transform: uppercase;
		color: #fff;
	}
	.hero__role {
		margin: 0 0 clamp(0.5rem, 2svh, var(--space-5));
		font-size: var(--text-2xl);
		font-weight: 300;
		color: var(--accent-bright);
	}
	.hero__lead {
		max-width: 38rem;
		margin: 0 auto clamp(1rem, 3.5svh, var(--space-6));
		font-size: clamp(0.9375rem, 2.4svh, var(--text-lg));
		line-height: 1.55;
		color: rgb(255 255 255 / 85%);
	}
	.hero__actions {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: var(--space-3);
	}

	/* Side by side on wide screens, and on short landscape screens (phones turned sideways,
	   a folded Galaxy Fold) where stacking would push the buttons off screen. */
	@media (min-width: 60rem),
		(min-width: 34rem) and (orientation: landscape) and (max-height: 32rem) {
		.hero__grid {
			grid-template-columns: minmax(0, 5fr) minmax(0, 7fr);
		}
		.hero__photo img {
			width: min(22rem, 100%, 60svh);
		}
		h1 {
			font-size: min(var(--text-hero), 10svh);
		}
		.hero__copy {
			text-align: left;
		}
		.hero__lead {
			margin-inline: 0;
		}
		.hero__actions {
			justify-content: flex-start;
		}
	}

	/* Very short landscape screens (small phones turned sideways): tighter text and buttons. */
	@media (orientation: landscape) and (max-height: 26rem) {
		.hero {
			padding-block: 0.5rem;
		}
		.hero__lead {
			font-size: var(--text-sm);
			line-height: 1.4;
		}
		.hero__actions :global(.btn) {
			min-height: 2.5rem;
			padding: 0.45rem 1.1rem;
		}
	}

	/* Dual-screen devices (Surface Duo spanned, foldables in book mode): portrait on one screen,
	   text on the other, so nothing sits on the hinge. */
	@media (horizontal-viewport-segments: 2) {
		.hero__grid {
			max-width: none;
			padding-inline: 0;
			grid-template-columns: env(viewport-segment-width 0 0) env(viewport-segment-width 1 0);
			column-gap: calc(env(viewport-segment-left 1 0) - env(viewport-segment-right 0 0));
		}
		.hero__photo,
		.hero__copy {
			padding-inline: var(--gutter);
		}
		h1 {
			/* Keep the name on two lines within one screen. */
			font-size: min(var(--text-hero), 10svh, calc(env(viewport-segment-width 1 0) * 0.09));
		}
	}
</style>
