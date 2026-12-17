import { render } from "preact";
import { editorColor, openNewTabLinks } from "./core/server";
import { connect, editing, loadPlugins } from "./core/store";
import { CommandPalette } from "./edit/CommandPalette";
import { Editor } from "./edit/Editor";
import "./styles/deck.css";
import "./styles/edit.css";
import "./widgets/charts";
import "./widgets/core";

// Set before the first paint, so the editor does not fade in from the default red.
document.documentElement.style.setProperty("--accent-raw", editorColor() ?? "");
editing.value = true;
openNewTabLinks();
await loadPlugins().catch(console.error);
connect();
render(
	<>
		<Editor />
		<CommandPalette />
	</>,
	document.getElementById("app")!
);
