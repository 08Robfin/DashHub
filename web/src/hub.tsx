import { render } from "preact";
import "./styles/deck.css";
import "./widgets/core";
import { Deck } from "./deck/Deck";
import { connect, loadPlugins, watchLink } from "./core/store";

await loadPlugins().catch(console.error);
connect(true);
watchLink();
render(<Deck />, document.getElementById("app")!);
