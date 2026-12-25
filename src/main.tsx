import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/reem-kufi";
import "./styles/base.css";
import "./styles/pages.css";
import "./styles/home.css";
import "./styles/market.css";
import "./styles/people.css";
import { App } from "./App.tsx";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
