// src/main.jsx
import { createRoot } from 'react-dom/client'

import App from './ui/App.jsx'
import { localStorageTodos } from './infrastructure/localStorageTodos.js'

createRoot(document.getElementById('root')).render(<App repository={localStorageTodos} />)
