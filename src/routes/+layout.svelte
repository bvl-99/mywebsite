<script lang="ts">
	import Header from '$lib/components/Header.svelte';
	import Footer from '$lib/components/Footer.svelte';
	import '$lib/styles/fonts.css';
	import '$lib/styles/tokens.css';
	import '$lib/styles/base.css';

	import { onMount, type Component } from 'svelte';
	import { site } from '$lib/site';
	import { winter } from '$lib/winter';

	let { children } = $props();

	// Snow and the winter look; only downloaded in season (dates in $lib/winter.ts).
	let Winter: Component | undefined = $state.raw();

	// Backup for the inline script in app.html: if that script is ever blocked (for example by a
	// Content-Security-Policy), the header would fall back to its no-JavaScript layout. This makes
	// sure the `js` class is set once the app is running.
	onMount(() => {
		document.documentElement.classList.add('js');
		if (winter().snow) {
			import('$lib/components/Winter.svelte').then((module) => (Winter = module.default));
		}
	});
</script>

<svelte:head>
	{#if site.analytics.websiteId}
		<!-- Cookieless analytics; only loads on the production domain and respects Do Not Track. -->
		<script
			defer
			src={site.analytics.scriptUrl}
			data-website-id={site.analytics.websiteId}
			data-domains="valentinbordea.com"
			data-do-not-track="true"
		></script>
	{/if}
</svelte:head>

<a class="skip-link" href="#main">Skip to main content</a>

<div class="app">
	<Header />
	<main id="main" tabindex="-1">
		{@render children()}
	</main>
	<Footer />
</div>

{#if Winter}<Winter />{/if}

<style>
	.app {
		display: flex;
		flex-direction: column;
		min-height: 100vh;
	}
	main {
		flex: 1 0 auto;
	}
	main:focus {
		outline: none;
	}
</style>
