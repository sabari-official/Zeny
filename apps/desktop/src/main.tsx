import React from "react";
import ReactDOM from "react-dom/client";
import { App } from "./App";
import { NotificationPopupView } from "./components/layout/NotificationPopupView";
import "./index.css";
import { installZoomControls } from "./services/zoomControls";

const isNotificationView =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.search).get("view") === "notification";

if (!isNotificationView) {
  installZoomControls();
}

const rootElement = document.getElementById("root");
if (rootElement) {
  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      {isNotificationView ? <NotificationPopupView /> : <App />}
    </React.StrictMode>
  );
}
