import { render } from "preact";
import "./styles/deck.css";
import "./styles/edit.css";
import "./widgets/core";
import "./widgets/charts";
import { connect, editing, loadPlugins } from "./core/store";
import { Editor } from "./edit/Editor";
import { openNewTabLinks } from "./core/server";

editing.value = true;
openNewTabLinks();
await loadPlugins().catch(console.error);
connect();
render(<Editor />, document.getElementById("app")!);
