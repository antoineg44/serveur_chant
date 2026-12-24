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
  <title>Recherche avancee</title>
  <link rel="stylesheet" href="./styles.css" />
  <script src="./config.js"></script>
  <style>
    .search-page {
      max-width: 1000px;
      margin: 0 auto;
      padding: 24px 16px 40px;
    }

    .search-title {
      margin: 0 0 18px;
      font-size: clamp(1.3rem, 2vw, 1.7rem);
    }

    .search-form {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      gap: 12px;
      align-items: end;
      margin-bottom: 18px;
    }

    .search-form label {
      display: grid;
      gap: 4px;
      font-size: 0.9em;
    }

    .search-form input,
    .search-form select {
      border: 1px solid var(--line);
      border-radius: 8px;
      padding: 7px 9px;
      font: inherit;
      background: #fff;
      color: var(--ink);
    }

    .search-form-actions {
      display: flex;
      gap: 8px;
    }
  </style>
</head>
<body>
  <main class="search-page">
    <h1 class="search-title">Recherche avancee</h1>

    <form id="search-form" class="search-form">
      <label>Nom ou dossier
        <input type="text" name="q" placeholder="Texte libre" autocomplete="off" />
      </label>
      <label>Categorie
        <select name="categorie_id">
          <option value="">Toutes</option>
        </select>
      </label>
      <label>Temps liturgique
        <select name="temps_liturgique_id">
          <option value="">Tous</option>
        </select>
      </label>
      <label>Cote
        <input type="text" name="cote" placeholder="ex: A, 1, ..." autocomplete="off" />
      </label>
      <label>Trier par
        <select name="sort">
          <option value="">Nom / dossier</option>
          <option value="programmes_desc">Programmes (le plus utilise)</option>
          <option value="programmes_asc">Programmes (le moins utilise)</option>
        </select>
      </label>
      <div class="search-form-actions">
        <button type="submit" class="btn">Rechercher</button>
        <button type="button" id="search-reset" class="btn btn-ghost">Effacer</button>
      </div>
    </form>

    <p class="hint" id="search-status" role="status">Choisissez au moins un critere puis lancez la recherche.</p>

    <div class="explorer-list-wrap">
      <table class="explorer-table">
        <thead>
          <tr>
            <th>Nom</th>
            <th>Dossier</th>
            <th>Cote</th>
            <th>Categories</th>
            <th>Temps liturgiques</th>
            <th>Auteurs</th>
            <th>Fichiers</th>
            <th>Programmes</th>
          </tr>
        </thead>
        <tbody id="search-results"></tbody>
      </table>
    </div>
  </main>

  <script>
    const WEBAPP_CONFIG = window.WEBAPP_CONFIG || {};
    const BASE_URL = WEBAPP_CONFIG.BASE_URL || '';
    const DATA_API = WEBAPP_CONFIG.DATA_API || `${BASE_URL}webapp/api/data.php`;

    const form = document.getElementById('search-form');
    const categorieSelect = form.elements.categorie_id;
    const tempsLiturgiqueSelect = form.elements.temps_liturgique_id;
    const statusElement = document.getElementById('search-status');
    const resultsBody = document.getElementById('search-results');

    function setStatus(message, isError = false) {
      statusElement.textContent = message;
      statusElement.classList.toggle('is-error', isError);
    }

    function redirectToLogin() {
      const returnUrl = encodeURIComponent(`${window.location.pathname}${window.location.search}${window.location.hash}`);
      window.location.replace(`./connexion.php?return=${returnUrl}`);
    }

    function formatCote(value) {
      return value === null || value === undefined || value === '' ? '-' : String(value);
    }

    function openChantDescription(chant) {
      const url = `./description.php?chantId=${encodeURIComponent(chant.id)}`;

      if (window.parent && window.parent !== window) {
        window.parent.postMessage({
          type: 'openPageTab',
          item: {
            key: `chant-${chant.id}`,
            name: chant.nom,
            title: chant.nom,
            description: 'Informations du chant',
            url,
          },
        }, '*');
        return;
      }

      window.open(url, '_blank', 'noopener,noreferrer');
    }

    function renderResults(chants) {
      resultsBody.innerHTML = '';

      if (!chants.length) {
        const row = document.createElement('tr');
        const cell = document.createElement('td');
        cell.colSpan = 8;
        cell.textContent = 'Aucun resultat.';
        row.appendChild(cell);
        resultsBody.appendChild(row);
        return;
      }

      chants.forEach((chant) => {
        const row = document.createElement('tr');
        row.style.cursor = 'pointer';
        row.addEventListener('click', () => openChantDescription(chant));

        const cells = [
          chant.nom,
          chant.path || '-',
          formatCote(chant.cote),
          chant.categories || '-',
          chant.tempsLiturgiques || '-',
          chant.auteurs || '-',
          String(chant.fileCount),
          String(chant.programmeCount),
        ];

        cells.forEach((text) => {
          const cell = document.createElement('td');
          cell.textContent = text;
          row.appendChild(cell);
        });

        resultsBody.appendChild(row);
      });
    }

    async function loadCategories() {
      try {
        const response = await fetch(`${DATA_API}?action=categories`, { credentials: 'include' });
        const payload = await response.json().catch(() => null);
        (payload && payload.categories || []).forEach((categorie) => {
          const option = document.createElement('option');
          option.value = String(categorie.id);
          option.textContent = categorie.nom;
          categorieSelect.appendChild(option);
        });
      } catch {
        // Categories are optional for the form to still work.
      }
    }

    async function loadTempsLiturgiques() {
      try {
        const response = await fetch(`${DATA_API}?action=temps_liturgiques`, { credentials: 'include' });
        const payload = await response.json().catch(() => null);
        (payload && payload.tempsLiturgiques || []).forEach((tempsLiturgique) => {
          const option = document.createElement('option');
          option.value = String(tempsLiturgique.id);
          option.textContent = tempsLiturgique.nom;
          tempsLiturgiqueSelect.appendChild(option);
        });
      } catch {
        // Temps liturgiques are optional for the form to still work.
      }
    }

    async function runSearch() {
      const q = form.elements.q.value.trim();
      const cote = form.elements.cote.value.trim();
      const categorieId = categorieSelect.value;
      const tempsLiturgiqueId = tempsLiturgiqueSelect.value;
      const sort = form.elements.sort.value;

      if (!q && !cote && !categorieId && !tempsLiturgiqueId && !sort) {
        setStatus('Choisissez au moins un critere puis lancez la recherche.');
        resultsBody.innerHTML = '';
        return;
      }

      setStatus('Recherche en cours...');

      try {
        const query = new URLSearchParams({ action: 'search_advanced' });
        if (q) {
          query.set('q', q);
        }
        if (cote) {
          query.set('cote', cote);
        }
        if (categorieId) {
          query.set('categorie_id', categorieId);
        }
        if (tempsLiturgiqueId) {
          query.set('temps_liturgique_id', tempsLiturgiqueId);
        }
        if (sort) {
          query.set('sort', sort);
        }

        const response = await fetch(`${DATA_API}?${query.toString()}`, { credentials: 'include' });
        const payload = await response.json().catch(() => null);

        if (response.status === 401) {
          redirectToLogin();
          return;
        }

        if (!response.ok || !payload || !payload.success) {
          throw new Error((payload && payload.message) || `HTTP ${response.status}`);
        }

        const chants = payload.chants || [];
        renderResults(chants);
        setStatus(`${chants.length} chant(s) trouve(s).`);
      } catch (error) {
        setStatus(error.message, true);
      }
    }

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      runSearch();
    });

    document.getElementById('search-reset').addEventListener('click', () => {
      form.reset();
      resultsBody.innerHTML = '';
      setStatus('Choisissez au moins un critere puis lancez la recherche.');
    });

    void loadCategories();
    void loadTempsLiturgiques();
  </script>
</body>
</html>
