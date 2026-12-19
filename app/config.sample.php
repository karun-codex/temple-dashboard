<?php
// Copy to app/config.local.php on the server and fill in. Never commit the copy.
return [
    'base_domain'   => 'templecounter.in',        // temples get {slug}.templecounter.in
    'platform_host' => 'app.templecounter.in',    // platform team signs in here
    'https'         => true,
    'db' => [
        'driver' => 'mysql',
        'host'   => 'localhost',
        'name'   => 'u123_temple',
        'user'   => 'u123_temple',
        'pass'   => 'CHANGE-ME',
    ],
    'app_key'        => 'BASE64-32-BYTES',          // php -r "echo base64_encode(random_bytes(32));"
    'setup_key_hash' => 'SHA256-OF-SETUP-KEY',      // php -r "echo hash('sha256','your-setup-key');"
];
