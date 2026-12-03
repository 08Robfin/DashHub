import { render } from "preact";
import "./styles/deck.css";
import "./styles/edit.css";
import "./styles/setup.css";
import { connect, editing, loadPlugins } from "./core/store";
import { Setup } from "./setup/Setup";

editing.value = true;
await loadPlugins().catch(console.error);
connect();
render(<Setup />, document.getElementById("app")!);
