import { Link, useLocation } from "react-router-dom";
import { selectorFromSearch, projectPathWithSelector } from "../api/context.js";
import "./SectionTabs.css";

export function SectionTabs({ items }: { items: readonly { to: string; label: string }[] }) {
  const location = useLocation();
  const selector = selectorFromSearch(location.search);
  const currentTab = new URLSearchParams(location.search).get("tab");
  return (
    <nav className="section-tabs">
      {items.map((item) => {
        const [path, query] = item.to.split("?");
        const active =
          location.pathname === path && currentTab === new URLSearchParams(query).get("tab");
        return (
          <Link
            key={item.to}
            to={projectPathWithSelector(item.to, selector)}
            aria-current={active ? "page" : undefined}
            className={`section-tab${active ? " section-tab--active" : ""}`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
