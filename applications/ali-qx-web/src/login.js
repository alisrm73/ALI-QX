import { initializeAccountUI } from "./auth.js";

const profileButton = document.querySelector("#profileButton");
initializeAccountUI(profileButton);
profileButton?.click();
