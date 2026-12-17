import { t } from "./i18n";
import { Icon } from "./icons";

// The lists and menus of the editor are popovers tied to their button with CSS anchors. An engine without popovers cannot open them at all.
// One without anchors opens them, and the editor then places them by hand.
const can = (rule: string) => typeof CSS !== "undefined" && CSS.supports(rule);
export const POPOVERS = typeof HTMLElement !== "undefined" && "popover" in HTMLElement.prototype;
export const ANCHORS = can("position-anchor: --a") && can("top: anchor(bottom)");
export const DATED = !POPOVERS || !ANCHORS;

/** Shown where the owner sets things up: updating the engine is the real cure. */
export function OldEngine() {
	if (!DATED) return null;
	return (
		<p class="hint warn old-engine" role="status">
			<Icon name="alert" size={16} />
			<span>{t("updates.old_engine")}</span>
		</p>
	);
}
