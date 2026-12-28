import { NavLink, Outlet } from "react-router-dom";
import { useState } from "react";
import { setEnvironment } from "../api";
const sections = [
  ["/", "Overview"],
  ["/users", "Players"],
  ["/characters", "Characters"],
  ["/campaigns", "Campaigns"],
  ["/active", "Campaign slots"],
  ["/invite-codes", "Invitations"],
  ["/audit", "Activity"],
];
export function Layout() {
  const [environment, changeEnvironment] = useState("production");
  return (
    <>
      <div className="toolbar">
        <label className="toolbar">
          Environment
          <select
            value={environment}
            onChange={(event) => {
              setEnvironment(event.target.value);
              changeEnvironment(event.target.value);
            }}
          >
            <option value="production">Production</option>
            <option value="staging">Staging</option>
          </select>
        </label>
        <span className={environment === "production" ? "badge warning" : "badge info"} role="status">
          {environment === "production" ? "Changes affect live data" : "Changes affect staging"}
        </span>
      </div>
      <nav className="game-tabs" aria-label="King’s Search administration">
        {sections.map(([to, label]) => (
          <NavLink key={to} to={to} end={to === "/"}>
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="stack" key={environment}>
        <Outlet />
      </div>
    </>
  );
}
