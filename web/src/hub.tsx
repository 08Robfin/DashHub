import { render } from "preact";
import "./styles/deck.css";
import "./widgets/core";
import "./widgets/charts";
import { Deck } from "./deck/Deck";
import { effect } from "@preact/signals";
import { access, api, connect, deck, loadPlugins, pageIndex, shownPages, watchLink } from "./core/store";
import { homeScreen } from "./core/homescreen";

// This module runs, so the browser is recent enough: a slow start must not show the "too old" page.
document.querySelector(".too-old")?.remove();
await loadPlugins().catch(console.error);
homeScreen();
connect(true);
watchLink();
// API requests set to refresh when a page opens wait for this signal from the screen that shows it.
effect(() => {
	const page = shownPages.value[pageIndex.value];
	if (page && access.value !== "view" && deck.value?.apis?.some((a) => a.open)) void api("POST", "/api/feeds/open", { page: page.id }).catch(() => {});
});
render(<Deck />, document.getElementById("app")!);
