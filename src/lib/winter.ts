/**
 * Winter theme calendar. Change the dates here and the whole theme follows.
 * The check runs in the visitor's browser, because the site is prerendered: a check at build time
 * would freeze the answer until the next deploy.
 */

/** First and last day (inclusive) as [month, day]. Ranges may cross New Year. */
type Range = { from: [number, number]; to: [number, number] };

/** Falling snow, snow settled on things and the icy page background. */
const SNOW: Range = { from: [12, 1], to: [2, 29] };
/** Coloured Christmas lights in the hero wiring (until St John's Day). */
const CHRISTMAS: Range = { from: [12, 1], to: [1, 7] };

function inRange(date: Date, { from, to }: Range): boolean {
	const day = (date.getMonth() + 1) * 100 + date.getDate();
	const start = from[0] * 100 + from[1];
	const end = to[0] * 100 + to[1];
	return start <= end ? day >= start && day <= end : day >= start || day <= end;
}

let cached: { snow: boolean; christmas: boolean } | undefined;

/**
 * Which parts of the theme are on right now. Call it in the browser only (inside onMount).
 * To preview at any time of year, open the site with ?winter=on, ?winter=off or a date such as
 * ?winter=2027-02-10. The choice lasts until the page is reloaded without it.
 */
export function winter() {
	if (!cached) {
		const preview = new URLSearchParams(location.search).get('winter');
		const day = preview?.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
		const date = day ? new Date(+day[1], +day[2] - 1, +day[3]) : new Date();
		cached =
			preview === 'on' || preview === 'off'
				? { snow: preview === 'on', christmas: preview === 'on' }
				: { snow: inRange(date, SNOW), christmas: inRange(date, CHRISTMAS) };
	}
	return cached;
}
