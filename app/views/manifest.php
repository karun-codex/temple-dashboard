<?php
header('Content-Type: application/manifest+json');
$s = $t['settings'];
echo json_encode([
    'name' => $t['name'], 'short_name' => $s['short'] ?: mb_substr($t['name'], 0, 12),
    'start_url' => '/counter', 'scope' => '/', 'display' => 'standalone',
    'background_color' => '#fbf7ef', 'theme_color' => $s['theme']['primary'],
    'icons' => [['src' => '/icon-192.png', 'sizes' => '192x192', 'type' => 'image/png'], ['src' => '/icon-512.png', 'sizes' => '512x512', 'type' => 'image/png', 'purpose' => 'any maskable']],
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
