// firebase.js (modular v10)
// Single Firebase initialization file. Import { auth, db } from './firebase.js'

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-database.js";

// <-- Keep your project's config here (already provided by you) -->
const firebaseConfig = {
  apiKey: "AIzaSyBqj-bihr0Vmojb9CXvpcL0Hw6Z7wsfPmo",
  authDomain: "medilink-1d48a.firebaseapp.com",
  databaseURL: "https://medilink-1d48a-default-rtdb.firebaseio.com",
  projectId: "medilink-1d48a",
  storageBucket: "medilink-1d48a.appspot.com",
  messagingSenderId: "641910764341",
  appId: "1:641910764341:web:79b0e1197efa258924927c"
};

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getDatabase(app);
export default app;
