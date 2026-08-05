import { useEffect, useMemo, useState } from "react";

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const C = {
  bg: "#1c1c1e",
  sidebar: "#242426",
  toolbar: "#2c2c2e",
  surface: "#2c2c2e",
  surfaceHover: "#3a3a3c",
  border: "#3a3a3c",
  borderLight: "#48484a",
  accent: "#0a84ff",
  accentHover: "#409cff",
  text: "#f5f5f7",
  muted: "#8e8e93",
  danger: "#ff453a",
};

const css = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body, #root { height: 100%; }
  body {
    background: ${C.bg}; color: ${C.text};
    font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", sans-serif;
    font-size: 13px;
  }
  ::-webkit-scrollbar { width: 6px; }
  ::-webkit-scrollbar-track { background: transparent; }
  ::-webkit-scrollbar-thumb { background: #48484a; border-radius: 3px; }

  input[type=text] {
    background: ${C.bg}; border: 1px solid ${C.borderLight};
    border-radius: 6px; color: ${C.text}; font-size: 13px;
    padding: 6px 10px; outline: none;
  }
  input[type=text]:focus { border-color: ${C.accent}; }

  .sidebar-label {
    font-size: 10px; font-weight: 600; color: ${C.muted};
    padding: 14px 14px 5px; letter-spacing: 0.07em; text-transform: uppercase;
  }
  .sidebar-item {
    display: flex; align-items: center; gap: 10px;
    padding: 7px 14px; border-radius: 7px; cursor: pointer;
    color: ${C.muted}; font-size: 13px; margin: 0 6px;
    transition: background 0.1s, color 0.1s;
  }
  .sidebar-item:hover { background: ${C.surfaceHover}; color: ${C.text}; }
  .sidebar-item.active { background: ${C.accent}22; color: ${C.accent}; }

  .toolbar-btn {
    background: transparent; color: ${C.muted}; border: none;
    border-radius: 6px; padding: 5px 9px;
    display: flex; align-items: center; gap: 5px; font-size: 15px;
    cursor: pointer; transition: background 0.1s, color 0.1s;
    font-family: inherit;
  }
  .toolbar-btn:hover { background: ${C.surfaceHover}; color: ${C.text}; }
  .toolbar-btn.active { color: ${C.accent}; }

  .song-card {
    background: ${C.surface}; border: 1px solid ${C.border};
    border-radius: 10px; overflow: hidden; cursor: pointer;
    transition: border-color 0.12s, transform 0.12s;
    display: flex; flex-direction: column;
  }
  .song-card:hover { border-color: ${C.borderLight}; transform: translateY(-2px); }
  .song-card.selected { border-color: ${C.accent}; }

  .song-cover {
    width: 100%; aspect-ratio: 1/1; object-fit: cover;
    background: ${C.toolbar}; display: block;
  }

  .song-info { padding: 10px 12px 12px; flex: 1; display: flex; flex-direction: column; gap: 4px; }
  .song-title { font-size: 13px; font-weight: 500; color: ${C.text}; line-height: 1.3; }
  .song-meta { font-size: 11px; color: ${C.muted}; }
  .genre-pill {
    display: inline-block; font-size: 10px; font-weight: 600;
    letter-spacing: 0.04em; text-transform: uppercase;
    padding: 2px 6px; border-radius: 4px; margin: 1px 2px 0 0;
    background: ${C.bg}; color: ${C.muted}; border: 1px solid ${C.border};
  }

  .list-header {
    display: flex; align-items: center; gap: 10px;
    padding: 6px 16px; border-bottom: 1px solid ${C.border};
    background: ${C.toolbar}; position: sticky; top: 0; z-index: 5;
    font-size: 11px; color: ${C.muted};
  }
  .list-row {
    display: flex; align-items: center; gap: 12px;
    padding: 8px 16px; border-bottom: 1px solid ${C.border};
    cursor: pointer; transition: background 0.1s;
  }
  .list-row:hover { background: ${C.surfaceHover}; }
  .list-row.selected { background: ${C.accent}11; }
  .list-thumb {
    width: 36px; height: 36px; object-fit: cover;
    border-radius: 4px; background: ${C.toolbar}; flex-shrink: 0;
  }

  .player-overlay {
    position: fixed; inset: 0; background: #000000cc;
    display: flex; align-items: center; justify-content: center;
    z-index: 9999; padding: 24px;
  }
  .player-modal {
    background: ${C.surface}; border: 1px solid ${C.borderLight};
    border-radius: 14px; width: min(100%, 480px);
    box-shadow: 0 24px 64px #00000088;
    display: flex; flex-direction: column; overflow: hidden;
  }
  .player-header {
    display: flex; align-items: center; justify-content: space-between;
    padding: 14px 18px; border-bottom: 1px solid ${C.border}; flex-shrink: 0;
  }
  .player-audio { width: 100%; flex-shrink: 0; }
  .player-body { padding: 16px 18px 20px; }
  .player-close {
    background: ${C.surfaceHover}; border: 1px solid ${C.borderLight};
    color: ${C.text}; border-radius: 6px; padding: 5px 12px;
    cursor: pointer; font-size: 13px; font-family: inherit;
    transition: background 0.1s;
  }
  .player-close:hover { background: ${C.bg}; }

  .empty {
    display: flex; flex-direction: column; align-items: center;
    justify-content: center; gap: 10px; color: ${C.muted};
    padding: 60px 24px; text-align: center;
  }

  @media (max-width: 600px) {
    .layout-sidebar { display: none !important; }
  }
`;

const GENRE_COLORS = {
  Synthwave: "#0984e3", "Indie Pop": "#fd79a8", Funk: "#e17055",
  "Lo-fi": "#f7b731", Rock: "#6c5ce7", Jazz: "#81ecec",
  Pop: "#fdcb6e", "Hip-Hop": "#a29bfe", Electronic: "#74b9ff",
};

function GenrePill({ genre }) {
  const color = GENRE_COLORS[genre];
  return (
    <span className="genre-pill" style={color ? { background: color + "22", color, borderColor: color + "44" } : {}}>
      {genre}
    </span>
  );
}

function formatDuration(seconds) {
  if (!seconds) return "";
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function Music() {
  const [data, setData] = useState({ songs: [] });
  const [query, setQuery] = useState("");
  const [selectedSong, setSelectedSong] = useState(null);
  const [playing, setPlaying] = useState(null);
  const [loading, setLoading] = useState(true);
  const [viewMode, setViewMode] = useState("grid");
  const [activeArtist, setActiveArtist] = useState("All");

  useEffect(() => {
    document.title = "Music — Personal Server";
    fetch(`${API_BASE}/music`)
      .then(r => r.json())
      .then(d => setData(d))
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    let list = data.songs;
    if (activeArtist !== "All") list = list.filter(s => s.artist === activeArtist);
    if (query.trim()) {
      const q = query.toLowerCase();
      list = list.filter(s =>
        s.title.toLowerCase().includes(q) ||
        s.artist.toLowerCase().includes(q) ||
        s.album.toLowerCase().includes(q) ||
        s.genres?.some(g => g.toLowerCase().includes(q))
      );
    }
    return [...list].sort((a, b) => a.title.localeCompare(b.title));
  }, [data.songs, query, activeArtist]);

  function openPlayer(song) { setPlaying(song); }
  function closePlayer() { setPlaying(null); }

  return (
    <>
      <style>{css}</style>
      <div style={{ display: "flex", flexDirection: "column", height: "100vh", overflow: "hidden" }}>

        {/* ── Toolbar ── */}
        <div style={{
          background: C.toolbar, borderBottom: `1px solid ${C.border}`,
          padding: "8px 16px", display: "flex", alignItems: "center", gap: "10px", flexShrink: 0,
        }}>
          <button className="toolbar-btn" onClick={() => window.history.back()} title="Back">‹</button>
          <span style={{ fontSize: "15px" }}>🎵</span>
          <span style={{ fontWeight: "500", fontSize: "14px", color: C.text }}>Music</span>
          <div style={{ flex: 1 }} />
          <input
            type="text"
            placeholder="🔍  Search songs"
            value={query}
            onChange={e => setQuery(e.target.value)}
            style={{ width: "200px" }}
          />
          <button className={`toolbar-btn${viewMode === "grid" ? " active" : ""}`} onClick={() => setViewMode("grid")} title="Grid">⊞</button>
          <button className={`toolbar-btn${viewMode === "list" ? " active" : ""}`} onClick={() => setViewMode("list")} title="List">≡</button>
        </div>

        <div style={{ display: "flex", flex: 1, overflow: "hidden" }}>

          {/* ── Sidebar ── */}
          <div className="layout-sidebar" style={{
            width: "175px", background: C.sidebar,
            borderRight: `1px solid ${C.border}`,
            display: "flex", flexDirection: "column", flexShrink: 0, overflowY: "auto",
          }}>
            <div className="sidebar-label">Artists</div>
            {["All", ...data.artists].map(artist => (
              <div
                key={artist}
                className={`sidebar-item${activeArtist === artist ? " active" : ""}`}
                onClick={() => setActiveArtist(artist)}
              >
                <span style={{ fontSize: "13px" }}>
                  {artist === "All" ? "⊞" : "🎤"}
                </span>
                {artist}
              </div>
            ))}

            {selectedSong && (
              <>
                <div className="sidebar-label" style={{ marginTop: "8px" }}>Selected</div>
                <div style={{ padding: "0 14px 8px", color: C.muted, fontSize: "11px", lineHeight: 1.5 }}>
                  {selectedSong.title} — {selectedSong.artist}
                </div>
                <div
                  className="sidebar-item"
                  onClick={() => openPlayer(selectedSong)}
                >
                  <span>▶</span> Play
                </div>
              </>
            )}

            <div style={{ flex: 1 }} />
            <div style={{
              padding: "12px 14px", borderTop: `1px solid ${C.border}`,
              fontSize: "11px", color: C.muted,
            }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Songs</span>
                <strong style={{ color: C.text }}>{filtered.length}</strong>
              </div>
            </div>
          </div>

          {/* ── Main ── */}
          <div style={{ flex: 1, overflow: "auto", background: C.bg }}
            onClick={() => setSelectedSong(null)}
          >
            <div style={{
              padding: "7px 16px", borderBottom: `1px solid ${C.border}`,
              display: "flex", alignItems: "center", gap: "8px",
              background: C.bg, position: "sticky", top: 0, zIndex: 5,
            }}>
              <span style={{ fontSize: "12px", color: C.muted }}>
                {loading ? "Loading…" : `${filtered.length} song${filtered.length !== 1 ? "s" : ""}${activeArtist !== "All" ? ` by ${activeArtist}` : ""}`}
              </span>
              {query && (
                <button
                  onClick={() => setQuery("")}
                  style={{ background: "none", border: "none", color: C.muted, cursor: "pointer", fontSize: "13px", marginLeft: "4px" }}
                >
                  ✕ Clear
                </button>
              )}
            </div>

            {loading && (
              <div className="empty">
                <div style={{ fontSize: "36px" }}>🎵</div>
                <div>Loading songs…</div>
              </div>
            )}

            {!loading && filtered.length === 0 && (
              <div className="empty">
                <div style={{ fontSize: "40px" }}>🎵</div>
                <div style={{ fontSize: "14px", color: C.text, fontWeight: "500" }}>No songs found</div>
                <div>Try a different search or artist</div>
              </div>
            )}

            {/* ── Grid view ── */}
            {!loading && filtered.length > 0 && viewMode === "grid" && (
              <div style={{
                display: "grid",
                gridTemplateColumns: "repeat(auto-fill, minmax(160px, 1fr))",
                gap: "12px", padding: "16px",
              }}>
                {filtered.map(song => (
                  <div
                    key={song.id}
                    className={`song-card${selectedSong?.id === song.id ? " selected" : ""}`}
                    onClick={e => { e.stopPropagation(); setSelectedSong(song); }}
                    onDoubleClick={() => openPlayer(song)}
                  >
                    <img className="song-cover" src={`${API_BASE}${song.cover}`} alt={song.title} />
                    <div className="song-info">
                      <div className="song-title">{song.title}</div>
                      <div className="song-meta">{song.artist}</div>
                      <div style={{ marginTop: "4px" }}>
                        {song.genres?.slice(0, 2).map(g => <GenrePill key={g} genre={g} />)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {/* ── List view ── */}
            {!loading && filtered.length > 0 && viewMode === "list" && (
              <div>
                <div className="list-header">
                  <div style={{ width: "36px", flexShrink: 0 }} />
                  <span style={{ flex: 1 }}>Title</span>
                  <span style={{ width: "150px" }}>Artist</span>
                  <span style={{ width: "120px" }}>Album</span>
                  <span style={{ width: "50px" }}>Year</span>
                  <span style={{ width: "60px" }}>Time</span>
                </div>
                {filtered.map(song => (
                  <div
                    key={song.id}
                    className={`list-row${selectedSong?.id === song.id ? " selected" : ""}`}
                    onClick={e => { e.stopPropagation(); setSelectedSong(song); }}
                    onDoubleClick={() => openPlayer(song)}
                  >
                    <img className="list-thumb" src={`${API_BASE}${song.cover}`} alt={song.title} />
                    <span style={{ flex: 1, color: selectedSong?.id === song.id ? C.accent : C.text, fontWeight: "500" }}>
                      {song.title}
                    </span>
                    <span style={{ width: "150px", color: C.muted, fontSize: "12px" }}>{song.artist}</span>
                    <span style={{ width: "120px", color: C.muted, fontSize: "12px" }}>{song.album}</span>
                    <span style={{ width: "50px", color: C.muted, fontSize: "12px" }}>{song.year}</span>
                    <span style={{ width: "60px", color: C.muted, fontSize: "12px" }}>{formatDuration(song.duration)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* ── Detail panel ── */}
          {selectedSong && !playing && (
            <div style={{
              width: "220px", background: C.sidebar,
              borderLeft: `1px solid ${C.border}`,
              display: "flex", flexDirection: "column", flexShrink: 0,
              overflowY: "auto",
            }}>
              <img
                src={`${API_BASE}${selectedSong.cover}`}
                alt={selectedSong.title}
                style={{ width: "100%", aspectRatio: "1/1", objectFit: "cover", display: "block" }}
              />
              <div style={{ padding: "14px" }}>
                <div style={{ fontWeight: "500", fontSize: "14px", marginBottom: "4px" }}>{selectedSong.title}</div>
                <div style={{ fontSize: "12px", color: C.muted, marginBottom: "4px" }}>{selectedSong.artist}</div>
                <div style={{ fontSize: "12px", color: C.muted, marginBottom: "10px" }}>
                  {selectedSong.album}{selectedSong.year ? ` · ${selectedSong.year}` : ""} · {formatDuration(selectedSong.duration)}
                </div>
                <div style={{ marginBottom: "10px" }}>
                  {selectedSong.genres?.map(g => <GenrePill key={g} genre={g} />)}
                </div>
                <button
                  onClick={() => openPlayer(selectedSong)}
                  style={{
                    width: "100%", background: C.accent, color: "#fff",
                    border: "none", borderRadius: "8px", padding: "10px",
                    fontWeight: "500", fontSize: "14px", cursor: "pointer",
                    display: "flex", alignItems: "center", justifyContent: "center", gap: "7px",
                    fontFamily: "inherit",
                  }}
                >
                  ▶ Play
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ── Player modal ── */}
      {playing && (
        <div className="player-overlay" onClick={closePlayer}>
          <div className="player-modal" onClick={e => e.stopPropagation()}>
            <div className="player-header">
              <div>
                <div style={{ fontWeight: "500", fontSize: "15px" }}>{playing.title}</div>
                <div style={{ fontSize: "12px", color: C.muted, marginTop: "2px" }}>
                  {playing.artist} · {playing.album}{playing.year ? ` (${playing.year})` : ""}
                </div>
              </div>
              <button className="player-close" onClick={closePlayer}>✕ Close</button>
            </div>
            <audio
              className="player-audio"
              controls
              autoPlay
              controlsList="nodownload"
              src={`${API_BASE}${playing.stream}`}
            />
            <div className="player-body">
              <div style={{ fontSize: "12px", color: C.muted, lineHeight: 1.6 }}>
                {playing.genres?.join(", ")}
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
