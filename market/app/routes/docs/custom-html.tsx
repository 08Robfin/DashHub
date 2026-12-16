import { Link } from "react-router";
import { env } from "../../../server/env";
import { DocPage } from "../../components/DocPage";
import { article, crumbs, howTo, seo } from "../../seo";
import type { Route } from "./+types/custom-html";

const CLOCK = `<div style="display:grid;place-content:center;height:100%;text-align:center">
  <b id="time" style="font-size:40px"></b>
  <span id="song" style="color:var(--text-2)"></span>
</div>
<script>
  const tick = () => (time.textContent = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  tick();
  setInterval(tick, 1000);
  dashhub.on((s) => {
    song.textContent = s["media.title"] ?? "";
  });
</script>`;

const NOW_PLAYING = `<div class="card">
  <b id="title">Nothing playing</b>
  <span id="artist"></span>
  <span id="app"></span>
</div>
<style>
  .card { display: grid; align-content: center; gap: 4px; height: 100%; padding: 16px; box-sizing: border-box; }
  b { font-size: 20px; }
  span { color: var(--text-2); }
  .paused b { opacity: 0.5; }
</style>
<script>
  dashhub.on((s) => {
    title.textContent = s["media.title"] || "Nothing playing";
    artist.textContent = s["media.artist"] ?? "";
    app.textContent = s["media.app"] ?? "";
    document.body.classList.toggle("paused", !s["media.playing"]);
  });
</script>`;

const TEMPERATURE = `<div id="t" style="display:grid;place-items:center;height:100%;font-size:40px"></div>
<script>
  dashhub.on((s) => {
    const v = s["push.temperature"];
    t.textContent = v ? \`\${v.value}°\` : "?";
  });
  document.body.onclick = () => dashhub.press();
</script>`;

const PLAYER = `<div class="player">
  <img id="cover" alt="">
  <div class="names">
    <b id="title"></b>
    <span id="artist"></span>
  </div>
  <div class="bar"><i id="fill"></i></div>
  <div class="keys">
    <button aria-label="Previous" onclick="dashhub.press(1)"><svg viewBox="0 0 24 24"><path d="M6 5h2v14H6zM20 5v14L9 12z"/></svg></button>
    <button aria-label="Play or pause" onclick="dashhub.press(2)"><svg viewBox="0 0 24 24"><path id="icon"/></svg></button>
    <button aria-label="Next" onclick="dashhub.press(3)"><svg viewBox="0 0 24 24"><path d="M16 5h2v14h-2zM4 5v14l11-7z"/></svg></button>
  </div>
</div>
<style>
  .player { display: grid; grid-template: "cover names" minmax(0, 1fr) "bar bar" auto "keys keys" auto / auto minmax(0, 1fr); gap: 10px 12px; height: 100%; padding: 14px; box-sizing: border-box; }
  #cover { grid-area: cover; height: 100%; aspect-ratio: 1; border-radius: 10px; object-fit: cover; background: var(--raise); }
  .names { grid-area: names; display: grid; align-content: center; gap: 2px; }
  .names * { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
  b { font-size: 18px; }
  span { color: var(--text-2); }
  .bar { grid-area: bar; height: 4px; border-radius: 2px; background: var(--raise); overflow: hidden; }
  #fill { display: block; width: 0; height: 100%; background: var(--accent-hi); transition: width 0.5s linear; }
  .keys { grid-area: keys; display: flex; justify-content: center; gap: 8px; }
  button { width: 48px; height: 48px; border: 0; border-radius: 12px; background: var(--raise); color: var(--text); }
  button:active { background: var(--accent); color: var(--on-accent); }
  svg { width: 24px; height: 24px; fill: currentColor; }
</style>
<script>
  let last = {};
  dashhub.on((s) => {
    const song = s["media.title"] + "|" + s["media.artist"];
    if (s["media.title"] && cover.dataset.song !== song) {
      cover.dataset.song = song;
      cover.src = "/p/media/art?t=" + encodeURIComponent(song);
    }
    title.textContent = s["media.title"] || "Nothing playing";
    artist.textContent = s["media.artist"] ?? "";
    icon.setAttribute("d", s["media.playing"] ? "M6 5h4v14H6zM14 5h4v14h-4z" : "M7 4v16l13-8z");
    last = s;
  });
  setInterval(() => {
    const long = last["media.dur"] || 0;
    const spent = (last["media.pos"] || 0) + (last["media.playing"] ? dashhub.now() / 1000 - last["media.at"] : 0);
    fill.style.width = long ? Math.min(spent / long, 1) * 100 + "%" : "0";
  }, 500);
</script>`;

const POSITION = `const spent = s["media.pos"] + (s["media.playing"] ? dashhub.now() / 1000 - s["media.at"] : 0);`;

const TITLE = "Custom HTML widgets in DashHub";
const DESCRIPTION =
	"Build your own DashHub widget in HTML, CSS and JavaScript. Read live values such as the playing track or a webhook value, run the widget's actions on a tap, and match the deck's colours.";

const STEPS = [
	{ name: "Add the widget", text: "In the DashHub editor, open the library, go to Websites and add Custom HTML to a page." },
	{ name: "Open the large editor", text: "In the widget's settings, click Open the large editor under the HTML, CSS and JavaScript field." },
	{ name: "Write your code", text: "Type or paste your HTML, CSS and JavaScript. Turn on Preview to see the widget on the right as you type." },
	{ name: "Read a value", text: "Click Insert a variable and pick one, such as media.title. The editor writes dashhub.state with that name, and the page receives its value." },
	{ name: "Close the editor", text: "Click Done. Your changes are already saved to the widget." },
];

export const loader = () => ({ origin: env.publicUrl });

export function meta({ loaderData: data }: Route.MetaArgs) {
	const origin = data?.origin ?? "";
	return seo({
		title: TITLE,
		description: DESCRIPTION,
		origin,
		path: "/docs/custom-html",
		type: "article",
		jsonLd: [
			article(origin, { title: TITLE, description: DESCRIPTION, path: "/docs/custom-html" }),
			howTo("Make a custom HTML widget in DashHub", STEPS, "PT5M"),
			crumbs(origin, [
				["DashHub", "/"],
				["Docs", "/docs"],
				["Custom HTML", "/docs/custom-html"],
			]),
		],
	});
}

export default function CustomHtmlGuide() {
	return (
		<DocPage
			crumb="Custom HTML"
			title="Make your own widget in HTML"
			lede="When no widget shows what you want, write one. The Custom HTML widget runs your HTML, CSS and JavaScript on a tile, reads the DashHub values you choose, and can run actions on the PC when someone taps it."
			toc={[
				["start", "Your first widget"],
				["editor", "The large editor"],
				["values", "Read DashHub values"],
				["names", "Find a value's name"],
				["press", "Run actions from the page"],
				["clock", "Follow a position in time"],
				["colours", "Match the deck's colours"],
				["examples", "Examples"],
				["safety", "What the page can and can't do"],
				["web", "Show a web page instead"],
				["trouble", "If something goes wrong"],
			]}
		>
			<h2 id="start">Your first widget</h2>
			<ol>
				<li>
					Open the editor, then the library on the left. The widget is in the <strong>Websites</strong> section, under the name <strong>Custom HTML</strong>. It
					needs no extension.
				</li>
				<li>
					Click it to add it to the page, or drag it where you want it. It starts with a small example: a clock, with the song playing on the PC under it.
				</li>
				<li>
					In its settings on the right, change the code in <strong>HTML, CSS and JavaScript</strong>, or replace it with your own, for example{" "}
					<code>{"<h1>Hello</h1>"}</code>. The tile on the page updates as you type.
				</li>
			</ol>
			<p>
				The code is a page body: write tags, a <code>{"<style>"}</code> block and a <code>{"<script>"}</code> block in any order. DashHub adds the{" "}
				<code>{"<html>"}</code> and <code>{"<head>"}</code> around it, removes the margins and makes the page fill the tile.
			</p>

			<h2 id="editor">The large editor</h2>
			<p>
				The field in the settings panel is small. Click <strong>Open the large editor</strong> under it to edit the code in a window that takes most of the screen.
			</p>
			<ul>
				<li>Line numbers sit on the left, and long lines scroll instead of wrapping.</li>
				<li>
					<kbd>Tab</kbd> indents the line or the selected lines, <kbd>Shift</kbd>+<kbd>Tab</kbd> removes one level, and <kbd>Enter</kbd> keeps the indent of the
					line, one step further after an opening tag or a brace.
				</li>
				<li>
					<strong>Format</strong> puts each tag on its own line and indents by depth. The inside of <code>{"<script>"}</code> and <code>{"<style>"}</code> is kept
					as you wrote it, only moved to the right depth.
				</li>
				<li>
					<strong>Insert a variable</strong> lists every DashHub value with its current content, and writes the one you pick where the cursor is.
				</li>
				<li>
					<strong>Preview</strong> shows the widget on the right, at the tile's proportions, a moment after you stop typing. DashHub remembers whether you
					left it on.
				</li>
			</ul>
			<p>
				There's no syntax colouring, so the editor stays fast on small PCs. Every change is saved as you type, so <strong>Done</strong> only closes the window.
			</p>

			<h2 id="values">Read DashHub values</h2>
			<p>
				Your page can't reach DashHub by itself. It only gets the values you give it, in an object called <code>dashhub.state</code> where each value sits under its
				full name. This is the example a new widget starts with:
			</p>
			<pre>
				<code>{CLOCK}</code>
			</pre>
			<p>
				<code>dashhub.on(fn)</code> calls <code>fn</code> once right away, then again each time one of the values changes. Use it rather than reading{" "}
				<code>dashhub.state</code> once, since the values arrive just after the page loads.
			</p>
			<p>A page gets a value in two ways:</p>
			<ul>
				<li>
					Your code names it in quotes, as in <code>{'s["media.title"]'}</code> above. DashHub finds those names in the code and sends their values, so there's nothing
					else to set.
				</li>
				<li>
					You add it under <strong>State shared with the page</strong> in the widget's settings. Use this when the code builds a name from pieces, such as{" "}
					<code>{'s["push." + key]'}</code>, which DashHub can't spot.
				</li>
			</ul>
			<p>The page never sees any other value.</p>

			<h2 id="names">Find a value's name</h2>
			<p>
				Click <strong>Insert a variable</strong> in the large editor, or <strong>Add</strong> under <strong>State shared with the page</strong>. Both list every value
				DashHub has right now, grouped by extension, with its current content next to it. Type to search: <code>media</code>, <code>cpu</code> or <code>weather</code>{" "}
				narrows the list fast.
			</p>
			<p>A few that are often useful:</p>
			<table>
				<thead>
					<tr>
						<th>Name</th>
						<th>What it holds</th>
					</tr>
				</thead>
				<tbody>
					<tr>
						<td>
							<code>media.title</code>, <code>media.artist</code>, <code>media.app</code>, <code>media.playing</code>
						</td>
						<td>What's playing on the PC, the app playing it, and whether it's playing or paused</td>
					</tr>
					<tr>
						<td>
							<code>media.pos</code>, <code>media.dur</code>, <code>media.at</code>
						</td>
						<td>
							The position in the track and its length, in seconds, and the moment the position was read. See{" "}
							<a href="#clock">Follow a position in time</a>.
						</td>
					</tr>
					<tr>
						<td>
							<code>push.temperature</code>
						</td>
						<td>
							A value sent by a script to the key <code>temperature</code>, as an object with <code>value</code>, <code>unit</code>, <code>level</code> and{" "}
							<code>at</code>. See <Link to="/docs/webhooks">webhooks</Link>.
						</td>
					</tr>
					<tr>
						<td>
							<code>api.weather</code>
						</td>
						<td>
							What you kept from an <Link to="/docs/api-requests">API request</Link> named <code>weather</code>
						</td>
					</tr>
				</tbody>
			</table>
			<p>The list depends on the extensions you turned on. A name with no value yet comes through as <code>undefined</code>, so plan a fallback.</p>

			<h2 id="press">Run actions from the page</h2>
			<p>
				Under <strong>Actions run by dashhub.press()</strong>, add the actions the page may run: change the volume, open an app, start a sequence. Then call{" "}
				<code>dashhub.press()</code> from your page, usually in a click handler. It runs the whole list, the same as pressing a button.
			</p>
			<p>
				To give each button of your page its own job, pass the number of an action: <code>dashhub.press(1)</code> runs only the first action of the list,{" "}
				<code>dashhub.press(2)</code> only the second. A number with no action behind it does nothing.
			</p>
			<p>
				The page can't send anything with the call or run an action that isn't in the list, so it can't do more than what you set. In the editor,{" "}
				<code>dashhub.press()</code> does nothing, so you can click around the preview safely. It works on the screens.
			</p>

			<h2 id="clock">Follow a position in time</h2>
			<p>
				Some values are tied to a moment. <code>media.pos</code> is the position in the track as it was at the moment <code>media.at</code>, and that moment is
				read on the PC's clock. A phone or a tablet rarely has exactly the same time as the PC, so use <code>dashhub.now()</code> where you would write{" "}
				<code>Date.now()</code>. It gives the PC's time in milliseconds.
			</p>
			<pre>
				<code>{POSITION}</code>
			</pre>
			<p>Every screen then shows the same position, and the page has nothing to fetch between two changes.</p>

			<h2 id="colours">Match the deck's colours</h2>
			<p>
				The page gets the deck's colours as CSS variables. Use them and the widget matches the rest of the deck.
			</p>
			<table>
				<tbody>
					<tr>
						<td>
							<code>var(--text)</code>, <code>var(--text-2)</code>
						</td>
						<td>Main text and quieter text</td>
					</tr>
					<tr>
						<td>
							<code>var(--accent)</code>, <code>var(--accent-hi)</code>, <code>var(--on-accent)</code>
						</td>
						<td>The accent, its lighter shade, and the text that goes on top of it</td>
					</tr>
					<tr>
						<td>
							<code>var(--tile)</code>, <code>var(--raise)</code>, <code>var(--ground)</code>, <code>var(--line)</code>
						</td>
						<td>Tile background, raised parts, page background and borders</td>
					</tr>
				</tbody>
			</table>
			<p>
				When the deck's accent follows the album cover, the page's colours follow it too, without reloading. The page is transparent, so the tile's own background shows through. Turn on <strong>Transparent background</strong> to remove the tile background as well.
			</p>

			<h2 id="examples">Examples</h2>
			<h3>A player of your own</h3>
			<pre>
				<code>{PLAYER}</code>
			</pre>
			<p>
				Under <strong>Actions run by dashhub.press()</strong>, add three actions in this order: previous track, play or pause, next track. Each button then runs
				its own one. The cover comes from the Now playing extension, and the bar moves on the PC's clock, twice a second, which stays light on an old phone.
			</p>
			<h3>Now playing</h3>
			<pre>
				<code>{NOW_PLAYING}</code>
			</pre>
			<p>
				Elements with an <code>id</code> are reachable by that name in JavaScript, which keeps short scripts short. Use <code>document.getElementById</code> if you
				prefer.
			</p>
			<h3>A webhook value that runs an action on tap</h3>
			<pre>
				<code>{TEMPERATURE}</code>
			</pre>
			<p>
				Push a number to the key <code>temperature</code> from any script (see <Link to="/docs/webhooks">webhooks</Link>), and add an action under{" "}
				<strong>Actions run by dashhub.press()</strong>, for instance one that turns on a fan.
			</p>

			<h2 id="safety">What the page can and can't do</h2>
			<p>Your code runs in a sandboxed frame, cut off from DashHub:</p>
			<ul>
				<li>It can't read the deck, the other widgets, the PC or any value you didn't give it.</li>
				<li>It can't run an action except the list under <strong>Actions run by dashhub.press()</strong>.</li>
				<li>It can load scripts, images and fonts from the internet, and call web APIs that allow it, like any web page.</li>
				<li>Only the PC can change the code, from the editor, like the rest of the deck.</li>
			</ul>
			<p>
				A profile you import can contain Custom HTML widgets. Read their code before you use the profile, the same way you'd read a script before running it.
			</p>

			<h2 id="web">Show a web page instead</h2>
			<p>
				To show an existing site rather than your own code, use the <strong>Web page</strong> widget, next to Custom HTML in the <strong>Websites</strong> section. It
				takes an address, a zoom level and a reload interval. A Custom HTML widget set to a web page in an older version of DashHub becomes a Web page widget on its
				own, with the same address.
			</p>

			<h2 id="trouble">If something goes wrong</h2>
			<h3>A value stays empty</h3>
			<p>
				Check the name in <strong>Insert a variable</strong>: it must match exactly, dots included. If your code builds the name, add it under{" "}
				<strong>State shared with the page</strong>. Also make sure the extension that provides the value is turned on.
			</p>
			<h3>Nothing shows on the tile</h3>
			<p>
				Turn on <strong>Preview</strong> in the large editor and look for a typo in a tag. A script error stops the rest of that script, so test one piece at a time.
				If you open the editor in a browser, its developer tools show the error.
			</p>
			<h3>A tap does nothing</h3>
			<p>
				<code>dashhub.press()</code> does nothing in the editor. Try it on a screen, and check that the widget has at least one action under{" "}
				<strong>Actions run by dashhub.press()</strong>.
			</p>
			<h3>Still stuck?</h3>
			<p>
				Look at the other <Link to="/docs/faq">questions and answers</Link>, or <a href="https://github.com/alexistb2904/DashHub/issues">open an issue on GitHub</a>{" "}
				with your code.
			</p>
		</DocPage>
	);
}
