// Runs automatically after `npm run build` (npm "postbuild" hook).
//
// GitHub Pages serves /faqs from faqs.html, but answers /faqs/ with a 404 because there is no
// faqs/index.html. For every built page this writes that missing file: a tiny redirect to the
// address without the slash, which stays the only canonical one.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const BUILD_DIR = 'build';
const SKIP = new Set(['index.html', '404.html']);

const pages = readdirSync(BUILD_DIR, { recursive: true })
	.map((file) => String(file).replaceAll('\\', '/'))
	.filter((file) => file.endsWith('.html') && !SKIP.has(file));

for (const page of pages) {
	const path = `/${page.slice(0, -'.html'.length)}`;
	const target = join(BUILD_DIR, path, 'index.html');
	if (existsSync(target)) throw new Error(`${target} already exists`);

	// Keep the title, canonical URL and social preview tags, so shared links still look right.
	const html = readFileSync(join(BUILD_DIR, page), 'utf8');
	const head = [
		...(html.match(/<title>[^<]*<\/title>/g) ?? []),
		...(html.match(/<link rel="canonical"[^>]*>/g) ?? []),
		...(html.match(/<meta (?:name="(?:description|robots|twitter:)|property="og:)[^>]*>/g) ?? [])
	];

	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(
		target,
		`<!doctype html>
<html lang="en">
	<head>
		<meta charset="utf-8" />
		<script>
			location.replace('${path}' + location.search + location.hash);
		</script>
		<meta http-equiv="refresh" content="0; url=${path}" />
		${head.join('\n\t\t')}
	</head>
	<body>
		<a href="${path}">Continue to the page</a>
	</body>
</html>
`
	);
}

console.log(`Trailing slash: wrote ${pages.length} redirects`);
