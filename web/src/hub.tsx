// Entrée de l'écran affiché sur le Nest Hub.
import { render } from "preact";
import "./styles/deck.css";
import "./widgets/core";
import { Deck } from "./deck/Deck";
import { connect, loadPlugins, watchLink } from "./core/store";

// la langue et les widgets des extensions sont chargés avant le premier affichage
await loadPlugins().catch(console.error);
connect();
watchLink(); // seulement sur le Hub: l'éditeur tourne sur le PC, il n'a pas à surveiller sa présence
render(<Deck />, document.getElementById("app")!);
