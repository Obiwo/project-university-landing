// Nosotros y Contacto. Las dos páginas leen settings/multisection, que se edita en
// el panel (Multisección → Nosotros): la historia, las cifras y los datos de contacto.
// Si todavía no hay nada guardado, o la carga falla, se queda el contenido del HTML.
document.addEventListener("DOMContentLoaded", () => {
    const storyEl = document.getElementById("about-story");
    const figuresEl = document.getElementById("about-figures");
    const gridEl = document.getElementById("contact-grid");
    const noteEl = document.getElementById("contact-note");
    const live = [storyEl, figuresEl, gridEl, noteEl].filter(Boolean);
    if (!live.length || !window.firebase) return;

    // Las redes de siempre, por si en el panel se dejan en blanco
    const SOCIAL = {
        instagram: "https://www.instagram.com/projectuniversity_/",
        tiktok: "https://www.tiktok.com/@projectuniversity_",
    };

    const CHANNELS = {
        whatsapp: { label: "WhatsApp", text: "Escríbenos por WhatsApp.", cta: "Escribir" },
        email: { label: "Correo", text: "Para propuestas y colaboraciones.", cta: "Escribir" },
        instagram: { label: "Instagram", text: "Síguenos o escríbenos por mensaje directo.", cta: "Abrir" },
        tiktok: { label: "TikTok", text: "Lo último de la comunidad, en vídeo.", cta: "Abrir" },
        phone: { label: "Teléfono", text: "Llámanos.", cta: "Llamar" },
    };

    const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");
    const isHttps = (value) => /^https:\/\/\S+$/i.test(value);
    const digitsOf = (value) => value.replace(/\D/g, "");

    // "34600111222" → "+34 600 111 222". Otros prefijos se quedan sin agrupar.
    const prettyPhone = (digits) =>
        /^34\d{9}$/.test(digits) ? `+34 ${digits.slice(2, 5)} ${digits.slice(5, 8)} ${digits.slice(8)}` : `+${digits}`;

    // Nombre de la cuenta a partir del enlace: instagram.com/cuenta/ y tiktok.com/@cuenta
    const handleOf = (url) => {
        try {
            const name = (new URL(url).pathname.split("/").filter(Boolean)[0] || "").replace(/^@/, "");
            return /^[\w.]{1,30}$/.test(name) ? `@${name}` : "";
        } catch {
            return "";
        }
    };

    // En el panel, WhatsApp admite un enlace o un número (con o sin el 34 delante)
    const whatsapp = (value) => {
        if (isHttps(value)) {
            const number = /^https:\/\/wa\.me\/(\d{9,15})\b/i.exec(value);
            return { href: value, name: number ? prettyPhone(number[1]) : "WhatsApp" };
        }
        let digits = digitsOf(value);
        if (digits.length === 9) digits = `34${digits}`;
        if (digits.length < 10 || digits.length > 15) return null;
        return { href: `https://wa.me/${digits}`, name: prettyPhone(digits) };
    };

    const social = (key, value) => {
        const href = isHttps(value) ? value : SOCIAL[key];
        return { href, name: handleOf(href) || CHANNELS[key].label };
    };

    // Canales en el orden en que salen. Los que no están rellenos no aparecen.
    const channelsOf = (contact) => {
        const email = text(contact.email, 120);
        const phone = text(contact.phone, 40);
        const phoneDigits = digitsOf(phone);
        return [
            ["whatsapp", whatsapp(text(contact.whatsapp, 80))],
            ["email", /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? { href: `mailto:${email}`, name: email } : null],
            ["instagram", social("instagram", text(contact.instagram, 300))],
            ["tiktok", social("tiktok", text(contact.tiktok, 300))],
            [
                "phone",
                phoneDigits.length >= 9 && phoneDigits.length <= 15
                    ? { href: `tel:${phone.startsWith("+") ? "+" : ""}${phoneDigits}`, name: phone }
                    : null,
            ],
        ]
            .filter(([, channel]) => channel)
            .map(([key, channel]) => ({ ...CHANNELS[key], ...channel }));
    };

    const el = (tag, className, content) => {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (content) node.textContent = content;
        return node;
    };

    const channelCard = (channel) => {
        const card = el("a", "about-card");
        card.href = channel.href;
        if (isHttps(channel.href)) {
            card.target = "_blank";
            card.rel = "noopener noreferrer";
        }
        const button = el("span", "btn btn-on-black", channel.cta);
        const arrow = el("img");
        arrow.src = "assets/arrow-black.svg";
        arrow.alt = "";
        arrow.width = 22;
        arrow.height = 22;
        button.append(arrow);
        // Un correo es largo: va en letra más pequeña y, si no cabe, se parte por la arroba
        const name = el("h2", channel.name.length > 20 ? "is-long" : "");
        const at = channel.name.indexOf("@");
        if (at > 0) name.append(channel.name.slice(0, at), el("wbr"), channel.name.slice(at));
        else name.textContent = channel.name;
        card.append(el("p", "eyebrow", channel.label.toUpperCase()), name, el("p", "", channel.text), button);
        return card;
    };

    const renderStory = (story) => {
        const paragraphs = story.split(/\n\s*\n/).map((item) => item.trim()).filter(Boolean);
        if (!paragraphs.length) return;
        storyEl.replaceChildren(...paragraphs.map((item) => el("p", "", item)));
    };

    const renderFigures = (figures) => {
        const shown = (Array.isArray(figures) ? figures : [])
            .map((figure) => ({ label: text(figure && figure.label, 40), value: text(figure && figure.value, 24) }))
            .filter((figure) => figure.label && figure.value)
            .slice(0, 6);
        if (!shown.length) return;
        figuresEl.replaceChildren(
            ...shown.map((figure) => {
                const item = el("div", "about-figure");
                item.append(el("p", "about-figure-value", figure.value), el("p", "eyebrow", figure.label.toUpperCase()));
                return item;
            })
        );
        figuresEl.hidden = false;
    };

    const renderContact = (contact) => {
        gridEl.replaceChildren(...channelsOf(contact).map(channelCard));
        const note = text(contact.address, 200);
        if (noteEl && note) {
            noteEl.replaceChildren(el("p", "contact-note", note));
            noteEl.hidden = false;
        }
    };

    const load = async () => {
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
        const snapshot = await firebase.firestore().collection("settings").doc("multisection").get();
        return snapshot.exists ? snapshot.data() || {} : null;
    };

    // Sin conexión, Firestore puede tardar en rendirse: a los 4 s se queda lo del HTML
    const giveUp = new Promise((resolve) => setTimeout(() => resolve(null), 4000));

    live.forEach((node) => node.classList.add("is-loading"));
    Promise.race([load(), giveUp])
        .then((about) => {
            if (!about) return;
            if (storyEl) renderStory(text(about.story, 8000));
            if (figuresEl) renderFigures(about.figures);
            if (gridEl) renderContact(about.contact && typeof about.contact === "object" ? about.contact : {});
        })
        .catch(() => {})
        .finally(() => live.forEach((node) => node.classList.remove("is-loading")));
});
