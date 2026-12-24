<?php

declare(strict_types=1);

const SESSION_DUREE = 60 * 60 * 24 * 2;

ini_set('session.gc_maxlifetime', (string) SESSION_DUREE);

if (session_status() !== PHP_SESSION_ACTIVE) {
    session_set_cookie_params([
        'lifetime' => SESSION_DUREE,
        'path' => '/',
        'secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off',
        'httponly' => true,
        'samesite' => 'None',
    ]);
    session_start();
}

function webappAuthError(int $status, string $message): never
{
    error_log(json_encode([
        'scope' => 'webapp-auth',
        'status' => $status,
        'message' => $message,
        'origin' => $_SERVER['HTTP_ORIGIN'] ?? null,
        'referer' => $_SERVER['HTTP_REFERER'] ?? null,
        'session_user' => $_SESSION['utilisateur_id'] ?? null,
        'cookie_present' => isset($_COOKIE[session_name()]),
    ], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE));

    http_response_code($status);
    header('Content-Type: application/json; charset=UTF-8');
    header('Cache-Control: no-store');
    echo json_encode(['success' => false, 'message' => $message]);
    exit;
}

function requireWebappAccess(bool $adminOnly = false): void
{
    if (!isset($_SESSION['utilisateur_id'])) {
        webappAuthError(401, 'Authentification requise.');
    }

    try {
        require '/var/www/compte/config/database.php';
        require_once '/var/www/compte/config/services.php';
        $allowed = utilisateurAAccesService($pdo, (int) $_SESSION['utilisateur_id'], 'partitions');
    } catch (Throwable $exception) {
        error_log('Erreur de verification des droits partitions : ' . $exception->getMessage());
        webappAuthError(500, 'Impossible de verifier vos autorisations.');
    }

    if (!$allowed || ($adminOnly && ($_SESSION['utilisateur_role'] ?? '') !== 'admin')) {
        webappAuthError(403, 'Acces refuse.');
    }
}
