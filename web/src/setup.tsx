// Entrée de l'assistant de premier lancement (PC uniquement).
import { render } from "preact";
import "./styles/deck.css";
import "./styles/edit.css";
import "./styles/setup.css";
import { connect, editing, loadPlugins } from "./core/store";
import { Setup } from "./setup/Setup";

editing.value = true;
// la langue d'abord, pour que l'assistant s'affiche directement dans la bonne
await loadPlugins().catch(console.error);
connect();
render(<Setup />, document.getElementById("app")!);
