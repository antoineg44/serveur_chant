<?php

declare(strict_types=1);

$isHttps = isset($_SERVER['HTTPS'])
    && $_SERVER['HTTPS'] !== 'off';

const SESSION_DUREE = 60 * 60 * 24 * 2; // 2 jours

ini_set('session.gc_maxlifetime', (string) SESSION_DUREE);

session_set_cookie_params([
    'lifetime' => SESSION_DUREE,
    'path' => '/',
    'secure' => $isHttps,
    'httponly' => true,
    'samesite' => 'None',
]);

session_start();

// Mémoriser la page demandée avant la connexion.
if (
    !isset($_SESSION['sso_partitions_return'])
    && isset($_GET['return'])
    && is_string($_GET['return'])
) {
    $returnUrl = $_GET['return'];

    if (
        str_starts_with($returnUrl, '/')
        && !str_starts_with($returnUrl, '//')
        && !str_contains($returnUrl, '\\')
    ) {
        $_SESSION['sso_partitions_return'] = $returnUrl;
    }
}


if (isset($_SESSION['utilisateur_id'])) {
    $returnUrl = $_SESSION['sso_partitions_return'] ?? '/webapp/index.php';

    unset($_SESSION['sso_partitions_return']);

    header('Location: ' . $returnUrl);
    exit;
}


function base64Url(string $valeur): string
{
    return rtrim(strtr(base64_encode($valeur), '+/', '-_'), '=');
}

// Créer les éléments PKCE pour cette tentative de connexion.
$verifier = base64Url(random_bytes(32));
$challenge = base64Url(hash('sha256', $verifier, true));
$state = base64Url(random_bytes(32));

$_SESSION['sso_partitions_pending'] = [
    'verifier' => $verifier,
    'state' => $state,
];

$parametres = [
    'client_id' => 'partitions',
    'redirect_uri' => 'https://app.partitions.ovh/sso/callback.php',
    'response_type' => 'code',
    'code_challenge' => $challenge,
    'code_challenge_method' => 'S256',
    'state' => $state,
];

$url = 'https://compte.partitions.ovh/sso/authorize.php?'
    . http_build_query($parametres, '', '&', PHP_QUERY_RFC3986);

header('Cache-Control: no-store');
header('Referrer-Policy: no-referrer');
header('Location: ' . $url);
exit;
