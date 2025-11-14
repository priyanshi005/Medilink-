// dashboard.js
import { auth } from "./firebase.js";
import { signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

document.addEventListener("DOMContentLoaded", () => {
  const sidebar = document.getElementById("sidebar");
  const menuToggle = document.getElementById("menu-toggle");
  const menuLinks = document.querySelectorAll(".menu a");
  const logoutLink = document.getElementById("logout");
  const userNameEl = document.getElementById("userName");
  const userNameDisplay = document.getElementById("userNameDisplay");
  const userEmail = document.getElementById("userEmail");
  const userId = document.getElementById("userId");
  const uploadBtn = document.getElementById("uploadBtn");
  const fileInput = document.getElementById("fileUpload");
  const fileList = document.getElementById("fileList");

  menuToggle?.addEventListener("click", () => sidebar.classList.toggle("collapsed"));

  // active link highlight
  const currentFile = location.pathname.split("/").pop() || "dashboard.html";
  menuLinks.forEach(a => {
    const hrefName = a.getAttribute("href");
    if (hrefName && currentFile === hrefName) a.classList.add("active");
    else a.classList.remove("active");
  });

  // Load user from localStorage first
  let user = null;
  try { user = JSON.parse(localStorage.getItem("medilinkUser")); } catch { user = null; }

  // If no local user, leave placeholders while onAuthStateChanged tries to redirect if not logged in
  if (!user || !user.email) {
    user = { name: "User", email: "user@email.com", userId: "#MLK2025"};
  }

  userNameEl.textContent = user.name;
  userNameDisplay.textContent = user.name;
  userEmail.textContent = user.email;
  userId.textContent = user.userId || "#MLK2025";

  logoutLink?.addEventListener("click", async (e) => {
    e.preventDefault();
    // sign out firebase auth + clear localstorage
    try {
      await signOut(auth);
    } catch (err) {
      console.warn("Signout error:", err);
    }
    localStorage.removeItem("medilinkUser");
    window.location.replace("login.html");
  });

  uploadBtn?.addEventListener("click", () => {
    if (!fileInput || !fileInput.files.length) {
      fileList.textContent = "Please choose a file first.";
      return;
    }
    const f = fileInput.files[0];
    fileList.innerHTML = `<div class="file-item"><strong>${f.name}</strong> — ${(f.size/1024).toFixed(1)} KB</div>`;
  });

  // Chart (Chart.js) sample
  const ctx = document.getElementById("healthChart");
  if (ctx && typeof Chart !== "undefined") {
    new Chart(ctx, {
      type: "line",
      data: {
        labels: ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"],
        datasets: [{
          label: "Health Score",
          data: [72,75,78,80,85,82,88],
          borderColor: "#2563eb",
          borderWidth: 2,
          pointRadius: 3,
          tension: 0.4,
          fill: false
        }]
      },
      options: { responsive: true, plugins:{legend:{display:false}}, scales:{y:{beginAtZero:false}, x:{} } }
    });
  }

  // Redirect to login if auth state indicates logged out (or no user)
  onAuthStateChanged(auth, (u) => {
    if (!u) {
      // not logged in -> force login page
      localStorage.removeItem("medilinkUser");
      if (!window.location.pathname.includes("login.html")) {
        window.location.replace("login.html");
      }
    } else {
      // if auth present but localStorage missing, try to keep dashboard visible; you could fetch DB user here
      // We'll keep local data approach for now.
    }
  });
});
