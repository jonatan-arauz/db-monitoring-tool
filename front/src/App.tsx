import { Navigate, Route, Routes } from "react-router-dom"
import { AuthProvider } from "./context/AuthProvider"
import { ThemeProvider } from "./context/ThemeProvider"
import { useAuth } from "./hooks/useAuth"
import ConnectPage from "./pages/ConnectPage"
import DashboardPage from "./pages/DashboardPage"
import NotFoundPage from "./pages/NotFoundPage"

function Protected({ children }: { children: React.ReactNode }) {
  const { session } = useAuth()
  return session ? <>{children}</> : <Navigate to="/" replace />
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <Routes>
          <Route path="/" element={<ConnectPage />} />
          <Route path="/dashboard" element={<Protected><DashboardPage /></Protected>} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AuthProvider>
    </ThemeProvider>
  )
}
