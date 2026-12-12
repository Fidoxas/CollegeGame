(() => {
  /**
   * Lista wszystkich wersji gier.
   * Aby dodać kolejną wersję, utwórz folder np. versions/v2/ i dopisz obiekt do tablicy GAME_VERSIONS.
   */
  const GAME_VERSIONS = [
    {
      id: "v1",
      number: 1,
      title: "NEON DROP — Etap 1",
      subtitle: "Bazowy silnik gry i architektura pętli",
      description:
        "Implementacja fundamentów gry w czystym HTML5 Canvas i JavaScript: deterministyczna pętla czasowa (delta-time), detekcja kolizji AABB, proceduralna generacja segmentów platform oraz synteza efektów dźwiękowych w Web Audio API.",
      features: [
        "Silnik 2D: grawitacja, tarcie, skalowanie HiDPI (devicePixelRatio) i system cząsteczek",
        "Proceduralny generator rzędów: platformy stałe, kruche (timer), taśmy i sekcje kolców",
        "Pętla nagród i persystencja: system combo, power-upy (Tarcza, Slow-Mo) oraz zapis rekordu w localStorage"
      ],
      tags: ["HTML5 Canvas", "Delta-Time", "AABB", "Web Audio API"],
      path: "versions/v1/index.html",
      storageKey: "neonDropHighScore_v1",
      accent: "#38e8ff"
    },
    {
      id: "v2",
      number: 2,
      title: "NEON OVERDRIVE — Etap 2",
      subtitle: "Rozszerzona geometria kolizji, krzywa trudności i system Roguelike",
      description:
        "Rozbudowa silnika o zróżnicowane bryły kolizyjne (koła z pędem stycznym, wirniki, skośne rampy, zderzaki), parametryczną krzywą trudności zależną od głębokości z budżetem zagrożeń oraz modularny system progresji budujący stan specjalny (Faza pod Spacją) od zera.",
      features: [
        "Fizyka i geometria: kolizje okrąg–okrąg oraz okrąg–odcinek (wirujące belki, pochylnie, piły)",
        "Balans i UX: krzywa trudności oparta o głębokość, globalny limit zagrożeń, dynamiczny zoom-out kamery i wskaźniki zagrożeń poza ekranem",
        "Progresja Roguelike: zbieranie XP, draft 1 z 3 kart oraz kompozycja efektów pod jednym przyciskiem Spacji (przenikanie, nieśmiertelność, skok, teleport, fala, tarcza)"
      ],
      tags: ["Geometria kolizji", "Krzywa trudności", "Dynamic Camera", "Roguelike"],
      path: "versions/v2/index.html",
      storageKey: "neonDropHighScore_v2",
      accent: "#ff3e9d"
    },
    {
      id: "v3",
      number: 3,
      title: "NEON ABYSS — Etap 3",
      subtitle: "System biomów (modyfikatory fizyki) i Boss FSM",
      description:
        "Rozszerzenie gry o cykliczne strefy głębokości ze zmiennymi parametrami fizyki (grawitacja, prądy wiatru) oraz przeciwników typu Mini-Boss sterowanych automatem skończonym (Finite State Machine) z fazami celowania, ostrzału i uników.",
      features: [
        "3 strefy głębokości: Cyber-Szyb, Strefa Wiatru (niższa grawitacja + wektor wiatru) oraz Reaktor",
        "Strażnik Strefy (FSM): stany ENTERING → AIMING → FIRING → SWEEP, pasek HP oraz interakcja z Fazą",
        "Pełna integracja z silnikiem Etapu 2: dynamiczny zoom-out, krzywa głębokości i roguelike pod Spacją"
      ],
      tags: ["Finite State Machine", "Biomy", "Pola sił", "Boss Fight"],
      path: "versions/v3/index.html",
      storageKey: "neonDropHighScore_v3",
      accent: "#34d399"
    },
    {
      id: "v4",
      number: 4,
      title: "NEON VERSUS — Etap 4",
      subtitle: "Architektura wieloinstancyjna 2P Split-Screen i deterministyczny Seed",
      description:
        "Refaktoryzacja silnika do postaci izolowanej klasy FallerInstance uruchamiającej dwie niezależne plansze w jednym cyklu renderowania. Wspólny generator PRNG (Mulberry32) gwarantuje identyczny układ przeszkód dla obu graczy.",
      features: [
        "Wieloinstancyjność OOP: 2 niezależne światy 1v1 (A/D + Spacja vs ←/→ + Enter) na jednym ekranie",
        "Deterministyczny PRNG (Mulberry32): wspólny Seed mapy zapewniający sprawiedliwe warunki rywalizacji",
        "Interakcja między instancjami: aktywacja Fazy wysyła piłę sabotażową na planszę przeciwnika"
      ],
      tags: ["Split-Screen 1v1", "OOP Multi-Instance", "Seeded PRNG", "Sabotaż"],
      path: "versions/v4/index.html",
      storageKey: null,
      accent: "#ffb84d"
    }
  ];

  const grid = document.getElementById("versionsGrid");
  const versionCountEl = document.getElementById("versionCount");

  function getSavedScore(key) {
    if (!key) return 0;
    try {
      return Number(localStorage.getItem(key) || 0);
    } catch {
      return 0;
    }
  }

  function formatVersionCount(count) {
    if (count === 1) return "1 wersja";
    if (count >= 2 && count <= 4) return `${count} wersje`;
    return `${count} wersji`;
  }

  function renderVersions() {
    versionCountEl.textContent = formatVersionCount(GAME_VERSIONS.length);
    grid.innerHTML = "";

    for (const ver of GAME_VERSIONS) {
      const best = getSavedScore(ver.storageKey);
      const card = document.createElement("article");
      card.className = "version-card";
      if (ver.accent) {
        card.style.setProperty("--card-accent", ver.accent);
      }

      const featuresHtml = (ver.features || [])
        .map((item) => `<li>${item}</li>`)
        .join("");

      const tagsHtml = (ver.tags || [])
        .map((tag) => `<span class="tag">${tag}</span>`)
        .join("");

      card.innerHTML = `
        <div class="card-top">
          <span class="version-pill">Wersja ${ver.number}</span>
          <span class="record-pill">🏆 Rekord: ${best}</span>
        </div>

        <div>
          <h3 class="card-title">${ver.title}</h3>
          <div class="card-subtitle">${ver.subtitle}</div>
        </div>

        <p class="card-desc">${ver.description}</p>

        ${featuresHtml ? `<ul class="card-features">${featuresHtml}</ul>` : ""}

        ${tagsHtml ? `<div class="tag-row">${tagsHtml}</div>` : ""}

        <a class="play-btn" href="${ver.path}">
          ▶ GRAJ W WERSJĘ ${ver.number}
        </a>
      `;

      grid.appendChild(card);
    }

    // Slot zapowiadający kolejne wersje
    const comingSoon = document.createElement("article");
    comingSoon.className = "placeholder-card";
    comingSoon.innerHTML = `
      <div class="placeholder-icon">+</div>
      <h3>Wersja ${GAME_VERSIONS.length + 1} już wkrótce</h3>
      <p>Kolejna odsłona gry z nowymi mechanikami pojawi się w tym miejscu.</p>
    `;
    grid.appendChild(comingSoon);
  }

  renderVersions();
})();
