// Entrée de l'éditeur (PC uniquement).
import { render } from "preact";
import "./styles/deck.css";
import "./styles/edit.css";
import "./widgets/core";
import { connect, editing, loadPlugins } from "./core/store";
import { Editor } from "./edit/Editor";

editing.value = true;
// la langue et les widgets des extensions sont chargés avant le premier affichage
await loadPlugins().catch(console.error);
connect();
render(<Editor />, document.getElementById("app")!);
