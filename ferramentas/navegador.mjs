// Acha um Edge/Chrome/Chromium instalado para o Playwright usar (não baixa navegador).
import { existsSync } from 'node:fs';

export function navegador() {
  const pf = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean);
  const candidatos = [
    process.env.CHROMIUM,
    ...pf.flatMap((b) => [`${b}/Microsoft/Edge/Application/msedge.exe`, `${b}/Google/Chrome/Application/chrome.exe`]),
    '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome-stable',
  ];
  const achado = candidatos.find((p) => p && existsSync(p));
  if (!achado) throw new Error('Nenhum Edge, Chrome ou Chromium encontrado. Defina CHROMIUM com o caminho do navegador.');
  return achado;
}
