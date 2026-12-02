import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { SuperchartsPage } from './components/SuperchartsPage'
import './supercharts.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <SuperchartsPage />
  </StrictMode>
)
