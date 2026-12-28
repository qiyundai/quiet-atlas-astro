import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import "./kings.css";
export default function KingsAdmin() {
  return (
    <div className="kings-admin stack">
      <BrowserRouter basename="/games/kings-search">
        <App />
      </BrowserRouter>
    </div>
  );
}
