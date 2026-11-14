import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "katex/dist/katex.min.css";
import "../../src/styles/math-content.css";
import "./lesson.css";
import { MissingRootLesson } from "./missing-root-lesson";

if (window.location.pathname === "/") {
  window.history.replaceState(null, "", "/demo/missing-root");
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {window.location.pathname.replace(/\/$/, "") === "/demo/missing-root" ? (
      <MissingRootLesson />
    ) : (
      <main className="not-found">
        <h1>Lesson not found</h1>
        <a href="/demo/missing-root">Open the algebra lesson</a>
      </main>
    )}
  </StrictMode>,
);
