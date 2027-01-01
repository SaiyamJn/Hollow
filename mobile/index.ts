import { registerRootComponent } from "expo";
// First: Android also starts this file without the app, to answer a notification.
import "./src/reminders";
import App from "./App";

registerRootComponent(App);
