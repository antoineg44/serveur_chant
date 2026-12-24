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
<!DOCTYPE html>
<html lang="fr">
<head>
	<meta charset="UTF-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0" />
	<title>Visualisation PDF</title>
	<style>
		:root {
			color-scheme: light;
			font-family: "Segoe UI", "Noto Sans", "Helvetica Neue", Arial, sans-serif;
			background: #0f172a;
			color: #e2e8f0;
		}

		* {
			box-sizing: border-box;
		}

		html,
		body {
			margin: 0;
			min-height: 100%;
		}

		body {
			min-height: 100vh;
			overflow: hidden;
			background:
				radial-gradient(circle at top, rgba(59, 130, 246, 0.25), transparent 35%),
				linear-gradient(180deg, #0f172a 0%, #020617 100%);
		}

		.layout {
			position: relative;
			min-height: 100vh;
		}

		.viewer {
			position: fixed;
			inset: 0;
			display: block;
			width: 100vw;
			height: 100vh;
			border: 0;
			background: #ffffff;
			z-index: 1;
		}

		.sidebar {
			position: fixed;
			top: 16px;
			bottom: 16px;
			width: min(360px, calc(100vw - 32px));
			display: flex;
			flex-direction: column;
			border: 1px solid rgba(148, 163, 184, 0.18);
			border-radius: 22px;
			background: rgba(15, 23, 42, 0.78);
			backdrop-filter: blur(14px);
			box-shadow: 0 24px 60px rgba(2, 6, 23, 0.35);
			z-index: 3;
		}

		.folder-sidebar {
			right: 16px;
		}

		.program-sidebar {
			left: 16px;
		}

		#program-sidebar[hidden] {
			display: none !important;
		}

		.sidebar-head {
			display: flex;
			align-items: flex-start;
			justify-content: space-between;
			gap: 12px;
			padding: 20px 18px 16px;
			border-bottom: 1px solid rgba(148, 163, 184, 0.16);
		}

		.sidebar-title {
			min-width: 0;
			flex: 1;
		}

		.sidebar-head h2 {
			margin: 0;
			font-size: 1rem;
			font-weight: 700;
		}

		.sidebar-head p {
			margin: 8px 0 0;
			font-size: 0.82rem;
			line-height: 1.45;
			color: #94a3b8;
			word-break: break-word;
		}

		.sidebar-body {
			flex: 1;
			overflow: auto;
			padding: 12px;
		}

		.sidebar-toggle {
			flex: 0 0 auto;
			padding: 8px 12px;
			border: 1px solid rgba(148, 163, 184, 0.2);
			border-radius: 999px;
			background: rgba(30, 41, 59, 0.96);
			color: #e2e8f0;
			font: inherit;
			font-size: 0.78rem;
			font-weight: 600;
			cursor: pointer;
			transition: border-color 140ms ease, background 140ms ease;
		}

		.sidebar-toggle:hover {
			border-color: rgba(96, 165, 250, 0.45);
			background: rgba(51, 65, 85, 0.98);
		}

		.sidebar-toggle[aria-pressed="true"] {
			border-color: #34d399;
			background: #065f46;
			color: #ffffff;
		}

		.program-actions {
			display: flex;
			flex-wrap: wrap;
			justify-content: flex-end;
			gap: 8px;
		}

		.sidebar-toggle-floating,
		.program-sidebar-toggle-floating {
			position: fixed;
			top: 16px;
			/* Stays under the sidebars so an open panel is never covered. */
			z-index: 2;
			display: none;
			padding: 10px 14px;
			border: 1px solid rgba(148, 163, 184, 0.22);
			border-radius: 999px;
			background: rgba(15, 23, 42, 0.9);
			color: #e2e8f0;
			font: inherit;
			font-size: 0.82rem;
			font-weight: 700;
			cursor: pointer;
			box-shadow: 0 12px 28px rgba(0, 0, 0, 0.28);
		}

		.sidebar-toggle-floating {
			right: 16px;
		}

		.program-sidebar-toggle-floating {
			position: static;
		}

		.program-floating-actions {
			position: fixed;
			top: 16px;
			left: 16px;
			z-index: 2;
			display: flex;
			flex-wrap: wrap;
			gap: 8px;
			max-width: calc(100vw - 32px);
		}

		.program-sidebar-toggle-floating:not([hidden]) {
			display: inline-flex;
			align-items: center;
			justify-content: center;
		}

		.program-sidebar-toggle-floating:disabled {
			opacity: 0.5;
			cursor: default;
		}

		.layout.is-sidebar-hidden .sidebar {
			display: none;
		}

		.layout.is-sidebar-hidden .program-sidebar {
			display: flex;
		}

		.program-sidebar.is-hidden {
			display: none;
		}

		.layout.is-sidebar-hidden .program-sidebar.is-hidden {
			display: none;
		}

		.layout.is-sidebar-hidden + .sidebar-toggle-floating {
			display: inline-flex;
			align-items: center;
			justify-content: center;
		}

		.file-list {
			display: flex;
			flex-direction: column;
			gap: 8px;
		}

		.program-part-text {
			padding: 4px 2px;
			margin-top: 8px;
			font-size: 0.82rem;
			font-weight: 700;
			letter-spacing: 0.03em;
			text-transform: uppercase;
			color: #93c5fd;
		}

		.program-text-card {
			display: block;
			width: 100%;
			padding: 12px 14px;
			border: 1px solid rgba(148, 163, 184, 0.2);
			border-radius: 14px;
			background: rgba(15, 23, 42, 0.78);
			color: #bfdbfe;
			font: inherit;
			font-weight: 600;
			text-align: left;
			overflow-wrap: anywhere;
			cursor: pointer;
		}

		.program-text-card:hover {
			border-color: rgba(96, 165, 250, 0.45);
			background: rgba(30, 41, 59, 0.96);
		}

		.program-text-dialog {
			width: min(640px, calc(100vw - 32px));
			max-height: calc(100dvh - 32px);
			padding: 0;
			border: 1px solid #cbd5e1;
			border-radius: 8px;
			background: #ffffff;
			color: #1f2937;
		}

		.program-text-dialog::backdrop {
			background: rgba(2, 6, 23, 0.7);
		}

		.program-text-dialog-layout {
			display: flex;
			flex-direction: column;
			max-height: calc(100dvh - 34px);
		}

		.program-text-dialog-head {
			display: flex;
			align-items: flex-start;
			gap: 16px;
			padding: 16px 20px;
			border-bottom: 1px solid #e2e8f0;
		}

		.program-text-dialog-head h2 {
			flex: 1;
			min-width: 0;
			margin: 0;
			font-size: 1.1rem;
			line-height: 1.4;
			overflow-wrap: anywhere;
		}

		.program-text-dialog-close {
			width: 32px;
			height: 32px;
			padding: 0;
			border: 0;
			border-radius: 4px;
			background: transparent;
			color: #475569;
			font-size: 1.5rem;
			line-height: 1;
			cursor: pointer;
		}

		.program-text-dialog-close:hover {
			background: #e2e8f0;
		}

		.program-text-dialog-content {
			margin: 0;
			padding: 20px;
			overflow: auto;
			white-space: pre-wrap;
			line-height: 1.6;
			overflow-wrap: anywhere;
		}

		.file-card {
			display: flex;
			align-items: center;
			gap: 10px;
			width: 100%;
			padding: 12px 14px;
			border: 1px solid rgba(148, 163, 184, 0.14);
			border-radius: 14px;
			background: rgba(15, 23, 42, 0.78);
			color: #e2e8f0;
			text-align: left;
		}

		.file-card.is-clickable {
			cursor: pointer;
			transition: transform 140ms ease, border-color 140ms ease, background 140ms ease;
		}

		.file-card.is-clickable:hover {
			transform: translateX(-2px);
			border-color: rgba(96, 165, 250, 0.45);
			background: rgba(30, 41, 59, 0.96);
		}

		.file-card.is-selected {
			border-color: rgba(96, 165, 250, 0.72);
			background: linear-gradient(180deg, rgba(30, 41, 59, 0.98), rgba(15, 23, 42, 0.98));
			box-shadow: inset 0 0 0 1px rgba(96, 165, 250, 0.22);
		}

		.file-card.is-disabled {
			opacity: 0.65;
		}

		.file-icon {
			flex: 0 0 34px;
			display: inline-flex;
			align-items: center;
			justify-content: center;
			width: 34px;
			height: 34px;
			border-radius: 10px;
			background: rgba(59, 130, 246, 0.18);
			font-size: 0.85rem;
			font-weight: 700;
			color: #bfdbfe;
		}

		.file-content {
			min-width: 0;
			flex: 1;
		}

		.file-name {
			display: block;
			font-size: 0.92rem;
			font-weight: 600;
			word-break: break-word;
		}

		.file-meta {
			display: block;
			margin-top: 4px;
			font-size: 0.76rem;
			color: #94a3b8;
		}

		.sidebar-empty {
			padding: 16px;
			border: 1px dashed rgba(148, 163, 184, 0.22);
			border-radius: 14px;
			font-size: 0.9rem;
			line-height: 1.5;
			color: #94a3b8;
		}

		.message {
			position: fixed;
			inset: 0;
			z-index: 10;
			display: none;
			align-items: center;
			justify-content: center;
			padding: 24px;
			text-align: center;
			font-size: 1rem;
			line-height: 1.5;
			background: rgba(2, 6, 23, 0.92);
		}

		.message.is-visible {
			display: flex;
		}

		.message-card {
			max-width: 640px;
			padding: 24px 28px;
			border: 1px solid rgba(148, 163, 184, 0.35);
			border-radius: 18px;
			background: rgba(15, 23, 42, 0.92);
			box-shadow: 0 24px 60px rgba(0, 0, 0, 0.35);
		}

		.message-card h1 {
			margin: 0 0 12px;
			font-size: 1.2rem;
		}

		.message-card p {
			margin: 0;
			color: #cbd5e1;
		}

		.audio-dock {
			position: fixed;
			right: 16px;
			bottom: 16px;
			z-index: 5;
			display: flex;
			flex-direction: column;
			align-items: flex-end;
			gap: 10px;
		}

		.audio-dock[hidden] {
			display: none;
		}

		.audio-dock-toggle {
			width: 52px;
			height: 52px;
			border-radius: 50%;
			border: 1px solid rgba(148, 163, 184, 0.3);
			background: rgba(15, 23, 42, 0.92);
			color: #bfdbfe;
			font-size: 1.35rem;
			line-height: 1;
			cursor: pointer;
			box-shadow: 0 12px 28px rgba(0, 0, 0, 0.35);
		}

		.audio-dock-toggle:hover {
			background: rgba(30, 41, 59, 0.98);
			border-color: rgba(96, 165, 250, 0.45);
		}

		.audio-dock-panel {
			width: min(340px, calc(100vw - 32px));
			padding: 14px;
			border: 1px solid rgba(148, 163, 184, 0.2);
			border-radius: 16px;
			background: rgba(15, 23, 42, 0.95);
			backdrop-filter: blur(14px);
			box-shadow: 0 24px 60px rgba(2, 6, 23, 0.4);
			display: flex;
			flex-direction: column;
			gap: 10px;
		}

		.audio-dock-panel[hidden] {
			display: none;
		}

		.audio-dock-head {
			display: flex;
			align-items: center;
			justify-content: space-between;
			font-size: 0.85rem;
			font-weight: 700;
			color: #e2e8f0;
		}

		.audio-dock-close {
			border: none;
			background: none;
			color: #94a3b8;
			font-size: 1.2rem;
			line-height: 1;
			cursor: pointer;
		}

		.audio-dock-close:hover {
			color: #e2e8f0;
		}

		.audio-dock-select {
			width: 100%;
			padding: 7px 9px;
			border-radius: 8px;
			border: 1px solid rgba(148, 163, 184, 0.25);
			background: rgba(30, 41, 59, 0.96);
			color: #e2e8f0;
			font: inherit;
		}

		.audio-dock-select[hidden] {
			display: none;
		}

		.audio-dock-player {
			width: 100%;
		}

		@media (max-width: 820px) {
			.folder-sidebar {
				top: auto;
				left: 12px;
				right: 12px;
				bottom: 12px;
				width: auto;
				max-height: min(48vh, 420px);
			}

			.program-sidebar {
				top: 12px;
				left: 12px;
				right: auto;
				bottom: 12px;
				width: min(340px, calc(100vw - 24px));
				max-height: none;
			}

			.sidebar-body {
				max-height: 100%;
			}

			.sidebar-toggle-floating {
				right: 12px;
				top: 25px;
			}

			.program-floating-actions {
				left: 12px;
				top: 25px;
			}
		}

		@media (max-width: 600px) {
			.program-floating-actions {
				max-width: calc(100vw - 180px);
			}
		}
	</style>
</head>
<body>
	<div class="layout is-sidebar-hidden">
		<iframe id="pdf-viewer" class="viewer" title="Visualisation PDF"></iframe>

		<aside id="program-sidebar" class="sidebar program-sidebar" aria-label="Programme" hidden>
			<div class="sidebar-head">
				<div class="sidebar-title">
					<h2>Programme</h2>
					<p id="program-path">Aucun programme charge</p>
				</div>
				<div class="program-actions">
					<button id="program-direct" class="sidebar-toggle" type="button" aria-pressed="false" title="Afficher les parties de réponse">Direct</button>
					<button id="program-info" class="sidebar-toggle" type="button" title="Informations">Infos</button>
					<button id="program-toggle" class="sidebar-toggle" type="button" aria-controls="program-list" aria-expanded="true">Masquer</button>
				</div>
			</div>
			<div class="sidebar-body">
				<div id="program-list" class="file-list"></div>
			</div>
		</aside>

		<aside class="sidebar folder-sidebar" aria-label="Fichiers du meme dossier">
			<div class="sidebar-head">
				<div class="sidebar-title">
					<h2>Fichiers du dossier</h2>
					<p id="folder-path">Chargement...</p>
				</div>
				<div style="display: flex; gap: 8px;">
					<button id="folder-info" class="sidebar-toggle" type="button" title="Informations du chant" disabled>Infos</button>
					<button id="sidebar-toggle" class="sidebar-toggle" type="button" aria-controls="file-list" aria-expanded="true">Masquer</button>
				</div>
			</div>
			<div class="sidebar-body">
				<div id="file-list" class="file-list"></div>
			</div>
		</aside>
	</div>
	<button id="sidebar-toggle-floating" class="sidebar-toggle-floating" type="button" aria-controls="file-list" aria-expanded="false">Afficher les fichiers</button>
	<div class="program-floating-actions">
		<button id="program-toggle-floating" class="program-sidebar-toggle-floating" type="button" aria-controls="program-list" aria-expanded="false" hidden>Afficher le programme</button>
		<button id="program-next-floating" class="program-sidebar-toggle-floating" type="button" hidden>Chant suivant</button>
	</div>

	<dialog id="program-text-dialog" class="program-text-dialog" aria-labelledby="program-text-title">
		<div class="program-text-dialog-layout">
			<div class="program-text-dialog-head">
				<h2 id="program-text-title"></h2>
				<form method="dialog"><button type="submit" class="program-text-dialog-close" title="Fermer" aria-label="Fermer">&times;</button></form>
			</div>
			<p id="program-text-content" class="program-text-dialog-content"></p>
		</div>
	</dialog>

	<div id="message" class="message" aria-live="polite">
		<div class="message-card">
			<h1>PDF introuvable</h1>
			<p id="message-text">Aucun PDF n'a ete fourni dans l'URL.</p>
		</div>
	</div>

	<div id="audio-dock" class="audio-dock" hidden>
		<div id="audio-dock-panel" class="audio-dock-panel" hidden>
			<div class="audio-dock-head">
				<span>Lecteur audio</span>
				<button id="audio-dock-close" class="audio-dock-close" type="button" aria-label="Fermer">&times;</button>
			</div>
			<select id="audio-dock-select" class="audio-dock-select" aria-label="Fichier audio" hidden></select>
			<audio id="audio-dock-player" class="audio-dock-player" controls preload="none"></audio>
		</div>
		<button id="audio-dock-toggle" class="audio-dock-toggle" type="button" aria-expanded="false" title="Lecteur audio" aria-label="Lecteur audio">&#9835;</button>
	</div>

	<script src="./config.js"></script>
	<script src="./visualisation.js"></script>
</body>
</html>
