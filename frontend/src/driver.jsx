// kargo app (conductores) a pantalla completa: entrada del APK de Android (Capacitor)
import React from 'react'
import ReactDOM from 'react-dom/client'
import KargoApp from './pages/KargoApp.jsx'
import '@fontsource-variable/dm-sans'
import './styles.css'

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <KargoApp standalone />
  </React.StrictMode>
)
