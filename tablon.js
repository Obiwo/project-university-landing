// Muro público del tablón. Solo anuncios publicados y el contacto que el autor eligió mostrar.
document.addEventListener("DOMContentLoaded", () => {
    const searchForm = document.getElementById("tablon-search");
    const queryInput = document.getElementById("tablon-q");
    const clearButton = document.getElementById("tablon-clear");
    const filtersEl = document.getElementById("tablon-filters");
    const meta = document.getElementById("tablon-meta");
    const status = document.getElementById("tablon-status");
    const retry = document.getElementById("tablon-retry");
    const list = document.getElementById("tablon-list");

    const CHANNELS = {
        whatsapp: "WhatsApp",
        email: "Email",
        instagram: "Instagram",
    };

    let posts = [];
    let categories = [];
    let categoryId = "";

    searchForm.addEventListener("submit", (event) => event.preventDefault());
    queryInput.addEventListener("input", () => {
        clearButton.hidden = queryInput.value === "";
        render();
    });
    clearButton.addEventListener("click", () => {
        queryInput.value = "";
        clearButton.hidden = true;
        queryInput.focus();
        render();
    });
    filtersEl.addEventListener("click", (event) => {
        const button = event.target.closest("button[data-category]");
        if (!button) return;
        categoryId = button.dataset.category;
        renderFilters();
        render();
    });
    retry.addEventListener("click", load);

    load();

    async function load() {
        status.hidden = false;
        status.textContent = "Cargando anuncios…";
        retry.hidden = true;
        list.replaceChildren();
        meta.textContent = "";
        if (!window.firebase) {
            fail();
            return;
        }
        try {
            if (!firebase.apps.length) {
                firebase.initializeApp({
                    apiKey: "AIzaSyDdM2Y3FrkKxkXppk7SmUAWWmOV5aay8fo",
                    authDomain: "project-university-fire.firebaseapp.com",
                    projectId: "project-university-fire",
                    storageBucket: "project-university-fire.firebasestorage.app",
                    messagingSenderId: "1084197803636",
                    appId: "1:1084197803636:web:10dfc754c924af1a8be321",
                });
            }
            const db = firebase.firestore();
            const [postSnap, categorySnap] = await Promise.all([
                db.collection("tablon_posts").where("status", "==", "publicado").get(),
                db.collection("tablon_categories").get(),
            ]);
            categories = categorySnap.docs
                .map((item) => ({
                    id: item.id,
                    name: item.data().name || "",
                    order: typeof item.data().order === "number" ? item.data().order : 0,
                }))
                .filter((item) => item.name)
                .sort((a, b) => a.order - b.order || a.name.localeCompare(b.name, "es"));
            posts = postSnap.docs
                .map(mapPost)
                .filter((item) => item.title && item.shownValue && CHANNELS[item.shownContact])
                .sort((a, b) => b.createdAt - a.createdAt);
            status.hidden = true;
            renderFilters();
            render();
        } catch (err) {
            console.error("Error al cargar el tablón:", err);
            fail();
        }
    }

    function mapPost(item) {
        const data = item.data() || {};
        const createdAt = data.createdAt && typeof data.createdAt.toMillis === "function" ? data.createdAt.toMillis() : 0;
        return {
            id: item.id,
            title: data.title || "",
            body: data.body || "",
            categoryId: data.categoryId || "",
            authorName: data.authorName || "",
            shownContact: data.shownContact || "",
            shownValue: data.shownValue || "",
            degree: data.degree || "",
            center: data.center || "",
            course: data.course || "",
            createdAt,
        };
    }

    function renderFilters() {
        const buttons = [{ id: "", name: "Todas" }, ...categories];
        filtersEl.innerHTML = buttons
            .map(
                (item) =>
                    `<button type="button" data-category="${esc(item.id)}" aria-pressed="${item.id === categoryId ? "true" : "false"}">${esc(item.name)}</button>`
            )
            .join("");
    }

    function render() {
        const term = normalize(queryInput.value.trim());
        const visible = posts.filter((post) => {
            if (categoryId && post.categoryId !== categoryId) return false;
            if (!term) return true;
            return normalize([post.title, post.body, post.authorName, post.degree, post.center, post.course, categoryName(post)].join(" ")).includes(term);
        });
        list.setAttribute("aria-busy", "false");
        if (!visible.length) {
            meta.textContent = "";
            const message = posts.length ? "No hay anuncios que coincidan con tu búsqueda." : "Todavía no hay anuncios publicados.";
            list.innerHTML = `<p class="tablon-empty">${message}</p>`;
            return;
        }
        meta.textContent = visible.length === 1 ? "1 anuncio" : `${visible.length} anuncios`;
        list.innerHTML = visible.map(card).join("");
    }

    function card(post) {
        const metaLine = [post.degree, post.center, post.course].filter(Boolean).join(" · ");
        return `<article class="tablon-card">
            <header class="tablon-card-head">
                <span>${esc(categoryName(post))}</span>
                <time datetime="${post.createdAt ? new Date(post.createdAt).toISOString() : ""}">${esc(formatDate(post.createdAt))}</time>
            </header>
            <div class="tablon-card-body">
                <h2>${esc(post.title)}</h2>
                <p>${esc(post.body)}</p>
                ${metaLine ? `<p class="tablon-context">${esc(metaLine)}</p>` : ""}
                <footer>
                    <span>${esc(post.authorName)}</span>
                    <a class="tablon-contact" href="${esc(contactHref(post))}" target="_blank" rel="noopener noreferrer">${esc(CHANNELS[post.shownContact])}</a>
                </footer>
            </div>
        </article>`;
    }

    function categoryName(post) {
        return categories.find((item) => item.id === post.categoryId)?.name || "Anuncio";
    }

    function contactHref(post) {
        if (post.shownContact === "whatsapp") return `https://wa.me/${post.shownValue}`;
        if (post.shownContact === "email") return `mailto:${post.shownValue}`;
        return `https://instagram.com/${encodeURIComponent(post.shownValue)}`;
    }

    function formatDate(millis) {
        if (!millis) return "";
        return new Date(millis).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric" });
    }

    function fail() {
        status.hidden = false;
        status.textContent = "No se pudieron cargar los anuncios.";
        retry.hidden = false;
        list.setAttribute("aria-busy", "false");
    }

    function normalize(text) {
        return (text || "")
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "");
    }

    function esc(value) {
        return String(value ?? "")
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }
});
