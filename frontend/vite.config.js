import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import { authConfig } from './src/authConfig.js'

// https://vite.dev/config/
export default defineConfig(({mode}) => {
  authConfig(loadEnv(mode, '.', 'VITE_COGNITO_'))
  return { plugins:[react()], optimizeDeps:{include:['pdf-lib']}, server:{ port:5173, strictPort:true } }
})
