<?php
// Default settings. Real values (database password, app key, domains) go in
// app/config.local.php, which is never committed. See app/config.sample.php.
$CONFIG = [
    // The product's own domain. Temples get {slug}.{base_domain} automatically.
    'base_domain'   => 'localhost',
    // The address where the platform team signs in (create temples etc.).
    'platform_host' => 'localhost',
    // Database: 'sqlite' for local testing, 'mysql' on the server.
    'db' => [
        'driver' => 'sqlite',
        'path'   => __DIR__ . '/../storage/dev.sqlite',
        'host'   => 'localhost',
        'name'   => '',
        'user'   => '',
        'pass'   => '',
    ],
    // 32-byte key (base64) used to encrypt payment keys. Generate once:
    // php -r "echo base64_encode(random_bytes(32));"
    'app_key' => '',
    // SHA-256 of the one-time setup key used to create the first platform admin.
    'setup_key_hash' => '',
    'session_days'   => 14,
    'https'          => false,
    'max_upload_mb'  => 6,
];
if (is_file(__DIR__ . '/config.local.php')) {
    $local = require __DIR__ . '/config.local.php';
    if (is_array($local)) $CONFIG = array_replace_recursive($CONFIG, $local);
}
function cfg(string $k, $d = null) {
    global $CONFIG;
    $v = $CONFIG;
    foreach (explode('.', $k) as $p) { if (!is_array($v) || !array_key_exists($p, $v)) return $d; $v = $v[$p]; }
    return $v;
}
