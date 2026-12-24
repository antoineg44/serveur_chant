<?php

declare(strict_types=1);
$isHttps = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off';
const SESSION_DUREE = 60 * 60 * 24 * 2;

ini_set('session.gc_maxlifetime', (string) SESSION_DUREE);
session_set_cookie_params(['lifetime' => SESSION_DUREE, 'path' => '/', 'secure' => $isHttps, 'httponly' => true, 'samesite' => 'Lax',]);
session_start();
require_once '/var/www/compte/config/database.php';
require_once '/var/www/compte/config/services.php'; // Vérifier la connexion. 
if (!isset($_SESSION['utilisateur_id'])) {
    $returnUrl = $_SERVER['REQUEST_URI'] ?? '/webapp/data.php';
    $connexionUrl = '/webapp/connexion.php?return=' . rawurlencode($returnUrl); // L'explorateur étant chargé dans une iframe, // effectuer la redirection dans la fenêtre principale. 
    http_response_code(401);
    header('Content-Type: text/html; charset=UTF-8');
    header('Cache-Control: no-store');
    echo '<!doctype html><html lang="fr"><script>';
    echo 'window.top.location.replace(' . json_encode($connexionUrl, JSON_HEX_TAG | JSON_HEX_AMP | JSON_HEX_APOS | JSON_HEX_QUOT) . ');';
    echo '</script></html>';
    exit;
} // Vérifier les autorisations. 
try {
    $autorise = utilisateurAAccesService($pdo, (int) $_SESSION['utilisateur_id'], 'partitions');
} catch (Throwable $exception) {
    error_log('Erreur de vérification des droits explorateur : ' . $exception->getMessage());
    http_response_code(500);
    exit('Impossible de vérifier vos autorisations.');
}
if (!$autorise) {
    http_response_code(403);
    exit('Vous n\'êtes pas autorisé à accéder à cet explorateur.');
}
?>

<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Informations de la messe</title>
  <script src="./config.js"></script>
  <style>
    :root {
      --bg: #f8fafc;
      --card: #ffffff;
      --line: #e2e8f0;
      --ink: #0f172a;
      --ink-soft: #475569;
      --accent: #0f766e;
      --accent-soft: #ccfbf1;
    }

    * { box-sizing: border-box; }

    body {
      margin: 0;
      min-height: 100vh;
      font-family: Arial, Helvetica, sans-serif;
      background: linear-gradient(135deg, #f8fafc 0%, #ecfeff 100%);
      color: var(--ink);
      display: grid;
      place-items: center;
    }

    .messe-popup {
     overflow: auto;
      background: var(--card);
      border: 1px solid var(--line);
      box-shadow: 0 24px 80px rgba(15, 23, 42, 0.24);
      padding: 28px 28px 22px;
      position: relative;
      height: 100%;
      width: 100%;
      max-width: 1000px;
    }

    .messe-popup-title {
      margin: 0 0 14px;
      padding-right: 36px;
      font-size: clamp(1.5rem, 2vw, 2rem);
    }

    .messe-popup-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px;
      margin-top: 16px;
    }

    .messe-popup-card {
      background: #f8fafc;
      border: 1px solid var(--line);
      border-radius: 12px;
      padding: 12px 14px;
    }

    .messe-popup-card strong {
      display: block;
      font-size: 0.72rem;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: var(--ink-soft);
      margin-bottom: 6px;
    }

    .messe-popup-section {
      margin-top: 22px;
    }

    .messe-popup-section h3 {
      margin: 0 0 12px;
      font-size: 0.95rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
      color: var(--accent);
    }

    .messe-popup-description,
    .messe-popup-list,
    .messe-popup-empty {
      margin: 0;
      color: #334155;
      line-height: 1.7;
    }

    .messe-popup-description {
      white-space: pre-wrap;
    }

    .messe-popup-list {
      padding-left: 18px;
    }

    .messe-popup-program {
      display: grid;
      gap: 8px;
    }

    .messe-popup-response-toggle {
      margin: 0 0 12px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: #ffffff;
      color: var(--accent);
      padding: 8px 12px;
      font: inherit;
      cursor: pointer;
    }

    .messe-popup-response-toggle:hover {
      background: var(--accent-soft);
    }

    .messe-popup-program-part {
      margin-top: 8px;
      padding: 10px 12px;
      border-left: 3px solid var(--accent);
      background: var(--accent-soft);
      color: var(--ink);
      font-weight: 700;
    }

    .messe-popup-program-song {
      padding: 10px 12px 10px 20px;
      border-bottom: 1px solid var(--line);
    }

    .messe-popup-program-song-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .messe-popup-program-song strong {
      display: block;
      color: var(--ink);
    }

    .messe-popup-program-text > div {
      margin-top: 6px;
      max-height: 9em;
      overflow: hidden;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      line-height: 1.5;
    }

    .messe-popup-program-text.is-expanded > div {
      max-height: none;
    }

    .messe-popup-text-expand {
      margin-top: 8px;
      padding: 2px 0;
      border: 0;
      background: transparent;
      color: var(--accent);
      cursor: pointer;
      font: inherit;
      font-weight: 500;
    }

    .messe-popup-text-expand:hover {
      text-decoration: underline;
    }

    .messe-popup-text-expand[hidden] {
      display: none;
    }

    .messe-popup-program-song a {
      display: block;
      margin-top: 4px;
      color: var(--accent);
      font-size: 0.88rem;
      overflow-wrap: anywhere;
    }

    .chant-info-button {
      flex: 0 0 26px;
      width: 26px;
      height: 26px;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: 50%;
      background: #ffffff;
      color: var(--accent);
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }

    .chant-info-button:hover {
      background: var(--accent-soft);
    }

    .chant-info-button:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .chant-play-button {
      flex: 0 0 26px;
      width: 26px;
      height: 26px;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: 50%;
      background: #ffffff;
      color: var(--accent);
      font: inherit;
      line-height: 1;
      cursor: pointer;
    }

    .chant-play-button:hover {
      background: var(--accent-soft);
    }

    .chant-add-categorie-button {
      flex: 0 0 26px;
      width: 26px;
      height: 26px;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: 50%;
      background: #ffffff;
      color: #555;
      font: inherit;
      font-weight: 700;
      cursor: pointer;
    }

    .chant-add-categorie-button:hover {
      background: #fef3c7;
    }

    .chant-add-categorie-button:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .chant-add-categorie-wrap {
      position: relative;
      display: inline-flex;
    }

    .chant-add-categorie-select {
      position: absolute;
      top: 100%;
      right: 0;
      z-index: 5;
      margin-top: 4px;
      min-width: 200px;
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 6px 8px;
      font: inherit;
      background: #ffffff;
      color: var(--ink);
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.12);
    }

    .chant-add-categorie-select[hidden] {
      display: none;
    }

    .messe-popup-aelf-reading-row {
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }

    .aelf-reading-toggle {
      flex: 0 0 24px;
      width: 24px;
      height: 24px;
      padding: 0;
      border: 1px solid var(--line);
      border-radius: 50%;
      background: #ffffff;
      color: var(--accent);
      display: inline-flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
    }

    .aelf-reading-toggle:hover {
      background: var(--accent-soft);
    }

    .aelf-reading-toggle svg {
      transition: transform 0.15s ease;
    }

    .aelf-reading-toggle[aria-expanded="true"] svg {
      transform: rotate(90deg);
    }

    .messe-popup-aelf-reading {
      flex: 1 1 auto;
      font-family: Georgia, "Times New Roman", serif;
      font-size: 0.85rem;
      line-height: 0.75;
      white-space: pre-line;
      min-height: 15px;
    }

    .messe-popup-aelf-reading-preview {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .messe-popup-loading {
      text-align: center;
      color: var(--ink-soft);
      padding: 24px 0;
    }

    .messe-popup-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }

    .messe-popup-action-button {
      border: 1px solid var(--line);
      border-radius: 8px;
      background: var(--accent);
      color: #ffffff;
      padding: 10px 14px;
      font: inherit;
      cursor: pointer;
    }

    .messe-popup-action-button:hover {
      background: #115e59;
    }
  </style>
</head>
<body>
  <main class="messe-popup" role="dialog" aria-modal="true" aria-labelledby="messe-popup-title">
    <h1 id="messe-popup-title" class="messe-popup-title">Informations de la messe</h1>
    <div id="messe-popup-content" class="messe-popup-content">
      <div class="messe-popup-loading">Chargement des informations…</div>
    </div>
  </main>

  <script>
    function getQueryParam(name) {
      const params = new URLSearchParams(window.location.search);
      return params.get(name) || '';
    }

    function normalizePath(value) {
      return String(value || '')
        .replace(/\\/g, '/')
        .replace(/^\/+/, '')
        .replace(/\/+/g, '/');
    }

    function formatDisplayValue(value) {
      return String(value || '').trim() || '—';
    }

    function escapeHtml(value) {
      return String(value || '').replace(/[&<>'"]/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;',
      }[character]));
    }

    function parseFileMetadata(fileName) {
      const rawName = String(fileName || '').replace(/\.[^/.]+$/, '');
      const parts = rawName.split('_').map((part) => part.trim()).filter(Boolean);
      const metadata = { name: fileName, date: '', lieu: '', occasion: '' };

      if (parts.length >= 3) {
        metadata.date = parts[0];
        metadata.lieu = parts.slice(1, -1).join(' ');
        metadata.occasion = parts[parts.length - 1];
      } else if (parts.length === 2) {
        metadata.date = parts[0];
        metadata.lieu = parts[1];
      } else if (parts.length === 1) {
        metadata.date = parts[0];
      }

      return metadata;
    }

    function extractTextValue(text, key) {
      const prefix = `${key} =`;
      for (const line of String(text || '').split(/\r?\n/)) {
        const normalized = line.trim();
        if (normalized.startsWith(prefix)) {
          return normalized.slice(prefix.length).trim();
        }
      }
      return '';
    }

    function parseProgramText(text) {
      const lines = String(text || '').split(/\r?\n/);
      const output = {
        date: '',
        lieu: '',
        occasion: '',
        description: '',
        program: [],
      };

      const trimmedText = String(text || '').trim();
      if (trimmedText.startsWith('{')) {
        try {
          const json = JSON.parse(trimmedText);
          output.date = json.date || '';
          output.lieu = json.lieu || '';
          output.occasion = json.occasion || '';
          output.description = json.description || '';
          output.program = Array.isArray(json.chants) ? json.chants.map((item) => ({
            type: item.type === 'partie' || item.type === 'texte' ? item.type : 'chant',
            chantId: item.chantId || '',
            name: item.name || '',
            path: item.path || '',
            contenu: item.contenu || '',
            reponse: Boolean(item.reponse),
          })) : [];
          return output;
        } catch (error) {
          console.warn('Format JSON du programme invalide.', error);
        }
      }

      const headerLine = lines.find((line) => line.includes('£'));
      if (headerLine) {
        const headerParts = headerLine.trim().split(/Â?£/);
        if (headerParts.length === 3) {
          output.date = headerParts[0].trim();
          output.lieu = headerParts[1].trim();
          output.occasion = headerParts[2].trim();
        }
      }

      const description = extractTextValue(String(text || ''), 'description');
      if (description) {
        output.description = description;
      }

      for (let index = 0; index < lines.length; index += 1) {
        const cleaned = lines[index].trim();
        if (!cleaned) {
          continue;
        }

        const sectionMatch = cleaned.match(/^\[(.+)\]$/);
        if (sectionMatch) {
          output.program.push({ type: 'partie', name: sectionMatch[1].trim(), path: '' });
          continue;
        }

        if (cleaned.startsWith('#')) {
          let path = '';
          const nextLine = lines[index + 1] ? lines[index + 1].trim() : '';
          if (nextLine.startsWith('path =')) {
            path = nextLine.slice('path ='.length).trim();
            index += 1;
          }
          output.program.push({ type: 'chant', name: cleaned.slice(1).trim(), path });
        }
      }

      return output;
    }

    async function fetchProgramText(filePath) {
      // Extract relative path from /pdf/... format
      const normalized = normalizePath(filePath);
      const relativePath = normalized.replace(/^pdf\//i, '');
      
      // Use the API endpoint like visualisation.js does
      const baseUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.BASE_URL) || '';
      const apiUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.EXPLORER_API)
        || `${baseUrl}webapp/api/explorer.php`;
      
      const query = new URLSearchParams({
        action: 'download',
        path: relativePath,
      }).toString();
      
      const response = await fetch(`${apiUrl}?${query}`, { credentials: 'include' });
      if (!response.ok) {
        throw new Error(`Impossible d'ouvrir le programme: ${response.status}`);
      }
      return response.text();
    }

    let popupAudioPlayer = null;
    let activePopupAudioButton = null;

    function resetPopupAudioButton() {
      if (activePopupAudioButton) {
        activePopupAudioButton.innerHTML = '&#9658;';
        activePopupAudioButton = null;
      }
    }

    function isResponsePart(item) {
      const normalizedName = String(item.name || '')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();
      return Boolean(item.reponse) || /\breponses?\b/.test(normalizedName);
    }

    function togglePopupAudio(audioPath, button) {
      if (!popupAudioPlayer) {
        popupAudioPlayer = new Audio();
        popupAudioPlayer.addEventListener('pause', resetPopupAudioButton);
        popupAudioPlayer.addEventListener('ended', resetPopupAudioButton);
      }

      if (activePopupAudioButton === button) {
        popupAudioPlayer.pause();
        return;
      }

      resetPopupAudioButton();

      const pdfRoot = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.PDF_ROOT) || '../pdf/';
      popupAudioPlayer.src = `${pdfRoot}${String(audioPath || '')
        .split('/')
        .filter(Boolean)
        .map((segment) => encodeURIComponent(segment))
        .join('/')}`;
      popupAudioPlayer.play().catch(() => resetPopupAudioButton());
      activePopupAudioButton = button;
      button.innerHTML = '&#9208;';
    }

    let programTextResizeObserver = null;

    function updateProgramTextPreviews() {
      document.querySelectorAll('.messe-popup-program-text').forEach((row) => {
        const content = row.querySelector('[data-program-text-content]');
        const button = row.querySelector('[data-program-text-toggle]');
        if (!content || !button || !content.getClientRects().length) return;

        const lineHeight = parseFloat(window.getComputedStyle(content).lineHeight);
        const isLong = content.scrollHeight > Math.ceil(lineHeight * 6);
        if (!isLong && row.classList.contains('is-expanded')) {
          row.classList.remove('is-expanded');
          button.setAttribute('aria-expanded', 'false');
          button.textContent = 'Afficher la suite';
        }
        if (button.hidden !== !isLong) button.hidden = !isLong;
      });
    }

    window.addEventListener('resize', updateProgramTextPreviews);

    function renderPopup(data) {
      const title = document.getElementById('messe-popup-title');
      const container = document.getElementById('messe-popup-content');
      if (popupAudioPlayer) {
        popupAudioPlayer.pause();
      }
      let currentPartieCategorieIds = [];
      let currentPartieIsResponse = false;
      const programItems = (data.program || []).map((item, index) => {
        if (item.type === 'partie') {
          currentPartieCategorieIds = item.categorieIds || [];
          currentPartieIsResponse = isResponsePart(item);
          const responseSectionAttribute = currentPartieIsResponse ? ' data-response-section hidden' : '';
          return `<div class="messe-popup-program-part"${responseSectionAttribute}>${escapeHtml(item.name)}</div>`;
        }

        const responseSectionAttribute = currentPartieIsResponse ? ' data-response-section hidden' : '';

        if (item.aelfReading) {
          const readingId = `aelf-reading-${index}`;
          const readingLines = String(item.name || '').split('\n');
          const firstLine = readingLines[0];
          const restText = readingLines.slice(1).join('\n');
          return `<div class="messe-popup-program-song messe-popup-aelf-reading-row"${responseSectionAttribute}>
              <button type="button" class="aelf-reading-toggle" data-aelf-toggle aria-expanded="false" aria-controls="${readingId}" title="Afficher la lecture" aria-label="Afficher la lecture">
                <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
              </button>
              <div class="messe-popup-aelf-reading-content">
                <div class="messe-popup-aelf-reading messe-popup-aelf-reading-preview" data-aelf-preview><strong>${escapeHtml(firstLine)}</strong></div>
                <div id="${readingId}" class="messe-popup-aelf-reading" hidden><strong>${escapeHtml(firstLine)}</strong>${restText ? '\n' + escapeHtml(restText) : ''}</div>
              </div>
            </div>`;
        }

        if (item.type === 'texte') {
          return `<div class="messe-popup-program-song messe-popup-program-text"${responseSectionAttribute}><strong>${escapeHtml(item.name || 'Texte')}</strong><div>${escapeHtml(item.contenu || '')}</div></div>`;
        }

        const path = String(item.path || '').trim();
        const pathMarkup = path
          ? `<a href="#" data-chant-path="${escapeHtml(path)}">${escapeHtml(path)}</a>`
          : '<span>Aucun fichier associé</span>';
        const chantId = Number.isInteger(Number(item.chantId)) && Number(item.chantId) > 0
          ? String(Number(item.chantId))
          : '';
        const infoButton = path
          ? `<button type="button" class="chant-info-button" title="Informations du chant" aria-label="Informations de ${escapeHtml(item.name)}" data-chant-info-path="${escapeHtml(path)}" data-chant-info-name="${escapeHtml(item.name)}"${chantId ? ` data-chant-info-id="${chantId}"` : ''}>i</button>`
          : '<button type="button" class="chant-info-button" title="Aucun fichier associe" aria-label="Informations indisponibles" disabled>i</button>';

        const audioPath = String(item.audioPath || '').trim();
        const playButton = audioPath
          ? `<button type="button" class="chant-play-button" title="Ecouter" aria-label="Ecouter ${escapeHtml(item.name)}" data-chant-audio-path="${escapeHtml(audioPath)}">&#9658;</button>`
          : '';

        const chantCategorieIds = item.categorieIds || [];
        const hasCorrespondance = currentPartieCategorieIds.some((id) => chantCategorieIds.includes(id));
        const categoriesById = data.categoriesById || {};
        const addCategorieOptions = currentPartieCategorieIds
          .map((id) => `<option value="${id}">${escapeHtml(categoriesById[id] || `Categorie ${id}`)}</option>`)
          .join('');
        const addCategorieButton = chantId && currentPartieCategorieIds.length && !hasCorrespondance
          ? `<span class="chant-add-categorie-wrap">
              <button type="button" class="chant-add-categorie-button" title="Ajouter une categorie correspondante" aria-label="Ajouter une categorie a ${escapeHtml(item.name)}" data-add-categorie-toggle data-chant-id="${chantId}">+</button>
              <select class="chant-add-categorie-select" hidden data-chant-id="${chantId}">
                <option value="">Choisir une categorie</option>
                ${addCategorieOptions}
              </select>
            </span>`
          : '';

        return `<div class="messe-popup-program-song"${responseSectionAttribute}><div class="messe-popup-program-song-row"><strong>${escapeHtml(item.name)}</strong><span style="display:flex;gap:6px;">${addCategorieButton}${playButton}${infoButton}</span></div>${pathMarkup}</div>`;
      }).join('');
      const hasResponseSections = (data.program || []).some((item) => item.type === 'partie' && isResponsePart(item));
      const responseToggle = hasResponseSections
        ? '<button type="button" class="messe-popup-response-toggle" data-response-toggle aria-expanded="false">Afficher les réponses</button>'
        : '';

      const titleText = data.title || 'Informations de la messe';
      title.textContent = data.lieu ? `${titleText} - ${data.lieu}` : titleText;
      container.innerHTML = `
        <div class="messe-popup-section">
          <h3>Action</h3>
          <div class="messe-popup-actions">
            <button type="button" class="messe-popup-action-button" data-action="modify">Modifier</button>
            <button type="button" class="messe-popup-action-button" data-action="visualize">Visualiser</button>
            <button type="button" class="messe-popup-action-button" data-action="zip">Créer un zip</button>
            <button type="button" class="messe-popup-action-button" data-action="complete-zip">Créer un zip complet avec les fichiers dérivés</button>
            <button type="button" class="messe-popup-action-button" data-action="copy">Copier le lien du programme</button>
          </div>
        </div>
        
        <div class="messe-popup-grid">
          <div class="messe-popup-card"><strong>Paroisse</strong><span>${formatDisplayValue(data.paroisse)}</span></div>
          <div class="messe-popup-card"><strong>Date</strong><span>${formatDisplayValue(data.date)}</span></div>
          <div class="messe-popup-card"><strong>Lieu</strong><span>${formatDisplayValue(data.lieu)}</span></div>
          <div class="messe-popup-card"><strong>Occasion</strong><span>${formatDisplayValue(data.occasion)}</span></div>
        </div>

        <div class="messe-popup-section">
          <h3>Description</h3>
          <p class="messe-popup-description">${escapeHtml(formatDisplayValue(data.description))}</p>
        </div>

        <div class="messe-popup-section">
          <h3>Programme</h3>
          ${responseToggle}
          <div class="messe-popup-program">${programItems || '<p class="messe-popup-empty">Aucun chant ou partie repertorie.</p>'}</div>
        </div>
      `;

      const responseToggleButton = container.querySelector('[data-response-toggle]');
      if (responseToggleButton) {
        responseToggleButton.addEventListener('click', () => {
          const showResponses = responseToggleButton.getAttribute('aria-expanded') !== 'true';
          container.querySelectorAll('[data-response-section]').forEach((element) => {
            element.hidden = !showResponses;
          });
          responseToggleButton.setAttribute('aria-expanded', String(showResponses));
          responseToggleButton.textContent = showResponses ? 'Masquer les réponses' : 'Afficher les réponses';
        });
      }

      const programmePath = String(data.path || '').trim();
      const programmeId = String(data.programmeId || '').trim();
      const normalizedProgrammePath = normalizePath(programmePath).replace(/^pdf\//i, '');
      const pdfProgrammePath = `/pdf/${normalizedProgrammePath}`;
      const programmeQuery = encodeURIComponent(pdfProgrammePath);
      const baseUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.BASE_URL) || '';
      const programmeFileUrl = `${(window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.PDF_ROOT) || '../pdf/'}${normalizedProgrammePath
        .split('/')
        .filter(Boolean)
        .map((segment) => encodeURIComponent(segment))
        .join('/')}`;
      const apiUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.EXPLORER_API)
        || `${baseUrl}webapp/api/explorer.php`;
      const programmeApiUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.PROGRAMME_API)
        || `${baseUrl}webapp/api/programme.php`;
      const shareUrl = programmeId
        ? `${window.location.origin}${window.location.pathname}?programmeId=${encodeURIComponent(programmeId)}`
        : programmeFileUrl;
      const actionUrls = {
        modify: programmeId
          ? `./modifications.php?programmeId=${encodeURIComponent(programmeId)}`
          : `./modifications.php?programme=${programmeQuery}`,
        visualize: programmeId
          ? `./visualisation.php?programmeId=${encodeURIComponent(programmeId)}`
          : `./visualisation.php?programme=${programmeQuery}`,
        zip: programmeId
          ? `${programmeApiUrl}?action=download_zip&id=${encodeURIComponent(programmeId)}`
          : `${apiUrl}?action=download_program&path=${encodeURIComponent(programmePath)}`,
        'complete-zip': programmeId
          ? `${programmeApiUrl}?action=download_zip&complete=1&id=${encodeURIComponent(programmeId)}`
          : `${apiUrl}?action=download_program_complete&path=${encodeURIComponent(programmePath)}`,
      };

      async function copyProgrammeLink(button) {
        const originalLabel = button.textContent;
        let copied = false;

        if (navigator.clipboard && window.isSecureContext) {
          try {
            await navigator.clipboard.writeText(shareUrl);
            copied = true;
          } catch (error) {
            copied = false;
          }
        }

        if (!copied) {
          const textarea = document.createElement('textarea');
          textarea.value = shareUrl;
          textarea.setAttribute('readonly', 'readonly');
          textarea.style.position = 'fixed';
          textarea.style.top = '-9999px';
          document.body.appendChild(textarea);
          textarea.select();
          copied = document.execCommand('copy');
          textarea.remove();
        }

        button.textContent = copied ? 'Lien copié' : 'Copie impossible';
        window.setTimeout(() => {
          button.textContent = originalLabel;
        }, 1600);
      }

      function openAction(action, actionUrl) {
        if ((action === 'modify' || action === 'visualize') && window.parent && window.parent !== window) {
          const actionLabel = action === 'modify' ? 'Modifier' : 'Visualiser';
          window.parent.postMessage({
            type: 'openPageTab',
            item: {
              key: `${action}-programme-${programmeId || programmePath}`,
              name: `${actionLabel} - ${data.name || 'Programme'}`,
              title: `${actionLabel} - ${data.name || 'Programme'}`,
              description: actionLabel,
              url: actionUrl,
            },
          }, '*');
          return;
        }

        window.open(actionUrl, '_blank', 'noopener,noreferrer');
      }

      container.querySelectorAll('[data-action]').forEach((button) => {
        button.addEventListener('click', () => {
          if (button.dataset.action === 'copy') {
            void copyProgrammeLink(button);
            return;
          }

          if (button.dataset.action === 'new-tab') {
            const label = data.title || data.name || 'Informations de la messe';
            window.parent.postMessage({
              type: 'openPageTab',
              item: {
                key: `messe-info-${programmeId || programmePath}`,
                name: label,
                title: label,
                description: 'Informations de la messe',
                url: `./informations.php{window.location.search}`,
              },
            }, '*');
            return;
          }

          const actionUrl = actionUrls[button.dataset.action];
          if (!actionUrl || (!programmePath && !programmeId)) {
            return;
          }

          openAction(button.dataset.action, actionUrl);
        });
      });
      container.querySelectorAll('[data-chant-path]').forEach((link) => {
        link.addEventListener('click', (event) => {
          event.preventDefault();

          const chantPath = link.dataset.chantPath;
          const params = new URLSearchParams({ lien: `/${normalizePath(chantPath)}` });
          if (programmeId) {
            params.set('programmeId', programmeId);
          }
          const viewerUrl = `./visualisation.php?${params.toString()}`;

          if (window.parent && window.parent !== window) {
            window.parent.postMessage({
              type: 'openPageTab',
              item: {
                key: `visualisation-${chantPath}`,
                name: chantPath.split('/').pop() || 'Chant',
                title: chantPath.split('/').pop() || 'Chant',
                description: 'Visualisation',
                url: viewerUrl,
              },
            }, '*');
            return;
          }

          window.open(viewerUrl, '_blank', 'noopener,noreferrer');
        });
      });

      container.querySelectorAll('[data-chant-info-path]').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.stopPropagation();

          const isEmbedded = Boolean(window.parent && window.parent !== window);
          const infoWindow = isEmbedded ? null : window.open('about:blank', '_blank');
          if (!isEmbedded && !infoWindow) {
            return;
          }

          void openChantInfo(button.dataset.chantInfoPath, button.dataset.chantInfoId, infoWindow, button.dataset.chantInfoName);
        });
      });

      container.querySelectorAll('[data-chant-audio-path]').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          togglePopupAudio(button.dataset.chantAudioPath, button);
        });
      });

      container.querySelectorAll('[data-aelf-toggle]').forEach((button) => {
        button.addEventListener('click', () => {
          const target = document.getElementById(button.getAttribute('aria-controls'));
          if (!target) {
            return;
          }
          const preview = target.previousElementSibling;
          const expanded = button.getAttribute('aria-expanded') === 'true';
          button.setAttribute('aria-expanded', String(!expanded));
          target.hidden = expanded;
          if (preview) {
            preview.hidden = !expanded;
          }
        });
      });

      container.querySelectorAll('[data-add-categorie-toggle]').forEach((button) => {
        button.addEventListener('click', (event) => {
          event.stopPropagation();
          const select = button.parentElement.querySelector('.chant-add-categorie-select');
          if (!select) {
            return;
          }
          select.hidden = !select.hidden;
          if (!select.hidden) {
            select.focus();
          }
        });
      });

      container.querySelectorAll('.chant-add-categorie-select').forEach((select) => {
        select.addEventListener('click', (event) => event.stopPropagation());
        select.addEventListener('change', async () => {
          const categorieId = select.value;
          if (!categorieId) {
            return;
          }

          const chantIdValue = select.dataset.chantId;
          select.disabled = true;

          try {
            await addChantCategories(chantIdValue, categorieId);

            const chantIdNum = Number(chantIdValue);
            const categorieIdNum = Number(categorieId);
            (data.program || []).forEach((item) => {
              if (item.type === 'chant' && Number(item.chantId) === chantIdNum) {
                item.categorieIds = Array.from(new Set([...(item.categorieIds || []), categorieIdNum]));
              }
            });

            renderPopup(data);
          } catch (error) {
            select.disabled = false;
            console.error(error);
          }
        });
      });
    }

    async function addChantCategories(chantId, categorieIds) {
      const baseUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.BASE_URL) || '';
      const apiUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.DATA_API)
        || `${baseUrl}webapp/api/data.php`;

      const body = new FormData();
      body.append('action', 'chant_categorie_add');
      body.append('chant_id', chantId);
      body.append('categorie_ids', categorieIds);

      const response = await fetch(apiUrl, { method: 'POST', body, credentials: 'include' });
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload || !payload.success) {
        throw new Error((payload && payload.message) || `HTTP ${response.status}`);
      }
    }

    function goToChantDescription(chantId, infoWindow, fileName, fileBaseName) {
      const params = new URLSearchParams({ chantId: String(chantId) });
      if (fileBaseName) {
        params.set('file', fileBaseName);
      }
      const url = `./description.php?${params.toString()}`;
      const name = fileName || 'Chant';

      if (window.parent && window.parent !== window) {
        infoWindow?.close();
        window.parent.postMessage({
          type: 'openPageTab',
          item: {
            key: `chant-${chantId}`,
            name,
            title: `Informations - ${name}`,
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

    async function openChantInfo(filePath, chantId, infoWindow, fileName) {
      const fileBaseName = String(filePath || '').split('/').pop() || '';

      if (chantId) {
        goToChantDescription(chantId, infoWindow, fileName, fileBaseName);
        return;
      }

      const baseUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.BASE_URL) || '';
      const apiUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.DATA_API)
        || `${baseUrl}webapp/api/data.php`;
      const query = new URLSearchParams({
        action: 'chant_by_file',
        path: normalizePath(filePath).replace(/^pdf\//i, ''),
      }).toString();

      try {
        const response = await fetch(`${apiUrl}?${query}`, { credentials: 'include' });
        const payload = await response.json().catch(() => null);
        if (response.status === 401) {
          infoWindow?.close();
          redirectToLogin();
          return;
        }
        if (!response.ok || !payload || !payload.success || !payload.chantId) {
          throw new Error((payload && payload.message) || 'Informations du chant indisponibles.');
        }

        goToChantDescription(payload.chantId, infoWindow, fileName, fileBaseName);
      } catch (error) {
        infoWindow?.close();
        console.error(error);
      }
    }

    function redirectToLogin() {
      const returnUrl = encodeURIComponent(`${window.location.pathname}${window.location.search}${window.location.hash}`);
      window.location.replace(`./connexion.php?return=${returnUrl}`);
    }

    async function fetchCategoriesById() {
      const baseUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.BASE_URL) || '';
      const apiUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.DATA_API)
        || `${baseUrl}webapp/api/data.php`;

      try {
        const response = await fetch(`${apiUrl}?action=categories`, { credentials: 'include' });
        const payload = await response.json().catch(() => null);
        const categoriesById = {};
        ((payload && payload.categories) || []).forEach((categorie) => {
          categoriesById[categorie.id] = categorie.nom;
        });
        return categoriesById;
      } catch {
        return {};
      }
    }

    function aelfHtmlToText(html) {
      return String(html || '')
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<\/p>/gi, '\n\n')
        .replace(/<[^>]+>/g, '')
        .replace(/\u00a0/g, ' ')
        .trim();
    }

    function buildAelfReadingText(lecture) {
      const parts = [];
      if (lecture.intro_lue) {
        parts.push(aelfHtmlToText(lecture.intro_lue) + (lecture.ref ? ` (${lecture.ref})` : ''));
      } else if (lecture.ref) {
        parts.push(lecture.ref);
      }
      if (lecture.refrain_psalmique) {
        parts.push(aelfHtmlToText(lecture.refrain_psalmique));
      }
      parts.push(aelfHtmlToText(lecture.contenu));
      return parts.join('\n\n');
    }

    // A "section" runs from a partie entry up to (excluding) the next partie entry, or the array end.
    function findPartieBounds(program, name) {
      const normalized = name.trim().toLowerCase();
      const startIndex = program.findIndex((item) => item.type === 'partie' && String(item.name || '').trim().toLowerCase() === normalized);
      if (startIndex === -1) {
        return null;
      }
      let endIndex = program.length;
      for (let i = startIndex + 1; i < program.length; i += 1) {
        if (program[i].type === 'partie') {
          endIndex = i;
          break;
        }
      }
      return { startIndex, endIndex };
    }

    function buildAelfReadingItem(lecture) {
      return { type: 'chant', name: buildAelfReadingText(lecture), chantId: '', path: '', categorieIds: [], aelfReading: true };
    }

    function insertAelfReadingsIntoProgram(program, lectures) {
      const { lecture1, psaume, lecture2, evangile } = lectures;

      for (let index = 0; index < program.length; index += 1) {
        if (program[index].type !== 'partie') continue;

        const title = String(program[index].name || '').trim();
        const name = title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
        let reading = null;
        let aelfType = '';
        let text = '';

        if (/reponse.*psaume/.test(name) && psaume) {
          aelfType = 'psaume_reponse';
          text = aelfHtmlToText(psaume.refrain_psalmique || psaume.contenu || '');
        } else {
          if (/premiere lecture/.test(name)) { reading = lecture1; aelfType = 'lecture_1'; }
          else if (/deuxieme lecture/.test(name)) { reading = lecture2; aelfType = 'lecture_2'; }
          else if (/evangile/.test(name)) { reading = evangile; aelfType = 'evangile'; }
          else if (/psaume/.test(name)) { reading = psaume; aelfType = 'psaume'; }
          if (reading) text = buildAelfReadingText(reading);
        }

        let endIndex = index + 1;
        while (endIndex < program.length && program[endIndex].type !== 'partie') endIndex += 1;
        const existing = program.slice(index + 1, endIndex).some((item) =>
          item.type === 'texte' && (item.aelfType === aelfType || (!item.aelfType && item.contenu === text))
        );
        if (aelfType && text && !existing) {
          program.splice(endIndex, 0, {
            type: 'texte', name: aelfType === 'psaume_reponse' ? 'Réponse au Psaume' : title,
            contenu: text, aelfType, categorieIds: []
          });
          endIndex += 1;
        }
        index = endIndex - 1;
      }

      return program;
    }

    async function fetchAelfLectures(date) {
      if (!date) {
        return null;
      }
      try {
        const response = await fetch(`https://api.aelf.org/v1/messes/${date}/france`);
        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload || !Array.isArray(payload.messes) || !payload.messes.length) {
          return null;
        }
        const lectures = payload.messes[0].lectures || [];
        return {
          lecture1: lectures.find((l) => l.type === 'lecture_1'),
          psaume: lectures.find((l) => l.type === 'psaume')
            || lectures.find((l) => l.type === 'cantique'),
          lecture2: lectures.find((l) => l.type === 'lecture_2'),
          evangile: lectures.find((l) => l.type === 'evangile'),
        };
      } catch (error) {
        console.warn('Impossible de recuperer les lectures AELF.', error);
        return null;
      }
    }

    async function loadProgrammeFromDatabase(id) {
      const baseUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.BASE_URL) || '';
      const apiUrl = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.PROGRAMME_API)
        || `${baseUrl}webapp/api/programme.php`;

      const query = new URLSearchParams({ action: 'detail', id }).toString();
      const response = await fetch(`${apiUrl}?${query}`, { credentials: 'include' });
      const payload = await response.json().catch(() => null);

      if (!response.ok || !payload || !payload.success) {
        throw new Error((payload && payload.message) || `Impossible de charger le programme: ${response.status}`);
      }

      const categoriesById = await fetchCategoriesById();
      const programme = payload.programme;
      const program = (payload.items || []).map((item) => {
        if (item.type === 'partie') {
          return { type: 'partie', name: item.partieNom, path: '', categorieIds: item.categorieIds || [], reponse: Boolean(item.reponse), lecture: Boolean(item.lecture) };
        }
        if (item.type === 'texte') {
          return { type: 'texte', name: item.name || 'Texte', contenu: item.contenu || '', aelfType: item.aelfType || null };
        }
        return {
          type: 'chant',
          name: item.chantNom,
          chantId: item.chantId,
          path: [item.chantPath, item.chantNom, item.nomFichier].filter(Boolean).join('/'),
          audioPath: item.audioFile
            ? [item.chantPath, item.chantNom, item.audioFile].filter(Boolean).join('/')
            : '',
          categorieIds: item.categorieIds || [],
        };
      });

      if (programme.aelf) {
        const lectures = await fetchAelfLectures(programme.date);
        if (lectures) {
          insertAelfReadingsIntoProgram(program, lectures);
        }
      }

      renderPopup({
        title: programme.occasion ? `${programme.date} - ${programme.occasion}` : 'Informations de la messe',
        name: [programme.date, programme.lieu, programme.occasion].filter(Boolean).join(' - '),
        path: '',
        programmeId: programme.id,
        date: programme.date,
        lieu: programme.lieu,
        occasion: programme.occasion,
        paroisse: programme.paroisse,
        description: programme.description || '',
        categoriesById,
        program,
      });
    }

    async function loadProgramInfo() {

      const programmeId = getQueryParam('programmeId');
      if (programmeId) {
        try {
          await loadProgrammeFromDatabase(programmeId);
        } catch (error) {
          document.getElementById('messe-popup-content').innerHTML =
            `<p class="messe-popup-empty">${escapeHtml(error.message)}</p>`;
        }
        return;
      }

      const programmePath = getQueryParam('programme');
      if (!programmePath) {
        document.getElementById('messe-popup-content').innerHTML = '<p class="messe-popup-empty">Aucune messe sélectionnée.</p>';
        return;
      }

      const fileName = programmePath.split('/').pop() || 'programme';
      const fileInfo = parseFileMetadata(fileName);
      const baseInfo = {
        title: fileInfo.occasion ? `${fileInfo.date || 'Messe'} - ${fileInfo.occasion}` : 'Informations de la messe',
        name: fileName,
        path: programmePath,
        date: fileInfo.date,
        lieu: fileInfo.lieu,
        occasion: fileInfo.occasion,
        description: '',
        program: [],
      };

      renderPopup(baseInfo);

      try {
        const text = await fetchProgramText(programmePath);
        const parsed = parseProgramText(text);
        renderPopup({
          ...baseInfo,
          date: parsed.date || baseInfo.date,
          lieu: parsed.lieu || baseInfo.lieu,
          occasion: parsed.occasion || baseInfo.occasion,
          description: parsed.description,
          program: parsed.program,
        });
      } catch (error) {
        console.error(error);
        renderPopup({
          ...baseInfo,
          description: 'Le fichier de programme a été chargé, mais ses informations n ont pas pu être lues.'
        });
      }
    }

    void loadProgramInfo();
  </script>
</body>
</html>
