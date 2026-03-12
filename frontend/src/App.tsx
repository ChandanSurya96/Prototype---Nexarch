import { NavLink, Route, Routes } from "react-router-dom";
import { useEffect, useState } from "react";
import { api } from "./api";
import HomePage from "./pages/HomePage";
import DiscoveryPage from "./pages/DiscoveryPage";
import ProfilePage from "./pages/ProfilePage";
import StockPage from "./pages/StockPage";
import UserSearchPage from "./pages/UserSearchPage";

const STORAGE_KEY = "stonks.activeUser";
const THEME_KEY = "nexarch.theme";
type Theme = "light" | "dark";

function App() {
  const [activeUser, setActiveUser] = useState<string>(() => localStorage.getItem(STORAGE_KEY) || "");
  const [usernameInput, setUsernameInput] = useState(activeUser);
  const [userLoading, setUserLoading] = useState(false);
  const [error, setError] = useState("");
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") return saved;
    return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  });

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  async function handleUserSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    const username = usernameInput.trim().toLowerCase();
    if (!username) {
      setError("Enter a username");
      return;
    }

    try {
      setUserLoading(true);
      await api.createUser(username);
      setActiveUser(username);
      localStorage.setItem(STORAGE_KEY, username);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create/load user");
    } finally {
      setUserLoading(false);
    }
  }

  function logout() {
    setActiveUser("");
    setUsernameInput("");
    localStorage.removeItem(STORAGE_KEY);
  }

  function toggleTheme() {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <p className="eyebrow">Transparent Social Investing</p>
          <h1>Nexarch</h1>
        </div>

        <div className="topbar-actions">
          <form className="username-form" onSubmit={handleUserSubmit}>
            <input
              value={usernameInput}
              onChange={(e) => setUsernameInput(e.target.value)}
              placeholder="Enter username"
              aria-label="Username"
            />
            <button type="button" className="ghost theme-toggle" onClick={toggleTheme}>
              {theme === "dark" ? "Light Theme" : "Dark Theme"}
            </button>
            <button type="submit" disabled={userLoading}>
              {userLoading ? "Loading..." : "Load Profile"}
            </button>
            {activeUser ? (
              <button type="button" className="ghost" onClick={logout}>
                Sign Out
              </button>
            ) : null}
          </form>
          <NavLink to="/profile" className="profile-badge" aria-label="Profile">
            {activeUser ? activeUser.slice(0, 1).toUpperCase() : "P"}
          </NavLink>
        </div>
      </header>

      {error ? <p className="error-banner">{error}</p> : null}

      <nav className="tabs">
        <NavLink to="/" end>
          Home
        </NavLink>
        <NavLink to="/discover">Discover</NavLink>
        <NavLink to="/users">User Search</NavLink>
      </nav>

      <main>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/discover" element={<DiscoveryPage activeUser={activeUser} />} />
          <Route path="/stock/:exchange/:ticker" element={<StockPage activeUser={activeUser} />} />
          <Route path="/profile" element={<ProfilePage activeUser={activeUser} />} />
          <Route path="/users" element={<UserSearchPage activeUser={activeUser} />} />
        </Routes>
      </main>
    </div>
  );
}

export default App;
