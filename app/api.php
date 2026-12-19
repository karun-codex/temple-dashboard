<?php
// JSON API for one temple. Every query is limited to the temple of this address.
require_once __DIR__ . '/receipts.php';

function api_route(string $method, string $path): never {
    $t = current_temple();
    if (!$t) fail('No temple at this address.', 404);
    $tid = (int) $t['id'];
    $seg = explode('/', trim(substr($path, 4), '/')); // after /api
    $a = $seg[0] ?? ''; $b = $seg[1] ?? null; $c = $seg[2] ?? null;

    // ---------- public (no sign-in) ----------
    if ($a === 'boot' && $method === 'GET') {
        $s = current_session('staff');
        json_out(['temple' => public_temple($t), 'user' => $s ? user_out($s['user']) : null, 'csrf' => $s['csrf'] ?? null,
            'themes' => THEMES, 'today' => today()]);
    }
    if ($a === 'login' && $method === 'POST') api_login($t);
    if ($a === 'invite') api_invite($t, $method, $b);
    if ($a === 'r' && $b) public_receipt_api($t, $method, $b, $c);
    if ($a === 'razorpay' && $b === 'webhook' && $method === 'POST') razorpay_webhook($t);

    $ss = current_session('staff');
    if ($t['status'] !== 'active' && !($ss && is_support($ss['user']))) fail('This temple account is paused. Please contact support.', 423);

    // ---------- signed in ----------
    switch ($a) {
        case 'logout':
            if ($method !== 'POST') break;
            $s = current_session('staff'); if ($s) check_csrf($s);
            end_session('staff'); json_out(['ok' => true]);
        case 'me':
            $u = staff();
            if ($method === 'POST' && $b === 'password') {
                $in = body();
                if (!password_verify((string) ($in['current'] ?? ''), (string) $u['pass_hash'])) fail('The current password is not right.');
                if ($e = password_ok((string) ($in['password'] ?? ''))) fail($e);
                upd('users', ['pass_hash' => password_hash($in['password'], PASSWORD_DEFAULT)], 'id = ?', [$u['id']]);
                q('DELETE FROM sessions WHERE user_id = ? AND kind = ? AND csrf <> ?', [$u['id'], 'staff', current_session('staff')['csrf']]);
                json_out(['ok' => true]);
            }
            json_out(['user' => user_out($u)]);
        case 'offerings': api_offerings($t, $method, $b);
        case 'deities': api_deities($t, $method, $b);
        case 'receipts': api_receipts($t, $method, $b, $c);
        case 'reports': api_reports($t, $method, $b);
        case 'expenses': api_expenses($t, $method, $b);
        case 'team': api_team($t, $method, $b, $c);
        case 'settings': api_settings($t, $method, $b);
        case 'upload': api_upload($t);
        case 'people':
            // Quick fill: earlier names for a phone number (same family next time).
            staff();
            $ph = norm_phone($_GET['phone'] ?? '');
            if (strlen($ph) < 10) json_out(['people' => []]);
            $rows = all('SELECT p.name, p.star, MAX(r.id) last FROM receipt_people p JOIN receipts r ON r.id = p.receipt_id WHERE r.temple_id = ? AND r.phone = ? GROUP BY p.name, p.star ORDER BY last DESC LIMIT 12', [$tid, $ph]);
            json_out(['people' => array_map(fn($r) => ['name' => $r['name'], 'star' => (int) $r['star']], $rows)]);
    }
    fail('Not found.', 404);
}

// ---------- sign in ----------
function api_login(array $t): never {
    $in = body();
    $phone = norm_phone($in['phone'] ?? '');
    $pass = (string) ($in['password'] ?? '');
    usleep(200000);
    // Only this temple's staff are checked. A login from another temple never matches.
    $u = one('SELECT * FROM users WHERE temple_id = ? AND phone = ?', [$t['id'], $phone]);
    $msg = 'Phone number or password is not right.';
    if (!$u || !$u['active']) fail($msg, 401);
    if ($u['locked_until'] && $u['locked_until'] > now()) fail('Too many tries. Please wait ' . LOCK_MINUTES . ' minutes and try again.', 429);
    if (!$u['pass_hash']) fail('Please open the invite link you were sent on WhatsApp to set your password first.', 401);
    if ($t['status'] !== 'active') fail('This temple account is paused. Please contact support.', 423);
    if (!check_password($u, 'users', $pass)) fail($msg, 401);
    $s = session_start_for('staff', (int) $u['id'], (int) $t['id']);
    upd('users', ['last_login' => now()], 'id = ?', [$u['id']]);
    audit((int) $t['id'], (int) $u['id'], 'login');
    json_out(['user' => user_out($u), 'csrf' => $s['csrf']]);
}

function api_invite(array $t, string $method, ?string $token): never {
    $token = $token ?: (string) (body()['token'] ?? '');
    $u = $token ? one('SELECT * FROM users WHERE temple_id = ? AND invite_hash = ? AND active = 1', [$t['id'], hash('sha256', $token)]) : null;
    if (!$u || $u['invite_expires'] < now()) fail('This link has expired or was already used. Ask your temple custodian for a new link.', 410);
    if ($method === 'GET') json_out(['name' => $u['name'], 'phone' => $u['phone'], 'role' => $u['role']]);
    if ($method !== 'POST') fail('Not found.', 404);
    $p = (string) (body()['password'] ?? '');
    if ($e = password_ok($p)) fail($e);
    upd('users', ['pass_hash' => password_hash($p, PASSWORD_DEFAULT), 'invite_hash' => null, 'invite_expires' => null, 'failed' => 0, 'locked_until' => null, 'last_login' => now()], 'id = ?', [$u['id']]);
    q('DELETE FROM sessions WHERE user_id = ? AND kind = ?', [$u['id'], 'staff']);
    $s = session_start_for('staff', (int) $u['id'], (int) $t['id']);
    audit((int) $t['id'], (int) $u['id'], 'password_set');
    $u = one('SELECT * FROM users WHERE id = ?', [$u['id']]);
    json_out(['user' => user_out($u), 'csrf' => $s['csrf']]);
}

// ---------- offerings and deities ----------
function offering_out(array $o): array {
    return ['id' => (int) $o['id'], 'name' => $o['name'], 'name_ml' => (string) $o['name_ml'], 'price' => (int) $o['price'],
        'print_mode' => $o['print_mode'], 'deity_id' => $o['deity_id'] ? (int) $o['deity_id'] : null, 'category' => (string) $o['category'],
        'needs_star' => (int) $o['needs_star'], 'active' => (int) $o['active'], 'sort' => (int) $o['sort'], 'uses' => (int) $o['uses']];
}
function offering_in(array $in): array {
    $name = str($in['name'] ?? '', 160);
    if ($name === '') fail('Please give the offering a name.');
    $price = (int) round(((float) ($in['price'] ?? 0)) * 100);
    if ($price < 0 || $price > 100000000) fail('Please check the price.');
    return ['name' => $name, 'name_ml' => str($in['name_ml'] ?? '', 200), 'price' => $price,
        'print_mode' => ($in['print_mode'] ?? '') === 'separate' ? 'separate' : 'combined',
        'deity_id' => !empty($in['deity_id']) ? (int) $in['deity_id'] : null, 'category' => str($in['category'] ?? '', 60),
        'needs_star' => !isset($in['needs_star']) || $in['needs_star'] ? 1 : 0, 'active' => !isset($in['active']) || $in['active'] ? 1 : 0];
}
function api_offerings(array $t, string $method, ?string $id): never {
    $tid = (int) $t['id'];
    if ($method === 'GET') {
        staff();
        $rows = all('SELECT * FROM offerings WHERE temple_id = ? ORDER BY sort, uses DESC, name', [$tid]);
        json_out(['offerings' => array_map('offering_out', $rows)]);
    }
    $u = staff('manager');
    if ($method === 'POST' && $id === 'order') {
        foreach ((array) (body()['ids'] ?? []) as $i => $oid) q('UPDATE offerings SET sort = ? WHERE id = ? AND temple_id = ?', [$i, (int) $oid, $tid]);
        json_out(['ok' => true]);
    }
    if ($method === 'POST' && !$id) {
        $row = offering_in(body());
        if ($row['deity_id'] && !val('SELECT id FROM deities WHERE id = ? AND temple_id = ?', [$row['deity_id'], $tid])) $row['deity_id'] = null;
        if (val('SELECT id FROM offerings WHERE temple_id = ? AND LOWER(name) = LOWER(?)', [$tid, $row['name']])) fail('An offering with this name is already on the list.');
        $row += ['temple_id' => $tid, 'sort' => (int) val('SELECT COALESCE(MAX(sort), 0) + 1 FROM offerings WHERE temple_id = ?', [$tid]), 'created_at' => now()];
        $nid = ins('offerings', $row);
        audit($tid, (int) $u['id'], 'offering_add', $row['name']);
        json_out(['offering' => offering_out(one('SELECT * FROM offerings WHERE id = ?', [$nid]))]);
    }
    $o = $id ? one('SELECT * FROM offerings WHERE id = ? AND temple_id = ?', [(int) $id, $tid]) : null;
    if (!$o) fail('Not found.', 404);
    if ($method === 'PUT') {
        $row = offering_in(body() + ['name' => $o['name']]);
        if ($row['deity_id'] && !val('SELECT id FROM deities WHERE id = ? AND temple_id = ?', [$row['deity_id'], $tid])) $row['deity_id'] = null;
        upd('offerings', $row, 'id = ?', [$o['id']]);
        json_out(['offering' => offering_out(one('SELECT * FROM offerings WHERE id = ?', [$o['id']]))]);
    }
    if ($method === 'DELETE') {
        // Never lose history: an offering already used is only switched off.
        if ((int) $o['uses'] > 0 || val('SELECT id FROM receipt_items WHERE offering_id = ? LIMIT 1', [$o['id']])) {
            upd('offerings', ['active' => 0], 'id = ?', [$o['id']]);
            json_out(['ok' => true, 'archived' => true]);
        }
        q('DELETE FROM offerings WHERE id = ?', [$o['id']]);
        json_out(['ok' => true]);
    }
    fail('Not found.', 404);
}
function api_deities(array $t, string $method, ?string $id): never {
    $tid = (int) $t['id'];
    if ($method === 'GET') { staff(); json_out(['deities' => deities($tid)]); }
    staff('manager');
    $in = body();
    $row = ['name' => str($in['name'] ?? '', 120), 'name_ml' => str($in['name_ml'] ?? '', 160)];
    if ($method === 'POST') {
        if ($row['name'] === '') fail('Please give a name.');
        ins('deities', $row + ['temple_id' => $tid, 'sort' => (int) val('SELECT COUNT(*) FROM deities WHERE temple_id = ?', [$tid])]);
    } elseif ($method === 'PUT' && $id) {
        if ($row['name'] === '') fail('Please give a name.');
        upd('deities', $row, 'id = ? AND temple_id = ?', [(int) $id, $tid]);
    } elseif ($method === 'DELETE' && $id) {
        q('UPDATE offerings SET deity_id = NULL WHERE deity_id = ? AND temple_id = ?', [(int) $id, $tid]);
        q('DELETE FROM deities WHERE id = ? AND temple_id = ?', [(int) $id, $tid]);
    }
    json_out(['deities' => deities($tid)]);
}
function deities(int $tid): array {
    return array_map(fn($d) => ['id' => (int) $d['id'], 'name' => $d['name'], 'name_ml' => (string) $d['name_ml']],
        all('SELECT * FROM deities WHERE temple_id = ? ORDER BY sort, id', [$tid]));
}

// ---------- reports ----------
function range_in(): array {
    $from = $_GET['from'] ?? today(); $to = $_GET['to'] ?? $from;
    if (!valid_date($from) || !valid_date($to)) fail('Please pick a valid date.');
    if ($to < $from) [$from, $to] = [$to, $from];
    if ((strtotime($to) - strtotime($from)) > 400 * 86400) fail('Please pick a shorter period (up to about a year).');
    return [$from, $to];
}
function api_reports(array $t, string $method, ?string $kind): never {
    $u = staff();
    $tid = (int) $t['id'];
    if ($kind === 'summary') {
        [$from, $to] = range_in();
        $basis = ($_GET['basis'] ?? 'collected') === 'puja' ? 'puja' : 'collected';
        $endNext = date('Y-m-d', strtotime($to . ' +1 day'));
        $rw = $basis === 'puja' ? 'r.puja_date BETWEEN ? AND ?' : 'r.created_at >= ? AND r.created_at < ?';
        $rp = $basis === 'puja' ? [$tid, $from, $to] : [$tid, $from . ' 00:00:00', $endNext . ' 00:00:00'];
        // Counter staff see only their own collection; managers see everyone.
        $mine = !can($u, 'manager');
        $own = $mine ? ' AND r.created_by = ' . (int) $u['id'] : '';
        $off = all("SELECT i.name, MAX(i.name_ml) name_ml, SUM(i.qty) qty, COUNT(*) n, SUM(i.amount) amount FROM receipt_items i JOIN receipts r ON r.id = i.receipt_id WHERE r.temple_id = ? AND $rw AND r.status = 'active'$own GROUP BY i.name ORDER BY qty DESC", $rp);
        $methods = all("SELECT r.method, r.pay_status, COUNT(*) n, SUM(r.total) amount FROM receipts r WHERE r.temple_id = ? AND $rw AND r.status = 'active'$own GROUP BY r.method, r.pay_status", $rp);
        $staff = all("SELECT r.created_by uid, u.name, r.method, COUNT(*) n, SUM(r.total) amount FROM receipts r LEFT JOIN users u ON u.id = r.created_by WHERE r.temple_id = ? AND $rw AND r.status = 'active' AND r.pay_status = 'paid'$own GROUP BY r.created_by, u.name, r.method", $rp);
        $tot = one("SELECT COUNT(*) receipts, COALESCE(SUM(r.total), 0) amount, COALESCE(SUM(CASE WHEN r.pay_status = 'pending' THEN r.total ELSE 0 END), 0) pending FROM receipts r WHERE r.temple_id = ? AND $rw AND r.status = 'active'$own", $rp);
        $people = (int) val("SELECT COUNT(*) FROM receipt_people p JOIN receipts r ON r.id = p.receipt_id WHERE r.temple_id = ? AND $rw AND r.status = 'active'$own", $rp);
        $cancelled = (int) val("SELECT COUNT(*) FROM receipts r WHERE r.temple_id = ? AND $rw AND r.status = 'cancelled'$own", $rp);
        $exp = can($u, 'manager') ? (int) val('SELECT COALESCE(SUM(amount), 0) FROM expenses WHERE temple_id = ? AND date BETWEEN ? AND ?', [$tid, $from, $to]) : null;
        $ints = fn($rows, $keys) => array_map(function ($r) use ($keys) { foreach ($keys as $k) $r[$k] = (int) $r[$k]; return $r; }, $rows);
        json_out(['from' => $from, 'to' => $to, 'basis' => $basis, 'only_mine' => $mine,
            'totals' => ['receipts' => (int) $tot['receipts'], 'amount' => (int) $tot['amount'], 'pending' => (int) $tot['pending'], 'people' => $people, 'cancelled' => $cancelled, 'expenses' => $exp],
            'offerings' => $ints($off, ['qty', 'n', 'amount']), 'methods' => $ints($methods, ['n', 'amount']), 'staff' => $ints($staff, ['n', 'amount'])]);
    }
    if ($kind === 'priest') {
        $date = $_GET['date'] ?? today();
        if (!valid_date($date)) fail('Please pick a valid date.');
        $rows = all("SELECT i.name, i.name_ml, i.deity, i.qty, p.name person, p.star, r.no, r.fy FROM receipt_items i JOIN receipt_people p ON p.id = i.person_id JOIN receipts r ON r.id = i.receipt_id WHERE i.temple_id = ? AND i.puja_date = ? AND r.status = 'active' ORDER BY i.name, r.id, p.pos LIMIT 50000", [$tid, $date]);
        $groups = [];
        foreach ($rows as $r) {
            $k = $r['name'];
            $groups[$k] ??= ['name' => $r['name'], 'name_ml' => (string) $r['name_ml'], 'qty' => 0, 'entries' => []];
            $groups[$k]['qty'] += (int) $r['qty'];
            $groups[$k]['entries'][] = ['person' => $r['person'], 'star' => (int) $r['star'], 'qty' => (int) $r['qty'], 'deity' => (string) $r['deity'], 'no' => receipt_code($t, (int) $r['fy'], (int) $r['no'])];
        }
        json_out(['date' => $date, 'groups' => array_values($groups)]);
    }
    if ($kind === 'month') {
        staff('manager');
        $m = $_GET['month'] ?? date('Y-m');
        if (!preg_match('/^\d{4}-\d{2}$/', $m)) fail('Please pick a month.');
        $from = "$m-01"; $next = date('Y-m-d', strtotime("$from +1 month")); $to = date('Y-m-d', strtotime("$next -1 day"));
        $inc = all("SELECT SUBSTR(created_at, 1, 10) d, SUM(total) amount, COUNT(*) n FROM receipts WHERE temple_id = ? AND created_at >= ? AND created_at < ? AND status = 'active' AND pay_status = 'paid' GROUP BY SUBSTR(created_at, 1, 10) ORDER BY d", [$tid, "$from 00:00:00", "$next 00:00:00"]);
        $exp = all('SELECT date d, SUM(amount) amount FROM expenses WHERE temple_id = ? AND date BETWEEN ? AND ? GROUP BY date ORDER BY date', [$tid, $from, $to]);
        $cat = all('SELECT category, SUM(amount) amount, COUNT(*) n FROM expenses WHERE temple_id = ? AND date BETWEEN ? AND ? GROUP BY category ORDER BY amount DESC', [$tid, $from, $to]);
        $fix = fn($rows) => array_map(fn($r) => array_map(fn($v) => is_numeric($v) && !preg_match('/-/', (string) $v) ? (int) $v : $v, $r), $rows);
        json_out(['month' => $m, 'income' => $fix($inc), 'expenses' => $fix($exp), 'categories' => $fix($cat)]);
    }
    fail('Not found.', 404);
}

// ---------- expenses ----------
function expense_out(array $e): array {
    return ['id' => (int) $e['id'], 'date' => $e['date'], 'category' => $e['category'], 'description' => (string) $e['description'],
        'amount' => (int) $e['amount'], 'method' => $e['method'], 'paid_to' => (string) $e['paid_to'], 'by' => $e['by_name'] ?? null];
}
function api_expenses(array $t, string $method, ?string $id): never {
    $u = staff('manager');
    $tid = (int) $t['id'];
    if ($method === 'GET') {
        $m = $_GET['month'] ?? date('Y-m');
        if (!preg_match('/^\d{4}-\d{2}$/', $m)) fail('Please pick a month.');
        $from = "$m-01"; $to = date('Y-m-d', strtotime("$from +1 month -1 day"));
        $rows = all('SELECT e.*, u.name by_name FROM expenses e LEFT JOIN users u ON u.id = e.created_by WHERE e.temple_id = ? AND e.date BETWEEN ? AND ? ORDER BY e.date DESC, e.id DESC', [$tid, $from, $to]);
        json_out(['month' => $m, 'expenses' => array_map('expense_out', $rows)]);
    }
    $in = body();
    $row = null;
    if ($method === 'POST' || $method === 'PUT') {
        $amt = (int) round(((float) ($in['amount'] ?? 0)) * 100);
        if ($amt <= 0) fail('Please enter the amount.');
        $date = $in['date'] ?? today();
        if (!valid_date($date)) fail('Please pick a valid date.');
        $cat = str($in['category'] ?? '', 80);
        if ($cat === '') fail('Please pick a category.');
        $row = ['date' => $date, 'category' => $cat, 'description' => str($in['description'] ?? '', 255), 'amount' => $amt,
            'method' => in_array($in['method'] ?? '', ['cash', 'bank', 'upi', 'cheque']) ? $in['method'] : 'cash', 'paid_to' => str($in['paid_to'] ?? '', 160)];
    }
    if ($method === 'POST') {
        $nid = ins('expenses', $row + ['temple_id' => $tid, 'created_by' => $u['id'], 'created_at' => now()]);
        audit($tid, (int) $u['id'], 'expense_add', (string) $nid);
        json_out(['expense' => expense_out(one('SELECT * FROM expenses WHERE id = ?', [$nid]))]);
    }
    if (!$id || !one('SELECT id FROM expenses WHERE id = ? AND temple_id = ?', [(int) $id, $tid])) fail('Not found.', 404);
    if ($method === 'PUT') { upd('expenses', $row, 'id = ?', [(int) $id]); json_out(['expense' => expense_out(one('SELECT * FROM expenses WHERE id = ?', [(int) $id]))]); }
    if ($method === 'DELETE') { q('DELETE FROM expenses WHERE id = ?', [(int) $id]); audit($tid, (int) $u['id'], 'expense_delete', (string) $id); json_out(['ok' => true]); }
    fail('Not found.', 404);
}

// ---------- team ----------
function api_team(array $t, string $method, ?string $id, ?string $act): never {
    $me = staff('custodian');
    $tid = (int) $t['id'];
    $list = fn() => json_out(['team' => array_map('user_out', all("SELECT * FROM users WHERE temple_id = ? AND phone <> ? ORDER BY active DESC, CASE role WHEN 'custodian' THEN 0 WHEN 'manager' THEN 1 ELSE 2 END, name", [$tid, SUPPORT_PHONE])),
        // Shown to the custodian, so platform support visits are never hidden.
        'support_visits' => all("SELECT at FROM audit WHERE temple_id = ? AND action = 'support_in' ORDER BY id DESC LIMIT 5", [$tid])]);
    if ($method === 'GET') $list();
    $in = body();
    $role = in_array($in['role'] ?? '', array_keys(ROLES)) ? $in['role'] : 'counter';
    if ($method === 'POST' && !$id) {
        $name = str($in['name'] ?? '', 120);
        $phone = norm_phone($in['phone'] ?? '');
        if ($name === '') fail('Please enter the name.');
        if (!phone_ok($phone)) fail('Please enter a valid mobile number.');
        if (val('SELECT id FROM users WHERE temple_id = ? AND phone = ?', [$tid, $phone])) fail('This number is already in your team.');
        $nid = ins('users', ['temple_id' => $tid, 'name' => $name, 'phone' => $phone, 'role' => $role, 'active' => 1, 'created_at' => now()]);
        audit($tid, (int) $me['id'], 'team_add', $phone);
        json_out(['user' => user_out(one('SELECT * FROM users WHERE id = ?', [$nid]))] + invite_link($t, $nid));
    }
    $u = $id ? one('SELECT * FROM users WHERE id = ? AND temple_id = ? AND phone <> ?', [(int) $id, $tid, SUPPORT_PHONE]) : null;
    if (!$u) fail('Not found.', 404);
    if ($method === 'POST' && $act === 'invite') {
        audit($tid, (int) $me['id'], 'team_invite', $u['phone']);
        json_out(['user' => user_out($u)] + invite_link($t, (int) $u['id']));
    }
    if ($method === 'PUT') {
        $active = !isset($in['active']) || $in['active'] ? 1 : 0;
        $custodians = (int) val("SELECT COUNT(*) FROM users WHERE temple_id = ? AND role = 'custodian' AND active = 1 AND phone <> ?", [$tid, SUPPORT_PHONE]);
        if ($u['role'] === 'custodian' && ($role !== 'custodian' || !$active) && $custodians <= 1) fail('The temple needs at least one active custodian.');
        if ((int) $u['id'] === (int) $me['id'] && !$active) fail('You cannot switch off your own login.');
        $name = str($in['name'] ?? $u['name'], 120) ?: $u['name'];
        upd('users', ['name' => $name, 'role' => $role, 'active' => $active], 'id = ?', [$u['id']]);
        if (!$active) q('DELETE FROM sessions WHERE user_id = ? AND kind = ?', [$u['id'], 'staff']);
        audit($tid, (int) $me['id'], 'team_edit', $u['phone']);
        $list();
    }
    fail('Not found.', 404);
}
function invite_link(array $t, int $uid): array {
    $tok = rand_token(24);
    upd('users', ['invite_hash' => hash('sha256', $tok), 'invite_expires' => date('Y-m-d H:i:s', time() + 72 * 3600)], 'id = ?', [$uid]);
    return ['invite_url' => here_url() . '/invite/' . $tok, 'invite_expires' => date('Y-m-d H:i', time() + 72 * 3600)];
}

// ---------- settings and uploads ----------
function api_settings(array $t, string $method, ?string $part): never {
    $tid = (int) $t['id'];
    $s = $t['settings'];
    if ($method === 'GET') {
        $u = staff('manager');
        $out = ['temple' => public_temple($t), 'deities' => deities($tid), 'themes' => THEMES,
            'domains' => array_column(all('SELECT host FROM temple_domains WHERE temple_id = ?', [$tid]), 'host'),
            'default_address' => $t['slug'] . '.' . cfg('base_domain')];
        if (can($u, 'custodian')) {
            $sec = json_decode(unseal($t['pay']) ?: '{}', true) ?: [];
            $out['payments'] = ['upi_vpa' => $s['payments']['upi_vpa'], 'upi_name' => $s['payments']['upi_name'], 'methods' => $s['payments']['methods'],
                'razorpay_key_id' => $s['payments']['razorpay_key_id'], 'razorpay_on' => (bool) $s['payments']['razorpay_on'],
                'razorpay_secret_set' => !empty($sec['razorpay_secret']), 'webhook_secret_set' => !empty($sec['webhook_secret']),
                'webhook_url' => here_url() . '/api/razorpay/webhook'];
        }
        json_out($out);
    }
    if ($method !== 'PUT') fail('Not found.', 404);
    $in = body();
    if ($part === 'payments') {
        $u = staff('custodian');
        $vpa = str($in['upi_vpa'] ?? '', 80);
        if ($vpa !== '' && !preg_match('/^[a-zA-Z0-9.\-_]{2,64}@[a-zA-Z0-9.\-]{2,64}$/', $vpa)) fail('That UPI ID does not look right (it looks like name@bank).');
        $s['payments']['upi_vpa'] = $vpa;
        $s['payments']['upi_name'] = str($in['upi_name'] ?? '', 80);
        $s['payments']['methods'] = array_values(array_intersect(['cash', 'upi', 'card'], (array) ($in['methods'] ?? ['cash'])));
        if (!in_array('cash', $s['payments']['methods'])) array_unshift($s['payments']['methods'], 'cash');
        $kid = str($in['razorpay_key_id'] ?? '', 60);
        if ($kid !== '' && !preg_match('/^rzp_(test|live)_[A-Za-z0-9]{6,}$/', $kid)) fail('The Razorpay Key ID starts with rzp_live_ or rzp_test_.');
        $s['payments']['razorpay_key_id'] = $kid;
        $sec = json_decode(unseal($t['pay']) ?: '{}', true) ?: [];
        if (!empty($in['razorpay_secret'])) $sec['razorpay_secret'] = str($in['razorpay_secret'], 120);
        if (!empty($in['webhook_secret'])) $sec['webhook_secret'] = str($in['webhook_secret'], 120);
        if (!empty($in['clear_razorpay'])) { $sec = []; $s['payments']['razorpay_key_id'] = ''; }
        $s['payments']['razorpay_on'] = !empty($in['razorpay_on']) && $s['payments']['razorpay_key_id'] && !empty($sec['razorpay_secret']);
        save_settings($t, $s);
        upd('temples', ['pay' => $sec ? seal(json_encode($sec)) : null], 'id = ?', [$tid]);
        audit($tid, (int) $u['id'], 'payments_saved');
        json_out(['ok' => true]);
    }
    $u = staff('manager');
    $name = str($in['name'] ?? $t['name'], 160);
    if ($name === '') fail('The temple name cannot be empty.');
    foreach (['name_ml' => 200, 'short' => 40, 'caption' => 200, 'caption_ml' => 240, 'address' => 300, 'place' => 120] as $k => $max) if (isset($in[$k])) $s[$k] = str($in[$k], $max);
    if (isset($in['phone'])) $s['phone'] = str($in['phone'], 40);
    foreach (['logo', 'hero'] as $k) if (isset($in[$k])) $s[$k] = (is_string($in[$k]) && ($in[$k] === '' || str_starts_with($in[$k], '/uploads/' . $tid . '/'))) ? $in[$k] : $s[$k];
    if (isset($in['theme']) && is_array($in['theme'])) {
        $p = $in['theme']['preset'] ?? 'custom';
        $s['theme']['preset'] = isset(THEMES[$p]) ? $p : 'custom';
        foreach (['primary', 'accent'] as $k) if (hex_ok($in['theme'][$k] ?? null)) $s['theme'][$k] = strtolower($in['theme'][$k]);
    }
    if (isset($in['receipt']) && is_array($in['receipt'])) {
        $r = $in['receipt'];
        $s['receipt']['lang'] = in_array($r['lang'] ?? '', ['ml', 'en', 'both']) ? $r['lang'] : $s['receipt']['lang'];
        $s['receipt']['paper'] = in_array((string) ($r['paper'] ?? ''), ['58', '80', 'a4']) ? (string) $r['paper'] : $s['receipt']['paper'];
        foreach (['header' => 200, 'footer' => 200] as $k => $max) if (isset($r[$k])) $s['receipt'][$k] = str($r[$k], $max);
        if (isset($r['prefix'])) $s['receipt']['prefix'] = strtoupper(preg_replace('/[^A-Za-z0-9]/', '', (string) $r['prefix']));
        $s['receipt']['prefix'] = substr($s['receipt']['prefix'], 0, 8);
        if (isset($r['link_qr'])) $s['receipt']['link_qr'] = (bool) $r['link_qr'];
    }
    if (isset($in['ui_lang'])) $s['ui_lang'] = $in['ui_lang'] === 'en' ? 'en' : 'ml';
    if (isset($in['expense_categories']) && is_array($in['expense_categories'])) {
        $cats = array_values(array_unique(array_filter(array_map(fn($c) => str($c, 80), $in['expense_categories']))));
        $s['expense_categories'] = $cats ?: DEFAULT_EXPENSE_CATS;
    }
    upd('temples', ['name' => $name], 'id = ?', [$tid]);
    save_settings($t, $s);
    audit($tid, (int) $u['id'], 'settings_saved');
    $t['name'] = $name; $t['settings'] = $s;
    json_out(['temple' => public_temple($t)]);
}

function api_upload(array $t): never {
    staff('manager');
    $kind = $_GET['kind'] ?? 'logo';
    if (!in_array($kind, ['logo', 'hero'])) fail('Unknown picture.');
    $f = $_FILES['file'] ?? null;
    if (!$f || $f['error'] !== UPLOAD_ERR_OK) fail('The picture did not arrive. Please try again.');
    if ($f['size'] > cfg('max_upload_mb', 6) * 1048576) fail('Please use a picture under ' . cfg('max_upload_mb', 6) . ' MB.');
    $info = @getimagesize($f['tmp_name']);
    $types = [IMAGETYPE_JPEG => 'imagecreatefromjpeg', IMAGETYPE_PNG => 'imagecreatefrompng', IMAGETYPE_WEBP => 'imagecreatefromwebp'];
    if (!$info || !isset($types[$info[2]])) fail('Please use a JPG, PNG or WebP picture.');
    $src = @$types[$info[2]]($f['tmp_name']);
    if (!$src) fail('This picture could not be read.');
    $dir = __DIR__ . '/../uploads/' . (int) $t['id'];
    if (!is_dir($dir)) mkdir($dir, 0775, true);
    $max = $kind === 'logo' ? 512 : 1600;
    $img = fit_image($src, $max, $max);
    $name = $kind . '-' . substr(rand_token(6), 0, 8) . '.webp';
    imagewebp($img, "$dir/$name", 82);
    if ($kind === 'logo') {
        // App icons (home screen) made from the logo, on a square tile.
        foreach ([192, 512] as $sz) {
            $c = imagecreatetruecolor($sz, $sz);
            $bg = imagecolorallocate($c, 255, 251, 243);
            imagefill($c, 0, 0, $bg);
            $pad = (int) ($sz * 0.12); $w = imagesx($img); $h = imagesy($img);
            $sc = min(($sz - 2 * $pad) / $w, ($sz - 2 * $pad) / $h);
            $nw = (int) ($w * $sc); $nh = (int) ($h * $sc);
            imagecopyresampled($c, $img, (int) (($sz - $nw) / 2), (int) (($sz - $nh) / 2), 0, 0, $nw, $nh, $w, $h);
            imagepng($c, "$dir/icon-$sz.png", 9);
        }
    }
    json_out(['url' => '/uploads/' . (int) $t['id'] . '/' . $name]);
}
function fit_image($src, int $mw, int $mh) {
    $w = imagesx($src); $h = imagesy($src);
    $sc = min(1, $mw / $w, $mh / $h);
    $nw = max(1, (int) round($w * $sc)); $nh = max(1, (int) round($h * $sc));
    $dst = imagecreatetruecolor($nw, $nh);
    imagealphablending($dst, false); imagesavealpha($dst, true);
    imagefill($dst, 0, 0, imagecolorallocatealpha($dst, 0, 0, 0, 127));
    imagecopyresampled($dst, $src, 0, 0, 0, 0, $nw, $nh, $w, $h);
    return $dst;
}
