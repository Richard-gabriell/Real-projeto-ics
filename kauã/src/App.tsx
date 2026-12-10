import { Routes, Route, useNavigate } from "react-router-dom";
import Layout from "./components/Layout/Layout";
import Home from "./pages/Home";
import Studio from "./pages/Studio";
import Library from "./pages/Library";
import Explore from "./pages/Explore";
import Learn from "./pages/Learn";
import Settings from "./pages/Settings";

function LibraryRoute() {
  const navigate = useNavigate();
  return <Library onOpenProject={() => navigate("/studio")} />;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Home />} />
        <Route path="studio" element={<Studio />} />
        <Route path="library" element={<LibraryRoute />} />
        <Route path="explore" element={<Explore onStartCreation={() => undefined} />} />
        <Route path="learn" element={<Learn />} />
        <Route path="settings" element={<Settings onSave={() => undefined} />} />
      </Route>
    </Routes>
  );
}
