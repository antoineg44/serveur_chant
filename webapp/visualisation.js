const WEBAPP_CONFIG = window.WEBAPP_CONFIG || {};
const BASE_URL = WEBAPP_CONFIG.BASE_URL || '';
const VISUALISATION_API_URL = WEBAPP_CONFIG.EXPLORER_API || `${BASE_URL}webapp/api/explorer.php`;
const REMOTE_VIEWER_URL = WEBAPP_CONFIG.VIEWER_URL || `${BASE_URL}components/viewer/viewer.html`;
const REMOTE_MUSICXML_VIEWER_URL = WEBAPP_CONFIG.MUSICXML_VIEWER_URL || `${BASE_URL}components/musicxml/index.html`;
const REMOTE_PDF_ROOT = WEBAPP_CONFIG.PDF_ROOT || `${BASE_URL}pdf/`;
const PROGRAMME_API_URL = WEBAPP_CONFIG.PROGRAMME_API || `${BASE_URL}webapp/api/programme.php`;

let currentRelativePdfPath = '';
let currentProgram = null;
let currentProgramEntryIndex = -1;
let isDirectMode = false;
let isNextChantLoading = false;
let isSidebarHidden = document.querySelector('.layout')?.classList.contains('is-sidebar-hidden') ?? false;
let isProgramSidebarHidden = false;
let hasProgramSidebar = false;

function shouldShowSidebarOnLoad() {
  const params = new URLSearchParams(window.location.search);
  return params.get('folderPanel') === 'visible';
}

function setSidebarHidden(hidden) {
  const layout = document.querySelector('.layout');
  const toggleButton = document.getElementById('sidebar-toggle');
  const floatingButton = document.getElementById('sidebar-toggle-floating');

  isSidebarHidden = Boolean(hidden);
  layout.classList.toggle('is-sidebar-hidden', isSidebarHidden);
  toggleButton.setAttribute('aria-expanded', String(!isSidebarHidden));
  floatingButton.setAttribute('aria-expanded', String(!isSidebarHidden));
  toggleButton.textContent = isSidebarHidden ? 'Afficher' : 'Masquer';
  floatingButton.hidden = !isSidebarHidden;
}

function toggleSidebar() {
  setSidebarHidden(!isSidebarHidden);
}

function setProgramSidebarHidden(hidden) {
  const programSidebar = document.getElementById('program-sidebar');
  const toggleButton = document.getElementById('program-toggle');
  const floatingButton = document.getElementById('program-toggle-floating');

  if (!programSidebar || !toggleButton || !floatingButton) {
    return;
  }

  isProgramSidebarHidden = Boolean(hidden);
  programSidebar.classList.toggle('is-hidden', isProgramSidebarHidden);
  toggleButton.setAttribute('aria-expanded', String(!isProgramSidebarHidden));
  floatingButton.setAttribute('aria-expanded', String(!isProgramSidebarHidden));
  toggleButton.textContent = isProgramSidebarHidden ? 'Afficher' : 'Masquer';
  floatingButton.hidden = !hasProgramSidebar || !isProgramSidebarHidden;
  updateNextChantButton();
}

function toggleProgramSidebar() {
  setProgramSidebarHidden(!isProgramSidebarHidden);
}

function showProgramSidebarFromFloating() {
  setProgramSidebarHidden(false);
  setSidebarHidden(true);
}

function showFolderSidebarFromFloating() {
  setSidebarHidden(false);
  if (hasProgramSidebar) {
    setProgramSidebarHidden(true);
  }
}

function showMessage(message) {
  const box = document.getElementById('message');
  const text = document.getElementById('message-text');
  box.classList.add('is-visible');
  text.textContent = message;
}

function hideMessage() {
  const box = document.getElementById('message');
  box.classList.remove('is-visible');
}

function cleanPath(value) {
  return String(value || '')
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/');
}

function decodeProgramLine(value) {
  return String(value || '').replaceAll('Â£', '£').trim();
}

function splitProgramLines(text) {
  const raw = String(text || '');
  const normalized = raw.replaceAll('\r\n', '\n').replaceAll('\r', '\n');
  return normalized.split('\n');
}

function resolveProgrammeId() {
  const params = new URLSearchParams(window.location.search);
  return (params.get('programmeId') || '').trim();
}

function resolveProgramUrl() {
  const params = new URLSearchParams(window.location.search);
  const rawProgram = (params.get('programme') || '').trim();

  if (!rawProgram) {
    return '';
  }

  try {
    if (/^https?:\/\//i.test(rawProgram)) {
      return new URL(rawProgram).toString();
    }

    const normalized = rawProgram.startsWith('/') ? rawProgram.slice(1) : rawProgram;
    return new URL(normalized, `${window.location.origin}/`).toString();
  } catch (error) {
    return '';
  }
}

function redirectToLogin() {
  const returnUrl = encodeURIComponent(`${window.location.pathname}${window.location.search}${window.location.hash}`);
  window.location.replace(`./connexion.php?return=${returnUrl}`);
}

function getRelativePathFromPdfUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }

  try {
    const parsed = new URL(raw);
    const path = decodeURIComponent(parsed.pathname || '');
    const markerIndex = path.toLowerCase().indexOf('/pdf/');
    if (markerIndex >= 0) {
      return cleanPath(path.slice(markerIndex + 5));
    }
    return cleanPath(path);
  } catch (error) {
    const withoutOrigin = raw.replace(/^https?:\/\/[^/]+/i, '');
    const markerIndex = withoutOrigin.toLowerCase().indexOf('/pdf/');
    if (markerIndex >= 0) {
      return cleanPath(withoutOrigin.slice(markerIndex + 5));
    }
    return cleanPath(withoutOrigin);
  }
}

function parseProgramText(programText) {
  const lines = splitProgramLines(programText);
  const entries = [];

  let date = '';
  let lieu = '';
  let occasion = '';

  const header = decodeProgramLine(lines[0] || '');
  if (header) {
    const infos = header.split('£');
    if (infos.length >= 3) {
      date = infos[0]?.trim() || '';
      lieu = infos[1]?.trim() || '';
      occasion = infos[2]?.trim() || '';
    }
  }

  for (let i = 0; i < lines.length; i += 1) {
    const line = decodeProgramLine(lines[i]);
    if (!line) {
      continue;
    }

    const partMatch = line.match(/^\[(.+)\]$/);
    if (partMatch) {
      entries.push({
        type: 'partie',
        name: partMatch[1].trim() || 'Partie',
      });
      continue;
    }

    if (!line.startsWith('#')) {
      continue;
    }

    const name = line.slice(1).trim() || 'Chant';
    let path = '';

    if (i + 1 < lines.length) {
      const nextLine = decodeProgramLine(lines[i + 1]);
      if (/^path\s*=\s*/i.test(nextLine)) {
        path = cleanPath(nextLine.replace(/^path\s*=\s*/i, '').trim());
        i += 1;
      }
    }

    entries.push({
      type: 'chant',
      name,
      path,
    });
  }

  return {
    date,
    lieu,
    occasion,
    entries,
  };
}

function parseProgramJson(programJson) {
  const parsed = JSON.parse(programJson);
  const entries = Array.isArray(parsed.chants)
    ? parsed.chants
      .filter((entry) => entry && (entry.type === 'partie' || entry.type === 'chant' || entry.type === 'texte'))
      .map((entry) => ({
        type: entry.type,
        name: String(entry.name || '').trim() || (entry.type === 'partie' ? 'Partie' : (entry.type === 'texte' ? 'Texte' : 'Chant')),
        path: entry.type === 'chant' ? cleanPath(entry.path || '') : '',
        contenu: entry.type === 'texte' ? String(entry.contenu || '') : '',
        reponse: entry.type === 'partie' && (entry.reponse === true || entry.reponse === 1 || entry.reponse === '1'),
      }))
    : [];

  return {
    date: String(parsed.date || '').trim(),
    lieu: String(parsed.lieu || '').trim(),
    occasion: String(parsed.occasion || '').trim(),
    entries,
  };
}

function getProgramTitle(programData, fallbackUrl) {
  const date = String(programData.date || '').trim();
  const lieu = String(programData.lieu || '').trim();

  if (date && lieu) {
    return `${date} a ${lieu}`;
  }

  if (lieu) {
    return lieu;
  }

  if (date) {
    return date;
  }

  try {
    const parsedUrl = new URL(fallbackUrl);
    const fileName = decodeURIComponent(parsedUrl.pathname.split('/').pop() || 'Programme');
    return fileName || 'Programme';
  } catch (error) {
    return 'Programme';
  }
}

function visibleProgramEntries(programEntries) {
  let hiddenPart = false;
  return (programEntries || []).filter((entry) => {
    if (entry.type === 'partie') {
      hiddenPart = !isDirectMode && entry.reponse === true;
    }
    return !hiddenPart;
  });
}

function getFirstProgramPdfPath(programEntries) {
  const firstEntry = visibleProgramEntries(programEntries).find((entry) => entry.type === 'chant' && entry.path);
  return firstEntry ? cleanPath(firstEntry.path) : '';
}

function findProgramChantIndex(path) {
  if (!currentProgram) return -1;

  const matches = (entry) => entry.type === 'chant' && cleanPath(entry.path) === path;
  const entry = visibleProgramEntries(currentProgram.entries).find(matches)
    || currentProgram.entries.find(matches);
  return entry ? currentProgram.entries.indexOf(entry) : -1;
}

function getNextProgramChantIndex() {
  if (!currentProgram) return -1;

  const entries = currentProgram.entries;
  if (currentRelativePdfPath && currentProgramEntryIndex < 0) return -1;
  for (let index = currentProgramEntryIndex + 1; index < entries.length; index += 1) {
    const entry = entries[index];
    if (entry.type === 'chant' && entry.path && entry.path !== 'null') return index;
  }
  return -1;
}

function updateNextChantButton() {
  const button = document.getElementById('program-next-floating');
  if (!button) return;
  button.hidden = !hasProgramSidebar || !isProgramSidebarHidden || !isDirectMode;
  button.disabled = isNextChantLoading || getNextProgramChantIndex() < 0;
}

async function loadProgramDefinition(programUrl) {
  const relativeProgramPath = getRelativePathFromPdfUrl(programUrl);
  let contentType = '';
  let text = '';

  if (relativeProgramPath) {
    const query = `action=download&path=${encodeURIComponent(relativeProgramPath)}`;
    const response = await fetch(`${VISUALISATION_API_URL}?${query}`, { credentials: 'include' });
    if (response.status === 401) {
      redirectToLogin();
      return null;
    }
    if (!response.ok) {
      throw new Error(`Erreur HTTP ${response.status} pendant le chargement du programme.`);
    }
    contentType = (response.headers.get('content-type') || '').toLowerCase();
    text = await response.text();
  } else {
    const response = await fetch(programUrl);
    if (!response.ok) {
      throw new Error(`Erreur HTTP ${response.status} pendant le chargement du programme.`);
    }
    contentType = (response.headers.get('content-type') || '').toLowerCase();
    text = await response.text();
  }

  let parsed;
  const isJson = contentType.includes('application/json') || /\.json($|\?)/i.test(programUrl);
  if (isJson) {
    parsed = parseProgramJson(text);
  } else {
    parsed = parseProgramText(text);
  }

  if (!Array.isArray(parsed.entries) || !parsed.entries.length) {
    throw new Error('Le programme ne contient aucun element exploitable.');
  }

  return {
    sourceUrl: programUrl,
    title: getProgramTitle(parsed, programUrl),
    date: parsed.date,
    lieu: parsed.lieu,
    occasion: parsed.occasion,
    entries: parsed.entries,
  };
}

/**
 * Loads a programme stored in the database instead of a /pdf/programmes file.
 */
async function loadProgrammeFromDatabase(programmeId) {
  const query = new URLSearchParams({ action: 'detail', id: programmeId }).toString();
  const response = await fetch(`${PROGRAMME_API_URL}?${query}`, { credentials: 'include' });

  if (response.status === 401) {
    redirectToLogin();
    return null;
  }

  const payload = await response.json().catch(() => null);

  if (!response.ok || !payload || !payload.success) {
    throw new Error((payload && payload.message) || `Erreur HTTP ${response.status} pendant le chargement du programme.`);
  }

  const programme = payload.programme;
  const entries = (payload.items || []).map((item) => {
    if (item.type === 'partie') {
      return { type: 'partie', name: item.partieNom || 'Partie', reponse: Boolean(item.reponse), lecture: Boolean(item.lecture) };
    }
    if (item.type === 'texte') {
      return { type: 'texte', name: item.name || 'Texte', contenu: item.contenu || '' };
    }
    return {
      type: 'chant',
      name: item.chantNom || 'Chant',
      path: item.nomFichier ? cleanPath([item.chantPath, item.chantNom, item.nomFichier].filter(Boolean).join('/')) : '',
    };
  });

  if (!entries.length) {
    throw new Error('Le programme ne contient aucun element exploitable.');
  }

  return {
    sourceUrl: '',
    programmeId,
    title: getProgramTitle(programme, ''),
    date: programme.date,
    lieu: programme.lieu,
    occasion: programme.occasion,
    entries,
  };
}

function normalizePdfUrl(value) {
  const rawValue = String(value || '').trim();

  if (!rawValue) {
    return '';
  }

  try {
    const parsed = new URL(rawValue);
    parsed.pathname = parsed.pathname
      .split('/')
      .map((segment) => encodeURIComponent(decodeURIComponent(segment)))
      .join('/');
    return parsed.toString();
  } catch (error) {
    return rawValue.replace(/ /g, '%20');
  }
}

function splitParentAndName(path) {
  const cleaned = cleanPath(path);
  const parts = cleaned.split('/').filter(Boolean);
  const name = parts.pop() || '';
  return {
    parent: cleanPath(parts.join('/')),
    name,
  };
}

function getLastFolderName(path) {
  const parent = splitParentAndName(path).parent;
  if (!parent) {
    return '';
  }

  const parts = parent.split('/').filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

function stripFileExtension(fileName) {
  return String(fileName || '').replace(/\.[^/.]+$/, '');
}

function getRelativePdfPath(pdfUrl) {
  if (!pdfUrl) {
    return '';
  }

  try {
    const pdf = new URL(pdfUrl);
    const root = new URL(REMOTE_PDF_ROOT);
    const rootPath = root.pathname.endsWith('/') ? root.pathname : `${root.pathname}/`;

    if (pdf.origin !== root.origin || !pdf.pathname.startsWith(rootPath)) {
      return '';
    }

    return cleanPath(decodeURIComponent(pdf.pathname.slice(rootPath.length)));
  } catch (error) {
    return '';
  }
}

function formatFolderLabel(path) {
  const cleaned = cleanPath(path);
  return cleaned ? `/pdf/${cleaned}` : '/pdf';
}

function buildPdfFileUrl(relativePdfPath) {
  const normalized = cleanPath(relativePdfPath);
  const encodedPath = normalized
    .split('/')
    .filter(Boolean)
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  return `${REMOTE_PDF_ROOT}${encodedPath}`;
}

function buildProtectedPdfUrl(relativePdfPath) {
  const relativePath = encodeURIComponent(cleanPath(relativePdfPath));
  return `${VISUALISATION_API_URL}?action=download&path=${relativePath}`;
}

async function resolveChantId(relativeFilePath) {
  const query = new URLSearchParams({
    action: 'chant_by_file',
    path: cleanPath(relativeFilePath),
  }).toString();
  const response = await fetch(`${WEBAPP_CONFIG.DATA_API || `${BASE_URL}webapp/api/data.php`}?${query}`, { credentials: 'include' });
  const payload = await response.json().catch(() => null);

  if (response.status === 401) {
    redirectToLogin();
    return null;
  }

  if (!response.ok || !payload?.success || !payload.chantId) {
    throw new Error(payload?.message || 'Informations du chant indisponibles.');
  }

  return payload.chantId;
}

async function openChantInfo(relativeFilePath, infoWindow) {
  try {
    const chantId = await resolveChantId(relativeFilePath);
    if (chantId) {
      const url = `./description.php?chantId=${encodeURIComponent(chantId)}`;
      const fileName = stripFileExtension(splitParentAndName(relativeFilePath).name) || 'Chant';

      if (window.parent && window.parent !== window) {
        infoWindow?.close();
        window.parent.postMessage({
          type: 'openPageTab',
          item: {
            key: `chant-${chantId}`,
            name: fileName,
            title: `Informations - ${fileName}`,
            description: 'Informations du chant',
            url,
          },
        }, '*');
        return;
      }

      if (infoWindow) {
        infoWindow.location.href = url;
      } else {
        window.open(url, '_blank', 'noopener,noreferrer');
      }
    }
  } catch (error) {
    infoWindow?.close();
    showMessage(error.message || 'Informations du chant indisponibles.');
  }
}

function openCurrentChantInfo() {
  if (!currentRelativePdfPath) {
    return;
  }

  const infoWindow = window.parent && window.parent !== window
    ? null
    : window.open('about:blank', '_blank');
  if (window.parent === window && !infoWindow) {
    showMessage('Autorisez les fenêtres contextuelles pour ouvrir les informations du chant.');
    return;
  }

  void openChantInfo(currentRelativePdfPath, infoWindow);
}

function isAudioPath(path) {
  return /\.(mp3|m4a|wav|webm|ogg|oga|opus|aac|flac)$/i.test(String(path || ''));
}

function isMusicXmlPath(path) {
  const lower = String(path || '').toLowerCase();
  return lower.endsWith('.musicxml') || lower.endsWith('.mxl') || lower.endsWith('.xml');
}

function setAudioDockOpen(open) {
  const panel = document.getElementById('audio-dock-panel');
  const toggle = document.getElementById('audio-dock-toggle');
  if (!panel || !toggle) {
    return;
  }
  panel.hidden = !open;
  toggle.setAttribute('aria-expanded', String(Boolean(open)));
}

function setAudioDockSource(path) {
  const player = document.getElementById('audio-dock-player');
  const select = document.getElementById('audio-dock-select');
  if (!player) {
    return;
  }
  player.dataset.path = path;
  player.src = buildPdfFileUrl(path);
  if (select) {
    select.value = path;
  }
}

/**
 * Shows/hides the bottom-right audio dock based on the audio files found in the
 * current chant folder, keeping the current track when navigating between files.
 */
function updateAudioDock(audioFiles) {
  const dock = document.getElementById('audio-dock');
  const select = document.getElementById('audio-dock-select');
  const player = document.getElementById('audio-dock-player');
  if (!dock || !select || !player) {
    return;
  }

  const files = Array.isArray(audioFiles) ? audioFiles : [];

  if (!files.length) {
    dock.hidden = true;
    setAudioDockOpen(false);
    player.pause();
    player.removeAttribute('src');
    delete player.dataset.path;
    select.innerHTML = '';
    return;
  }

  dock.hidden = false;

  select.innerHTML = '';
  files.forEach((file) => {
    const option = document.createElement('option');
    option.value = file.path;
    option.textContent = file.name;
    select.appendChild(option);
  });
  select.hidden = files.length < 2;

  const currentPath = player.dataset.path;
  const stillPresent = files.some((file) => file.path === currentPath);
  if (!stillPresent) {
    setAudioDockSource(files[0].path);
  } else {
    select.value = currentPath;
  }
}

function notifyParentPdfChanged(relativePdfPath) {
  if (!window.parent || window.parent === window) {
    return;
  }

  const cleanRelativePath = cleanPath(relativePdfPath);
  window.parent.postMessage({
    type: 'visualisationPdfChanged',
    relativePath: cleanRelativePath,
    fileUrl: buildPdfFileUrl(cleanRelativePath),
    fileName: splitParentAndName(cleanRelativePath).name || '',
  }, '*');
}

function updateQueryForRelativePath(relativePath) {
  const params = new URLSearchParams(window.location.search);
  params.delete('url');
  params.delete('file');
  params.set('lien', `/pdf/${cleanPath(relativePath)}`);
  const nextUrl = `${window.location.pathname}?${params.toString()}`;
  window.history.replaceState(null, '', nextUrl);
}

async function listDirectory(path) {
  const query = `action=list&path=${encodeURIComponent(cleanPath(path))}`;
  const response = await fetch(`${VISUALISATION_API_URL}?${query}`, { credentials: 'include' });
  const payload = await response.json().catch(() => ({ success: false, message: 'Invalid JSON response.' }));

  if (response.status === 401 || (payload && payload.success === false && payload.message && payload.message.toLowerCase().includes('authentification requise'))) {
    redirectToLogin();
    return null;
  }

  if (!response.ok || !payload.success) {
    throw new Error(payload.message || 'Erreur de lecture du dossier.');
  }

  return payload;
}

function renderFileList(items, currentFileName, folderPath) {
  const folderLabel = document.getElementById('folder-path');
  const fileList = document.getElementById('file-list');
  folderLabel.textContent = formatFolderLabel(folderPath);
  fileList.innerHTML = '';

  const files = Array.isArray(items)
    ? items.filter((item) => item && item.type === 'file')
    : [];

  if (!files.length) {
    fileList.innerHTML = '<div class="sidebar-empty">Aucun fichier trouve dans ce dossier.</div>';
    return;
  }

  files.sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));

  for (const item of files) {
    const filePath = cleanPath(item.path || `${folderPath}/${item.name}`);
    const isPdf = String(item.name || '').toLowerCase().endsWith('.pdf');
    const isAudio = isAudioPath(filePath);
    const isMusicXml = isMusicXmlPath(filePath);
    const isSupported = isPdf || isMusicXml || isAudio;
    const isSelected = item.name === currentFileName;
    const card = document.createElement('div');
    card.className = `file-card${isSelected ? ' is-selected' : ''}${isSupported ? ' is-clickable' : ' is-disabled'}`;

    const icon = document.createElement('span');
    icon.className = 'file-icon';
    icon.textContent = isPdf ? 'PDF' : (isMusicXml ? 'XML' : (isAudio ? 'AUDIO' : 'DOC'));

    const content = document.createElement('span');
    content.className = 'file-content';

    const name = document.createElement('span');
    name.className = 'file-name';
    name.textContent = item.name;

    const meta = document.createElement('span');
    meta.className = 'file-meta';
    meta.textContent = isSupported ? '' : 'Fichier non pris en charge';

    content.appendChild(name);
    content.appendChild(meta);
    card.appendChild(icon);
    card.appendChild(content);

    if (isSupported) {
      card.addEventListener('click', () => {
        if (isAudio) {
          window.open(buildPdfFileUrl(filePath), '_blank', 'noopener,noreferrer');
          return;
        }
        void loadVisualisation(filePath);
      });
    }

    fileList.appendChild(card);
  }
}

function renderProgramList(programEntries, currentPath, title) {
  const programLabel = document.getElementById('program-path');
  const programList = document.getElementById('program-list');
  programLabel.textContent = title || 'Programme';
  programList.innerHTML = '';

  const entries = visibleProgramEntries(Array.isArray(programEntries) ? programEntries : []);
  if (!entries.length) {
    programList.innerHTML = '<div class="sidebar-empty">Aucun élément visible dans ce programme.</div>';
    return;
  }

  for (const entry of entries) {
    if (entry.type === 'partie') {
      const part = document.createElement('div');
      part.className = 'program-part-text';
      part.textContent = entry.name;
      programList.appendChild(part);
      continue;
    }

    if (entry.type === 'texte') {
      const textButton = document.createElement('button');
      textButton.type = 'button';
      textButton.className = 'program-text-card';
      textButton.textContent = entry.name || 'Texte';
      textButton.addEventListener('click', () => {
        const dialog = document.getElementById('program-text-dialog');
        document.getElementById('program-text-title').textContent = entry.name || 'Texte';
        document.getElementById('program-text-content').textContent = entry.contenu || '';
        dialog.showModal();
      });
      programList.appendChild(textButton);
      continue;
    }

    const itemPath = cleanPath(entry.path);
    const isSelected = itemPath && itemPath === cleanPath(currentPath);

    const button = document.createElement('button');
    button.type = 'button';
    button.className = `file-card${isSelected ? ' is-selected' : ''}${itemPath ? ' is-clickable' : ' is-disabled'}`;
    if (!itemPath) {
      button.disabled = true;
    }

    const icon = document.createElement('span');
    icon.className = 'file-icon';
    icon.textContent = 'PDF';

    const content = document.createElement('span');
    content.className = 'file-content';

    const name = document.createElement('span');
    name.className = 'file-name';
    name.textContent = entry.name;

    const meta = document.createElement('span');
    meta.className = 'file-meta';
    meta.textContent = itemPath
      ? (getLastFolderName(itemPath) || 'Racine')
      : 'Aucun PDF associe';

    content.appendChild(name);
    content.appendChild(meta);
    button.appendChild(icon);
    button.appendChild(content);

    if (itemPath) {
      button.addEventListener('click', () => {
        void loadVisualisation(itemPath, currentProgram ? currentProgram.entries.indexOf(entry) : -1);
      });
    }

    programList.appendChild(button);
  }
}

async function renderSiblingFiles(relativePdfPath) {
  const split = splitParentAndName(relativePdfPath);

  if (!split.name) {
    document.getElementById('folder-path').textContent = '/pdf';
    document.getElementById('file-list').innerHTML = '<div class="sidebar-empty">Aucun fichier selectionne.</div>';
    updateAudioDock([]);
    return 0;
  }

  const payload = await listDirectory(split.parent);
  if (!payload) {
    return 0;
  }

  const files = Array.isArray(payload.items)
    ? payload.items.filter((item) => item && item.type === 'file')
    : [];
  renderFileList(payload.items, split.name, split.parent);

  const audioFiles = files
    .map((item) => ({
      name: item.name,
      path: cleanPath(item.path || `${split.parent}/${item.name}`),
    }))
    .filter((file) => isAudioPath(file.path))
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }));
  updateAudioDock(audioFiles);

  return files.length;
}

function resolvePdfUrl() {
  const params = new URLSearchParams(window.location.search);
  const directUrl = (params.get('url') || params.get('file') || '').trim();
  const lien = (params.get('lien') || '').trim();

  if (directUrl) {
    if (/^https?:\/\//i.test(directUrl)) {
      return normalizePdfUrl(directUrl);
    }

    return normalizePdfUrl(new URL(cleanPath(directUrl), REMOTE_PDF_ROOT).toString());
  }

  if (!lien) {
    return '';
  }

  if (/^https?:\/\//i.test(lien)) {
    return normalizePdfUrl(lien);
  }

  const normalizedLien = cleanPath(lien.replace(/^pdf\//i, '').replace(/^\/pdf\//i, ''));
  return normalizedLien ? normalizePdfUrl(new URL(normalizedLien, REMOTE_PDF_ROOT).toString()) : '';
}

async function loadVisualisation(relativePdfPath, programEntryIndex = null) {
  const iframe = document.getElementById('pdf-viewer');
  const cleanRelativePath = cleanPath(relativePdfPath);
  const protectedFileUrl = buildProtectedPdfUrl(cleanRelativePath);
  const viewerUrl = isMusicXmlPath(cleanRelativePath)
    ? `${REMOTE_MUSICXML_VIEWER_URL}?${new URLSearchParams({ source: protectedFileUrl }).toString()}`
    : `${REMOTE_VIEWER_URL}?${new URLSearchParams({ file: protectedFileUrl }).toString()}#pagemode=none`;
  if (currentProgram) {
    const currentEntry = currentProgram.entries[currentProgramEntryIndex];
    currentProgramEntryIndex = Number.isInteger(programEntryIndex)
      ? programEntryIndex
      : currentEntry && cleanPath(currentEntry.path) === cleanRelativePath
        ? currentProgramEntryIndex
        : findProgramChantIndex(cleanRelativePath);
  }
  currentRelativePdfPath = cleanRelativePath;
  updateNextChantButton();
  const folderInfoButton = document.getElementById('folder-info');
  if (folderInfoButton) {
    folderInfoButton.disabled = false;
  }

  if (currentProgram) {
    renderProgramList(currentProgram.entries, cleanRelativePath, currentProgram.title);
  }

  hideMessage();
  iframe.src = viewerUrl;
  const siblingFileCount = await renderSiblingFiles(cleanRelativePath);
  updateQueryForRelativePath(cleanRelativePath);
  notifyParentPdfChanged(cleanRelativePath);
  document.title = `Visualisation PDF - ${splitParentAndName(cleanRelativePath).name || 'Document'}`;
  return siblingFileCount;
}

async function initViewer() {

  document.getElementById('sidebar-toggle').addEventListener('click', toggleSidebar);
  document.getElementById('folder-info').addEventListener('click', openCurrentChantInfo);
  document.getElementById('sidebar-toggle-floating').addEventListener('click', showFolderSidebarFromFloating);

  document.getElementById('audio-dock-toggle')?.addEventListener('click', () => {
    const panel = document.getElementById('audio-dock-panel');
    setAudioDockOpen(Boolean(panel && panel.hidden));
  });
  document.getElementById('audio-dock-close')?.addEventListener('click', () => setAudioDockOpen(false));
  document.getElementById('audio-dock-select')?.addEventListener('change', (event) => {
    setAudioDockSource(event.target.value);
    document.getElementById('audio-dock-player')?.play().catch(() => {});
  });
  document.getElementById('program-toggle')?.addEventListener('click', toggleProgramSidebar);
  document.getElementById('program-toggle-floating')?.addEventListener('click', showProgramSidebarFromFloating);
  document.getElementById('program-next-floating')?.addEventListener('click', async () => {
    const nextIndex = getNextProgramChantIndex();
    if (nextIndex < 0 || isNextChantLoading) return;

    isNextChantLoading = true;
    updateNextChantButton();
    try {
      await loadVisualisation(currentProgram.entries[nextIndex].path, nextIndex);
    } catch (error) {
      showMessage(error.message || 'Erreur pendant le chargement du chant suivant.');
    } finally {
      isNextChantLoading = false;
      updateNextChantButton();
    }
  });
  document.getElementById('program-direct')?.addEventListener('click', (event) => {
    isDirectMode = !isDirectMode;
    event.currentTarget.setAttribute('aria-pressed', String(isDirectMode));
    updateNextChantButton();
    if (!currentProgram) return;

    if (isDirectMode && !currentRelativePdfPath) {
      const firstPath = getFirstProgramPdfPath(currentProgram.entries);
      if (firstPath) {
        void loadVisualisation(firstPath).catch((error) => {
          showMessage(error.message || 'Erreur pendant le chargement du dossier.');
        });
        return;
      }
    }
    renderProgramList(currentProgram.entries, currentRelativePdfPath, currentProgram.title);
  });
  document.getElementById('program-info')?.addEventListener('click', () => {
    if (currentProgram?.programmeId) {
      window.open(`./informations.php?programmeId=${encodeURIComponent(currentProgram.programmeId)}`, '_blank');
      return;
    }

    if (currentProgram?.sourceUrl) {
      const relativePath = getRelativePathFromPdfUrl(currentProgram.sourceUrl);
      const programPath = encodeURIComponent(`/pdf/${relativePath}`);
      window.open(`./informations.php?programme=${programPath}`, '_blank');
    } else {
      window.open('./informations.php', '_blank');
    }
  });
  const programSidebar = document.getElementById('program-sidebar');
  const programFloatingButton = document.getElementById('program-toggle-floating');
  const programmeId = resolveProgrammeId();
  const programUrl = programmeId ? '' : resolveProgramUrl();

  if (programmeId || programUrl) {
    try {
      const programData = programmeId
        ? await loadProgrammeFromDatabase(programmeId)
        : await loadProgramDefinition(programUrl);
      if (programData === null) {
        return;
      }
      currentProgram = programData;
      hasProgramSidebar = true;
      programSidebar.hidden = false;
      setProgramSidebarHidden(false);
    } catch (error) {
      showMessage(error.message || 'Erreur pendant le chargement du programme.');
      return;
    }
  } else {
    hasProgramSidebar = false;
    programSidebar.hidden = true;
    programSidebar.classList.remove('is-hidden');
    if (programFloatingButton) {
      programFloatingButton.hidden = true;
    }
  }

  const pdfUrl = resolvePdfUrl();

  if (!pdfUrl && !currentProgram) {
    document.getElementById('folder-path').textContent = '/pdf';
    document.getElementById('file-list').innerHTML = '<div class="sidebar-empty">Ajoutez un PDF pour afficher les autres fichiers du dossier.</div>';
    showMessage('Ajoutez un parametre ?url=, ?file=, ?lien=, ?programme= ou ?programmeId= pour afficher un PDF.');
    return;
  }

  let relativePdfPath = pdfUrl ? getRelativePdfPath(pdfUrl) : '';
  if (!relativePdfPath && currentProgram) {
    relativePdfPath = getFirstProgramPdfPath(currentProgram.entries);
  }

  if (!relativePdfPath) {
    if (currentProgram) {
      renderProgramList(currentProgram.entries, '', currentProgram.title);
      document.getElementById('folder-path').textContent = '/pdf';
      document.getElementById('file-list').innerHTML = '<div class="sidebar-empty">Aucun PDF visible dans ce programme.</div>';
      return;
    }
    showMessage('Le programme ne contient aucun PDF exploitable.');
    return;
  }

  try {
    const siblingFileCount = await loadVisualisation(relativePdfPath);
    if (shouldShowSidebarOnLoad()) {
      setSidebarHidden(!(siblingFileCount > 1));
    }
  } catch (error) {
    showMessage(error.message || 'Erreur pendant le chargement du dossier.');
  }
}

void initViewer();
