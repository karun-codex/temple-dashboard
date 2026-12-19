<?php
// Front controller. Every address (temple sub-address, custom domain, platform) comes here.
declare(strict_types=1);
require __DIR__ . '/app/config.php';
require __DIR__ . '/app/core.php';
require __DIR__ . '/app/tenant.php';
require __DIR__ . '/app/auth.php';

set_exception_handler(function (Throwable $e) {
    error_log('[temple] ' . $e->getMessage() . ' @ ' . $e->getFile() . ':' . $e->getLine());
    if (str_starts_with($_SERVER['REQUEST_URI'] ?? '', '/api/')) json_out(['error' => 'Something went wrong. Please try again.'], 500);
    http_response_code(500);
    echo '<!doctype html><meta charset="utf-8"><title>Something went wrong</title><p style="font:16px system-ui;padding:2rem">Something went wrong. Please try again in a moment.</p>';
    exit;
});

$method = $_SERVER['REQUEST_METHOD'];
$path = '/' . trim(rawurldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/'), '/');

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('X-Frame-Options: DENY');
header('Permissions-Policy: camera=(), microphone=(), geolocation=()');
header("Content-Security-Policy: default-src 'self'; script-src 'self' https://checkout.razorpay.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self' https://lumberjack.razorpay.com; frame-src https://api.razorpay.com https://checkout.razorpay.com; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
if (cfg('https')) header('Strict-Transport-Security: max-age=31536000');

// Local testing with `php -S`: serve real files directly.
if (PHP_SAPI === 'cli-server' && $path !== '/' && is_file(__DIR__ . $path) && preg_match('#^/(assets|uploads)/#', $path)) return false;

if ($path === '/healthz') { header('Content-Type: text/plain'); try { db(); echo 'ok'; } catch (Throwable $e) { http_response_code(503); echo 'fail'; } exit; }

if (is_platform_host() && !current_temple()) {
    require __DIR__ . '/app/platform.php';
    platform_route($method, $path);
    exit;
}

$t = current_temple();
if (!$t) {
    http_response_code(404);
    require __DIR__ . '/app/views/no-temple.php';
    exit;
}

if (preg_match('#^/support/([A-Za-z0-9_-]{20,80})$#', $path, $m)) support_enter($t, $m[1]);
if (str_starts_with($path, '/api/')) { require __DIR__ . '/app/api.php'; api_route($method, $path); }
if (preg_match('#^/r/([A-Za-z0-9_-]{8,40})$#', $path, $m)) { require __DIR__ . '/app/receipts.php'; require __DIR__ . '/app/views/receipt.php'; exit; }
if ($path === '/manifest.webmanifest') { require __DIR__ . '/app/views/manifest.php'; exit; }
if ($path === '/sw.js') {
    header('Content-Type: application/javascript'); header('Cache-Control: no-cache');
    readfile(__DIR__ . '/assets/js/sw.js'); exit;
}
if (preg_match('#^/icon-(192|512)\.png$#', $path, $m)) {
    $f = __DIR__ . '/uploads/' . (int) $t['id'] . '/icon-' . $m[1] . '.png';
    if (!is_file($f)) $f = __DIR__ . '/assets/img/icon-' . $m[1] . '.png';
    header('Content-Type: image/png'); header('Cache-Control: public, max-age=86400'); readfile($f); exit;
}
// Everything else is the staff app (it shows the login when not signed in).
require __DIR__ . '/app/views/shell.php';
