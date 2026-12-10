import { render } from "preact";
import "./styles/deck.css";
import "./styles/edit.css";
import "./styles/setup.css";
import { connect, editing, loadPlugins } from "./core/store";
import { Setup } from "./setup/Setup";
import { openNewTabLinks } from "./core/server";

editing.value = true;
openNewTabLinks();
await loadPlugins().catch(console.error);
connect();
render(<Setup />, document.getElementById("app")!);
