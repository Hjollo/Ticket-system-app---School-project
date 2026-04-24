// js/app.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.12.0/firebase-app.js";
import {
    getAuth,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/12.12.0/firebase-auth.js";
import {
    getFirestore,
    doc,
    setDoc,
    getDoc,
    collection,
    addDoc,
    getDocs,
    deleteDoc,
    updateDoc,
    query,
    where,
    arrayUnion,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/12.12.0/firebase-firestore.js";
import { firebaseConfig } from "./firebase-config.js";

// ─── INIT ────────────────────────────────────────────────────
const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db   = getFirestore(app);

// ─── STATE ───────────────────────────────────────────────────
let userRole        = "user";
let currentUser     = null;
let currentUserData = null;
let allTickets      = [];
let currentTicketId = null;

// ─── TOAST ───────────────────────────────────────────────────
function toast(msg, type = "info") {
    const el = document.createElement("div");
    el.className = `toast ${type}`;
    el.textContent = msg;
    document.getElementById("toast-container").appendChild(el);
    setTimeout(() => {
        el.style.animation = "toastOut 0.3s ease forwards";
        setTimeout(() => el.remove(), 300);
    }, 3200);
}

// ─── HELPERS ─────────────────────────────────────────────────
function getInitials(name) {
    if (!name) return "?";
    return name.split(" ").map(w => w[0]).join("").toUpperCase().slice(0, 2);
}

function formatDate(val) {
    if (!val) return "—";
    let d;
    if (val?.toDate)           d = val.toDate();
    else if (typeof val === "string") d = new Date(val);
    else d = new Date(val);
    if (isNaN(d.getTime())) return "—";
    const diff = Date.now() - d.getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1)  return "Akkurat nå";
    if (mins < 60) return `${mins}m siden`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24)  return `${hrs}t siden`;
    const days = Math.floor(hrs / 24);
    if (days < 7)  return `${days}d siden`;
    return d.toLocaleDateString("no-NO", { day: "numeric", month: "short", year: "numeric" });
}

function formatDateFull(val) {
    if (!val) return "—";
    let d;
    if (val?.toDate)           d = val.toDate();
    else if (typeof val === "string") d = new Date(val);
    else d = new Date(val);
    if (isNaN(d.getTime())) return "—";
    return d.toLocaleString("no-NO", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

function escapeHtml(str) {
    if (str === null || str === undefined) return "";
    return String(str)
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;");
}

// Generate a short human-readable ticket ID: FD-YYYYMMDD-XXXX
function generateTicketId() {
    const now = new Date();
    const datePart = now.getFullYear().toString()
        + String(now.getMonth() + 1).padStart(2, "0")
        + String(now.getDate()).padStart(2, "0");
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `FD-${datePart}-${rand}`;
}

function badgeStatus(status) {
    return `<span class="badge badge-status-${status.toLowerCase()}">${escapeHtml(status)}</span>`;
}
function badgeCategory(category) {
    return `<span class="badge badge-category">${escapeHtml(category)}</span>`;
}

// ─── AUTH STATE ───────────────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
    if (!user) {
        document.getElementById("login-container").classList.remove("hidden");
        document.getElementById("app").classList.add("hidden");
        allTickets = [];
        return;
    }

    currentUser = user;
    document.getElementById("login-container").classList.add("hidden");
    document.getElementById("app").classList.remove("hidden");

    const snap = await getDoc(doc(db, "users", user.uid));
    currentUserData = snap.exists()
        ? snap.data()
        : { role: "user", email: user.email, name: user.email };
    userRole = currentUserData.role || "user";

    const displayName = [currentUserData.firstName, currentUserData.lastName].filter(Boolean).join(" ")
        || currentUserData.name
        || user.email;

    document.getElementById("userName").textContent    = displayName;
    document.getElementById("userRoleLabel").textContent = userRole === "admin" ? "Admin" : "Bruker";
    document.getElementById("userAvatar").textContent  = getInitials(displayName);

    if (userRole === "admin") {
        document.querySelectorAll(".admin-only").forEach(el => el.classList.remove("hidden"));
    }

    await loadTickets();
});

// ─── LOGIN ────────────────────────────────────────────────────
document.getElementById("loginBtn").addEventListener("click", async () => {
    const email    = document.getElementById("loginEmail").value.trim();
    const password = document.getElementById("loginPassword").value;
    if (!email || !password) return toast("Fyll ut e-post og passord", "error");
    try {
        await signInWithEmailAndPassword(auth, email, password);
        document.getElementById("loginEmail").value    = "";
        document.getElementById("loginPassword").value = "";
    } catch (e) {
        console.error("Login:", e.code);
        toast("Feil e-post eller passord", "error");
    }
});

// ─── REGISTER ────────────────────────────────────────────────
document.getElementById("registerBtn").addEventListener("click", async () => {
    const firstName = document.getElementById("regFirstName").value.trim();
    const lastName  = document.getElementById("regLastName").value.trim();
    const email     = document.getElementById("regEmail").value.trim();
    const phone     = document.getElementById("regPhone").value.trim();
    const pass      = document.getElementById("regPassword").value;

    if (!firstName || !email || !pass) return toast("Fornavn, e-post og passord er påkrevd", "error");
    if (pass.length < 6) return toast("Passord må ha minst 6 tegn", "error");

    try {
        const cred = await createUserWithEmailAndPassword(auth, email, pass);
        await setDoc(doc(db, "users", cred.user.uid), {
            role:      "user",
            email,
            firstName,
            lastName:  lastName || "",
            name:      [firstName, lastName].filter(Boolean).join(" "),
            phone:     phone || "",
            created:   serverTimestamp()
        });
        ["regFirstName","regLastName","regEmail","regPhone","regPassword"]
            .forEach(id => { document.getElementById(id).value = ""; });
        toast(`Velkommen, ${firstName}! Konto opprettet.`, "success");
    } catch (e) {
        console.error("Register:", e.code);
        if (e.code === "auth/email-already-in-use") {
            toast("E-postadressen er allerede i bruk", "error");
        } else {
            toast("Feil ved registrering: " + e.message, "error");
        }
    }
});

// ─── LOGOUT ───────────────────────────────────────────────────
document.getElementById("logoutBtn").addEventListener("click", async () => {
    await signOut(auth);
    allTickets = [];
    toast("Du er nå logget ut", "info");
});

// ─── CREATE TICKET ────────────────────────────────────────────
document.getElementById("createBtn").addEventListener("click", async () => {
    const title       = document.getElementById("ticketTitle").value.trim();
    const description = document.getElementById("ticketDescription").value.trim();
    const category    = document.getElementById("ticketCategory").value;
    const impact      = document.getElementById("ticketImpact").value;
    const discovered  = document.getElementById("ticketDiscovered").value;   // datetime-local string
    const asset       = document.getElementById("ticketAsset").value.trim();
    const tried       = document.getElementById("ticketTried").value.trim();

    if (!title)       return toast("Tittel er påkrevd", "error");
    if (!description) return toast("Beskrivelse er påkrevd", "error");
    if (!category)    return toast("Velg en kategori", "error");

    const ticketId = generateTicketId();

    try {
        await addDoc(collection(db, "tickets"), {
            ticketId,
            title,
            description,
            category,
            impact,
            discovered:  discovered || null,
            asset:       asset || null,
            tried:       tried || null,
            status:      "Åpen",
            userId:      currentUser.uid,
            userEmail:   currentUser.email,
            userName:    [currentUserData?.firstName, currentUserData?.lastName].filter(Boolean).join(" ")
                         || currentUserData?.name || currentUser.email,
            messages:    [],
            created:     serverTimestamp()
        });

        // Clear form
        ["ticketTitle","ticketDescription","ticketTried","ticketAsset","ticketDiscovered"]
            .forEach(id => { document.getElementById(id).value = ""; });
        document.getElementById("ticketCategory").value = "";
        document.getElementById("ticketImpact").value   = "Flere brukere";

        toast(`Sak ${ticketId} opprettet!`, "success");
        await loadTickets();
        window.switchView("tickets", document.querySelector('[data-view="tickets"]'));
    } catch (e) {
        console.error("Create ticket:", e);
        toast("Feil ved opprettelse av sak", "error");
    }
});

// ─── LOAD TICKETS ─────────────────────────────────────────────
async function loadTickets() {
    try {
        const q = userRole === "admin"
            ? collection(db, "tickets")
            : query(collection(db, "tickets"), where("userId", "==", currentUser.uid));

        const snapshot = await getDocs(q);
        allTickets = [];
        snapshot.forEach(s => allTickets.push({ id: s.id, ...s.data() }));

        sortTickets(allTickets);
        renderTickets(allTickets);
        updateDashboard(allTickets);
    } catch (e) {
        console.error("Load tickets:", e);
        toast("Kunne ikke laste saker", "error");
    }
}

// ─── SORT ─────────────────────────────────────────────────────
// Åpen (red) first → Pågår (yellow) → Lukket (green)
// Within same status: newest first
function sortTickets(arr) {
    const statusOrder = { "Åpen": 0, "Pågår": 1, "Lukket": 2 };
    arr.sort((a, b) => {
        const sO = (statusOrder[a.status] ?? 9) - (statusOrder[b.status] ?? 9);
        if (sO !== 0) return sO;
        const aT = a.created?.toDate?.()?.getTime() ?? 0;
        const bT = b.created?.toDate?.()?.getTime() ?? 0;
        return bT - aT; // newest first within same status
    });
}

// ─── RENDER TICKETS ───────────────────────────────────────────
function renderTickets(tickets) {
    const container  = document.getElementById("tickets-container");
    const emptyState = document.getElementById("empty-state");
    const countLabel = document.getElementById("ticketCountLabel");

    container.innerHTML = "";

    if (!tickets.length) {
        emptyState.classList.remove("hidden");
        countLabel.textContent = "Ingen saker";
        return;
    }
    emptyState.classList.add("hidden");
    countLabel.textContent = `${tickets.length} sak${tickets.length !== 1 ? "er" : ""}`;

    tickets.forEach(t => {
        const div = document.createElement("div");
        div.className = `ticket-card status-${(t.status || "åpen").toLowerCase()}`;

        const msgCount = (t.messages || []).length;
        const tidLabel = t.ticketId ? `<span class="ticket-id-label">${escapeHtml(t.ticketId)}</span>` : "";

        div.innerHTML = `
            <div class="ticket-main">
                <div class="ticket-top">
                    ${tidLabel}
                    <div class="ticket-title">${escapeHtml(t.title)}</div>
                </div>
                <div class="ticket-desc">${escapeHtml(t.description)}</div>
            </div>
            <div class="ticket-meta">
                <div class="ticket-badges">
                    ${badgeStatus(t.status)}
                    ${t.category ? badgeCategory(t.category) : ""}
                </div>
                <div style="display:flex;gap:10px;align-items:center;">
                    <span class="ticket-time">${formatDate(t.created)}</span>
                    ${msgCount > 0 ? `
                        <span class="ticket-msg-count">
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
                            </svg>
                            ${msgCount}
                        </span>` : ""}
                </div>
            </div>
        `;

        div.addEventListener("click", () => openModal(t.id));
        container.appendChild(div);
    });
}

// ─── FILTER ───────────────────────────────────────────────────
window.filterTickets = function () {
    const search   = (document.getElementById("searchInput")?.value || "").toLowerCase();
    const status   = document.getElementById("filterStatus")?.value  || "";
    const category = document.getElementById("filterCategory")?.value || "";

    const filtered = allTickets.filter(t => {
        // Search matches title OR ticketId
        const matchSearch = !search
            || t.title.toLowerCase().includes(search)
            || (t.ticketId || "").toLowerCase().includes(search);
        const matchStatus   = !status   || t.status === status;
        const matchCategory = !category || t.category === category;
        return matchSearch && matchStatus && matchCategory;
    });

    // Keep sort order within filter results
    sortTickets(filtered);
    renderTickets(filtered);
};

// ─── DASHBOARD ────────────────────────────────────────────────
function updateDashboard(tickets) {
    if (userRole !== "admin") return;
    document.getElementById("statOpen").textContent     = tickets.filter(t => t.status === "Åpen").length;
    document.getElementById("statProgress").textContent = tickets.filter(t => t.status === "Pågår").length;
    document.getElementById("statClosed").textContent   = tickets.filter(t => t.status === "Lukket").length;
    document.getElementById("statTotal").textContent    = tickets.length;
}

// ─── MODAL OPEN ───────────────────────────────────────────────
window.openModal = function (id) {
    const t = allTickets.find(x => x.id === id);
    if (!t) return;
    currentTicketId = id;

    // Ticket-ID
    document.getElementById("modal-ticket-id").textContent = t.ticketId || "";

    // Title
    document.getElementById("modal-title").textContent = t.title;

    // Meta badges
    document.getElementById("modal-meta").innerHTML =
        `${badgeStatus(t.status)}${t.category ? " " + badgeCategory(t.category) : ""}`;

    // Info grid
    const infoItems = [
        { label: "Opprettet",    value: formatDateFull(t.created) },
        { label: "Opprettet av", value: t.userName || t.userEmail || "—" },
        { label: "Oppdaget",     value: t.discovered ? formatDateFull(t.discovered) : "—" },
        { label: "Påvirkning",   value: t.impact || "—" },
        { label: "Berørt utstyr / sted", value: t.asset || "—" },
    ];
    document.getElementById("modal-info-grid").innerHTML = infoItems.map(i => `
        <div class="info-cell">
            <div class="info-cell-label">${escapeHtml(i.label)}</div>
            <div class="info-cell-value">${escapeHtml(i.value)}</div>
        </div>
    `).join("");

    // Description
    document.getElementById("modal-description").textContent = t.description || "—";

    // "Tried" section
    const triedWrap = document.getElementById("modal-tried-wrap");
    if (t.tried) {
        document.getElementById("modal-tried").textContent = t.tried;
        triedWrap.classList.remove("hidden");
    } else {
        triedWrap.classList.add("hidden");
    }

    // Admin controls
    const adminControls = document.getElementById("adminControls");
    if (userRole === "admin") {
        adminControls.classList.remove("hidden");
        document.getElementById("modalStatus").value = t.status;
    } else {
        adminControls.classList.add("hidden");
    }

    // Messages
    renderModalMessages(t.messages || []);

    document.getElementById("ticket-modal").classList.remove("hidden");
    setTimeout(() => document.getElementById("modalMsgInput").focus(), 60);
};

function renderModalMessages(messages) {
    const list = document.getElementById("modal-messages");
    list.innerHTML = "";
    if (!messages.length) {
        list.innerHTML = '<div class="no-messages">Ingen meldinger ennå</div>';
        return;
    }
    messages.forEach(m => {
        const div = document.createElement("div");
        div.className = `message-bubble ${m.sender}`;
        div.innerHTML = `
            <div class="message-inner">${escapeHtml(m.text)}</div>
            <div class="message-sender">${m.sender === "admin" ? "Support" : "Deg"} · ${formatDate(m.time)}</div>
        `;
        list.appendChild(div);
    });
    list.scrollTop = list.scrollHeight;
}

// ─── MODAL CLOSE ──────────────────────────────────────────────
window.closeModal = function () {
    document.getElementById("ticket-modal").classList.add("hidden");
    document.getElementById("modalMsgInput").value = "";
    currentTicketId = null;
};
document.getElementById("ticket-modal").addEventListener("click", function (e) {
    if (e.target === this) window.closeModal();
});

// ─── SEND MESSAGE ─────────────────────────────────────────────
window.sendModalMessage = async function () {
    if (!currentTicketId) return;
    const input = document.getElementById("modalMsgInput");
    const text  = input.value.trim();
    if (!text) return;

    const message = {
        text,
        sender: userRole === "admin" ? "admin" : "user",
        time:   new Date().toISOString()
    };
    try {
        await updateDoc(doc(db, "tickets", currentTicketId), { messages: arrayUnion(message) });
        input.value = "";
        const t = allTickets.find(x => x.id === currentTicketId);
        if (t) {
            if (!t.messages) t.messages = [];
            t.messages.push(message);
            renderModalMessages(t.messages);
        }
        renderTickets(allTickets);
        toast("Melding sendt", "success");
    } catch (e) {
        console.error("Send message:", e);
        toast("Kunne ikke sende melding", "error");
    }
};

// ─── CHANGE STATUS (admin) ────────────────────────────────────
window.changeStatusModal = async function () {
    if (userRole !== "admin" || !currentTicketId) return;
    const status = document.getElementById("modalStatus").value;
    try {
        await updateDoc(doc(db, "tickets", currentTicketId), { status });
        const t = allTickets.find(x => x.id === currentTicketId);
        if (t) t.status = status;
        // Refresh meta in modal header
        document.getElementById("modal-meta").innerHTML =
            `${badgeStatus(status)}${t?.category ? " " + badgeCategory(t.category) : ""}`;
        sortTickets(allTickets);
        renderTickets(allTickets);
        updateDashboard(allTickets);
        toast(`Status endret til "${status}"`, "success");
    } catch (e) {
        console.error("Change status:", e);
        toast("Feil ved statusendring", "error");
    }
};

// ─── DELETE (admin) ───────────────────────────────────────────
window.deleteTicketModal = async function () {
    if (userRole !== "admin" || !currentTicketId) return;
    const t = allTickets.find(x => x.id === currentTicketId);
    const label = t?.ticketId || "denne saken";
    if (!confirm(`Er du sikker på at du vil slette ${label}? Dette kan ikke angres.`)) return;
    try {
        await deleteDoc(doc(db, "tickets", currentTicketId));
        allTickets = allTickets.filter(x => x.id !== currentTicketId);
        renderTickets(allTickets);
        updateDashboard(allTickets);
        window.closeModal();
        toast("Sak slettet", "info");
    } catch (e) {
        console.error("Delete:", e);
        toast("Feil ved sletting", "error");
    }
};
