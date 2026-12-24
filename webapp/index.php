<?php
declare(strict_types=1);

$isHttps = isset($_SERVER['HTTPS'])
    && $_SERVER['HTTPS'] !== 'off';

    const SESSION_DUREE = 60 * 60 * 24 * 2;

ini_set('session.gc_maxlifetime', (string) SESSION_DUREE);

session_set_cookie_params([
    'lifetime' => SESSION_DUREE,
    'path' => '/',
    'secure' => $isHttps,
    'httponly' => true,
    'samesite' => 'Lax',
]);

session_start();

require_once '/var/www/compte/config/database.php';
require_once '/var/www/compte/config/services.php';

if (!isset($_SESSION['utilisateur_id'])) {
    $returnUrl = $_SERVER['REQUEST_URI'] ?? '/index.php';

header(
    'Location: /webapp/connexion.php?return='
    . rawurlencode($returnUrl)
);
exit;

}

function e(string $valeur): string
{
    return htmlspecialchars(
        $valeur,
        ENT_QUOTES,
        'UTF-8'
    );
}

$identifiant = (string) (
    $_SESSION['utilisateur_identifiant'] ?? ''
);

$csrfToken = $_SESSION['csrf_token'] ?? '';

if (!is_string($csrfToken) || $csrfToken === '') {
    $_SESSION['csrf_token'] = bin2hex(random_bytes(32));
    $csrfToken = $_SESSION['csrf_token'];
}

try {
    $autorise = utilisateurAAccesService(
        $pdo,
        (int) $_SESSION['utilisateur_id'],
        'partitions'
    );
} catch (Throwable $exception) {
    error_log(
        'Erreur de vérification des droits vidéo : '
        . $exception->getMessage()
    );

    http_response_code(500);
    exit('Impossible de vérifier vos autorisations.');
}

if (!$autorise) {
    http_response_code(403);
  exit('Acces refuse au service partitions.');
}

?>

<!doctype html>
<html lang="fr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>WebApp - Interface Onglets</title>
  <link rel="stylesheet" href="./styles.css" />
  <style>
    [hidden] {
      display: none !important;
    }

    .user-menu {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .user-info {
      font-size: 0.88rem;
      color: var(--ink-soft);
    }
    .user-info strong { color: var(--ink); }
  </style>
  <style>
    /* Full-screen fixed layout */
    html, body {
      height: 100%;
      margin: 0;
      overflow: hidden;
    }
    .layout {
      max-width: none;
      margin: 0;
      height: 100%;
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px;
      box-sizing: border-box;
    }
    .tabs {
      flex-shrink: 0;
    }
    .tabs-actions {
      display: inline-flex;
      align-items: center;
      margin-right: 8px;
    }
    .panels {
      flex: 1;
      min-height: 0;
      border-radius: 14px;
      overflow: hidden;
      display: flex;
      flex-direction: column;
    }
    .viewer-frame-wrap {
      flex: 1;
      min-height: 0;
      height: 100%;
    }
  </style>
  <style>
    body::before {
      content: '';
      position: fixed;
      inset: 0;
      z-index: -1;
      background-image: url('../fond.jpg');
      background-size: cover;
      background-position: center;
      filter: brightness(20%);
    }
  </style>
  <script src="./config.js"></script>
</head>
<body>
  <div class="bg-shape bg-shape-1" aria-hidden="true"></div>
  <div class="bg-shape bg-shape-2" aria-hidden="true"></div>

  <!--<header class="topbar">
    <div>
      <h1>WebApp Serveur Chant</h1>
    </div>
    <div class="user-menu">
      <span class="user-info" id="user-info"></span>
    </div>
  </header>-->

  <main class="layout">
    <nav class="tabs" role="tablist" aria-label="Navigation principale">
      <div class="tabs-actions">
        <a href="../index.html" class="btn btn-ghost icon-btn" title="Accueil" aria-label="Aller à l'accueil">
          <span class="icon-glyph" aria-hidden="true">&#x1f3e0;</span><span class="sr-only">Accueil</span>
        </a>
        <form action="deconnexion.php" method="post">
    <input
        type="hidden"
        name="csrf_token"
        value="<?= e($csrfToken) ?>"
    >

    <button
        class="btn btn-danger icon-btn"
        type="submit"
        title="Déconnexion"
        aria-label="Déconnexion"
    >
        <span class="icon-glyph" aria-hidden="true">&#x21aa;</span>
    </button>
</form>

      </div>
      <button class="tab is-active" role="tab" aria-selected="true" aria-controls="panel-explorer" id="tab-explorer" data-tab="explorer">Explorateur</button>
      <button class="tab" role="tab" aria-selected="false" aria-controls="panel-library" id="tab-library" data-tab="library">Bibliotheque</button>
      <button class="tab" role="tab" aria-selected="false" aria-controls="panel-settings" id="tab-settings" data-tab="settings" hidden aria-hidden="true">Parametres</button>
    </nav>

    <section class="panels">
      <article class="panel is-active" role="tabpanel" id="panel-explorer" aria-labelledby="tab-explorer" tabindex="0">
        <div class="panel-head">
          <h2>Explorateur de fichiers</h2>
          <div class="panel-head-actions">
            <button type="button" class="btn btn-ghost icon-btn open-external-btn" title="Ouvrir dans un nouvel onglet" aria-label="Ouvrir dans un nouvel onglet">
              <span class="icon-glyph" aria-hidden="true">&#x2197;</span><span class="sr-only">Ouvrir dans un nouvel onglet</span>
            </button>
          </div>
        </div>

        <div class="viewer-frame-wrap">
          <iframe
            class="viewer-frame"
            title="Explorateur"
            src="./data.php"
            loading="eager"
          ></iframe>
        </div>
      </article>

      <article class="panel" role="tabpanel" id="panel-library" aria-labelledby="tab-library" tabindex="0" hidden>
        <div class="panel-head">
          <h2>Bibliotheque des messes</h2>
          <div class="panel-head-actions">
            <button type="button" class="btn btn-ghost icon-btn open-external-btn" title="Ouvrir dans un nouvel onglet" aria-label="Ouvrir dans un nouvel onglet">
              <span class="icon-glyph" aria-hidden="true">&#x2197;</span><span class="sr-only">Ouvrir dans un nouvel onglet</span>
            </button>
          </div>
        </div>
        <div class="viewer-frame-wrap">
          <iframe
            class="viewer-frame"
            title="Bibliotheque"
            src="./library.php"
            loading="eager"
          ></iframe>
        </div>
      </article>

      <article class="panel" role="tabpanel" id="panel-settings" aria-labelledby="tab-settings" tabindex="0" hidden>
        <div class="placeholder">
          <h2>Parametres</h2>
          <p><a href="https://compte.partitions.ovh/">Aller a la gestion du compte</a></p>
          <p><a href="./admin/historic.html">Aller a la page historique</a></p>
          <p>
            <button id="seed-database" class="btn btn-ghost" type="button" title="Remplir une premiere fois les tables depuis le dossier /pdf">Initialiser la base</button>
          </p>
          <p class="hint" id="seed-status" role="status"></p>
          <p>
            <button id="import-programmes" class="btn btn-ghost" type="button" title="Transferer les programmes .json de /pdf/programmes vers la base">Importer les programmes JSON</button>
          </p>
          <p class="hint" id="import-programmes-status" role="status"></p>
        </div>
      </article>
    </section>
  </main>

  <div id="messe-info-modal" class="messe-info-modal" hidden>
    <div class="messe-info-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="messe-info-modal-title">
      <div class="messe-info-modal-head">
        <h2 id="messe-info-modal-title">Informations de la messe</h2>
        <div class="messe-info-modal-actions">
          <button id="messe-info-modal-external" class="btn btn-ghost icon-btn" type="button" title="Ouvrir dans un nouvel onglet" aria-label="Ouvrir dans un nouvel onglet">
            <span class="icon-glyph" aria-hidden="true">&#x2197;</span>
          </button>
          <button id="messe-info-modal-new-tab" class="btn btn-ghost" type="button" title="Ouvrir dans un nouvel onglet de l'application">Nouvel Onglet</button>
          <button id="messe-info-modal-close" class="btn btn-ghost icon-btn" type="button" title="Fermer" aria-label="Fermer">
            <span class="icon-glyph" aria-hidden="true">&#x00d7;</span>
          </button>
        </div>
      </div>
      <iframe id="messe-info-modal-frame" class="messe-info-modal-frame" title="Informations de la messe"></iframe>
    </div>
  </div>

  <script src="./app.js"></script>
  <script>
    document.getElementById('seed-database').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      const status = document.getElementById('seed-status');

      if (!window.confirm('Remplir les tables a partir du contenu du dossier /pdf ?')) {
        return;
      }

      const DATA_API = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.DATA_API)
        || `${(window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.BASE_URL) || ''}webapp/api/data.php`;

      button.disabled = true;
      status.classList.remove('is-error');
      status.textContent = 'Initialisation de la base en cours...';

      try {
        const body = new FormData();
        body.append('action', 'seed');
        const response = await fetch(DATA_API, { method: 'POST', body, credentials: 'include' });
        const payload = await response.json().catch(() => null);

        if (!response.ok || !payload || !payload.success) {
          throw new Error((payload && payload.message) || `HTTP ${response.status}`);
        }

        status.textContent = `Base initialisee : ${payload.chants} chant(s) et ${payload.fichiers} fichier(s) importes.`;
      } catch (error) {
        status.classList.add('is-error');
        status.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });

    function escapeHtml(value) {
      return String(value || '').replace(/[&<>'"]/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        "'": '&#39;',
        '"': '&quot;',
      }[character]));
    }

    document.getElementById('import-programmes').addEventListener('click', async (event) => {
      const button = event.currentTarget;
      const status = document.getElementById('import-programmes-status');

      if (!window.confirm('Transferer tous les programmes .json de /pdf/programmes vers la base ?')) {
        return;
      }

      const PROGRAMME_API = (window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.PROGRAMME_API)
        || `${(window.WEBAPP_CONFIG && window.WEBAPP_CONFIG.BASE_URL) || ''}webapp/api/programme.php`;

      button.disabled = true;
      status.classList.remove('is-error');
      status.innerHTML = 'Import des programmes en cours...';

      try {
        const body = new FormData();
        body.append('action', 'import_json');
        const response = await fetch(PROGRAMME_API, { method: 'POST', body, credentials: 'include' });
        const payload = await response.json().catch(() => null);

        if (!response.ok || !payload || !payload.success) {
          throw new Error((payload && payload.message) || `HTTP ${response.status}`);
        }

        const summary = `${payload.imported} programme(s) importe(s), ${payload.skipped} ignore(s), ${payload.unmatched} chant(s) non retrouve(s).`;

        const skippedDetails = payload.skippedDetails || [];
        const unmatchedDetails = payload.unmatchedDetails || [];
        const details = [];

        if (skippedDetails.length) {
          details.push(`<strong>Fichiers ignores :</strong><ul>${skippedDetails
            .map((item) => `<li>${escapeHtml(item.file)} : ${escapeHtml(item.reason)}</li>`)
            .join('')}</ul>`);
        }

        if (unmatchedDetails.length) {
          details.push(`<strong>Chants non retrouves :</strong><ul>${unmatchedDetails
            .map((item) => `<li>${escapeHtml(item.file)} : "${escapeHtml(item.name)}" (${escapeHtml(item.path) || 'chemin manquant'})</li>`)
            .join('')}</ul>`);
        }

        status.innerHTML = details.length ? `${escapeHtml(summary)}${details.join('')}` : escapeHtml(summary);
      } catch (error) {
        status.classList.add('is-error');
        status.textContent = error.message;
      } finally {
        button.disabled = false;
      }
    });
  </script>
</body>
</html>
