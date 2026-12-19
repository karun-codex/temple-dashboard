<?php
// Platform team: create temples, their addresses and their custodian. Only on platform_host.
require_once __DIR__ . '/receipts.php';

function platform_route(string $method, string $path): void {
    if ($path === '/' ) { header('Location: /platform'); exit; }
    if (!str_starts_with($path, '/platform')) { http_response_code(404); platform_page('Not found', '<p>Not found.</p>'); return; }
    $hasAdmin = (int) val('SELECT COUNT(*) FROM platform_admins') > 0;
    $s = current_session('platform');
    $flash = '';

    if (!$hasAdmin) {
        if ($method === 'POST') {
            $in = $_POST;
            $hash = cfg('setup_key_hash');
            $err = null;
            if (!$hash || !hash_equals($hash, hash('sha256', (string) ($in['key'] ?? '')))) $err = 'The setup key is not right.';
            elseif (!filter_var($in['email'] ?? '', FILTER_VALIDATE_EMAIL)) $err = 'Please enter a valid email.';
            elseif ($e = password_ok((string) ($in['password'] ?? ''))) $err = $e;
            if (!$err) {
                $id = ins('platform_admins', ['name' => str($in['name'] ?? 'Admin', 120) ?: 'Admin', 'email' => strtolower(trim($in['email'])), 'pass_hash' => password_hash($in['password'], PASSWORD_DEFAULT), 'created_at' => now()]);
                session_start_for('platform', $id, null);
                header('Location: /platform'); exit;
            }
            $flash = $err;
        }
        platform_page('Set up', ($flash ? '<p class="note bad">' . h($flash) . '</p>' : '') . (cfg('setup_key_hash') ? '' : '<p class="note warn">Add <code>setup_key_hash</code> to app/config.local.php first.</p>') . '
        <form method="post" class="stack"><h1>Create the platform admin</h1>
        <label>Setup key<input name="key" type="password" required autocomplete="off"></label>
        <label>Your name<input name="name" required></label>
        <label>Email<input name="email" type="email" required autocomplete="username"></label>
        <label>Password (8+ characters)<input name="password" type="password" required minlength="8" autocomplete="new-password"></label>
        <button class="btn primary">Create</button></form>');
        return;
    }

    if ($path === '/platform/login' && $method === 'POST') {
        $a = one('SELECT * FROM platform_admins WHERE email = ?', [strtolower(trim((string) ($_POST['email'] ?? '')))]);
        usleep(200000);
        if ($a && $a['locked_until'] && $a['locked_until'] > now()) $flash = 'Too many tries. Please wait 15 minutes.';
        elseif ($a && check_password($a, 'platform_admins', (string) ($_POST['password'] ?? ''))) { session_start_for('platform', (int) $a['id'], null); header('Location: /platform'); exit; }
        else $flash = 'Email or password is not right.';
    }
    if (!$s) {
        platform_page('Sign in', ($flash ? '<p class="note bad">' . h($flash) . '</p>' : '') . '<form method="post" action="/platform/login" class="stack"><h1>Platform sign in</h1>
        <label>Email<input name="email" type="email" required autocomplete="username"></label>
        <label>Password<input name="password" type="password" required autocomplete="current-password"></label>
        <button class="btn primary">Sign in</button></form>');
        return;
    }
    if ($method === 'POST' && !hash_equals($s['csrf'], (string) ($_POST['_csrf'] ?? ''))) { platform_page('Expired', '<p>Please go back, reload and try again.</p>'); return; }
    $csrf = '<input type="hidden" name="_csrf" value="' . h($s['csrf']) . '">';

    if ($path === '/platform/logout' && $method === 'POST') { end_session('platform'); header('Location: /platform'); exit; }

    if ($path === '/platform/temples' && $method === 'POST') {
        $name = str($_POST['name'] ?? '', 160);
        $slug = strtolower(preg_replace('/[^a-z0-9-]/i', '', (string) ($_POST['slug'] ?? '')));
        $cname = str($_POST['custodian'] ?? '', 120);
        $phone = norm_phone($_POST['phone'] ?? '');
        $err = null;
        if ($name === '') $err = 'Temple name is needed.';
        elseif (!preg_match('/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/', $slug)) $err = 'Sub-address: 3 to 60 letters, numbers or dashes.';
        elseif (in_array($slug, ['www', 'app', 'api', 'admin', 'platform', 'mail'])) $err = 'That sub-address is reserved.';
        elseif (val('SELECT id FROM temples WHERE slug = ?', [$slug])) $err = 'That sub-address is taken.';
        elseif ($cname === '' || !phone_ok($phone)) $err = 'Custodian name and a valid mobile number are needed.';
        if (!$err) {
            $tid = ins('temples', ['slug' => $slug, 'name' => $name, 'status' => 'active', 'settings' => json_encode(default_settings(), JSON_UNESCAPED_UNICODE), 'created_at' => now()]);
            $uid = ins('users', ['temple_id' => $tid, 'name' => $cname, 'phone' => $phone, 'role' => 'custodian', 'active' => 1, 'created_at' => now()]);
            audit($tid, null, 'temple_created', $slug);
            header('Location: /platform/temples/' . $tid . '?invite=1'); exit;
        }
        $flash = $err;
    }

    if (preg_match('#^/platform/temples/(\d+)$#', $path, $mm)) {
        $t = one('SELECT * FROM temples WHERE id = ?', [(int) $mm[1]]);
        if (!$t) { platform_page('Not found', '<p>Not found.</p>'); return; }
        $msg = '';
        $invite = null;
        if ($method === 'POST') {
            $act = $_POST['act'] ?? '';
            if ($act === 'save') {
                upd('temples', ['name' => str($_POST['name'] ?? $t['name'], 160) ?: $t['name'], 'status' => ($_POST['status'] ?? '') === 'suspended' ? 'suspended' : 'active'], 'id = ?', [$t['id']]);
                $msg = 'Saved.';
            } elseif ($act === 'domain_add') {
                $host = strtolower(trim((string) ($_POST['host'] ?? '')));
                $host = preg_replace('#^https?://#', '', $host); $host = preg_replace('#[/:].*$#', '', $host); $host = preg_replace('/^www\./', '', $host);
                if (!preg_match('/^(?=.{4,190}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/', $host)) $msg = 'That does not look like a domain.';
                elseif (val('SELECT id FROM temple_domains WHERE host = ?', [$host])) $msg = 'That domain is already linked to a temple.';
                elseif ($host === strtolower(cfg('platform_host'))) $msg = 'That is the platform address.';
                else { ins('temple_domains', ['temple_id' => $t['id'], 'host' => $host]); $msg = 'Domain added. Point its DNS to the hosting and add it as an alias/parked domain in hPanel.'; }
            } elseif ($act === 'domain_remove') {
                q('DELETE FROM temple_domains WHERE id = ? AND temple_id = ?', [(int) ($_POST['id'] ?? 0), $t['id']]); $msg = 'Domain removed.';
            } elseif ($act === 'support') {
                // Open this temple's app as "Platform support": one-use link, valid 2 minutes, recorded.
                $tok = rand_token(32);
                ins('support_tokens', ['id' => hash('sha256', $tok), 'temple_id' => $t['id'], 'admin_id' => $s['user']['id'], 'expires_at' => date('Y-m-d H:i:s', time() + 120)]);
                audit((int) $t['id'], null, 'support_open', 'admin ' . $s['user']['email']);
                // A page with a link, not a redirect: the console's CSP (form-action 'self') blocks a POST redirect to another address.
                $go = temple_url($t) . '/support/' . $tok;
                header('Cache-Control: no-store');
                platform_page('Opening ' . $t['name'], '<meta http-equiv="refresh" content="0;url=' . h($go) . '"><section class="card stack"><h1>Opening ' . h($t['name']) . '…</h1><p class="muted">Signing in as Platform support. If nothing happens in a moment:</p><p><a class="btn primary" href="' . h($go) . '">Open their dashboard</a></p><p class="muted small">This link works once, for 2 minutes.</p></section>');
                exit;
            } elseif ($act === 'invite') {
                $u = one('SELECT * FROM users WHERE id = ? AND temple_id = ?', [(int) ($_POST['uid'] ?? 0), $t['id']]);
                if ($u) $invite = [$u, platform_invite($t, (int) $u['id'])];
            }
            $t = one('SELECT * FROM temples WHERE id = ?', [$t['id']]);
        }
        if (isset($_GET['invite']) && !$invite) {
            $u = one("SELECT * FROM users WHERE temple_id = ? AND role = 'custodian' AND phone <> 'support' ORDER BY id LIMIT 1", [$t['id']]);
            if ($u && !$u['pass_hash']) $invite = [$u, platform_invite($t, (int) $u['id'])];
        }
        $t['settings'] = array_replace_recursive(default_settings(), json_decode($t['settings'] ?: '{}', true) ?: []);
        $url = temple_url($t);
        $domains = all('SELECT * FROM temple_domains WHERE temple_id = ? ORDER BY id', [$t['id']]);
        $users = all("SELECT * FROM users WHERE temple_id = ? AND role = 'custodian' AND phone <> 'support' ORDER BY id", [$t['id']]);
        $stats = one("SELECT COUNT(*) n, COALESCE(SUM(total), 0) amt FROM receipts WHERE temple_id = ? AND status = 'active'", [$t['id']]);
        $html = '<p><a href="/platform">← All temples</a></p>' . ($msg ? '<p class="note">' . h($msg) . '</p>' : '');
        if ($invite) {
            $wa = 'https://wa.me/91' . $invite[0]['phone'] . '?text=' . rawurlencode("Namaskaram {$invite[0]['name']}, your temple counter for {$t['name']} is ready. Open this link to set your password (valid 72 hours): {$invite[1]}");
            $html .= '<div class="note ok"><p><strong>Invite link for ' . h($invite[0]['name']) . '</strong> (valid 72 hours, one use):</p><p class="mono break">' . h($invite[1]) . '</p><p><a class="btn" href="' . h($wa) . '" target="_blank" rel="noopener">Send on WhatsApp</a></p></div>';
        }
        $act = ' action="/platform/temples/' . (int) $t['id'] . '"';
        $visits = all("SELECT at, ref FROM audit WHERE temple_id = ? AND action = 'support_open' ORDER BY id DESC LIMIT 5", [$t['id']]);
        $html .= '<h1>' . h($t['name']) . '</h1><p class="muted">' . h($url) . ' · ' . (int) $stats['n'] . ' receipts · ' . h(money((int) $stats['amt'])) . '</p>
        <section class="card stack"><h2>Support access</h2><p class="muted">Opens this temple\'s app exactly as its custodian sees it, to check a problem. You are signed in as “Platform support” for 2 hours; receipts you make show that name, and the custodian sees each visit in Team.</p>
          <form method="post" target="_blank"' . $act . '>' . $csrf . '<input type="hidden" name="act" value="support"><button class="btn primary">Open their dashboard ↗</button></form>'
          . ($visits ? '<p class="muted small">Recent: ' . h(implode(', ', array_map(fn($v) => substr($v['at'], 0, 16), $visits))) . '</p>' : '') . '</section>
        <form method="post" class="stack card"' . $act . '>' . $csrf . '<input type="hidden" name="act" value="save"><h2>Temple</h2>
          <label>Name<input name="name" value="' . h($t['name']) . '" required></label>
          <label>Status<select name="status"><option value="active"' . ($t['status'] === 'active' ? ' selected' : '') . '>Active</option><option value="suspended"' . ($t['status'] === 'suspended' ? ' selected' : '') . '>Paused (staff cannot work)</option></select></label>
          <button class="btn primary">Save</button></form>
        <section class="card stack"><h2>Addresses</h2><p class="muted">Always works: <span class="mono">' . h($t['slug'] . '.' . cfg('base_domain')) . '</span></p><ul class="plain-list">';
        foreach ($domains as $d) $html .= '<li><span class="mono">' . h($d['host']) . '</span> <form method="post" class="inline"' . $act . '>' . $csrf . '<input type="hidden" name="act" value="domain_remove"><input type="hidden" name="id" value="' . (int) $d['id'] . '"><button class="btn small">Remove</button></form></li>';
        $html .= '</ul><form method="post" class="row"' . $act . '>' . $csrf . '<input type="hidden" name="act" value="domain_add"><input name="host" placeholder="templea1.com" aria-label="Custom domain" required><button class="btn">Add domain</button></form></section>
        <section class="card stack"><h2>Custodian</h2><ul class="plain-list">';
        foreach ($users as $u) $html .= '<li>' . h($u['name']) . ' · ' . h($u['phone']) . ' · ' . ($u['pass_hash'] ? 'active' : 'invite not used yet') . ' <form method="post" class="inline"' . $act . '>' . $csrf . '<input type="hidden" name="act" value="invite"><input type="hidden" name="uid" value="' . (int) $u['id'] . '"><button class="btn small">New invite link</button></form></li>';
        $html .= '</ul><p class="muted small">The custodian adds the rest of the staff inside the temple app.</p></section>';
        platform_page($t['name'], $html, $csrf);
        return;
    }

    // Dashboard: all temples + add form.
    $rows = all("SELECT t.*, (SELECT COUNT(*) FROM users u WHERE u.temple_id = t.id AND u.active = 1 AND u.phone <> 'support') staff, (SELECT host FROM temple_domains d WHERE d.temple_id = t.id ORDER BY id LIMIT 1) domain,
        (SELECT COUNT(*) FROM receipts r WHERE r.temple_id = t.id AND r.status = 'active' AND r.created_at >= ?) today_n,
        (SELECT MAX(created_at) FROM receipts r WHERE r.temple_id = t.id) last_at FROM temples t ORDER BY t.id DESC", [today() . ' 00:00:00']);
    $html = ($flash ? '<p class="note bad">' . h($flash) . '</p>' : '') . '<h1>Temples <span class="muted">(' . count($rows) . ')</span></h1><div class="table-wrap"><table class="table"><thead><tr><th>Temple</th><th>Address</th><th>Staff</th><th>Receipts today</th><th>Last receipt</th><th>Status</th></tr></thead><tbody>';
    foreach ($rows as $r) $html .= '<tr><td><a href="/platform/temples/' . (int) $r['id'] . '">' . h($r['name']) . '</a></td><td class="mono">' . h($r['domain'] ?: $r['slug'] . '.' . cfg('base_domain')) . '</td><td>' . (int) $r['staff'] . '</td><td>' . (int) $r['today_n'] . '</td><td>' . h($r['last_at'] ? substr($r['last_at'], 0, 16) : '—') . '</td><td>' . ($r['status'] === 'active' ? '<span class="pill ok">Active</span>' : '<span class="pill warn">Paused</span>') . '</td></tr>';
    if (!$rows) $html .= '<tr><td colspan="6" class="muted">No temples yet. Add the first one below.</td></tr>';
    $html .= '</tbody></table></div>
    <form method="post" action="/platform/temples" class="stack card">' . $csrf . '<h2>Add a temple</h2>
      <label>Temple name<input name="name" required placeholder="Sree Mahadeva Temple"></label>
      <label>Sub-address<span class="row"><input name="slug" required pattern="[a-z0-9-]{3,60}" placeholder="mahadeva"><span class="muted">.' . h(cfg('base_domain')) . '</span></span></label>
      <label>Custodian name<input name="custodian" required></label>
      <label>Custodian mobile<input name="phone" type="tel" inputmode="numeric" required></label>
      <button class="btn primary">Add temple</button></form>';
    platform_page('Temples', $html, $csrf);
}

function platform_invite(array $t, int $uid): string {
    $tok = rand_token(24);
    upd('users', ['invite_hash' => hash('sha256', $tok), 'invite_expires' => date('Y-m-d H:i:s', time() + 72 * 3600)], 'id = ?', [$uid]);
    $t['settings'] = $t['settings'] ?? [];
    return temple_url($t) . '/invite/' . $tok;
}

function platform_page(string $title, string $body, string $csrf = ''): void {
    $out = $csrf ? '<form method="post" action="/platform/logout" class="inline">' . $csrf . '<button class="btn small">Sign out</button></form>' : '';
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
    <title>' . h($title) . ' · Temple Counter platform</title><link rel="stylesheet" href="' . asset('assets/css/app.css') . '"></head>
    <body class="plain platform"><header class="pf-head"><strong>Temple Counter · Platform</strong>' . $out . '</header><main class="pf">' . $body . '</main></body></html>';
}
