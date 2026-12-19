<?php
// Staff app shell for one temple. The page is branded before any script runs.
$s = $t['settings'];
$sess = current_session('staff');
$boot = ['temple' => public_temple($t), 'user' => $sess ? user_out($sess['user']) : null, 'csrf' => $sess['csrf'] ?? null,
    'themes' => THEMES, 'today' => today(), 'demo' => false];
$title = $t['name'];
$brand = $s['theme']['primary']; $accent = $s['theme']['accent'];
header('Cache-Control: no-store');
?><!doctype html>
<html lang="<?= $s['ui_lang'] === 'ml' ? 'ml' : 'en' ?>">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title><?= h($title) ?></title>
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="<?= h($brand) ?>">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" href="/icon-192.png">
<link rel="apple-touch-icon" href="/icon-192.png">
<meta name="apple-mobile-web-app-capable" content="yes">
<link rel="preload" href="<?= asset('assets/fonts/figtree.woff2') ?>" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="<?= asset('assets/css/app.css') ?>">
<style>:root{--brand:<?= h($brand) ?>;--accent:<?= h($accent) ?>}</style>
<script type="application/json" id="boot"><?= json_encode($boot, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
<script type="module" src="<?= asset('assets/js/app.js') ?>"></script>
</head>
<body>
<a class="skip" href="#view">Skip to content</a>
<div id="app" aria-live="polite"><div class="boot-splash"><span class="lamp" aria-hidden="true"></span><p><?= h($title) ?></p></div></div>
<div id="print-root" aria-hidden="true"></div>
<noscript><p style="padding:2rem">Please turn on JavaScript to use the temple counter.</p></noscript>
</body>
</html>
